import { NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import * as XLSX from "xlsx";
import { prisma } from "@/lib/prisma";
import { toDecimal, Decimal } from "@/lib/decimal";
import { requireAuthorizedSession } from "@/lib/rbac";
import { buildZipBuffer, ZipEntryInput } from "@/lib/simpleZip";

function tryReadLocalAttachment(receiptUrl: string | null | undefined): Buffer | null {
  if (!receiptUrl) return null;
  const clean = receiptUrl.replace(/^\/+/, "").split("?")[0];
  if (!clean || clean.startsWith("http")) return null;
  const candidates = [
    path.resolve(process.cwd(), "public", clean),
    path.resolve(process.cwd(), clean),
  ];
  for (const p of candidates) {
    try {
      if (fs.existsSync(p) && fs.statSync(p).isFile()) {
        return fs.readFileSync(p);
      }
    } catch {
      // skip missing/unreadable
    }
  }
  return null;
}

export async function GET(request: Request) {
  const auth = await requireAuthorizedSession("reports", "EXPORT");
  if (auth.error) return auth.error;
  try {
    const { searchParams } = new URL(request.url);
    const startDate = new Date(searchParams.get("startDate") || "2026-04-01");
    const endDate = new Date(`${searchParams.get("endDate") || "2027-03-31"}T23:59:59.999Z`);

    const [
      invoices,
      bills,
      expenses,
      cashBook,
      bankTxs,
      journals,
      accounts,
      auditLogs,
      challans,
    ] = await Promise.all([
      prisma.invoice.findMany({
        where: { date: { gte: startDate, lte: endDate } },
        include: { customer: true },
        orderBy: { date: "asc" },
      }),
      prisma.purchaseBill.findMany({
        where: { date: { gte: startDate, lte: endDate } },
        include: { supplier: true },
        orderBy: { date: "asc" },
      }),
      prisma.expenseClaim.findMany({
        where: { date: { gte: startDate, lte: endDate } },
        include: { account: true, expenseCode: true, project: true },
        orderBy: { date: "asc" },
      }),
      prisma.cashBookEntry.findMany({
        where: { date: { gte: startDate, lte: endDate } },
        orderBy: { date: "asc" },
      }),
      prisma.bankTransaction.findMany({
        where: { date: { gte: startDate, lte: endDate } },
        include: { bankAccount: true },
        orderBy: { date: "asc" },
      }),
      prisma.journalEntry.findMany({
        where: { status: "POSTED", date: { gte: startDate, lte: endDate } },
        include: { lines: { include: { account: true } } },
        orderBy: { date: "asc" },
      }),
      prisma.account.findMany({ where: { active: true }, orderBy: { code: "asc" } }),
      prisma.auditLog.findMany({
        where: { createdAt: { gte: startDate, lte: endDate } },
        include: { performedBy: { select: { name: true, email: true } } },
        orderBy: { createdAt: "desc" },
        take: 1000,
      }),
      prisma.gstChallanPayment.findMany({ orderBy: { paymentDate: "desc" } }),
    ]);

    const wb = XLSX.utils.book_new();

    const addSheet = (name: string, rows: any[]) => {
      const safeRows = rows.length > 0 ? rows : [{ Info: "No records in selected period" }];
      const ws = XLSX.utils.json_to_sheet(safeRows);
      XLSX.utils.book_append_sheet(wb, ws, name.slice(0, 31));
    };

    addSheet(
      "Sales GST",
      invoices.map((i) => ({
        ERP_ID: i.id,
        VoucherNo: i.invoiceNumber,
        Date: i.date.toISOString().slice(0, 10),
        Type: i.invoiceType,
        Customer: i.customer?.name,
        GSTIN: i.customer?.gstNumber || "Unregistered",
        SubTotal: Number(i.subTotal),
        CGST: Number(i.cgstTotal),
        SGST: Number(i.sgstTotal),
        IGST: Number(i.igstTotal),
        Total: Number(i.totalAmount),
        BalanceDue: Number(i.balanceDue),
        Status: i.status,
        AttachmentStatus: i.receiptUrl ? "available" : "missing",
        ExceptionFlag: i.status === "CANCELLED" ? "CANCELLED" : !i.placeOfSupply ? "MISSING_POS" : "OK",
      }))
    );

    addSheet(
      "Purchase GST",
      bills.map((b) => ({
        ERP_ID: b.id,
        VoucherNo: b.billNumber,
        VendorInvNo: b.vendorInvoiceNumber || "-",
        Date: b.date.toISOString().slice(0, 10),
        Supplier: b.supplier?.name,
        GSTIN: b.supplier?.gstNumber || "Unregistered",
        ITC_Eligibility: b.itcEligibility,
        Is_RCM: b.isRcm ? "YES" : "NO",
        SubTotal: Number(b.subTotal),
        CGST: Number(b.cgstTotal),
        SGST: Number(b.sgstTotal),
        IGST: Number(b.igstTotal),
        Total: Number(b.totalAmount),
        BalanceDue: Number(b.balanceDue),
        AttachmentStatus: b.receiptUrl ? "available" : "missing",
        ExceptionFlag: !b.receiptUrl ? "MISSING_BILL_SCAN" : "OK",
      }))
    );

    addSheet(
      "Expenses",
      expenses.map((e) => ({
        ERP_ID: e.id,
        VoucherNo: e.voucherNumber,
        Date: e.date.toISOString().slice(0, 10),
        Code: e.expenseCode?.code || "-",
        CostCentre: e.costCentre || "-",
        GL_Head: `${e.account.code} - ${e.account.name}`,
        Purpose: e.purpose,
        Amount: Number(e.amount),
        TDS: Number(e.tdsAmount || 0),
        AttachmentStatus: e.receiptUrl ? "available" : "missing",
        ExceptionFlag: e.isMissingBill ? "MISSING_BILL" : e.isCancelled ? "CANCELLED" : "OK",
      }))
    );

    addSheet(
      "Auditor_CA Fee Ledger",
      expenses
        .filter((e) => e.costCentre === "AUDITOR_COMPLIANCE")
        .map((e) => ({
          ERP_ID: e.id,
          VoucherNo: e.voucherNumber,
          Date: e.date.toISOString().slice(0, 10),
          Code: e.expenseCode?.code || "-",
          Purpose: e.purpose,
          GrossAmount: Number(e.amount),
          TDS_Deducted: Number(e.tdsAmount || 0),
          AdvanceAdjusted: Number(e.advanceAdjusted || 0),
          AttachmentStatus: e.receiptUrl ? "available" : "missing",
        }))
    );

    addSheet(
      "Cash Book",
      cashBook.map((c) => ({
        ERP_ID: c.id,
        VoucherNo: c.voucherNumber,
        Date: c.date.toISOString().slice(0, 10),
        Wallet: c.walletName,
        Type: c.type,
        Amount: Number(c.amount),
        Purpose: c.purpose,
        AttachmentStatus: c.receiptUrl ? "available" : "missing",
      }))
    );

    addSheet(
      "Bank_UPI Book",
      bankTxs.map((t) => ({
        ERP_ID: t.id,
        VoucherNo: t.voucherNumber,
        Date: t.date.toISOString().slice(0, 10),
        Ledger: `${t.bankAccount.accountName} (${t.bankAccount.ledgerType})`,
        Type: t.type,
        Amount: Number(t.amount),
        UTR_Ref: t.referenceNumber || "-",
        Reconciled: t.isReconciled ? "YES" : "NO",
        AttachmentStatus: t.receiptUrl ? "available" : "missing",
      }))
    );

    addSheet(
      "Journals",
      journals.map((j) => ({
        ERP_ID: j.id,
        EntryNo: j.entryNumber,
        Date: j.date.toISOString().slice(0, 10),
        VoucherType: j.voucherType,
        Narration: j.narration,
        TotalDebit: Number(j.totalDebit),
        TotalCredit: Number(j.totalCredit),
      }))
    );

    const glRows: any[] = [];
    for (const j of journals) {
      for (const l of j.lines) {
        glRows.push({
          JournalID: j.id,
          EntryNo: j.entryNumber,
          Date: j.date.toISOString().slice(0, 10),
          AccountCode: l.account.code,
          AccountName: l.account.name,
          Debit: Number(l.debit),
          Credit: Number(l.credit),
          Narration: l.narration || j.narration,
        });
      }
    }
    addSheet("General Ledger", glRows);

    addSheet(
      "Trial Balance",
      accounts.map((a) => ({
        AccountID: a.id,
        Code: a.code,
        Name: a.name,
        Type: a.type,
        OpeningBalance: Number(a.openingBalance),
        CurrentBalance: Number(a.currentBalance),
      }))
    );

    const incomeTotal = accounts.filter((a) => a.type === "INCOME").reduce((s, a) => s.plus(toDecimal(a.currentBalance)), new Decimal(0));
    const expenseTotal = accounts.filter((a) => a.type === "EXPENSE").reduce((s, a) => s.plus(toDecimal(a.currentBalance)), new Decimal(0));
    addSheet("P&L", [
      { Section: "Total Operating Income", Amount: incomeTotal.toFixed(2) },
      { Section: "Total Expenses", Amount: expenseTotal.toFixed(2) },
      { Section: "Net Profit / (Loss)", Amount: incomeTotal.minus(expenseTotal).toFixed(2) },
    ]);

    addSheet(
      "Balance Sheet",
      accounts
        .filter((a) => a.type === "ASSET" || a.type === "LIABILITY" || a.type === "EQUITY")
        .map((a) => ({ Type: a.type, Code: a.code, Name: a.name, Balance: Number(a.currentBalance) }))
    );

    addSheet(
      "GST Working Papers",
      challans.map((c) => ({
        ChallanID: c.id,
        CPIN: c.challanNumber,
        CIN: c.cinNumber || "-",
        Period: `${c.month}/${c.year}`,
        TaxHead: c.taxHead,
        Amount: Number(c.amount),
        PaymentDate: c.paymentDate.toISOString().slice(0, 10),
      }))
    );

    addSheet("Outstanding Schedules", [
      ...invoices.filter((i) => Number(i.balanceDue) > 0).map((i) => ({ Type: "RECEIVABLE", DocNo: i.invoiceNumber, Party: i.customer?.name, BalanceDue: Number(i.balanceDue) })),
      ...bills.filter((b) => Number(b.balanceDue) > 0).map((b) => ({ Type: "PAYABLE", DocNo: b.billNumber, Party: b.supplier?.name, BalanceDue: Number(b.balanceDue) })),
    ]);

    addSheet(
      "Audit Trail",
      auditLogs.map((a) => ({
        AuditID: a.id,
        Timestamp: a.createdAt.toISOString(),
        Action: a.action,
        EntityType: a.entityType,
        EntityID: a.entityId,
        Actor: a.performedBy?.name || a.performedBy?.email,
      }))
    );

    const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
    const format = searchParams.get("format");

    if (format === "zip") {
      const dateStamp = startDate.toISOString().slice(0, 10);
      const entries: ZipEntryInput[] = [
        { name: `SR-Books_Auditor_Pack_${dateStamp}.xlsx`, data: Buffer.from(buf) },
      ];

      for (const inv of invoices) {
        const fileBuf = tryReadLocalAttachment(inv.receiptUrl);
        if (fileBuf) {
          const ext = path.extname(inv.receiptUrl || "") || ".pdf";
          entries.push({ name: `attachments/invoices/${inv.invoiceNumber.replace(/[/\\]/g, "-")}${ext}`, data: fileBuf });
        }
      }
      for (const b of bills) {
        const fileBuf = tryReadLocalAttachment(b.receiptUrl);
        if (fileBuf) {
          const ext = path.extname(b.receiptUrl || "") || ".pdf";
          entries.push({ name: `attachments/bills/${b.billNumber.replace(/[/\\]/g, "-")}${ext}`, data: fileBuf });
        }
      }
      for (const e of expenses) {
        const fileBuf = tryReadLocalAttachment(e.receiptUrl);
        if (fileBuf) {
          const ext = path.extname(e.receiptUrl || "") || ".pdf";
          entries.push({ name: `attachments/expenses/${e.voucherNumber.replace(/[/\\]/g, "-")}${ext}`, data: fileBuf });
        }
      }

      const zipBuf = buildZipBuffer(entries);
      return new NextResponse(new Uint8Array(zipBuf), {
        status: 200,
        headers: {
          "Content-Type": "application/zip",
          "Content-Disposition": `attachment; filename="SR-Books_Auditor_Pack_${dateStamp}.zip"`,
          "Cache-Control": "no-store",
        },
      });
    }

    return new NextResponse(new Uint8Array(buf), {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="SR-Books_Auditor_Pack_${startDate.toISOString().slice(0, 10)}.xlsx"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
