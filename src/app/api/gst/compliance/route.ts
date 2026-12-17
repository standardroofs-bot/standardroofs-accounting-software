import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { toDecimal, Decimal } from "@/lib/decimal";
import { requireAuthorizedSession } from "@/lib/rbac";
import { withNoCache } from "@/lib/noCache";
import { validateGSTIN } from "@/lib/gst";

export async function GET(request: Request) {
  const auth = await requireAuthorizedSession("reports", "VIEW");
  if (auth.error) return auth.error;
  try {
    const { searchParams } = new URL(request.url);
    const now = new Date();
    const year = Number(searchParams.get("year")) || now.getFullYear();
    const month = Number(searchParams.get("month")) || now.getMonth() + 1;

    const startDate = new Date(year, month - 1, 1);
    const endDate = new Date(year, month, 0, 23, 59, 59, 999);

    const [
      fy,
      invoices,
      creditDebitNotes,
      customerAdvances,
      purchaseBills,
      rcmExpenses,
      gstr2bRows,
      challans,
      returnPeriods,
    ] = await Promise.all([
      prisma.financialYear.findFirst({ where: { isCurrent: true } }),
      prisma.invoice.findMany({
        where: { isArchived: false, status: { not: "CANCELLED" }, date: { gte: startDate, lte: endDate } },
        include: { customer: true, items: true },
        orderBy: { date: "asc" },
      }),
      prisma.creditDebitNote.findMany({
        where: { date: { gte: startDate, lte: endDate } },
        include: { customer: true, supplier: true },
      }),
      prisma.customerAdvance.findMany({
        where: { date: { gte: startDate, lte: endDate } },
        include: { customer: true },
      }),
      prisma.purchaseBill.findMany({
        where: { date: { gte: startDate, lte: endDate } },
        include: { supplier: true, items: true },
        orderBy: { date: "asc" },
      }),
      prisma.expenseClaim.findMany({
        where: { isCancelled: false, isRcm: true, date: { gte: startDate, lte: endDate } },
        include: { account: true, supplier: true },
      }),
      prisma.gstr2bImportRow.findMany({
        where: { year, month },
        orderBy: { invoiceDate: "asc" },
      }),
      prisma.gstChallanPayment.findMany({
        where: { year, month },
        orderBy: { paymentDate: "desc" },
      }),
      prisma.gstReturnPeriod.findMany({
        where: { year, month },
        include: { amendments: { orderBy: { createdAt: "desc" } } },
      }),
    ]);

    // 1. GSTR-1 Preparation
    const b2b = invoices.filter((i) => Boolean(i.customer?.gstNumber));
    const b2c = invoices.filter((i) => !i.customer?.gstNumber);
    const hsnMap = new Map<string, any>();
    for (const inv of invoices) {
      for (const it of inv.items) {
        const key = `${it.hsnSacCode}|${it.unit}|${it.gstRate}`;
        const cur = hsnMap.get(key) || {
          hsnSacCode: it.hsnSacCode,
          unit: it.unit,
          gstRate: Number(it.gstRate),
          qty: 0,
          taxable: 0,
          cgst: 0,
          sgst: 0,
          igst: 0,
          total: 0,
        };
        cur.qty += Number(it.quantity);
        cur.taxable += Number(it.taxableAmount);
        cur.cgst += Number(it.cgstAmount);
        cur.sgst += Number(it.sgstAmount);
        cur.igst += Number(it.igstAmount);
        cur.total += Number(it.totalAmount);
        hsnMap.set(key, cur);
      }
    }

    // 2. GSTR-3B Summary
    const outwardTaxable = invoices
      .filter((i) => i.invoiceType !== "BILL_OF_SUPPLY")
      .reduce((s, i) => s.plus(toDecimal(i.subTotal)), new Decimal(0));
    const outwardNonGst = invoices
      .filter((i) => i.invoiceType === "BILL_OF_SUPPLY")
      .reduce((s, i) => s.plus(toDecimal(i.subTotal)), new Decimal(0));

    const outCgst = invoices.reduce((s, i) => s.plus(toDecimal(i.cgstTotal)), new Decimal(0));
    const outSgst = invoices.reduce((s, i) => s.plus(toDecimal(i.sgstTotal)), new Decimal(0));
    const outIgst = invoices.reduce((s, i) => s.plus(toDecimal(i.igstTotal)), new Decimal(0));
    const totalOutputTax = outCgst.plus(outSgst).plus(outIgst);

    const eligibleItcBills = purchaseBills.filter((b) => b.itcEligibility !== "INELIGIBLE");
    const ineligibleItcBills = purchaseBills.filter((b) => b.itcEligibility === "INELIGIBLE");

    const itcCgst = eligibleItcBills.reduce((s, b) => s.plus(toDecimal(b.cgstTotal)), new Decimal(0));
    const itcSgst = eligibleItcBills.reduce((s, b) => s.plus(toDecimal(b.sgstTotal)), new Decimal(0));
    const itcIgst = eligibleItcBills.reduce((s, b) => s.plus(toDecimal(b.igstTotal)), new Decimal(0));
    const totalEligibleItc = itcCgst.plus(itcSgst).plus(itcIgst);

    const totalIneligibleItc = ineligibleItcBills.reduce(
      (s, b) => s.plus(toDecimal(b.cgstTotal)).plus(b.sgstTotal).plus(b.igstTotal),
      new Decimal(0)
    );

    // 3. RCM Register
    const rcmEntries = [
      ...purchaseBills
        .filter((b) => b.isRcm)
        .map((b) => ({
          source: "PurchaseBill",
          voucherNumber: b.billNumber,
          date: b.date,
          party: b.supplier?.name,
          taxable: b.subTotal.toString(),
          taxAmount: toDecimal(b.cgstTotal).plus(b.sgstTotal).plus(b.igstTotal).toFixed(2),
        })),
      ...rcmExpenses.map((e) => ({
        source: "ExpenseClaim",
        voucherNumber: e.voucherNumber,
        date: e.date,
        party: e.supplier?.name || e.account?.name,
        taxable: e.amount.toString(),
        taxAmount: toDecimal(e.amount).times(0.18).toFixed(2),
      })),
    ];
    const rcmLiability = rcmEntries.reduce((s, r) => s.plus(toDecimal(r.taxAmount)), new Decimal(0));
    const netTaxPayable = Decimal.max(0, totalOutputTax.plus(rcmLiability).minus(totalEligibleItc));
    const totalChallanPaid = challans.reduce((s, c) => s.plus(toDecimal(c.amount)), new Decimal(0));

    // 4. GST Exception Report
    const exceptions: Array<{ docType: string; docNo: string; party: string; issue: string }> = [];
    for (const inv of invoices) {
      if (inv.customer?.gstNumber && !validateGSTIN(inv.customer.gstNumber)) {
        exceptions.push({ docType: "Invoice", docNo: inv.invoiceNumber, party: inv.customer.name, issue: `Invalid Customer GSTIN: ${inv.customer.gstNumber}` });
      }
      if (!inv.placeOfSupply || !inv.placeOfSupplyStateCode) {
        exceptions.push({ docType: "Invoice", docNo: inv.invoiceNumber, party: inv.customer?.name || "-", issue: "Missing Place of Supply" });
      }
      for (const it of inv.items) {
        if (!it.hsnSacCode || it.hsnSacCode.trim().length < 4) {
          exceptions.push({ docType: "InvoiceItem", docNo: inv.invoiceNumber, party: inv.customer?.name || "-", issue: `Missing/Invalid HSN/SAC on '${it.description}'` });
        }
      }
    }
    const seenBillKeys = new Map<string, string>();
    for (const pb of purchaseBills) {
      if (pb.supplier?.gstNumber && !validateGSTIN(pb.supplier.gstNumber)) {
        exceptions.push({ docType: "PurchaseBill", docNo: pb.billNumber, party: pb.supplier.name, issue: `Invalid Supplier GSTIN: ${pb.supplier.gstNumber}` });
      }
      if (pb.vendorInvoiceNumber) {
        const k = `${pb.supplierId}|${pb.vendorInvoiceNumber.trim().toLowerCase()}`;
        if (seenBillKeys.has(k)) {
          exceptions.push({ docType: "PurchaseBill", docNo: pb.billNumber, party: pb.supplier?.name || "-", issue: `Duplicate Vendor Invoice (${pb.vendorInvoiceNumber}) with ${seenBillKeys.get(k)}` });
        } else {
          seenBillKeys.set(k, pb.billNumber);
        }
      }
    }

    return withNoCache(
      NextResponse.json({
        success: true,
        period: { year, month, financialYearId: fy?.id || null },
        gstr1: {
          b2bCount: b2b.length,
          b2bTaxable: b2b.reduce((s, i) => s.plus(toDecimal(i.subTotal)), new Decimal(0)).toFixed(2),
          b2cCount: b2c.length,
          b2cTaxable: b2c.reduce((s, i) => s.plus(toDecimal(i.subTotal)), new Decimal(0)).toFixed(2),
          creditDebitNotesCount: creditDebitNotes.length,
          advancesCount: customerAdvances.length,
          hsnSummary: Array.from(hsnMap.values()),
        },
        gstr3b: {
          outwardTaxable: outwardTaxable.toFixed(2),
          outwardNonGst: outwardNonGst.toFixed(2),
          outCgst: outCgst.toFixed(2),
          outSgst: outSgst.toFixed(2),
          outIgst: outIgst.toFixed(2),
          totalOutputTax: totalOutputTax.toFixed(2),
          itcCgst: itcCgst.toFixed(2),
          itcSgst: itcSgst.toFixed(2),
          itcIgst: itcIgst.toFixed(2),
          totalEligibleItc: totalEligibleItc.toFixed(2),
          totalIneligibleItc: totalIneligibleItc.toFixed(2),
          rcmLiability: rcmLiability.toFixed(2),
          netTaxPayable: netTaxPayable.toFixed(2),
          totalChallanPaid: totalChallanPaid.toFixed(2),
        },
        gstr2bRows,
        rcmEntries,
        challans,
        exceptions,
        returnPeriods,
      })
    );
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const auth = await requireAuthorizedSession("reports", "CREATE");
  if (auth.error) return auth.error;
  try {
    const body = await request.json();
    const { action } = body;
    const fy = await prisma.financialYear.findFirstOrThrow({ where: { isCurrent: true } });

    if (action === "IMPORT_GSTR2B") {
      const { year, month, rows = [] } = body;
      if (!year || !month || !Array.isArray(rows) || rows.length === 0) {
        return NextResponse.json({ success: false, error: "year, month, and GSTR-2B rows are required." }, { status: 400 });
      }

      const startDate = new Date(Number(year), Number(month) - 1, 1);
      const endDate = new Date(Number(year), Number(month), 0, 23, 59, 59, 999);
      const erpBills = await prisma.purchaseBill.findMany({
        where: { date: { gte: startDate, lte: endDate } },
        include: { supplier: true },
      });

      const created: any[] = [];
      for (const r of rows) {
        const gstin = String(r.supplierGstin || "").trim().toUpperCase();
        const invNo = String(r.invoiceNumber || "").trim();
        if (!gstin || !invNo) continue;

        const match = erpBills.find(
          (b) =>
            (b.supplier?.gstNumber || "").toUpperCase() === gstin &&
            (b.vendorInvoiceNumber || "").trim().toLowerCase() === invNo.toLowerCase()
        );

        let matchStatus = "MISSING_IN_ERP";
        let mismatchReason: string | null = null;
        if (r.itcAvailable === "NO") {
          matchStatus = "INELIGIBLE";
        } else if (match) {
          const erpTax = toDecimal(match.cgstTotal).plus(match.sgstTotal).plus(match.igstTotal);
          const g2bTax = toDecimal(r.cgstAmount || 0).plus(r.sgstAmount || 0).plus(r.igstAmount || 0);
          if (erpTax.minus(g2bTax).abs().greaterThan(1)) {
            matchStatus = "MISMATCH";
            mismatchReason = `Tax diff: ERP ₹${erpTax.toFixed(2)} vs 2B ₹${g2bTax.toFixed(2)}`;
          } else {
            matchStatus = "MATCHED";
          }
        }

        const saved = await prisma.gstr2bImportRow.create({
          data: {
            year: Number(year),
            month: Number(month),
            supplierGstin: gstin,
            supplierName: r.supplierName || null,
            invoiceNumber: invNo,
            invoiceDate: r.invoiceDate ? new Date(r.invoiceDate) : new Date(),
            taxableAmount: toDecimal(r.taxableAmount || 0).toFixed(2),
            cgstAmount: toDecimal(r.cgstAmount || 0).toFixed(2),
            sgstAmount: toDecimal(r.sgstAmount || 0).toFixed(2),
            igstAmount: toDecimal(r.igstAmount || 0).toFixed(2),
            itcAvailable: r.itcAvailable === "NO" ? "NO" : "YES",
            matchStatus,
            purchaseBillId: match?.id || null,
            mismatchReason,
          },
        });
        created.push(saved);
      }
      return NextResponse.json({ success: true, count: created.length, rows: created });
    }

    if (action === "RECORD_CHALLAN") {
      const { year, month, challanNumber, cinNumber, paymentDate, taxHead, amount, paymentMode = "NET_BANKING", notes } = body;
      if (!challanNumber || !taxHead || !amount) {
        return NextResponse.json({ success: false, error: "Challan number, tax head, and amount are required." }, { status: 400 });
      }
      const challan = await prisma.gstChallanPayment.create({
        data: {
          financialYearId: fy.id,
          year: Number(year) || new Date().getFullYear(),
          month: Number(month) || new Date().getMonth() + 1,
          challanNumber: String(challanNumber).trim(),
          cinNumber: cinNumber ? String(cinNumber).trim() : null,
          paymentDate: paymentDate ? new Date(paymentDate) : new Date(),
          taxHead,
          amount: toDecimal(amount).toFixed(2),
          paymentMode,
          notes: notes || null,
          createdById: auth.session.userId,
        },
      });
      return NextResponse.json({ success: true, challan });
    }

    if (action === "UPDATE_RETURN_STATUS") {
      const {
        returnType,
        year,
        month,
        status,
        arnNumber,
        filingDate,
        attachmentUrl,
        preparedTaxable = 0,
        preparedOutputTax = 0,
        preparedItc = 0,
        filedTaxable,
        filedOutputTax,
        filedItc,
        amendmentReason,
      } = body;

      const yr = Number(year);
      const mo = Number(month);
      const existing = await prisma.gstReturnPeriod.findUnique({
        where: {
          companyId_financialYearId_returnType_year_month: {
            companyId: "standard-roofs",
            financialYearId: fy.id,
            returnType,
            year: yr,
            month: mo,
          },
        },
      });

      const period = await prisma.gstReturnPeriod.upsert({
        where: {
          companyId_financialYearId_returnType_year_month: {
            companyId: "standard-roofs",
            financialYearId: fy.id,
            returnType,
            year: yr,
            month: mo,
          },
        },
        update: {
          status,
          ...(arnNumber !== undefined && { arnNumber }),
          ...(filingDate && { filingDate: new Date(filingDate) }),
          ...(attachmentUrl !== undefined && { attachmentUrl }),
          ...(status === "REVIEWED" ? { reviewerId: auth.session.userId, reviewedAt: new Date() } : {}),
          ...(filedTaxable !== undefined && { filedTaxable: toDecimal(filedTaxable).toFixed(2) }),
          ...(filedOutputTax !== undefined && { filedOutputTax: toDecimal(filedOutputTax).toFixed(2) }),
          ...(filedItc !== undefined && { filedItc: toDecimal(filedItc).toFixed(2) }),
        },
        create: {
          financialYearId: fy.id,
          returnType,
          year: yr,
          month: mo,
          status: status || "PREPARED",
          arnNumber: arnNumber || null,
          filingDate: filingDate ? new Date(filingDate) : null,
          attachmentUrl: attachmentUrl || null,
          preparedTaxable: toDecimal(preparedTaxable).toFixed(2),
          preparedOutputTax: toDecimal(preparedOutputTax).toFixed(2),
          preparedItc: toDecimal(preparedItc).toFixed(2),
          filedTaxable: filedTaxable !== undefined ? toDecimal(filedTaxable).toFixed(2) : null,
          filedOutputTax: filedOutputTax !== undefined ? toDecimal(filedOutputTax).toFixed(2) : null,
          filedItc: filedItc !== undefined ? toDecimal(filedItc).toFixed(2) : null,
          createdById: auth.session.userId,
        },
      });

      // Log amendment if filed figures differ from ERP-prepared figures
      if (filedOutputTax !== undefined && existing) {
        const prep = toDecimal(existing.preparedOutputTax);
        const fld = toDecimal(filedOutputTax);
        if (!prep.equals(fld)) {
          await prisma.gstReturnAmendment.create({
            data: {
              returnPeriodId: period.id,
              fieldChanged: "outputTax",
              preparedValue: prep.toFixed(2),
              filedValue: fld.toFixed(2),
              deltaValue: fld.minus(prep).toFixed(2),
              reason: amendmentReason || "Post-filing return adjustment",
              createdById: auth.session.userId,
            },
          });
        }
      }

      return NextResponse.json({ success: true, returnPeriod: period });
    }

    return NextResponse.json({ success: false, error: "Invalid action." }, { status: 400 });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
