import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuthorizedSession } from "@/lib/rbac";
import { getActiveTenantContext, STANDARD_ROOFS_COMPANY_ID } from "@/lib/tenant";
import { withNoCache } from "@/lib/noCache";

export async function GET(request: Request) {
  const auth = await requireAuthorizedSession("customers", "VIEW");
  if (auth.error) return auth.error;
  const tenant = await getActiveTenantContext();
  if (tenant.companyId !== STANDARD_ROOFS_COMPANY_ID) {
    return withNoCache(NextResponse.json({ success: true, leads: [] }));
  }
  try {
    const { searchParams } = new URL(request.url);
    const status = searchParams.get("status");
    const leads = await prisma.websiteLead.findMany({
      where: {
        companyId: STANDARD_ROOFS_COMPANY_ID,
        ...(status && status !== "ALL" ? { status } : {}),
      },
      orderBy: { createdAt: "desc" },
      take: 200,
    });
    return withNoCache(NextResponse.json({ success: true, leads }));
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  const auth = await requireAuthorizedSession("customers", "EDIT");
  if (auth.error) return auth.error;
  try {
    const body = await request.json();
    const { id, status, notes } = body;
    if (!id || !status) {
      return NextResponse.json({ success: false, error: "Lead ID and status are required." }, { status: 400 });
    }
    const updated = await prisma.websiteLead.update({
      where: { id },
      data: {
        status,
        ...(notes !== undefined && { notes }),
      },
    });
    return NextResponse.json({ success: true, lead: updated });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

/**
 * 1-Click Convert WebsiteLead -> Customer + Project (atomic transaction)
 */
export async function POST(request: Request) {
  const auth = await requireAuthorizedSession("customers", "CREATE");
  if (auth.error) return auth.error;
  try {
    const body = await request.json();
    const { leadId } = body;
    if (!leadId) {
      return NextResponse.json({ success: false, error: "leadId is required." }, { status: 400 });
    }

    const lead = await prisma.websiteLead.findUniqueOrThrow({ where: { id: leadId } });
    if (lead.convertedProjectId) {
      return NextResponse.json({ success: false, error: "Lead is already converted." }, { status: 400 });
    }

    const result = await prisma.$transaction(async (tx) => {
      let customer = await tx.customer.findFirst({
        where: {
          OR: [
            { phone: lead.phone },
            { name: { equals: lead.name, mode: "insensitive" } },
          ],
        },
      });

      if (!customer) {
        customer = await tx.customer.create({
          data: {
            name: lead.name,
            phone: lead.phone,
            email: lead.email || null,
            billingAddress: lead.location || "Erode, Tamil Nadu",
            shippingAddress: lead.location || "Erode, Tamil Nadu",
            siteAddress: lead.location || null,
            length: lead.lengthFt ?? 0,
            breadth: lead.breadthFt ?? 0,
            state: "Tamil Nadu",
            stateCode: "33",
          },
        });
      }

      const prjCount = await tx.project.count();
      const prjCode = `SR-PRJ-2026-${String(prjCount + 1).padStart(3, "0")}`;
      const sqft =
        lead.lengthFt && lead.breadthFt
          ? Number(lead.lengthFt) * Number(lead.breadthFt)
          : 0;

      const project = await tx.project.create({
        data: {
          code: prjCode,
          name: `${lead.name} — ${lead.serviceNeeded || "Roofing Project"}`,
          customerId: customer.id,
          siteLocation: lead.location || "Tamil Nadu",
          roofType: lead.serviceNeeded || "PEB",
          totalSqFt: sqft.toFixed(2),
          description: lead.projectDetails || `Website lead from ${lead.source}`,
        },
      });

      const updatedLead = await tx.websiteLead.update({
        where: { id: lead.id },
        data: {
          status: "CONVERTED",
          convertedCustomerId: customer.id,
          convertedProjectId: project.id,
        },
      });

      await tx.auditLog.create({
        data: {
          action: "CONVERT_WEBSITE_LEAD",
          entityType: "WebsiteLead",
          entityId: lead.id,
          newValues: JSON.stringify({ customerId: customer.id, projectId: project.id, prjCode }),
          performedById: auth.session.userId,
        },
      });

      return { lead: updatedLead, customer, project };
    });

    return NextResponse.json({ success: true, ...result });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
