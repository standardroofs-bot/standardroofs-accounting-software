import { getActiveTenantContext, STANDARD_ROOFS_COMPANY_ID } from "@/lib/tenant";
import { requireTrialWriteAccess } from "@/lib/trial";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { toDecimal } from "@/lib/decimal";
import { validateGSTIN, getStateCodeFromGSTIN, INDIAN_STATES } from "@/lib/gst";
import { withNoCache } from "@/lib/noCache";

export async function GET(request: Request) {
  const tenant = await getActiveTenantContext();
  if (!tenant.session || !tenant.companyId) {
    return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
  }
  if (tenant.companyId !== STANDARD_ROOFS_COMPANY_ID) {
    return withNoCache(NextResponse.json({ success: true, suppliers: [] }));
  }
  try {
    const { searchParams } = new URL(request.url);
    const archived = searchParams.get("archived") === "true";

    const suppliers = await prisma.supplier.findMany({
      where: { isArchived: archived },
      include: {
        purchaseBills: {
          select: {
            id: true,
            billNumber: true,
            vendorInvoiceNumber: true,
            date: true,
            dueDate: true,
            totalAmount: true,
            amountPaid: true,
            balanceDue: true,
            status: true,
          },
          orderBy: { date: "desc" },
        },
      },
      orderBy: { name: "asc" },
    });

    const enriched = suppliers.map((sup) => {
      let totalDue = toDecimal(sup.openingBalance);
      sup.purchaseBills.forEach((pb) => {
        if (pb.status !== "PAID") {
          totalDue = totalDue.plus(toDecimal(pb.balanceDue));
        }
      });
      return {
        ...sup,
        openingBalance: toDecimal(sup.openingBalance).toFixed(2),
        totalPayable: totalDue.toFixed(2),
      };
    });

    return withNoCache(NextResponse.json({ success: true, suppliers: enriched }));
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const trialBlock = await requireTrialWriteAccess();
  if (trialBlock) return trialBlock;
  try {
    const body = await request.json();
    const {
      name,
      companyName,
      gstNumber,
      panNumber,
      state = "Tamil Nadu",
      stateCode = "33",
      address,
      email,
      phone,
      paymentTerms = "30 Days",
      openingBalance = 0,
      bankName,
      accountNumber,
      ifscCode,
    } = body;

    if (!name) {
      return NextResponse.json({ success: false, error: "Supplier Name is required." }, { status: 400 });
    }

    if (gstNumber && !validateGSTIN(gstNumber)) {
      return NextResponse.json({ success: false, error: "Invalid 15-digit GSTIN format." }, { status: 400 });
    }

    const resolvedStateCode = gstNumber ? getStateCodeFromGSTIN(gstNumber) : (stateCode || "33");
    const resolvedState = INDIAN_STATES[resolvedStateCode] || state || "Tamil Nadu";

    const supplier = await prisma.supplier.create({
      data: {
        name,
        companyName: companyName || null,
        gstNumber: gstNumber ? gstNumber.trim().toUpperCase() : null,
        panNumber: panNumber ? panNumber.trim().toUpperCase() : (gstNumber ? gstNumber.substring(2, 12) : null),
        state: resolvedState,
        stateCode: resolvedStateCode,
        address: address || null,
        email: email || null,
        phone: phone || null,
        paymentTerms,
        openingBalance: toDecimal(openingBalance).toFixed(2),
        outstandingBalance: toDecimal(openingBalance).toFixed(2),
        bankName: bankName || null,
        accountNumber: accountNumber || null,
        ifscCode: ifscCode || null,
      },
    });

    return NextResponse.json({ success: true, supplier });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  const trialBlock = await requireTrialWriteAccess();
  if (trialBlock) return trialBlock;
  const tenant = await getActiveTenantContext();
  if (!tenant.session) return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
  try {
    const body = await request.json();
    const { id, isArchived, openingBalance, ...rest } = body;
    if (!id) return NextResponse.json({ success: false, error: "Supplier ID required." }, { status: 400 });

    const existing = await prisma.supplier.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ success: false, error: "Supplier not found." }, { status: 404 });

    const supplier = await prisma.supplier.update({
      where: { id },
      data: {
        ...(rest.name !== undefined && { name: rest.name }),
        ...(rest.companyName !== undefined && { companyName: rest.companyName || null }),
        ...(rest.gstNumber !== undefined && { gstNumber: rest.gstNumber ? String(rest.gstNumber).trim().toUpperCase() : null }),
        ...(rest.phone !== undefined && { phone: rest.phone || null }),
        ...(rest.email !== undefined && { email: rest.email || null }),
        ...(rest.address !== undefined && { address: rest.address || null }),
        ...(rest.paymentTerms !== undefined && { paymentTerms: rest.paymentTerms }),
        ...(openingBalance !== undefined && { openingBalance: toDecimal(openingBalance).toFixed(2) }),
        ...(isArchived !== undefined && {
          isArchived: Boolean(isArchived),
          archivedAt: isArchived ? new Date() : null,
        }),
      },
    });

    await prisma.auditLog.create({
      data: {
        action: isArchived ? "ARCHIVE" : "UPDATE",
        entityType: "Supplier",
        entityId: id,
        oldValues: JSON.stringify({ name: existing.name, isArchived: existing.isArchived }),
        newValues: JSON.stringify({ name: supplier.name, isArchived: supplier.isArchived }),
        performedById: tenant.session.userId,
      },
    });

    return NextResponse.json({ success: true, supplier });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const trialBlock = await requireTrialWriteAccess();
  if (trialBlock) return trialBlock;
  const tenant = await getActiveTenantContext();
  if (!tenant.session) return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    if (!id) return NextResponse.json({ success: false, error: "Supplier ID required." }, { status: 400 });

    const supplier = await prisma.supplier.update({
      where: { id },
      data: { isArchived: true, archivedAt: new Date() },
    });

    await prisma.auditLog.create({
      data: {
        action: "ARCHIVE",
        entityType: "Supplier",
        entityId: id,
        newValues: JSON.stringify({ isArchived: true, name: supplier.name }),
        performedById: tenant.session.userId,
      },
    });

    return NextResponse.json({ success: true, supplier });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
