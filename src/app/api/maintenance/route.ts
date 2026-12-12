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
    const status = searchParams.get("status");
    const ticketType = searchParams.get("ticketType");

    const tickets = await prisma.maintenanceTicket.findMany({
      where: {
        companyId: tenant.companyId,
        ...(status && status !== "ALL" ? { status } : {}),
        ...(ticketType && ticketType !== "ALL" ? { ticketType } : {}),
      },
      orderBy: [{ createdAt: "desc" }],
    });

    return NextResponse.json(
      {
        success: true,
        tickets: tickets.map((t) => ({ ...t, estimatedCost: Number(t.estimatedCost || 0) })),
      },
      { headers: NO_CACHE_HEADERS }
    );
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || "Failed to load maintenance tickets" }, { status: 500 });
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
    const title = String(body.title || "").trim();
    if (!title) {
      return NextResponse.json({ success: false, error: "Ticket title is required." }, { status: 400 });
    }
    const count = await prisma.maintenanceTicket.count({ where: { companyId: tenant.companyId } });
    const ticketNumber = `MNT-${String(count + 1).padStart(4, "0")}`;

    const ticket = await prisma.maintenanceTicket.create({
      data: {
        companyId: tenant.companyId,
        ticketNumber,
        title,
        ticketType: body.ticketType || "PREVENTIVE",
        priority: body.priority || "MEDIUM",
        status: body.status || "OPEN",
        machineName: body.machineName ? String(body.machineName).trim() : null,
        siteLocation: body.siteLocation ? String(body.siteLocation).trim() : null,
        reportedBy: body.reportedBy ? String(body.reportedBy).trim() : tenant.session?.name || null,
        assignedTo: body.assignedTo ? String(body.assignedTo).trim() : null,
        scheduledDate: body.scheduledDate ? new Date(body.scheduledDate) : null,
        estimatedCost: Number(body.estimatedCost || 0).toFixed(2),
        notes: body.notes ? String(body.notes).trim() : null,
      },
    });
    return NextResponse.json({ success: true, ticket: { ...ticket, estimatedCost: Number(ticket.estimatedCost || 0) } }, { status: 201 });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || "Failed to create maintenance ticket" }, { status: 500 });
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
    const existing = await prisma.maintenanceTicket.findFirst({ where: { id, companyId: tenant.companyId } });
    if (!existing) {
      return NextResponse.json({ success: false, error: "Ticket not found." }, { status: 404 });
    }
    const nextStatus = body.status !== undefined ? String(body.status) : existing.status;
    const updated = await prisma.maintenanceTicket.update({
      where: { id },
      data: {
        ...(body.title !== undefined ? { title: String(body.title).trim() } : {}),
        ...(body.ticketType !== undefined ? { ticketType: String(body.ticketType) } : {}),
        ...(body.priority !== undefined ? { priority: String(body.priority) } : {}),
        status: nextStatus,
        resolvedAt: nextStatus === "RESOLVED" || nextStatus === "CLOSED" ? existing.resolvedAt || new Date() : null,
        ...(body.assignedTo !== undefined ? { assignedTo: body.assignedTo ? String(body.assignedTo).trim() : null } : {}),
        ...(body.estimatedCost !== undefined ? { estimatedCost: Number(body.estimatedCost || 0).toFixed(2) } : {}),
        ...(body.notes !== undefined ? { notes: body.notes ? String(body.notes).trim() : null } : {}),
      },
    });
    return NextResponse.json({ success: true, ticket: { ...updated, estimatedCost: Number(updated.estimatedCost || 0) } });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || "Failed to update ticket" }, { status: 500 });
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
    const existing = await prisma.maintenanceTicket.findFirst({ where: { id, companyId: tenant.companyId } });
    if (!existing) {
      return NextResponse.json({ success: false, error: "Ticket not found." }, { status: 404 });
    }
    await prisma.maintenanceTicket.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || "Failed to delete ticket" }, { status: 500 });
  }
}
