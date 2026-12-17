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

export async function GET(request: Request) {
  const auth = await requireAuthorizedSession("advances", "VIEW");
  if (auth.error) return auth.error;
  try {
    const { searchParams } = new URL(request.url);
    const employeeId = searchParams.get("employeeId");

    const [workers, labourAdvances, empAdvances, musters] = await Promise.all([
      prisma.employeeOrLabour.findMany({
        where: employeeId ? { id: employeeId } : { isActive: true },
        select: { id: true, employeeCode: true, name: true, category: true, dailyWage: true, monthlySalary: true },
        orderBy: { name: "asc" },
      }),
      prisma.labourAdvance.findMany({
        where: employeeId ? { employeeId } : {},
        orderBy: { date: "desc" },
        take: 300,
      }),
      prisma.employeeAdvance.findMany({
        where: employeeId ? { employeeId } : {},
        orderBy: { advanceDate: "desc" },
        take: 300,
      }),
      prisma.labourMuster.findMany({
        where: employeeId ? { employeeId } : {},
        orderBy: { payoutDate: "desc" },
        take: 200,
      }),
    ]);

    const ledgers = workers.map((w) => {
      const advs = labourAdvances.filter((a) => a.employeeId === w.id);
      const eAdvs = empAdvances.filter((a) => a.employeeId === w.id);
      const settlements = musters.filter((m) => m.employeeId === w.id);

      const totalAdvanceGiven = advs
        .reduce((s, a) => s.plus(toDecimal(a.amount)), new Decimal(0))
        .plus(eAdvs.reduce((s, a) => s.plus(toDecimal(a.amount)), new Decimal(0)));

      const outstandingLabourAdv = advs
        .filter((a) => a.status === "OUTSTANDING")
        .reduce((s, a) => s.plus(toDecimal(a.amount)), new Decimal(0));

      const outstandingEmpAdv = eAdvs
        .filter((a) => a.status === "PENDING_DEDUCTION")
        .reduce((s, a) => s.plus(toDecimal(a.amount)), new Decimal(0));

      const totalEarned = settlements.reduce((s, m) => s.plus(toDecimal(m.grossWage)), new Decimal(0));
      const totalRecovered = settlements.reduce((s, m) => s.plus(toDecimal(m.advanceDeduction)), new Decimal(0));
      const totalNetPaid = settlements.reduce((s, m) => s.plus(toDecimal(m.netPayout)), new Decimal(0));

      return {
        employeeId: w.id,
        employeeCode: w.employeeCode,
        name: w.name,
        category: w.category,
        totalEarned: totalEarned.toFixed(2),
        totalAdvanceGiven: totalAdvanceGiven.toFixed(2),
        totalRecovered: totalRecovered.toFixed(2),
        currentAdvanceBalance: outstandingLabourAdv.plus(outstandingEmpAdv).toFixed(2),
        totalNetPaid: totalNetPaid.toFixed(2),
      };
    });

    return withNoCache(NextResponse.json({ success: true, ledgers, labourAdvances, musters }));
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const auth = await requireAuthorizedSession("advances", "CREATE");
  if (auth.error) return auth.error;
  try {
    const body = await request.json();
    const { action } = body;

    const fy = await prisma.financialYear.findFirstOrThrow({ where: { isCurrent: true } });
    const cashAcc = await getOrCreateAccount("1010", "Cash in Hand", "ASSET", "CASH");
    const advAssetAcc = await getOrCreateAccount("1040", "Staff & Labour Advances Recoverable", "ASSET", "CURRENT_ASSET");
    const wageExpAcc = await getOrCreateAccount("5020", "Direct Site Labour Wages", "EXPENSE", "DIRECT_EXPENSE");

    if (action === "GIVE_ADVANCE") {
      const { employeeId, amount: amtStr, purpose, date, projectId, bankAccountId } = body;
      if (!employeeId || !amtStr || !purpose) {
        return NextResponse.json({ success: false, error: "Employee, amount, and purpose are required." }, { status: 400 });
      }
      const amount = toDecimal(amtStr);
      if (amount.lessThanOrEqualTo(0)) {
        return NextResponse.json({ success: false, error: "Advance amount must be > 0." }, { status: 400 });
      }
      const txDate = date ? new Date(date) : new Date();
      const lockError = await checkAccountingPeriodLock(txDate);
      if (lockError) return NextResponse.json({ success: false, error: lockError }, { status: 423 });

      let creditAccId = cashAcc.id;
      if (bankAccountId) {
        const bank = await prisma.bankAccount.findUnique({ where: { id: bankAccountId } });
        if (bank) creditAccId = bank.accountId;
      }

      const priorOutstanding = await prisma.labourAdvance.aggregate({
        where: { employeeId, status: "OUTSTANDING" },
        _sum: { amount: true },
      });
      const balanceBefore = toDecimal(priorOutstanding._sum.amount || 0);

      const adv = await prisma.$transaction(async (tx) => {
        const seq = await getNextVoucherNumber(fy.id, "ADVANCE_PAYMENT", tx);
        // Advance is an Asset (Recoverable), NOT an expense — avoids double-counting
        const je = await postDoubleEntryTransaction(
          {
            voucherType: VoucherType.ADVANCE_PAYMENT,
            financialYearId: fy.id,
            entryNumber: seq.voucherNumber,
            date: txDate,
            narration: `Labour Advance ${seq.voucherNumber}: ${purpose}`,
            createdById: auth.session.userId,
            lines: [
              { accountId: advAssetAcc.id, debit: amount, credit: 0, projectId: projectId || undefined },
              { accountId: creditAccId, debit: 0, credit: amount, projectId: projectId || undefined },
            ],
          },
          tx
        );

        if (bankAccountId) {
          await tx.bankAccount.update({
            where: { id: bankAccountId },
            data: { currentBalance: { decrement: amount.toNumber() } },
          });
        }

        return tx.labourAdvance.create({
          data: {
            employeeId,
            date: txDate,
            amount: amount.toFixed(2),
            purpose,
            projectId: projectId || null,
            bankAccountId: bankAccountId || null,
            status: "OUTSTANDING",
            journalEntryId: je.id,
          },
        });
      });

      return NextResponse.json({
        success: true,
        advance: adv,
        balanceBefore: balanceBefore.toFixed(2),
        balanceAfter: balanceBefore.plus(amount).toFixed(2),
      });
    }

    if (action === "SETTLE_WAGE") {
      const { employeeId, periodStart, periodEnd, daysWorked = 15, overtimeHours = 0, grossWage: grossStr, advanceDeduction: dedStr = 0, paymentMode = "CASH", bankAccountId, projectId } = body;
      if (!employeeId || !grossStr) {
        return NextResponse.json({ success: false, error: "Employee and gross wage are required." }, { status: 400 });
      }
      const gross = toDecimal(grossStr);
      const deduction = toDecimal(dedStr || 0);
      const netPayout = Decimal.max(0, gross.minus(deduction));
      const txDate = new Date();
      const lockError = await checkAccountingPeriodLock(txDate);
      if (lockError) return NextResponse.json({ success: false, error: lockError }, { status: 423 });

      let creditAccId = cashAcc.id;
      if (paymentMode !== "CASH" && bankAccountId) {
        const bank = await prisma.bankAccount.findUnique({ where: { id: bankAccountId } });
        if (bank) creditAccId = bank.accountId;
      }

      const muster = await prisma.$transaction(async (tx) => {
        const seq = await getNextVoucherNumber(fy.id, "STAFF_PAYROLL", tx);
        // Dr Wage Expense (full earned gross), Cr Advance Recoverable (deduction), Cr Cash/Bank (netPayout)
        const lines: any[] = [
          { accountId: wageExpAcc.id, debit: gross, credit: 0, projectId: projectId || undefined, narration: "Earned Labour Wage" },
        ];
        if (deduction.greaterThan(0)) {
          lines.push({ accountId: advAssetAcc.id, debit: 0, credit: deduction, projectId: projectId || undefined, narration: "Advance Recovered" });
        }
        if (netPayout.greaterThan(0)) {
          lines.push({ accountId: creditAccId, debit: 0, credit: netPayout, projectId: projectId || undefined, narration: "Net Wage Payout" });
        }

        const je = await postDoubleEntryTransaction(
          {
            voucherType: VoucherType.STAFF_PAYROLL,
            financialYearId: fy.id,
            entryNumber: seq.voucherNumber,
            date: txDate,
            narration: `Labour Wage Settlement ${seq.voucherNumber}`,
            createdById: auth.session.userId,
            lines,
          },
          tx
        );

        if (paymentMode !== "CASH" && bankAccountId && netPayout.greaterThan(0)) {
          await tx.bankAccount.update({
            where: { id: bankAccountId },
            data: { currentBalance: { decrement: netPayout.toNumber() } },
          });
        }

        // Mark outstanding advances as DEDUCTED up to deduction amount
        if (deduction.greaterThan(0)) {
          let remainingToRecover = deduction;
          const openAdvs = await tx.labourAdvance.findMany({
            where: { employeeId, status: "OUTSTANDING" },
            orderBy: { date: "asc" },
          });
          for (const adv of openAdvs) {
            if (remainingToRecover.lessThanOrEqualTo(0)) break;
            const advAmt = toDecimal(adv.amount);
            if (remainingToRecover.greaterThanOrEqualTo(advAmt)) {
              await tx.labourAdvance.update({ where: { id: adv.id }, data: { status: "DEDUCTED" } });
              remainingToRecover = remainingToRecover.minus(advAmt);
            }
          }
        }

        return tx.labourMuster.create({
          data: {
            employeeId,
            periodStart: periodStart ? new Date(periodStart) : txDate,
            periodEnd: periodEnd ? new Date(periodEnd) : txDate,
            daysWorked: toDecimal(daysWorked).toFixed(2),
            overtimeHours: toDecimal(overtimeHours).toFixed(2),
            grossWage: gross.toFixed(2),
            advanceDeduction: deduction.toFixed(2),
            netPayout: netPayout.toFixed(2),
            paymentMode,
            status: "PAID",
            payoutDate: txDate,
            journalEntryId: je.id,
          },
        });
      });

      return NextResponse.json({ success: true, muster });
    }

    return NextResponse.json({ success: false, error: "Invalid action." }, { status: 400 });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
