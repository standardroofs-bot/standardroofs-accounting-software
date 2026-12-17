import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { toDecimal, Decimal } from "@/lib/decimal";
import { getNextVoucherNumber, postDoubleEntryTransaction } from "@/lib/accounting";
import { requireAuthorizedSession } from "@/lib/rbac";
import { withNoCache } from "@/lib/noCache";
import { checkAccountingPeriodLock } from "@/lib/periodLock";
import { VoucherType } from "@prisma/client";

async function getOrCreateAccount(code: string, name: string, type: any, subType: any) {
  let acc = await prisma.account.findUnique({ where: { code } });
  if (!acc) {
    acc = await prisma.account.create({
      data: { code, name, type, subType, isSystem: true },
    });
  }
  return acc;
}

export async function GET() {
  const auth = await requireAuthorizedSession("capital", "VIEW");
  if (auth.error) return auth.error;
  try {
    const [lenders, borrowings, businessLoans, labourAdvs, empAdvs] = await Promise.all([
      prisma.privateLender.findMany({
        where: { isActive: true },
        orderBy: { name: "asc" },
      }),
      prisma.temporaryBorrowing.findMany({
        include: {
          lender: { select: { id: true, name: true, lenderType: true, phone: true } },
          repayments: { orderBy: { date: "desc" } },
        },
        orderBy: { date: "desc" },
      }),
      prisma.businessLoan.findMany({
        where: { status: "ACTIVE" },
        select: { outstandingBalance: true },
      }),
      prisma.labourAdvance.aggregate({
        where: { status: "OUTSTANDING" },
        _sum: { amount: true },
      }),
      prisma.employeeAdvance.aggregate({
        where: { status: "PENDING_DEDUCTION" },
        _sum: { amount: true },
      }),
    ]);

    const tempLoansPayable = borrowings.reduce(
      (s, b) => s.plus(toDecimal(b.outstandingPrincipal)),
      new Decimal(0)
    );
    const lenderOpeningPayable = lenders.reduce(
      (s, l) => s.plus(toDecimal(l.openingPayable)),
      new Decimal(0)
    );
    const bankLoansPayable = businessLoans.reduce(
      (s, l) => s.plus(toDecimal(l.outstandingBalance)),
      new Decimal(0)
    );

    const totalLoansPayable = tempLoansPayable.plus(lenderOpeningPayable).plus(bankLoansPayable);
    const totalAdvancesRecoverable = toDecimal(labourAdvs._sum.amount || 0).plus(
      toDecimal(empAdvs._sum.amount || 0)
    );

    return withNoCache(
      NextResponse.json({
        success: true,
        lenders,
        borrowings,
        totals: {
          tempLoansPayable: tempLoansPayable.plus(lenderOpeningPayable).toFixed(2),
          bankLoansPayable: bankLoansPayable.toFixed(2),
          totalLoansPayable: totalLoansPayable.toFixed(2),
          totalAdvancesRecoverable: totalAdvancesRecoverable.toFixed(2),
        },
      })
    );
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const auth = await requireAuthorizedSession("capital", "CREATE");
  if (auth.error) return auth.error;
  try {
    const body = await request.json();
    const { action } = body;

    if (action === "CREATE_LENDER") {
      const { name, lenderType = "FRIEND", phone, panNumber, openingPayable = 0, notes } = body;
      if (!name?.trim()) {
        return NextResponse.json({ success: false, error: "Lender / Person name is required." }, { status: 400 });
      }
      const lender = await prisma.privateLender.create({
        data: {
          name: name.trim(),
          lenderType,
          phone: phone || null,
          panNumber: panNumber ? String(panNumber).trim().toUpperCase() : null,
          openingPayable: toDecimal(openingPayable).toFixed(2),
          notes: notes || null,
        },
      });
      return NextResponse.json({ success: true, lender });
    }

    const fy = await prisma.financialYear.findFirstOrThrow({ where: { isCurrent: true } });
    const cashAcc = await getOrCreateAccount("1010", "Cash in Hand", "ASSET", "CASH");
    const loanLiabAcc = await getOrCreateAccount("2050", "Temporary Borrowings & Unsecured Loans", "LIABILITY", "CURRENT_LIABILITY");
    const interestExpAcc = await getOrCreateAccount("6050", "Finance Cost & Loan Interest", "EXPENSE", "INDIRECT_EXPENSE");

    if (action === "CREATE_BORROWING") {
      const { lenderId, date, principalAmount: amtStr, interestRatePct = 0, paymentMode = "BANK", bankAccountId, referenceNumber, dueDate, notes } = body;
      if (!lenderId || !amtStr) {
        return NextResponse.json({ success: false, error: "Lender and principal amount are required." }, { status: 400 });
      }
      const principal = toDecimal(amtStr);
      if (principal.lessThanOrEqualTo(0)) {
        return NextResponse.json({ success: false, error: "Principal amount must be > 0." }, { status: 400 });
      }
      const txDate = date ? new Date(date) : new Date();
      const lockError = await checkAccountingPeriodLock(txDate);
      if (lockError) return NextResponse.json({ success: false, error: lockError }, { status: 423 });

      let debitAccId = cashAcc.id;
      if (paymentMode !== "CASH" && bankAccountId) {
        const bank = await prisma.bankAccount.findUnique({ where: { id: bankAccountId } });
        if (bank) debitAccId = bank.accountId;
      }

      const lender = await prisma.privateLender.findUniqueOrThrow({ where: { id: lenderId } });

      const borrowing = await prisma.$transaction(async (tx) => {
        const seq = await getNextVoucherNumber(fy.id, "LOAN_DISBURSEMENT", tx);
        // Borrowing increases Cash/Bank (Asset) and Loan Liability — NOT Income
        const je = await postDoubleEntryTransaction(
          {
            voucherType: VoucherType.LOAN_DISBURSEMENT,
            financialYearId: fy.id,
            entryNumber: seq.voucherNumber,
            date: txDate,
            narration: `Temporary Borrowing ${seq.voucherNumber} from ${lender.name}`,
            referenceNumber: referenceNumber || undefined,
            createdById: auth.session.userId,
            lines: [
              { accountId: debitAccId, debit: principal, credit: 0 },
              { accountId: loanLiabAcc.id, debit: 0, credit: principal },
            ],
          },
          tx
        );

        if (paymentMode !== "CASH" && bankAccountId) {
          await tx.bankAccount.update({
            where: { id: bankAccountId },
            data: { currentBalance: { increment: principal.toNumber() } },
          });
        }

        return tx.temporaryBorrowing.create({
          data: {
            borrowingNumber: seq.voucherNumber,
            lenderId,
            date: txDate,
            principalAmount: principal.toFixed(2),
            outstandingPrincipal: principal.toFixed(2),
            interestRatePct: toDecimal(interestRatePct).toFixed(2),
            paymentMode,
            bankAccountId: bankAccountId || null,
            referenceNumber: referenceNumber || null,
            dueDate: dueDate ? new Date(dueDate) : null,
            notes: notes || null,
            journalEntryId: je.id,
            createdById: auth.session.userId,
          },
        });
      });

      return NextResponse.json({ success: true, borrowing });
    }

    if (action === "REPAY_BORROWING") {
      const { borrowingId, date, principalPaid: prinStr = 0, interestPaid: intStr = 0, paymentMode = "BANK", bankAccountId, referenceNumber, notes } = body;
      if (!borrowingId) {
        return NextResponse.json({ success: false, error: "borrowingId is required." }, { status: 400 });
      }
      const prinDec = toDecimal(prinStr);
      const intDec = toDecimal(intStr);
      const totalPaid = prinDec.plus(intDec);
      if (totalPaid.lessThanOrEqualTo(0)) {
        return NextResponse.json({ success: false, error: "Repayment amount must be > 0." }, { status: 400 });
      }
      const txDate = date ? new Date(date) : new Date();
      const lockError = await checkAccountingPeriodLock(txDate);
      if (lockError) return NextResponse.json({ success: false, error: lockError }, { status: 423 });

      const existing = await prisma.temporaryBorrowing.findUniqueOrThrow({
        where: { id: borrowingId },
        include: { lender: true },
      });

      let creditAccId = cashAcc.id;
      if (paymentMode !== "CASH" && bankAccountId) {
        const bank = await prisma.bankAccount.findUnique({ where: { id: bankAccountId } });
        if (bank) creditAccId = bank.accountId;
      }

      const repayment = await prisma.$transaction(async (tx) => {
        const seq = await getNextVoucherNumber(fy.id, "LOAN_EMI", tx);
        // Principal repayment reduces Loan Liability (NOT operating expense); Interest is Finance Cost
        const lines: any[] = [];
        if (prinDec.greaterThan(0)) {
          lines.push({ accountId: loanLiabAcc.id, debit: prinDec, credit: 0, narration: `Principal repaid to ${existing.lender.name}` });
        }
        if (intDec.greaterThan(0)) {
          lines.push({ accountId: interestExpAcc.id, debit: intDec, credit: 0, narration: `Interest paid to ${existing.lender.name}` });
        }
        lines.push({ accountId: creditAccId, debit: 0, credit: totalPaid, narration: `Borrowing Repayment ${seq.voucherNumber}` });

        const je = await postDoubleEntryTransaction(
          {
            voucherType: VoucherType.LOAN_EMI,
            financialYearId: fy.id,
            entryNumber: seq.voucherNumber,
            date: txDate,
            narration: `Borrowing Repayment ${seq.voucherNumber} to ${existing.lender.name}`,
            referenceNumber: referenceNumber || undefined,
            createdById: auth.session.userId,
            lines,
          },
          tx
        );

        if (paymentMode !== "CASH" && bankAccountId) {
          await tx.bankAccount.update({
            where: { id: bankAccountId },
            data: { currentBalance: { decrement: totalPaid.toNumber() } },
          });
        }

        const newPrinRepaid = toDecimal(existing.principalRepaid).plus(prinDec);
        const newIntPaid = toDecimal(existing.interestPaid).plus(intDec);
        const newOutstanding = Decimal.max(0, toDecimal(existing.principalAmount).minus(newPrinRepaid));

        await tx.temporaryBorrowing.update({
          where: { id: existing.id },
          data: {
            principalRepaid: newPrinRepaid.toFixed(2),
            interestPaid: newIntPaid.toFixed(2),
            outstandingPrincipal: newOutstanding.toFixed(2),
            status: newOutstanding.isZero() ? "CLOSED" : "PARTIAL",
          },
        });

        return tx.borrowingRepayment.create({
          data: {
            repaymentNumber: seq.voucherNumber,
            borrowingId: existing.id,
            date: txDate,
            principalPaid: prinDec.toFixed(2),
            interestPaid: intDec.toFixed(2),
            totalPaid: totalPaid.toFixed(2),
            paymentMode,
            bankAccountId: bankAccountId || null,
            referenceNumber: referenceNumber || null,
            notes: notes || null,
            journalEntryId: je.id,
            createdById: auth.session.userId,
          },
        });
      });

      return NextResponse.json({ success: true, repayment });
    }

    return NextResponse.json({ success: false, error: "Invalid action." }, { status: 400 });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
