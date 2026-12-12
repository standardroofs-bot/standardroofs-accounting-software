import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getActiveTenantContext } from "@/lib/tenant";
import { requireTrialWriteAccess } from "@/lib/trial";
import { NO_CACHE_HEADERS } from "@/lib/noCache";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const tenant = await getActiveTenantContext();
    if (!tenant.userId) {
      return NextResponse.json({ success: false, error: "Authentication required." }, { status: 401 });
    }
    const { searchParams } = new URL(req.url);
    const stage = searchParams.get("stage");
    const search = searchParams.get("search")?.trim();

    const leads = await prisma.crmLead.findMany({
      where: {
        companyId: tenant.companyId,
        ...(stage && stage !== "ALL" ? { stage } : {}),
        ...(search
          ? {
              OR: [
                { title: { contains: search, mode: "insensitive" } },
                { contactName: { contains: search, mode: "insensitive" } },
                { companyName: { contains: search, mode: "insensitive" } },
                { siteLocation: { contains: search, mode: "insensitive" } },
                { phone: { contains: search, mode: "insensitive" } },
              ],
            }
          : {}),
      },
      orderBy: [{ updatedAt: "desc" }],
    });

    const pipelineValue = leads
      .filter((l) => l.stage !== "LOST")
      .reduce((sum, l) => sum + Number(l.estimatedValue || 0), 0);
    const wonValue = leads
      .filter((l) => l.stage === "WON")
      .reduce((sum, l) => sum + Number(l.estimatedValue || 0), 0);

    return NextResponse.json(
      {
        success: true,
        leads: leads.map((l) => ({ ...l, estimatedValue: Number(l.estimatedValue || 0) })),
        summary: {
          total: leads.length,
          pipelineValue,
          wonValue,
          wonCount: leads.filter((l) => l.stage === "WON").length,
        },
      },
      { headers: NO_CACHE_HEADERS }
    );
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || "Failed to load CRM leads" }, { status: 500 });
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

    if (body.action === "convert_to_project" && body.id) {
      const lead = await prisma.crmLead.findFirst({
        where: { id: String(body.id), companyId: tenant.companyId },
      });
      if (!lead) {
        return NextResponse.json({ success: false, error: "Lead not found." }, { status: 404 });
      }
      if (lead.convertedProjId) {
        return NextResponse.json({ success: true, projectId: lead.convertedProjId, alreadyConverted: true });
      }
      // Ensure or create customer
      let customer = await prisma.customer.findFirst({
        where: {
          name: { equals: lead.companyName || lead.contactName, mode: "insensitive" },
        },
      });
      if (!customer) {
        customer = await prisma.customer.create({
          data: {
            name: lead.companyName || lead.contactName,
            phone: lead.phone || null,
            email: lead.email || null,
            billingAddress: lead.siteLocation || "Erode, Tamil Nadu",
            siteAddress: lead.siteLocation || null,
          },
        });
      }
      const projCount = await prisma.project.count();
      const projCode = `PRJ-${String(projCount + 1).padStart(4, "0")}`;
      const project = await prisma.project.create({
        data: {
          code: projCode,
          name: lead.title,
          customerId: customer.id,
          siteLocation: lead.siteLocation || "Erode",
          contractValue: Number(lead.estimatedValue || 0).toFixed(2),
          status: "IN_PROGRESS",
        },
      });
      await prisma.crmLead.update({
        where: { id: lead.id },
        data: { stage: "WON", convertedProjId: project.id },
      });
      return NextResponse.json({ success: true, project });
    }

    const title = String(body.title || "").trim();
    const contactName = String(body.contactName || "").trim();
    if (!title || !contactName) {
      return NextResponse.json({ success: false, error: "Lead title and contact name are required." }, { status: 400 });
    }

    const lead = await prisma.crmLead.create({
      data: {
        companyId: tenant.companyId,
        title,
        contactName,
        phone: body.phone ? String(body.phone).trim() : null,
        email: body.email ? String(body.email).trim() : null,
        companyName: body.companyName ? String(body.companyName).trim() : null,
        siteLocation: body.siteLocation ? String(body.siteLocation).trim() : null,
        source: body.source || "DIRECT",
        stage: body.stage || "NEW",
        priority: body.priority || "MEDIUM",
        estimatedValue: Number(body.estimatedValue || 0).toFixed(2),
        expectedClose: body.expectedClose ? new Date(body.expectedClose) : null,
        assignedTo: body.assignedTo ? String(body.assignedTo).trim() : tenant.session?.name || null,
        notes: body.notes ? String(body.notes).trim() : null,
      },
    });
    return NextResponse.json({ success: true, lead: { ...lead, estimatedValue: Number(lead.estimatedValue || 0) } }, { status: 201 });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || "Failed to create lead" }, { status: 500 });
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
    const existing = await prisma.crmLead.findFirst({ where: { id, companyId: tenant.companyId } });
    if (!existing) {
      return NextResponse.json({ success: false, error: "Lead not found." }, { status: 404 });
    }
    const updated = await prisma.crmLead.update({
      where: { id },
      data: {
        ...(body.title !== undefined ? { title: String(body.title).trim() } : {}),
        ...(body.contactName !== undefined ? { contactName: String(body.contactName).trim() } : {}),
        ...(body.phone !== undefined ? { phone: body.phone ? String(body.phone).trim() : null } : {}),
        ...(body.email !== undefined ? { email: body.email ? String(body.email).trim() : null } : {}),
        ...(body.companyName !== undefined ? { companyName: body.companyName ? String(body.companyName).trim() : null } : {}),
        ...(body.siteLocation !== undefined ? { siteLocation: body.siteLocation ? String(body.siteLocation).trim() : null } : {}),
        ...(body.source !== undefined ? { source: String(body.source) } : {}),
        ...(body.stage !== undefined ? { stage: String(body.stage) } : {}),
        ...(body.priority !== undefined ? { priority: String(body.priority) } : {}),
        ...(body.estimatedValue !== undefined ? { estimatedValue: Number(body.estimatedValue || 0).toFixed(2) } : {}),
        ...(body.assignedTo !== undefined ? { assignedTo: body.assignedTo ? String(body.assignedTo).trim() : null } : {}),
        ...(body.notes !== undefined ? { notes: body.notes ? String(body.notes).trim() : null } : {}),
      },
    });
    return NextResponse.json({ success: true, lead: { ...updated, estimatedValue: Number(updated.estimatedValue || 0) } });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || "Failed to update lead" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const trialBlock = await requireTrialWriteAccess();
  if (trialBlock) return trialBlock;
  try {
    const tenant = await getActiveTenantContext();
    if (!tenant.userId) {
      return NextResponse.json({ success: false, error: "Authentication required." }, { status: 401 });
    }
    const { searchParams } = new URL(req.url);
    const id = String(searchParams.get("id") || "");
    const existing = await prisma.crmLead.findFirst({ where: { id, companyId: tenant.companyId } });
    if (!existing) {
      return NextResponse.json({ success: false, error: "Lead not found." }, { status: 404 });
    }
    await prisma.crmLead.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || "Failed to delete lead" }, { status: 500 });
  }
}
