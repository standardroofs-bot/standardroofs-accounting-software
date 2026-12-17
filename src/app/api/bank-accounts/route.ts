import { getActiveTenantContext, STANDARD_ROOFS_COMPANY_ID } from "@/lib/tenant";
import { requireTrialWriteAccess } from "@/lib/trial";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { postDoubleEntryTransaction, getNextVoucherNumber } from "@/lib/accounting";
import { toDecimal, Decimal } from "@/lib/decimal";
import { BankTransactionType, VoucherType } from "@prisma/client";
import { withNoCache } from "@/lib/noCache";
import { ensurePhase1AccountsSeeded } from "@/lib/phase1AccountsSeed";
import { checkAccountingPeriodLock } from "@/lib/periodLock";
import { buildStatementFingerprint } from "@/lib/statementFingerprint";

export async function GET() {
  const tenant = await getActiveTenantContext();
  if (!tenant.session || !tenant.companyId) {
    return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
  }
  if (tenant.companyId !== STANDARD_ROOFS_COMPANY_ID) {
    return withNoCache(NextResponse.json({ success: true, bankAccounts: [] }));
  }
  try {
    await ensurePhase1AccountsSeeded();
    const bankAccounts = await prisma.bankAccount.findMany({
      include: {
        account: { select: { id: true, code: true, name: true, currentBalance: true } },
        transactions: {
          orderBy: { date: "desc" },
          take: 20,
        },
      },
      orderBy: [{ ledgerType: "asc" }, { accountName: "asc" }],
    });

    return withNoCache(NextResponse.json({ success: true, bankAccounts }));
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const trialBlock = await requireTrialWriteAccess();
  if (trialBlock) return trialBlock;
  try {
    const body = await request.json();

    if (body.action === "CREATE_LEDGER") {
      const {
        accountName,
        bankName,
        accountNumber,
        ifscCode = "",
        branchName = "Erode",
        ledgerType = "COMPANY_BANK",
        upiId = null,
        holderName = null,
        openingBalance = 0,
      } = body;

      if (!accountName || !bankName) {
        return NextResponse.json({ success: false, error: "Ledger Name and Bank/Provider Name are required." }, { status: 400 });
      }

      const coaSubType = ledgerType === "OFFICE_CASH" ? "CASH" : "BANK";
      const coaAccount = await prisma.account.findFirst({
        where: { subType: coaSubType },
        orderBy: { code: "asc" },
      });
      if (!coaAccount) {
        return NextResponse.json({ success: false, error: `No Chart of Accounts (${coaSubType}) found.` }, { status: 400 });
      }

      const isPersonal = ledgerType === "OWNER_PERSONAL_BANK" || ledgerType === "PERSONAL_UPI";
      const uniqueAccNo = accountNumber?.trim() || `${ledgerType}-${Date.now()}`;

      const created = await prisma.bankAccount.create({
        data: {
          accountName: accountName.trim(),
          bankName: bankName.trim(),
          accountNumber: uniqueAccNo,
          ifscCode: ifscCode.trim() || (ledgerType === "PERSONAL_UPI" ? "UPI" : "CASH"),
          branchName: branchName.trim() || "Erode",
          openingBalance: toDecimal(openingBalance).toFixed(2),
          currentBalance: toDecimal(openingBalance).toFixed(2),
          accountId: coaAccount.id,
          ledgerType,
          upiId: upiId ? String(upiId).trim() : null,
          holderName: holderName ? String(holderName).trim() : null,
          isPersonal,
          active: true,
        },
      });

      return NextResponse.json({ success: true, bankAccount: created });
    }

    const {
      bankAccountId,
      type, // DEPOSIT | WITHDRAWAL | TRANSFER_IN | TRANSFER_OUT
      amount: amountStr,
      referenceNumber,
      chequeNumber,
      payeeOrPayer,
      purpose,
      targetAccountId, // Opposing Chart of Accounts account or destination bank
    } = body;

    if (!bankAccountId || !type || !amountStr || !purpose || !targetAccountId) {
      return NextResponse.json(
        { success: false, error: "Bank Account, Type, Amount, Purpose and Counter-Account are required" },
        { status: 400 }
      );
    }

    const lockError = await checkAccountingPeriodLock(new Date());
    if (lockError) {
      return NextResponse.json({ success: false, error: lockError }, { status: 423 });
    }

    const amount = toDecimal(amountStr);
    if (amount.lessThanOrEqualTo(0)) {
      return NextResponse.json({ success: false, error: "Amount must be greater than zero" }, { status: 400 });
    }

    const isDepositDir = type === BankTransactionType.DEPOSIT || type === BankTransactionType.TRANSFER_IN;
    const manualFingerprint = buildStatementFingerprint({
      bankAccountId,
      date: new Date(),
      direction: isDepositDir ? "CREDIT" : "DEBIT",
      amount: amount.toFixed(2),
      utrReference: referenceNumber || chequeNumber || null,
      narration: purpose,
    });
    if (!body.allowDuplicate) {
      const existingDup = await prisma.bankTransaction.findFirst({
        where: { bankAccountId, duplicateFingerprint: manualFingerprint },
        select: { voucherNumber: true },
      });
      if (existingDup) {
        return NextResponse.json(
          {
            success: false,
            duplicateWarning: true,
            error: `Duplicate transaction detected (matches ${existingDup.voucherNumber}). Pass allowDuplicate=true only if this is a genuine separate payment.`,
          },
          { status: 409 }
        );
      }
    }

    const fy = await prisma.financialYear.findFirst({ where: { isCurrent: true } });
    if (!fy) {
      return NextResponse.json({ success: false, error: "Active Financial Year not found" }, { status: 404 });
    }

    const defaultUser = await prisma.user.findFirst();
    if (!defaultUser) {
      return NextResponse.json({ success: false, error: "System user not found" }, { status: 500 });
    }

    const bankAccount = await prisma.bankAccount.findUniqueOrThrow({
      where: { id: bankAccountId },
      include: { account: true },
    });

    const isDeposit = type === BankTransactionType.DEPOSIT || type === BankTransactionType.TRANSFER_IN;
    const voucherSeqType = isDeposit ? "BANK_RECEIPT" : "BANK_PAYMENT";
    const voucherInfo = await getNextVoucherNumber(fy.id, voucherSeqType);

    // Prepare Double-Entry Journal Lines
    const journalLines = isDeposit
      ? [
          {
            accountId: bankAccount.accountId, // Debit Bank
            debit: amount,
            credit: 0,
            narration: `Bank Deposit: ${purpose} (${payeeOrPayer || ""})`,
          },
          {
            accountId: targetAccountId, // Credit Source
            debit: 0,
            credit: amount,
            narration: `Bank Deposit: ${purpose} (${payeeOrPayer || ""})`,
          },
        ]
      : [
          {
            accountId: targetAccountId, // Debit Destination
            debit: amount,
            credit: 0,
            narration: `Bank Payment: ${purpose} (${payeeOrPayer || ""})`,
          },
          {
            accountId: bankAccount.accountId, // Credit Bank
            debit: 0,
            credit: amount,
            narration: `Bank Payment: ${purpose} (${payeeOrPayer || ""})`,
          },
        ];

    const journalEntry = await postDoubleEntryTransaction({
      voucherType: isDeposit ? VoucherType.RECEIPT : VoucherType.PAYMENT,
      financialYearId: fy.id,
      entryNumber: voucherInfo.voucherNumber,
      date: new Date(),
      narration: `Banking [${bankAccount.bankName}]: ${purpose} (${payeeOrPayer || ""})`,
      referenceNumber: referenceNumber || chequeNumber || undefined,
      createdById: defaultUser.id,
      lines: journalLines,
    });

    // Update BankAccount currentBalance
    const currentBankBal = toDecimal(bankAccount.currentBalance);
    const newBankBal = isDeposit ? currentBankBal.plus(amount) : currentBankBal.minus(amount);

    await prisma.bankAccount.update({
      where: { id: bankAccount.id },
      data: { currentBalance: newBankBal.toFixed(2) },
    });

    const transaction = await prisma.bankTransaction.create({
      data: {
        voucherNumber: voucherInfo.voucherNumber,
        date: new Date(),
        bankAccountId,
        type: type as BankTransactionType,
        amount: amount.toFixed(2),
        referenceNumber: referenceNumber || null,
        chequeNumber: chequeNumber || null,
        payeeOrPayer: payeeOrPayer || "Direct Banking",
        purpose,
        journalEntryId: journalEntry.id,
        duplicateFingerprint: manualFingerprint,
      },
    });

    return NextResponse.json({
      success: true,
      transaction,
      journalEntry,
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
