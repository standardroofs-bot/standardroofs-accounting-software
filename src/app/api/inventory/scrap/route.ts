import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { toDecimal, Decimal } from "@/lib/decimal";
import { getNextVoucherNumber } from "@/lib/accounting";
import { requireAuthorizedSession } from "@/lib/rbac";
import { withNoCache } from "@/lib/noCache";

export async function GET() {
  const auth = await requireAuthorizedSession("inventory", "VIEW");
  if (auth.error) return auth.error;
  try {
    const movements = await prisma.materialStockMovement.findMany({
      where: { movementType: "SCRAP_WASTAGE" },
      include: {
        material: { select: { id: true, itemCode: true, name: true, unit: true } },
        project: { select: { id: true, code: true, name: true } },
      },
      orderBy: { date: "desc" },
      take: 150,
    });
    return withNoCache(NextResponse.json({ success: true, movements }));
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const auth = await requireAuthorizedSession("inventory", "CREATE");
  if (auth.error) return auth.error;
  try {
    const body = await request.json();
    const { materialId, projectId, quantity, notes, referenceNo } = body;
    if (!materialId || !quantity) {
      return NextResponse.json({ success: false, error: "Material and scrap quantity are required." }, { status: 400 });
    }

    const qty = toDecimal(quantity);
    if (qty.lessThanOrEqualTo(0)) {
      return NextResponse.json({ success: false, error: "Scrap quantity must be > 0." }, { status: 400 });
    }

    const fy = await prisma.financialYear.findFirstOrThrow({ where: { isCurrent: true } });

    const result = await prisma.$transaction(async (tx) => {
      const mat = await tx.materialItem.findUniqueOrThrow({ where: { id: materialId } });
      const nextStock = Decimal.max(0, toDecimal(mat.currentStock).minus(qty));
      const unitCost = toDecimal(mat.unitCost);
      const totalValue = qty.times(unitCost);

      await tx.materialItem.update({
        where: { id: mat.id },
        data: { currentStock: nextStock.toFixed(2) },
      });

      const seq = await getNextVoucherNumber(fy.id, "STOCK_MOVEMENT", tx);
      const movement = await tx.materialStockMovement.create({
        data: {
          movementNumber: seq.voucherNumber,
          materialId: mat.id,
          movementType: "SCRAP_WASTAGE",
          quantity: qty.toFixed(2),
          unitCost: unitCost.toFixed(2),
          totalValue: totalValue.toFixed(2),
          projectId: projectId || null,
          referenceNo: referenceNo || "SCRAP-LOG",
          notes: notes || "Steel fabrication scrap / off-cut wastage",
        },
        include: {
          material: { select: { itemCode: true, name: true, unit: true } },
          project: { select: { code: true, name: true } },
        },
      });

      await tx.auditLog.create({
        data: {
          action: "SCRAP_WASTAGE",
          entityType: "MaterialItem",
          entityId: mat.id,
          oldValues: JSON.stringify({ currentStock: mat.currentStock.toString() }),
          newValues: JSON.stringify({ currentStock: nextStock.toFixed(2), scrapQty: qty.toFixed(2), projectId }),
          performedById: auth.session.userId,
        },
      });

      return movement;
    });

    return NextResponse.json({ success: true, movement: result });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
