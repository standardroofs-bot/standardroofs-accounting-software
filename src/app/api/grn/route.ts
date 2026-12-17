import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { toDecimal } from "@/lib/decimal";
import { getNextVoucherNumber } from "@/lib/accounting";
import { requireAuthorizedSession } from "@/lib/rbac";
import { withNoCache } from "@/lib/noCache";
import { checkAccountingPeriodLock } from "@/lib/periodLock";

export async function GET() {
  const auth = await requireAuthorizedSession("suppliers", "VIEW");
  if (auth.error) return auth.error;
  try {
    const grns = await prisma.goodsReceiptNote.findMany({
      include: {
        purchaseOrder: { select: { id: true, poNumber: true } },
        items: true,
        purchaseBills: { select: { id: true, billNumber: true } },
      },
      orderBy: { date: "desc" },
      take: 150,
    });
    return withNoCache(NextResponse.json({ success: true, grns }));
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const auth = await requireAuthorizedSession("suppliers", "CREATE");
  if (auth.error) return auth.error;
  try {
    const body = await request.json();
    const {
      supplierId,
      purchaseOrderId,
      projectId,
      date,
      vehicleNumber,
      supplierDcNo,
      notes,
      items = [],
    } = body;

    if (!supplierId || !items || items.length === 0) {
      return NextResponse.json({ success: false, error: "Supplier and received items are required." }, { status: 400 });
    }

    const txDate = date ? new Date(date) : new Date();
    const lockError = await checkAccountingPeriodLock(txDate);
    if (lockError) return NextResponse.json({ success: false, error: lockError }, { status: 423 });

    const fy = await prisma.financialYear.findFirstOrThrow({ where: { isCurrent: true } });

    const hasDamagedOrShort = items.some(
      (it: any) => Number(it.damagedQty || 0) > 0 || Number(it.shortQty || 0) > 0
    );

    const grn = await prisma.$transaction(async (tx) => {
      const seq = await getNextVoucherNumber(fy.id, "GRN", tx);
      return tx.goodsReceiptNote.create({
        data: {
          grnNumber: seq.voucherNumber,
          date: txDate,
          supplierId,
          purchaseOrderId: purchaseOrderId || null,
          projectId: projectId || null,
          financialYearId: fy.id,
          vehicleNumber: vehicleNumber || null,
          supplierDcNo: supplierDcNo || null,
          status: hasDamagedOrShort ? "PARTIAL" : "RECEIVED",
          notes: notes || null,
          receivedById: auth.session.userId,
          items: {
            create: items.map((it: any) => ({
              description: String(it.description || "Material"),
              hsnSacCode: it.hsnSacCode || null,
              unit: it.unit || "Nos",
              orderedQty: toDecimal(it.orderedQty || 0).toFixed(2),
              receivedQty: toDecimal(it.receivedQty || 0).toFixed(2),
              damagedQty: toDecimal(it.damagedQty || 0).toFixed(2),
              shortQty: toDecimal(it.shortQty || 0).toFixed(2),
              remarks: it.remarks || null,
            })),
          },
        },
        include: { items: true },
      });
    });

    return NextResponse.json({ success: true, grn });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
