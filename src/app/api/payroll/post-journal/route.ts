import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { toDecimal } from "@/lib/decimal";
import { getNextVoucherNumber, postDoubleEntryTransaction } from "@/lib/accounting";
import { requireAuthorizedSession } from "@/lib/rbac";
import { VoucherType } from "@prisma/client";

export async function POST(request: Request) {
  const auth = await requireAuthorizedSession("expenses", "APPROVE");
  if (auth.error) return auth.error;
  try {
    const body = await request.json();
    const { payrollRunId, bankAccountId } = body;
    if (!payrollRunId) {
      return NextResponse.json({ success: false, error: "payrollRunId is required." }, { status: 400 });
    }

    const run = await prisma.payrollRun.findUniqueOrThrow({
      where: { id: payrollRunId },
      include: { items: true },
    });

    if (run.journalEntryId) {
      return NextResponse.json({ success: false, error: "Payroll run is already posted to the accounting journal." }, { status: 400 });
    }
    if (run.status !== "APPROVED" && run.status !== "PAID") {
      return NextResponse.json({ success: false, error: "Payroll run must be APPROVED or PAID before posting to journal." }, { status: 400 });
    }

    const fy = await prisma.financialYear.findFirstOrThrow({ where: { isCurrent: true } });

    let salaryExpAcc = await prisma.account.findUnique({ where: { code: "5030" } });
    if (!salaryExpAcc) {
      salaryExpAcc = await prisma.account.create({
        data: { code: "5030", name: "Staff Salaries & Allowances", type: "EXPENSE", subType: "INDIRECT_EXPENSE", isSystem: true },
      });
    }
    let advAssetAcc = await prisma.account.findUnique({ where: { code: "1040" } });
    if (!advAssetAcc) {
      advAssetAcc = await prisma.account.create({
        data: { code: "1040", name: "Staff & Labour Advances Recoverable", type: "ASSET", subType: "CURRENT_ASSET", isSystem: true },
      });
    }
    const cashAcc = await prisma.account.findUniqueOrThrow({ where: { code: "1010" } });

    let creditPayAccountId = cashAcc.id;
    if (bankAccountId) {
      const bank = await prisma.bankAccount.findUnique({ where: { id: bankAccountId } });
      if (bank) creditPayAccountId = bank.accountId;
    }

    const totalAdvDed = run.items.reduce((s, it) => s.plus(toDecimal(it.advanceDeduction)), toDecimal(0));
    const totalNet = toDecimal(run.totalNet);
    const totalGrossExpense = totalNet.plus(totalAdvDed);

    if (totalGrossExpense.lessThanOrEqualTo(0)) {
      return NextResponse.json({ success: false, error: "Payroll run has zero net/advance amount to post." }, { status: 400 });
    }

    const je = await prisma.$transaction(async (tx) => {
      const seq = await getNextVoucherNumber(fy.id, "STAFF_PAYROLL", tx);
      const lines: any[] = [
        { accountId: salaryExpAcc!.id, debit: totalGrossExpense, credit: 0, narration: `Payroll ${run.cycleType} (${run.month})` },
      ];
      if (totalAdvDed.greaterThan(0)) {
        lines.push({ accountId: advAssetAcc!.id, debit: 0, credit: totalAdvDed, narration: "Staff Advance Recovery" });
      }
      if (totalNet.greaterThan(0)) {
        lines.push({ accountId: creditPayAccountId, debit: 0, credit: totalNet, narration: "Net Salary Payout" });
      }

      const posted = await postDoubleEntryTransaction(
        {
          voucherType: VoucherType.STAFF_PAYROLL,
          financialYearId: fy.id,
          entryNumber: seq.voucherNumber,
          date: new Date(),
          narration: `Payroll Journal Sync: ${run.cycleType} ${run.month} (${run.halfPeriod})`,
          createdById: auth.session.userId,
          lines,
        },
        tx
      );

      await tx.payrollRun.update({
        where: { id: run.id },
        data: { journalEntryId: posted.id },
      });

      await tx.auditLog.create({
        data: {
          action: "PAYROLL_JOURNAL_POST",
          entityType: "PayrollRun",
          entityId: run.id,
          newValues: JSON.stringify({ journalEntryId: posted.id, entryNumber: posted.entryNumber, totalNet: totalNet.toFixed(2) }),
          performedById: auth.session.userId,
        },
      });

      return posted;
    });

    return NextResponse.json({ success: true, journalEntry: je });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
