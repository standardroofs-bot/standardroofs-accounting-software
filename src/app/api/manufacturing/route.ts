import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getActiveTenantContext } from "@/lib/tenant";
import { requireTrialWriteAccess } from "@/lib/trial";
import { NO_CACHE_HEADERS } from "@/lib/noCache";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const tenant = await getActiveTenantContext();
    if (!tenant.userId) {
      return NextResponse.json({ success: false, error: "Authentication required." }, { status: 401 });
    }
    const [boms, orders] = await Promise.all([
      prisma.billOfMaterials.findMany({
        where: { companyId: tenant.companyId, isActive: true },
        include: { lines: true },
        orderBy: { createdAt: "desc" },
      }),
      prisma.manufacturingOrder.findMany({
        where: { companyId: tenant.companyId },
        include: { bom: { select: { code: true, productName: true, unit: true } } },
        orderBy: { createdAt: "desc" },
      }),
    ]);

    return NextResponse.json(
      {
        success: true,
        boms: boms.map((b) => ({
          ...b,
          quantity: Number(b.quantity || 1),
          lines: b.lines.map((l) => ({
            ...l,
            quantity: Number(l.quantity || 0),
            unitCost: Number(l.unitCost || 0),
          })),
        })),
        orders: orders.map((o) => ({
          ...o,
          qtyToProduce: Number(o.qtyToProduce || 1),
        })),
      },
      { headers: NO_CACHE_HEADERS }
    );
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || "Failed to load manufacturing" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const trialBlock = await requireTrialWriteAccess();
  if (trialBlock) return trialBlock;
  try {
    const tenant = await getActiveTenantContext();
    if (!tenant.userId) {
      return NextResponse.json({ success: false, error: "Authentication required." }, { status: 401 });
    }
    const body = await req.json();

    if (body.type === "ORDER") {
      const bomId = String(body.bomId || "");
      const bom = await prisma.billOfMaterials.findFirst({ where: { id: bomId, companyId: tenant.companyId } });
      if (!bom) {
        return NextResponse.json({ success: false, error: "BOM not found." }, { status: 404 });
      }
      const count = await prisma.manufacturingOrder.count({ where: { companyId: tenant.companyId } });
      const orderNumber = `MO-${String(count + 1).padStart(4, "0")}`;
      const order = await prisma.manufacturingOrder.create({
        data: {
          companyId: tenant.companyId,
          orderNumber,
          bomId,
          projectName: body.projectName ? String(body.projectName).trim() : null,
          qtyToProduce: Number(body.qtyToProduce || 1).toFixed(2),
          status: body.status || "PLANNED",
          scheduledAt: body.scheduledAt ? new Date(body.scheduledAt) : null,
          notes: body.notes ? String(body.notes).trim() : null,
        },
        include: { bom: { select: { code: true, productName: true, unit: true } } },
      });
      return NextResponse.json({ success: true, order }, { status: 201 });
    }

    const productName = String(body.productName || "").trim();
    if (!productName) {
      return NextResponse.json({ success: false, error: "Product name is required." }, { status: 400 });
    }
    const count = await prisma.billOfMaterials.count({ where: { companyId: tenant.companyId } });
    const code = body.code ? String(body.code).trim().toUpperCase() : `BOM-${String(count + 1).padStart(3, "0")}`;
    const lines = Array.isArray(body.lines) ? body.lines : [];

    const bom = await prisma.billOfMaterials.create({
      data: {
        companyId: tenant.companyId,
        code,
        productName,
        unit: body.unit || "Sq.Ft",
        quantity: Number(body.quantity || 1).toFixed(2),
        notes: body.notes ? String(body.notes).trim() : null,
        lines: {
          create: lines
            .filter((l: any) => String(l.materialName || "").trim())
            .map((l: any) => ({
              materialName: String(l.materialName).trim(),
              unit: l.unit || "Nos",
              quantity: Number(l.quantity || 1).toFixed(2),
              unitCost: Number(l.unitCost || 0).toFixed(2),
            })),
        },
      },
      include: { lines: true },
    });
    return NextResponse.json({ success: true, bom }, { status: 201 });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || "Failed to save manufacturing record" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  const trialBlock = await requireTrialWriteAccess();
  if (trialBlock) return trialBlock;
  try {
    const tenant = await getActiveTenantContext();
    if (!tenant.userId) {
      return NextResponse.json({ success: false, error: "Authentication required." }, { status: 401 });
    }
    const body = await req.json();
    const id = String(body.id || "");
    const existing = await prisma.manufacturingOrder.findFirst({ where: { id, companyId: tenant.companyId } });
    if (!existing) {
      return NextResponse.json({ success: false, error: "Manufacturing order not found." }, { status: 404 });
    }
    const nextStatus = body.status !== undefined ? String(body.status) : existing.status;
    const updated = await prisma.manufacturingOrder.update({
      where: { id },
      data: {
        status: nextStatus,
        completedAt: nextStatus === "DONE" ? existing.completedAt || new Date() : null,
      },
    });
    return NextResponse.json({ success: true, order: updated });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || "Failed to update order" }, { status: 500 });
  }
}
