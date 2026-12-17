import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { toDecimal } from "@/lib/decimal";
import { requireAuthorizedSession } from "@/lib/rbac";
import { withNoCache } from "@/lib/noCache";

export async function GET(request: Request) {
  const auth = await requireAuthorizedSession("reports", "VIEW");
  if (auth.error) return auth.error;
  try {
    const { searchParams } = new URL(request.url);
    const register = searchParams.get("register") || "sales";

    const [invoices, invoiceItems, payments, notes, bills, purchaseItems, billPayments, expenses] = await Promise.all([
      prisma.invoice.findMany({
        include: {
          customer: { select: { id: true, name: true, gstNumber: true } },
          project: { select: { id: true, code: true, name: true } },
        },
        orderBy: { date: "desc" },
        take: 300,
      }),
      prisma.invoiceItem.findMany({
        include: { invoice: { select: { status: true, isArchived: true } } },
      }),
      prisma.invoicePayment.findMany({
        include: {
          invoice: {
            select: { invoiceNumber: true, customer: { select: { name: true } } },
          },
        },
        orderBy: { paymentDate: "desc" },
        take: 300,
      }),
      prisma.creditDebitNote.findMany({
        include: {
          customer: { select: { name: true } },
          supplier: { select: { name: true } },
        },
        orderBy: { date: "desc" },
      }),
      prisma.purchaseBill.findMany({
        include: {
          supplier: { select: { id: true, name: true, gstNumber: true } },
          project: { select: { id: true, code: true, name: true } },
        },
        orderBy: { date: "desc" },
        take: 300,
      }),
      prisma.purchaseItem.findMany(),
      prisma.billPayment.findMany({
        include: {
          purchaseBill: { select: { billNumber: true } },
          supplier: { select: { name: true } },
        },
        orderBy: { paymentDate: "desc" },
        take: 300,
      }),
      prisma.expenseClaim.findMany({
        where: { isCancelled: false },
        include: {
          account: { select: { code: true, name: true } },
          expenseCode: { select: { code: true, name: true } },
          project: { select: { code: true, name: true } },
        },
        orderBy: { date: "desc" },
        take: 300,
      }),
    ]);

    const activeInvoices = invoices.filter((i) => !i.isArchived && i.status !== "CANCELLED");

    let rows: any[] = [];
    if (register === "sales") {
      rows = activeInvoices.map((i) => ({
        number: i.invoiceNumber,
        type: i.invoiceType,
        date: i.date,
        customer: i.customer?.name,
        project: i.project?.name || "-",
        subTotal: i.subTotal,
        tax: toDecimal(i.cgstTotal).plus(i.sgstTotal).plus(i.igstTotal).toFixed(2),
        totalAmount: i.totalAmount,
        balanceDue: i.balanceDue,
        status: i.status,
      }));
    } else if (register === "sales_customer") {
      const map = new Map<string, any>();
      for (const i of activeInvoices) {
        const key = i.customer?.name || "Unknown";
        const cur = map.get(key) || { customer: key, count: 0, subTotal: 0, totalAmount: 0, paid: 0, due: 0 };
        cur.count += 1;
        cur.subTotal += Number(i.subTotal);
        cur.totalAmount += Number(i.totalAmount);
        cur.paid += Number(i.amountPaid);
        cur.due += Number(i.balanceDue);
        map.set(key, cur);
      }
      rows = Array.from(map.values());
    } else if (register === "sales_project") {
      const map = new Map<string, any>();
      for (const i of activeInvoices) {
        const key = i.project ? `${i.project.code} - ${i.project.name}` : "General / Unassigned";
        const cur = map.get(key) || { project: key, count: 0, totalAmount: 0, paid: 0, due: 0 };
        cur.count += 1;
        cur.totalAmount += Number(i.totalAmount);
        cur.paid += Number(i.amountPaid);
        cur.due += Number(i.balanceDue);
        map.set(key, cur);
      }
      rows = Array.from(map.values());
    } else if (register === "hsn_summary") {
      const map = new Map<string, any>();
      for (const it of invoiceItems) {
        if (it.invoice?.isArchived || it.invoice?.status === "CANCELLED") continue;
        const key = `${it.hsnSacCode}|${it.unit}`;
        const cur = map.get(key) || { hsnSacCode: it.hsnSacCode, unit: it.unit, qty: 0, taxable: 0, cgst: 0, sgst: 0, igst: 0, total: 0 };
        cur.qty += Number(it.quantity);
        cur.taxable += Number(it.taxableAmount);
        cur.cgst += Number(it.cgstAmount);
        cur.sgst += Number(it.sgstAmount);
        cur.igst += Number(it.igstAmount);
        cur.total += Number(it.totalAmount);
        map.set(key, cur);
      }
      rows = Array.from(map.values());
    } else if (register === "output_gst") {
      rows = activeInvoices.map((i) => ({
        invoiceNumber: i.invoiceNumber,
        date: i.date,
        customer: i.customer?.name,
        gstin: i.customer?.gstNumber || "Unregistered",
        placeOfSupply: i.placeOfSupply,
        taxable: i.subTotal,
        cgst: i.cgstTotal,
        sgst: i.sgstTotal,
        igst: i.igstTotal,
        total: i.totalAmount,
      }));
    } else if (register === "sales_receipts") {
      rows = payments.map((p) => ({
        invoiceNumber: p.invoice?.invoiceNumber,
        customer: p.invoice?.customer?.name,
        date: p.paymentDate,
        mode: p.paymentMode,
        chequeStatus: p.chequeStatus || "-",
        amount: p.amount,
        tds: p.tdsAmount,
        reference: p.referenceNumber || p.chequeNumber || "-",
      }));
    } else if (register === "credit_debit_notes") {
      rows = notes.map((n) => ({
        noteNumber: n.noteNumber,
        type: n.type,
        date: n.date,
        party: n.customer?.name || n.supplier?.name || "-",
        reason: n.reason,
        totalAmount: n.totalAmount,
        status: n.status,
      }));
    } else if (register === "cancelled_invoices") {
      rows = invoices
        .filter((i) => i.status === "CANCELLED")
        .map((i) => ({
          invoiceNumber: i.invoiceNumber,
          date: i.date,
          customer: i.customer?.name,
          totalAmount: i.totalAmount,
          cancelledAt: i.cancelledAt,
          reason: i.cancellationReason || "-",
        }));
    } else if (register === "purchase") {
      rows = bills.map((b) => ({
        billNumber: b.billNumber,
        vendorInvoiceNo: b.vendorInvoiceNumber || "-",
        date: b.date,
        supplier: b.supplier?.name,
        project: b.project?.name || "-",
        itc: b.itcEligibility,
        totalAmount: b.totalAmount,
        balanceDue: b.balanceDue,
        status: b.status,
      }));
    } else if (register === "purchase_supplier") {
      const map = new Map<string, any>();
      for (const b of bills) {
        const key = b.supplier?.name || "Unknown";
        const cur = map.get(key) || { supplier: key, count: 0, totalAmount: 0, paid: 0, due: 0 };
        cur.count += 1;
        cur.totalAmount += Number(b.totalAmount);
        cur.paid += Number(b.amountPaid);
        cur.due += Number(b.balanceDue);
        map.set(key, cur);
      }
      rows = Array.from(map.values());
    } else if (register === "purchase_item") {
      const map = new Map<string, any>();
      for (const it of purchaseItems) {
        const key = `${it.description}|${it.unit}`;
        const cur = map.get(key) || { item: it.description, unit: it.unit, hsn: it.hsnSacCode, qty: 0, taxable: 0, total: 0 };
        cur.qty += Number(it.quantity);
        cur.taxable += Number(it.taxableAmount);
        cur.total += Number(it.totalAmount);
        map.set(key, cur);
      }
      rows = Array.from(map.values());
    } else if (register === "expense_purchase") {
      rows = expenses.map((e) => ({
        voucherNumber: e.voucherNumber,
        date: e.date,
        code: e.expenseCode?.code || "-",
        costCentre: e.costCentre || "-",
        account: e.account?.name,
        purpose: e.purpose,
        amount: e.amount,
        missingBill: e.isMissingBill ? "YES" : "NO",
      }));
    } else if (register === "input_gst") {
      rows = bills.map((b) => ({
        billNumber: b.billNumber,
        vendorInvoiceNo: b.vendorInvoiceNumber || "-",
        supplier: b.supplier?.name,
        gstin: b.supplier?.gstNumber || "Unregistered",
        itcEligibility: b.itcEligibility,
        taxable: b.subTotal,
        cgst: b.cgstTotal,
        sgst: b.sgstTotal,
        igst: b.igstTotal,
        total: b.totalAmount,
      }));
    } else if (register === "payment_register") {
      rows = billPayments.map((p) => ({
        paymentNumber: p.paymentNumber,
        date: p.paymentDate,
        supplier: p.supplier?.name,
        billNumber: p.purchaseBill?.billNumber || "-",
        mode: p.paymentMode,
        amount: p.amount,
        reference: p.referenceNumber || "-",
      }));
    } else if (register === "unpaid_ageing") {
      const now = Date.now();
      rows = bills
        .filter((b) => Number(b.balanceDue) > 0)
        .map((b) => {
          const ref = b.dueDate ? new Date(b.dueDate).getTime() : new Date(b.date).getTime();
          const ageDays = Math.max(0, Math.floor((now - ref) / 86400000));
          return {
            billNumber: b.billNumber,
            supplier: b.supplier?.name,
            dueDate: b.dueDate || b.date,
            ageDays,
            bucket: ageDays <= 15 ? "0-15d" : ageDays <= 30 ? "16-30d" : ageDays <= 60 ? "31-60d" : "60+d",
            balanceDue: b.balanceDue,
          };
        });
    } else if (register === "bill_checks") {
      const missingExpenseBills = expenses
        .filter((e) => e.isMissingBill)
        .map((e) => ({
          issueType: "MISSING_BILL",
          voucher: e.voucherNumber,
          party: e.account?.name,
          amount: e.amount,
          date: e.date,
        }));
      const seen = new Map<string, string>();
      const dupBills: any[] = [];
      for (const b of bills) {
        if (!b.vendorInvoiceNumber) continue;
        const k = `${b.supplier?.gstNumber || b.supplierId}|${b.vendorInvoiceNumber.trim().toLowerCase()}|${b.financialYearId}`;
        if (seen.has(k)) {
          dupBills.push({
            issueType: "DUPLICATE_BILL",
            voucher: `${b.billNumber} (dup of ${seen.get(k)})`,
            party: b.supplier?.name,
            amount: b.totalAmount,
            date: b.date,
          });
        } else {
          seen.set(k, b.billNumber);
        }
      }
      rows = [...missingExpenseBills, ...dupBills];
    }

    return withNoCache(NextResponse.json({ success: true, register, rows }));
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
