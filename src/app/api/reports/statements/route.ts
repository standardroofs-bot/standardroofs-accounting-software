import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { toDecimal, Decimal } from "@/lib/decimal";
import { requireAuthorizedSession } from "@/lib/rbac";
import { withNoCache } from "@/lib/noCache";

export async function GET(request: Request) {
  const auth = await requireAuthorizedSession("reports", "VIEW");
  if (auth.error) return auth.error;
  try {
    const { searchParams } = new URL(request.url);
    const startDateStr = searchParams.get("startDate") || "2026-04-01";
    const endDateStr = searchParams.get("endDate") || "2027-03-31";
    const startDate = new Date(startDateStr);
    const endDate = new Date(`${endDateStr}T23:59:59.999Z`);

    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);

    const [
      accounts,
      journalEntries,
      bankAccounts,
      todayReceipts,
      invoices,
      bills,
      projects,
      workOrders,
      labourAdvs,
      empAdvs,
      borrowings,
      businessLoans,
      cashBookEntries,
    ] = await Promise.all([
      prisma.account.findMany({ where: { active: true }, orderBy: { code: "asc" } }),
      prisma.journalEntry.findMany({
        where: { status: "POSTED", date: { gte: startDate, lte: endDate } },
        include: {
          lines: { include: { account: { select: { id: true, code: true, name: true, type: true } } } },
        },
        orderBy: { date: "desc" },
        take: 400,
      }),
      prisma.bankAccount.findMany({ where: { active: true }, orderBy: { ledgerType: "asc" } }),
      prisma.invoicePayment.aggregate({
        where: { paymentDate: { gte: todayStart } },
        _sum: { amount: true },
      }),
      prisma.invoice.findMany({
        where: { isArchived: false, status: { not: "CANCELLED" } },
        select: { totalAmount: true, amountPaid: true, balanceDue: true, dueDate: true, status: true },
      }),
      prisma.purchaseBill.findMany({
        select: { totalAmount: true, amountPaid: true, balanceDue: true, dueDate: true, status: true },
      }),
      prisma.project.findMany({
        select: { id: true, code: true, name: true, contractValue: true },
      }),
      prisma.contractorWorkMeasurement.findMany({
        select: { netPayable: true, amountPaid: true },
      }),
      prisma.labourAdvance.aggregate({ where: { status: "OUTSTANDING" }, _sum: { amount: true } }),
      prisma.employeeAdvance.aggregate({ where: { status: "PENDING_DEDUCTION" }, _sum: { amount: true } }),
      prisma.temporaryBorrowing.aggregate({ _sum: { outstandingPrincipal: true } }),
      prisma.businessLoan.aggregate({ where: { status: "ACTIVE" }, _sum: { outstandingBalance: true } }),
      prisma.cashBookEntry.findMany({
        where: { date: { gte: startDate, lte: endDate } },
        orderBy: { date: "desc" },
        take: 200,
      }),
    ]);

    // Aggregate posted journal lines per account (single source of truth)
    const acctMap = new Map<string, { id: string; code: string; name: string; type: string; debit: Decimal; credit: Decimal }>();
    for (const a of accounts) {
      acctMap.set(a.id, { id: a.id, code: a.code, name: a.name, type: a.type, debit: new Decimal(0), credit: new Decimal(0) });
    }
    for (const je of journalEntries) {
      for (const ln of je.lines) {
        const entry = acctMap.get(ln.accountId);
        if (entry) {
          entry.debit = entry.debit.plus(toDecimal(ln.debit));
          entry.credit = entry.credit.plus(toDecimal(ln.credit));
        }
      }
    }

    const trialBalance = Array.from(acctMap.values()).map((a) => {
      const net = a.debit.minus(a.credit);
      return {
        code: a.code,
        name: a.name,
        type: a.type,
        debit: a.debit.toFixed(2),
        credit: a.credit.toFixed(2),
        closingBalance: net.abs().toFixed(2),
        side: net.greaterThanOrEqualTo(0) ? "DR" : "CR",
      };
    });

    const totalIncome = Array.from(acctMap.values())
      .filter((a) => a.type === "INCOME")
      .reduce((s, a) => s.plus(a.credit.minus(a.debit)), new Decimal(0));
    const totalExpense = Array.from(acctMap.values())
      .filter((a) => a.type === "EXPENSE")
      .reduce((s, a) => s.plus(a.debit.minus(a.credit)), new Decimal(0));
    const netProfit = totalIncome.minus(totalExpense);

    const totalAssets = Array.from(acctMap.values())
      .filter((a) => a.type === "ASSET")
      .reduce((s, a) => s.plus(a.debit.minus(a.credit)), new Decimal(0));
    const totalLiabilities = Array.from(acctMap.values())
      .filter((a) => a.type === "LIABILITY")
      .reduce((s, a) => s.plus(a.credit.minus(a.debit)), new Decimal(0));
    const totalEquity = Array.from(acctMap.values())
      .filter((a) => a.type === "EQUITY")
      .reduce((s, a) => s.plus(a.credit.minus(a.debit)), new Decimal(0));

    // Management KPIs
    const billedReceivable = invoices.reduce((s, i) => s.plus(toDecimal(i.balanceDue)), new Decimal(0));
    const totalContractVal = projects.reduce((s, p) => s.plus(toDecimal(p.contractValue)), new Decimal(0));
    const totalInvoiced = invoices.reduce((s, i) => s.plus(toDecimal(i.totalAmount)), new Decimal(0));
    const unbilledReceivable = Decimal.max(0, totalContractVal.minus(totalInvoiced));
    const overdueBillsCount = bills.filter(
      (b) => Number(b.balanceDue) > 0 && b.dueDate && new Date(b.dueDate).getTime() < Date.now()
    ).length;
    const supplierPayable = bills.reduce((s, b) => s.plus(toDecimal(b.balanceDue)), new Decimal(0));
    const contractorPayable = workOrders.reduce(
      (s, w) => s.plus(Decimal.max(0, toDecimal(w.netPayable).minus(toDecimal(w.amountPaid)))),
      new Decimal(0)
    );
    const advancesRecoverable = toDecimal(labourAdvs._sum.amount || 0).plus(toDecimal(empAdvs._sum.amount || 0));
    const loansPayable = toDecimal(borrowings._sum.outstandingPrincipal || 0).plus(
      toDecimal(businessLoans._sum.outstandingBalance || 0)
    );

    return withNoCache(
      NextResponse.json({
        success: true,
        kpis: {
          todaysCollections: toDecimal(todayReceipts._sum.amount || 0).toFixed(2),
          billedReceivable: billedReceivable.toFixed(2),
          unbilledReceivable: unbilledReceivable.toFixed(2),
          overdueBillsCount,
          supplierPayable: supplierPayable.toFixed(2),
          contractorPayable: contractorPayable.toFixed(2),
          advancesRecoverable: advancesRecoverable.toFixed(2),
          loansPayable: loansPayable.toFixed(2),
          netProfit: netProfit.toFixed(2),
        },
        accountBalances: bankAccounts.map((b) => ({
          id: b.id,
          accountName: b.accountName,
          ledgerType: b.ledgerType,
          currentBalance: toDecimal(b.currentBalance).toFixed(2),
        })),
        statements: {
          trialBalance,
          pnl: {
            totalIncome: totalIncome.toFixed(2),
            totalExpense: totalExpense.toFixed(2),
            netProfit: netProfit.toFixed(2),
            incomeAccounts: trialBalance.filter((t) => t.type === "INCOME"),
            expenseAccounts: trialBalance.filter((t) => t.type === "EXPENSE"),
          },
          balanceSheet: {
            totalAssets: totalAssets.toFixed(2),
            totalLiabilities: totalLiabilities.toFixed(2),
            totalEquity: totalEquity.plus(netProfit).toFixed(2),
            assets: trialBalance.filter((t) => t.type === "ASSET"),
            liabilities: trialBalance.filter((t) => t.type === "LIABILITY"),
            equity: trialBalance.filter((t) => t.type === "EQUITY"),
          },
          journalRegister: journalEntries.map((j) => ({
            id: j.id,
            entryNumber: j.entryNumber,
            date: j.date,
            voucherType: j.voucherType,
            narration: j.narration,
            totalDebit: j.totalDebit,
            totalCredit: j.totalCredit,
          })),
          cashBook: cashBookEntries,
        },
      })
    );
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
