import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { postDoubleEntryTransaction, getNextVoucherNumber } from "@/lib/accounting";
import { getStorageService } from "@/lib/storage";
import { toDecimal } from "@/lib/decimal";
import { VoucherType } from "@prisma/client";
import { getActiveTenantContext, isSharedLegacyTableBlockedForTenant } from "@/lib/tenant";
import { withNoCache } from "@/lib/noCache";
import { ensurePhase1AccountsSeeded } from "@/lib/phase1AccountsSeed";
import { checkAccountingPeriodLock } from "@/lib/periodLock";

export async function GET(request: Request) {
  try {
    const tenant = await getActiveTenantContext();
    if (await isSharedLegacyTableBlockedForTenant(tenant)) {
      return withNoCache(NextResponse.json({ success: true, expenses: [], expenseCodes: [] }));
    }
    await ensurePhase1AccountsSeeded();
    const { searchParams } = new URL(request.url);
    const projectId = searchParams.get("projectId");
    const isOffice = searchParams.get("isOffice");
    const costCentre = searchParams.get("costCentre");
    const where: any = { isCancelled: false };
    if (projectId) where.projectId = projectId;
    if (costCentre) where.costCentre = costCentre;
    if (isOffice !== null && isOffice !== undefined && isOffice !== "") {
      where.isOfficeExpense = isOffice === "true";
    }

    const [expenses, expenseCodes] = await Promise.all([
      prisma.expenseClaim.findMany({
        where,
        include: {
          account: { select: { id: true, code: true, name: true } },
          bankAccount: { select: { id: true, accountName: true, bankName: true, ledgerType: true } },
          project: { select: { id: true, code: true, name: true } },
          employee: { select: { id: true, name: true, employeeCode: true } },
          supplier: { select: { id: true, name: true } },
          approvedBy: { select: { id: true, name: true } },
          expenseCode: { select: { id: true, code: true, name: true, costCentre: true, isAuditorCompliance: true } },
        },
        orderBy: { date: "desc" },
      }),
      prisma.expenseCode.findMany({
        where: { isActive: true },
        orderBy: { sortOrder: "asc" },
      }),
    ]);

    return withNoCache(NextResponse.json({ success: true, expenses, expenseCodes }));
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const accountId = formData.get("accountId") as string;
    const amountStr = formData.get("amount") as string;
    const purpose = formData.get("purpose") as string;
    const paymentMode = (formData.get("paymentMode") as string) || "CASH"; // CASH, BANK
    const bankAccountId = (formData.get("bankAccountId") as string) || null;
    const isOfficeExpense = formData.get("isOfficeExpense") === "true";
    const projectId = isOfficeExpense ? null : ((formData.get("projectId") as string) || null);
    const employeeId = (formData.get("employeeId") as string) || null;
    const supplierId = (formData.get("supplierId") as string) || null;
    const category = (formData.get("category") as string) || (isOfficeExpense ? "OFFICE_OVERHEAD" : "SITE_MISC");
    const teamName = (formData.get("teamName") as string) || (isOfficeExpense ? "Office" : "SRM01");
    const expenseCodeId = (formData.get("expenseCodeId") as string) || null;
    const requestedCostCentre = (formData.get("costCentre") as string) || null;
    const expenseDateStr = (formData.get("date") as string) || null;
    const isMissingBill = formData.get("isMissingBill") === "true";
    const tdsAmount = toDecimal((formData.get("tdsAmount") as string) || "0");
    const advanceAdjusted = toDecimal((formData.get("advanceAdjusted") as string) || "0");
    const linkedPurchaseBillId = (formData.get("linkedPurchaseBillId") as string) || null;
    const receiptFile = formData.get("receipt") as File | null;

    const txDate = expenseDateStr ? new Date(expenseDateStr) : new Date();
    const lockError = await checkAccountingPeriodLock(txDate);
    if (lockError) {
      return NextResponse.json({ success: false, error: lockError }, { status: 423 });
    }

    let resolvedCostCentre = requestedCostCentre || (isOfficeExpense ? "OFFICE" : "SITE");
    if (expenseCodeId) {
      const codeRow = await prisma.expenseCode.findUnique({ where: { id: expenseCodeId } });
      if (codeRow) {
        resolvedCostCentre = codeRow.costCentre;
      }
    }

    if (!accountId || !amountStr || !purpose) {
      return NextResponse.json({ success: false, error: "Expense Account, Amount and Purpose are required." }, { status: 400 });
    }

    const amount = toDecimal(amountStr);
    if (amount.lessThanOrEqualTo(0)) {
      return NextResponse.json({ success: false, error: "Amount must be greater than zero." }, { status: 400 });
    }

    const fy = await prisma.financialYear.findFirstOrThrow({ where: { isCurrent: true } });
    const defaultUser = await prisma.user.findFirstOrThrow();
    const expenseAccount = await prisma.account.findUniqueOrThrow({ where: { id: accountId } });
    const cashAccount = await prisma.account.findUniqueOrThrow({ where: { code: "1010" } });

    let creditAccountId = cashAccount.id;
    let bankAccount: any = null;

    if (paymentMode === "BANK") {
      if (bankAccountId) {
        bankAccount = await prisma.bankAccount.findUniqueOrThrow({ where: { id: bankAccountId } });
        creditAccountId = bankAccount.accountId;
      } else {
        const defaultBank = await prisma.bankAccount.findFirst({ where: { accountNumber: "50200012345678" } });
        if (defaultBank) {
          bankAccount = defaultBank;
          creditAccountId = defaultBank.accountId;
        }
      }
    }

    // Handle receipt file upload if provided
    let receiptUrl: string | null = null;
    if (receiptFile && receiptFile.size > 0) {
      const buffer = Buffer.from(await receiptFile.arrayBuffer());
      const storage = getStorageService();
      const uploadRes = await storage.uploadFile({
        financialYear: fy.name,
        module: "vouchers",
        filename: receiptFile.name,
        buffer,
        contentType: receiptFile.type,
      });
      receiptUrl = uploadRes.url;
    }

    const voucherInfo = await getNextVoucherNumber(fy.id, "EXPENSE");
    const voucherNumber = voucherInfo.voucherNumber;

    // Post Double-Entry Journal:
    // Debit: Expense Account
    // Credit: Cash in Hand (1010) or Bank Account
    // If linkedPurchaseBillId is provided, debit Accounts Payable (2010) instead of Expense Account to avoid double-counting
    let debitAccountId = expenseAccount.id;
    if (linkedPurchaseBillId) {
      const apAcc = await prisma.account.findUnique({ where: { code: "2010" } });
      if (apAcc) debitAccountId = apAcc.id;
    }

    const journalEntry = await postDoubleEntryTransaction({
      voucherType: VoucherType.EXPENSE,
      financialYearId: fy.id,
      entryNumber: voucherNumber,
      date: txDate,
      narration: `${resolvedCostCentre === "AUDITOR_COMPLIANCE" ? "Auditor & Compliance" : isOfficeExpense ? "Office Overhead" : "Site Expense"} [${expenseAccount.name}]: ${purpose} (Paid via ${paymentMode})`,
      createdById: defaultUser.id,
      lines: [
        {
          accountId: debitAccountId,
          debit: amount,
          credit: 0,
          narration: linkedPurchaseBillId ? `Payable settlement: ${purpose}` : purpose,
          projectId: isOfficeExpense ? undefined : projectId || undefined,
          supplierId: supplierId || undefined,
        },
        {
          accountId: creditAccountId,
          debit: 0,
          credit: amount,
          narration: `Fund payout for ${purpose}`,
          projectId: isOfficeExpense ? undefined : projectId || undefined,
          supplierId: supplierId || undefined,
        },
      ],
    });

    // Update Bank Account balance if paid via bank
    if (bankAccount) {
      await prisma.bankAccount.update({
        where: { id: bankAccount.id },
        data: {
          currentBalance: toDecimal(bankAccount.currentBalance).minus(amount).toFixed(2),
        },
      });
      await prisma.bankTransaction.create({
        data: {
          voucherNumber,
          date: new Date(),
          bankAccountId: bankAccount.id,
          type: "WITHDRAWAL",
          amount: amount.toFixed(2),
          payeeOrPayer: purpose,
          purpose: `${isOfficeExpense ? "Office Overhead" : "Site Expense"}: ${expenseAccount.name}`,
          journalEntryId: journalEntry.id,
        },
      });
    }

    const expenseClaim = await prisma.expenseClaim.create({
      data: {
        voucherNumber,
        date: txDate,
        accountId,
        paymentMode,
        bankAccountId: bankAccount ? bankAccount.id : null,
        projectId: isOfficeExpense ? null : projectId,
        employeeId,
        supplierId,
        amount: amount.toFixed(2),
        purpose,
        category,
        expenseCodeId,
        costCentre: resolvedCostCentre,
        isOfficeExpense,
        isMissingBill,
        tdsAmount: tdsAmount.toFixed(2),
        advanceAdjusted: advanceAdjusted.toFixed(2),
        linkedPurchaseBillId,
        preparedById: defaultUser.id,
        teamName,
        receiptUrl,
        status: "APPROVED",
        approvedById: defaultUser.id,
        approvedAt: new Date(),
        journalEntryId: journalEntry.id,
      },
      include: { account: true, project: true },
    });

    return NextResponse.json({ success: true, expense: expenseClaim, journalEntry });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 400 });
  }
}
