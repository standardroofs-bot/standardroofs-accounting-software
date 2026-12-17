import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { toDecimal, Decimal } from "@/lib/decimal";
import { requireAuthorizedSession } from "@/lib/rbac";
import { withNoCache } from "@/lib/noCache";
import { buildStatementFingerprint, formatYMD, normalizeNarration } from "@/lib/statementFingerprint";

export async function GET(request: Request) {
  const auth = await requireAuthorizedSession("banking", "VIEW");
  if (auth.error) return auth.error;
  try {
    const { searchParams } = new URL(request.url);
    const bankAccountId = searchParams.get("bankAccountId");
    const importId = searchParams.get("importId");
    const matchStatus = searchParams.get("matchStatus");

    const [imports, lines, bankAccounts, invPayments, billPayments, expenses, borrowings, repayments, transfers] =
      await Promise.all([
        prisma.bankStatementImport.findMany({
          where: bankAccountId ? { bankAccountId } : {},
          include: {
            bankAccount: { select: { id: true, accountName: true, bankName: true, ledgerType: true, currentBalance: true } },
          },
          orderBy: { importDate: "desc" },
          take: 50,
        }),
        prisma.bankStatementLine.findMany({
          where: {
            ...(bankAccountId ? { bankAccountId } : {}),
            ...(importId ? { importId } : {}),
            ...(matchStatus && matchStatus !== "ALL" ? { matchStatus } : {}),
          },
          include: { matches: true },
          orderBy: [{ transactionDate: "desc" }, { rowIndex: "asc" }],
          take: 500,
        }),
        prisma.bankAccount.findMany({
          where: { active: true },
          select: { id: true, accountName: true, bankName: true, ledgerType: true, openingBalance: true, currentBalance: true },
        }),
        prisma.invoicePayment.findMany({
          include: { invoice: { select: { invoiceNumber: true, customer: { select: { name: true } } } } },
          orderBy: { paymentDate: "desc" },
          take: 100,
        }),
        prisma.billPayment.findMany({
          include: { supplier: { select: { name: true } }, purchaseBill: { select: { billNumber: true } } },
          orderBy: { paymentDate: "desc" },
          take: 100,
        }),
        prisma.expenseClaim.findMany({
          where: { isCancelled: false },
          select: { id: true, voucherNumber: true, date: true, amount: true, purpose: true, paymentMode: true },
          orderBy: { date: "desc" },
          take: 100,
        }),
        prisma.temporaryBorrowing.findMany({
          include: { lender: { select: { name: true } } },
          orderBy: { date: "desc" },
          take: 50,
        }),
        prisma.borrowingRepayment.findMany({
          include: { borrowing: { select: { borrowingNumber: true, lender: { select: { name: true } } } } },
          orderBy: { date: "desc" },
          take: 50,
        }),
        prisma.accountTransfer.findMany({
          include: {
            fromAccount: { select: { accountName: true } },
            toAccount: { select: { accountName: true } },
          },
          orderBy: { date: "desc" },
          take: 50,
        }),
      ]);

    // Account-wise reconciliation summary
    const report = bankAccounts.map((acc) => {
      const accLines = lines.filter((l) => l.bankAccountId === acc.id);
      const latestImp = imports.find((imp) => imp.bankAccountId === acc.id);
      const stmtClosing = latestImp?.closingBalance ? Number(latestImp.closingBalance) : null;
      const erpClosing = Number(acc.currentBalance);
      return {
        bankAccountId: acc.id,
        accountName: acc.accountName,
        ledgerType: acc.ledgerType,
        erpClosing: erpClosing.toFixed(2),
        statementClosing: stmtClosing !== null ? stmtClosing.toFixed(2) : null,
        balanceDifference: stmtClosing !== null ? (stmtClosing - erpClosing).toFixed(2) : null,
        matchedCount: accLines.filter((l) => l.matchStatus === "MATCHED").length,
        possibleMatchCount: accLines.filter((l) => l.matchStatus === "POSSIBLE_MATCH").length,
        unmatchedCount: accLines.filter((l) => l.matchStatus === "UNMATCHED").length,
        duplicateCount: accLines.filter((l) => l.matchStatus === "DUPLICATE").length,
        ignoredCount: accLines.filter((l) => l.matchStatus === "IGNORED").length,
      };
    });

    const candidates = [
      ...invPayments.map((p) => ({
        entityType: "InvoicePayment",
        entityId: p.id,
        date: p.paymentDate,
        amount: Number(p.amount),
        direction: "CREDIT" as const,
        reference: p.referenceNumber || p.chequeNumber || p.invoice?.invoiceNumber,
        label: `Customer Receipt ${p.invoice?.invoiceNumber || ""} (${p.invoice?.customer?.name || ""})`,
      })),
      ...billPayments.map((p) => ({
        entityType: "BillPayment",
        entityId: p.id,
        date: p.paymentDate,
        amount: Number(p.amount),
        direction: "DEBIT" as const,
        reference: p.referenceNumber || p.paymentNumber,
        label: `Supplier Payment ${p.paymentNumber} (${p.supplier?.name || ""})`,
      })),
      ...expenses.map((e) => ({
        entityType: "ExpenseClaim",
        entityId: e.id,
        date: e.date,
        amount: Number(e.amount),
        direction: "DEBIT" as const,
        reference: e.voucherNumber,
        label: `Expense ${e.voucherNumber}: ${e.purpose}`,
      })),
      ...borrowings.map((b) => ({
        entityType: "TemporaryBorrowing",
        entityId: b.id,
        date: b.date,
        amount: Number(b.principalAmount),
        direction: "CREDIT" as const,
        reference: b.referenceNumber || b.borrowingNumber,
        label: `Borrowing ${b.borrowingNumber} (${b.lender?.name || ""})`,
      })),
      ...repayments.map((r) => ({
        entityType: "BorrowingRepayment",
        entityId: r.id,
        date: r.date,
        amount: Number(r.totalPaid),
        direction: "DEBIT" as const,
        reference: r.referenceNumber || r.repaymentNumber,
        label: `Repayment ${r.repaymentNumber} (${r.borrowing?.lender?.name || ""})`,
      })),
      ...transfers.map((t) => ({
        entityType: "AccountTransfer",
        entityId: t.id,
        date: t.date,
        amount: Number(t.amount),
        direction: "BOTH" as const,
        reference: t.referenceNumber || t.transferNumber,
        label: `Transfer ${t.transferNumber}: ${t.fromAccount?.accountName} -> ${t.toAccount?.accountName}`,
      })),
    ];

    return withNoCache(
      NextResponse.json({
        success: true,
        imports,
        lines,
        report,
        candidates,
      })
    );
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const auth = await requireAuthorizedSession("banking", "CREATE");
  if (auth.error) return auth.error;
  try {
    const body = await request.json();
    const { bankAccountId, fileName = "statement.csv", periodStart, periodEnd, openingBalance, closingBalance, rows = [] } = body;

    if (!bankAccountId || !Array.isArray(rows) || rows.length === 0) {
      return NextResponse.json(
        { success: false, error: "Bank/Cash/UPI account and at least one statement row are required." },
        { status: 400 }
      );
    }

    const bankAccount = await prisma.bankAccount.findUnique({ where: { id: bankAccountId } });
    if (!bankAccount) {
      return NextResponse.json({ success: false, error: "Selected account not found." }, { status: 404 });
    }

    // Load existing fingerprints, BankTransactions, and candidate ERP entries for smart matching
    const [existingLines, existingBankTxs, invPayments, billPayments, expenses, borrowings, repayments, transfers] =
      await Promise.all([
        prisma.bankStatementLine.findMany({
          where: { bankAccountId },
          select: { fingerprint: true, transactionDate: true, debitAmount: true, creditAmount: true, utrReference: true },
        }),
        prisma.bankTransaction.findMany({
          where: { bankAccountId },
          select: { id: true, date: true, amount: true, type: true, referenceNumber: true, duplicateFingerprint: true },
        }),
        prisma.invoicePayment.findMany({ select: { id: true, paymentDate: true, amount: true, referenceNumber: true, chequeNumber: true } }),
        prisma.billPayment.findMany({ select: { id: true, paymentDate: true, amount: true, referenceNumber: true } }),
        prisma.expenseClaim.findMany({ where: { isCancelled: false }, select: { id: true, date: true, amount: true, voucherNumber: true } }),
        prisma.temporaryBorrowing.findMany({ select: { id: true, date: true, principalAmount: true, referenceNumber: true } }),
        prisma.borrowingRepayment.findMany({ select: { id: true, date: true, totalPaid: true, referenceNumber: true } }),
        prisma.accountTransfer.findMany({ select: { id: true, date: true, amount: true, referenceNumber: true, fromAccountId: true, toAccountId: true } }),
      ]);

    const seenFingerprints = new Set<string>([
      ...existingLines.map((l) => l.fingerprint),
      ...existingBankTxs.map((t) => t.duplicateFingerprint).filter((f): f is string => Boolean(f)),
    ]);

    const batchCode = `STMT-${Date.now().toString().slice(-8)}`;
    const stagedRows: any[] = [];

    for (let idx = 0; idx < rows.length; idx++) {
      const r = rows[idx];
      const txDate = new Date(r.transactionDate);
      if (Number.isNaN(txDate.getTime())) {
        return NextResponse.json(
          { success: false, error: `Invalid Transaction Date at row ${idx + 1}.` },
          { status: 400 }
        );
      }

      const debit = toDecimal(r.debit || 0);
      const credit = toDecimal(r.credit || 0);
      if (debit.isZero() && credit.isZero()) continue;

      const direction: "DEBIT" | "CREDIT" = credit.greaterThan(0) ? "CREDIT" : "DEBIT";
      const amt = direction === "CREDIT" ? credit : debit;
      const utr = r.utrReference ? String(r.utrReference).trim() : null;
      const narration = String(r.narration || "Bank Statement Entry").trim();
      const normalized = normalizeNarration(narration);
      const fp = buildStatementFingerprint({
        bankAccountId,
        date: txDate,
        direction,
        amount: amt.toFixed(2),
        utrReference: utr,
        narration,
      });

      let matchStatus = "UNMATCHED";
      let matchedEntityType: string | null = null;
      let matchedEntityId: string | null = null;

      // 1. Atomic duplicate check against prior staged lines & posted BankTransactions
      if (seenFingerprints.has(fp)) {
        matchStatus = "DUPLICATE";
      } else {
        seenFingerprints.add(fp);

        // 2. Smart match against existing ERP records
        const ymd = formatYMD(txDate);
        const amtNum = amt.toNumber();

        const checkMatch = (
          list: Array<{ id: string; date: Date; amount: number; ref?: string | null }>,
          eType: string
        ) => {
          for (const item of list) {
            if (Math.abs(item.amount - amtNum) > 0.01) continue;
            const itemUtr = (item.ref || "").trim().toUpperCase();
            if (utr && itemUtr && utr.toUpperCase() === itemUtr) {
              matchStatus = "MATCHED";
              matchedEntityType = eType;
              matchedEntityId = item.id;
              return true;
            }
            if (formatYMD(item.date) === ymd) {
              matchStatus = "POSSIBLE_MATCH";
              matchedEntityType = eType;
              matchedEntityId = item.id;
              return true;
            }
          }
          return false;
        };

        if (direction === "CREDIT") {
          checkMatch(
            invPayments.map((p) => ({ id: p.id, date: p.paymentDate, amount: Number(p.amount), ref: p.referenceNumber || p.chequeNumber })),
            "InvoicePayment"
          ) ||
            checkMatch(
              borrowings.map((b) => ({ id: b.id, date: b.date, amount: Number(b.principalAmount), ref: b.referenceNumber })),
              "TemporaryBorrowing"
            ) ||
            checkMatch(
              transfers
                .filter((t) => t.toAccountId === bankAccountId)
                .map((t) => ({ id: t.id, date: t.date, amount: Number(t.amount), ref: t.referenceNumber })),
              "AccountTransfer"
            );
        } else {
          checkMatch(
            billPayments.map((p) => ({ id: p.id, date: p.paymentDate, amount: Number(p.amount), ref: p.referenceNumber })),
            "BillPayment"
          ) ||
            checkMatch(
              expenses.map((e) => ({ id: e.id, date: e.date, amount: Number(e.amount), ref: e.voucherNumber })),
              "ExpenseClaim"
            ) ||
            checkMatch(
              repayments.map((rep) => ({ id: rep.id, date: rep.date, amount: Number(rep.totalPaid), ref: rep.referenceNumber })),
              "BorrowingRepayment"
            ) ||
            checkMatch(
              transfers
                .filter((t) => t.fromAccountId === bankAccountId)
                .map((t) => ({ id: t.id, date: t.date, amount: Number(t.amount), ref: t.referenceNumber })),
              "AccountTransfer"
            );
        }
      }

      stagedRows.push({
        bankAccountId,
        rowIndex: idx + 1,
        transactionDate: txDate,
        valueDate: r.valueDate && !Number.isNaN(new Date(r.valueDate).getTime()) ? new Date(r.valueDate) : null,
        narration,
        normalizedNarration: normalized,
        debitAmount: debit.toFixed(2),
        creditAmount: credit.toFixed(2),
        utrReference: utr,
        runningBalance: r.runningBalance !== undefined && r.runningBalance !== "" ? toDecimal(r.runningBalance).toFixed(2) : null,
        fingerprint: fp,
        matchStatus,
        matchedEntityType,
        matchedEntityId,
      });
    }

    const reconciledCount = stagedRows.filter((s) => s.matchStatus === "MATCHED").length;

    const createdImport = await prisma.bankStatementImport.create({
      data: {
        bankAccountId,
        batchCode,
        fileName,
        periodStart: periodStart ? new Date(periodStart) : null,
        periodEnd: periodEnd ? new Date(periodEnd) : null,
        uploadedById: auth.session.userId,
        openingBalance: openingBalance !== undefined && openingBalance !== "" ? toDecimal(openingBalance).toFixed(2) : null,
        closingBalance: closingBalance !== undefined && closingBalance !== "" ? toDecimal(closingBalance).toFixed(2) : null,
        status: reconciledCount === stagedRows.length ? "RECONCILED" : reconciledCount > 0 ? "PARTIAL" : "STAGED",
        totalLines: stagedRows.length,
        reconciledLines: reconciledCount,
        lines: { create: stagedRows },
      },
      include: { lines: true },
    });

    return NextResponse.json({ success: true, statementImport: createdImport });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
