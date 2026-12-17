import { Prisma } from "@prisma/client";
import { toDecimal, Decimal } from "./decimal";
import { getNextVoucherNumber } from "./accounting";

export interface StockSyncLine {
  materialId?: string | null;
  description?: string | null;
  quantity: number | string | Decimal;
  unitCost?: number | string | Decimal;
}

/**
 * Automatically creates MaterialStockMovement entries and updates MaterialItem.currentStock
 * for Inward GRN (+), Outward DC (-), Return DC (+), Tax Invoice (-), or Credit Note (+).
 */
export async function syncInventoryStock(
  tx: Prisma.TransactionClient,
  params: {
    financialYearId: string;
    direction: "IN" | "OUT";
    movementType: "STOCK_IN" | "SITE_ISSUE" | "DAMAGE_RETURN";
    referenceNo: string;
    projectId?: string | null;
    supplierId?: string | null;
    notes?: string;
    lines: StockSyncLine[];
  }
) {
  for (const line of params.lines) {
    const qty = toDecimal(line.quantity);
    if (qty.lessThanOrEqualTo(0)) continue;

    let material = line.materialId
      ? await tx.materialItem.findUnique({ where: { id: line.materialId } })
      : null;

    if (!material && line.description) {
      material = await tx.materialItem.findFirst({
        where: { name: { equals: line.description.trim(), mode: "insensitive" } },
      });
    }

    if (!material) continue;

    const unitCost = line.unitCost ? toDecimal(line.unitCost) : toDecimal(material.unitCost);
    const totalValue = qty.times(unitCost);
    const current = toDecimal(material.currentStock);
    const nextStock =
      params.direction === "IN"
        ? current.plus(qty)
        : Decimal.max(0, current.minus(qty));

    await tx.materialItem.update({
      where: { id: material.id },
      data: { currentStock: nextStock.toFixed(2) },
    });

    const seq = await getNextVoucherNumber(params.financialYearId, "STOCK_MOVEMENT", tx);
    await tx.materialStockMovement.create({
      data: {
        movementNumber: seq.voucherNumber,
        materialId: material.id,
        movementType: params.movementType,
        quantity: qty.toFixed(2),
        unitCost: unitCost.toFixed(2),
        totalValue: totalValue.toFixed(2),
        projectId: params.projectId || null,
        supplierId: params.supplierId || null,
        referenceNo: params.referenceNo,
        notes: params.notes || `${params.movementType} via ${params.referenceNo}`,
      },
    });
  }
}
