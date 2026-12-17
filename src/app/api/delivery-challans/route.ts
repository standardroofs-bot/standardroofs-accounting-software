import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { toDecimal, Decimal } from "@/lib/decimal";
import { getNextVoucherNumber, postDoubleEntryTransaction } from "@/lib/accounting";
import { calculateGST, COMPANY_GST_STATE_CODE } from "@/lib/gst";
import { requireAuthorizedSession } from "@/lib/rbac";
import { withNoCache } from "@/lib/noCache";
import { checkAccountingPeriodLock } from "@/lib/periodLock";
import { VoucherType } from "@prisma/client";
import { syncInventoryStock } from "@/lib/inventoryStockSync";

export async function GET(request: Request) {
  const auth = await requireAuthorizedSession("projects", "VIEW");
  if (auth.error) return auth.error;
  try {
    const { searchParams } = new URL(request.url);
    const challanType = searchParams.get("challanType");
    const challans = await prisma.deliveryChallan.findMany({
      where: challanType ? { challanType } : {},
      include: { items: true },
      orderBy: { date: "desc" },
      take: 150,
    });
    return withNoCache(NextResponse.json({ success: true, challans }));
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const auth = await requireAuthorizedSession("projects", "CREATE");
  if (auth.error) return auth.error;
  try {
    const body = await request.json();
    const {
      challanType = "OUTWARD",
      date,
      customerId,
      projectId,
      contractorId,
      vehicleNumber,
      driverName,
      deliveryAddress,
      notes,
      items = [],
    } = body;

    if (!items || items.length === 0) {
      return NextResponse.json({ success: false, error: "At least one item is required." }, { status: 400 });
    }

    const txDate = date ? new Date(date) : new Date();
    const lockError = await checkAccountingPeriodLock(txDate);
    if (lockError) return NextResponse.json({ success: false, error: lockError }, { status: 423 });

    const fy = await prisma.financialYear.findFirstOrThrow({ where: { isCurrent: true } });

    const challan = await prisma.$transaction(async (tx) => {
      const seq = await getNextVoucherNumber(fy.id, "DELIVERY_CHALLAN", tx);
      const created = await tx.deliveryChallan.create({
        data: {
          challanNumber: seq.voucherNumber,
          challanType,
          date: txDate,
          customerId: customerId || null,
          projectId: projectId || null,
          contractorId: contractorId || null,
          financialYearId: fy.id,
          vehicleNumber: vehicleNumber || null,
          driverName: driverName || null,
          deliveryAddress: deliveryAddress || null,
          status: "ISSUED",
          notes: notes || null,
          createdById: auth.session.userId,
          items: {
            create: items.map((it: any) => ({
              materialId: it.materialId || null,
              description: String(it.description || "Roofing Material"),
              hsnSacCode: it.hsnSacCode || "7308",
              quantity: toDecimal(it.quantity || 1).toFixed(2),
              unit: it.unit || "Nos",
              rate: toDecimal(it.rate || 0).toFixed(2),
              notes: it.notes || null,
            })),
          },
        },
        include: { items: true },
      });

      await syncInventoryStock(tx, {
        financialYearId: fy.id,
        direction: challanType === "RETURN" ? "IN" : "OUT",
        movementType: challanType === "RETURN" ? "DAMAGE_RETURN" : "SITE_ISSUE",
        referenceNo: created.challanNumber,
        projectId,
        notes: `${challanType} DC ${created.challanNumber}`,
        lines: items.map((it: any) => ({
          materialId: it.materialId || null,
          description: it.description,
          quantity: it.quantity || 0,
          unitCost: it.rate || 0,
        })),
      });

      return created;
    });

    return NextResponse.json({ success: true, challan });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  const auth = await requireAuthorizedSession("projects", "EDIT");
  if (auth.error) return auth.error;
  try {
    const body = await request.json();
    const { id, action, status } = body;
    if (!id) return NextResponse.json({ success: false, error: "Challan ID required." }, { status: 400 });

    const challan = await prisma.deliveryChallan.findUniqueOrThrow({
      where: { id },
      include: { items: true },
    });

    if (action === "CONVERT_TO_INVOICE") {
      if (challan.challanType !== "OUTWARD") {
        return NextResponse.json({ success: false, error: "Only Outward Delivery Challans can be converted to Invoice." }, { status: 400 });
      }
      if (!challan.customerId) {
        return NextResponse.json({ success: false, error: "Customer must be linked on the DC before converting to Invoice." }, { status: 400 });
      }
      if (challan.convertedInvoiceId) {
        return NextResponse.json({ success: false, error: "This Delivery Challan is already converted to an Invoice." }, { status: 400 });
      }

      const [customer, fy, arAccount, incomeAccount, cgstAccount, sgstAccount, igstAccount] = await Promise.all([
        prisma.customer.findUniqueOrThrow({ where: { id: challan.customerId } }),
        prisma.financialYear.findFirstOrThrow({ where: { isCurrent: true } }),
        prisma.account.findUniqueOrThrow({ where: { code: "1030" } }),
        prisma.account.findUniqueOrThrow({ where: { code: "4010" } }),
        prisma.account.findUniqueOrThrow({ where: { code: "2030" } }),
        prisma.account.findUniqueOrThrow({ where: { code: "2031" } }),
        prisma.account.findUniqueOrThrow({ where: { code: "2032" } }),
      ]);

      const stateCode = customer.stateCode || COMPANY_GST_STATE_CODE;
      const isInterState = stateCode !== COMPANY_GST_STATE_CODE;

      let subTotal = new Decimal(0);
      let cgstTotal = new Decimal(0);
      let sgstTotal = new Decimal(0);
      let igstTotal = new Decimal(0);

      const invItems = challan.items.map((it) => {
        const qty = toDecimal(it.quantity);
        const rate = toDecimal(it.rate);
        const taxable = qty.times(rate);
        const gst = calculateGST(taxable, stateCode, toDecimal(18));
        subTotal = subTotal.plus(taxable);
        cgstTotal = cgstTotal.plus(gst.cgstAmount);
        sgstTotal = sgstTotal.plus(gst.sgstAmount);
        igstTotal = igstTotal.plus(gst.igstAmount);
        return {
          description: it.description,
          hsnSacCode: it.hsnSacCode || "7308",
          quantity: qty.toFixed(2),
          unit: it.unit,
          unitPrice: rate.toFixed(2),
          discount: "0.00",
          taxableAmount: taxable.toFixed(2),
          gstRate: "18.00",
          cgstRate: gst.cgstRate.toFixed(2),
          cgstAmount: gst.cgstAmount.toFixed(2),
          sgstRate: gst.sgstRate.toFixed(2),
          sgstAmount: gst.sgstAmount.toFixed(2),
          igstRate: gst.igstRate.toFixed(2),
          igstAmount: gst.igstAmount.toFixed(2),
          totalAmount: gst.totalAmount.toFixed(2),
        };
      });

      const grandTotal = subTotal.plus(cgstTotal).plus(sgstTotal).plus(igstTotal);

      const invoice = await prisma.$transaction(async (tx) => {
        const seq = await getNextVoucherNumber(fy.id, "INVOICE", tx);
        const je = await postDoubleEntryTransaction(
          {
            voucherType: VoucherType.INVOICE,
            financialYearId: fy.id,
            entryNumber: seq.voucherNumber,
            date: new Date(),
            narration: `Invoice ${seq.voucherNumber} converted from DC ${challan.challanNumber}`,
            createdById: auth.session.userId,
            lines: [
              { accountId: arAccount.id, debit: grandTotal, credit: 0, customerId: customer.id, projectId: challan.projectId || undefined },
              { accountId: incomeAccount.id, debit: 0, credit: subTotal, customerId: customer.id, projectId: challan.projectId || undefined },
              ...(isInterState
                ? [{ accountId: igstAccount.id, debit: 0, credit: igstTotal, customerId: customer.id }]
                : [
                    { accountId: cgstAccount.id, debit: 0, credit: cgstTotal, customerId: customer.id },
                    { accountId: sgstAccount.id, debit: 0, credit: sgstTotal, customerId: customer.id },
                  ]),
            ],
          },
          tx
        );

        const inv = await tx.invoice.create({
          data: {
            invoiceNumber: seq.voucherNumber,
            sequenceNumber: seq.sequenceNumber,
            invoiceType: "TAX_INVOICE",
            date: new Date(),
            customerId: customer.id,
            projectId: challan.projectId || null,
            financialYearId: fy.id,
            placeOfSupply: customer.state || "Tamil Nadu",
            placeOfSupplyStateCode: stateCode,
            isInterState,
            subTotal: subTotal.toFixed(2),
            cgstTotal: cgstTotal.toFixed(2),
            sgstTotal: sgstTotal.toFixed(2),
            igstTotal: igstTotal.toFixed(2),
            totalAmount: grandTotal.toFixed(2),
            balanceDue: grandTotal.toFixed(2),
            status: "UNPAID",
            orderNumber: challan.challanNumber,
            journalEntryId: je.id,
            items: { create: invItems },
          },
        });

        await tx.deliveryChallan.update({
          where: { id: challan.id },
          data: { status: "CONVERTED_TO_INVOICE", convertedInvoiceId: inv.id },
        });

        return inv;
      });

      return NextResponse.json({ success: true, invoice });
    }

    const updated = await prisma.deliveryChallan.update({
      where: { id },
      data: { status: status || "DELIVERED" },
    });
    return NextResponse.json({ success: true, challan: updated });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
