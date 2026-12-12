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
    const projectId = searchParams.get("projectId");
    const search = searchParams.get("search")?.trim();

    const [tasks, projects] = await Promise.all([
      prisma.projectTask.findMany({
        where: {
          companyId: tenant.companyId,
          ...(stage && stage !== "ALL" ? { stage } : {}),
          ...(projectId ? { projectId } : {}),
          ...(search
            ? {
                OR: [
                  { title: { contains: search, mode: "insensitive" } },
                  { projectName: { contains: search, mode: "insensitive" } },
                  { assigneeName: { contains: search, mode: "insensitive" } },
                ],
              }
            : {}),
        },
        orderBy: [{ updatedAt: "desc" }],
      }),
      prisma.project.findMany({
        select: { id: true, code: true, name: true },
        orderBy: { name: "asc" },
      }),
    ]);

    return NextResponse.json(
      {
        success: true,
        tasks: tasks.map((t) => ({ ...t, hoursLogged: Number(t.hoursLogged || 0) })),
        projects,
      },
      { headers: NO_CACHE_HEADERS }
    );
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || "Failed to load tasks" }, { status: 500 });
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
      return NextResponse.json({ success: false, error: "Task title is required." }, { status: 400 });
    }
    let projectName = body.projectName ? String(body.projectName).trim() : null;
    if (body.projectId && !projectName) {
      const p = await prisma.project.findFirst({
        where: { id: String(body.projectId) },
        select: { name: true },
      });
      if (p) projectName = p.name;
    }

    const task = await prisma.projectTask.create({
      data: {
        companyId: tenant.companyId,
        projectId: body.projectId ? String(body.projectId) : null,
        projectName,
        title,
        description: body.description ? String(body.description).trim() : null,
        stage: body.stage || "BACKLOG",
        priority: body.priority || "MEDIUM",
        assigneeName: body.assigneeName ? String(body.assigneeName).trim() : null,
        dueDate: body.dueDate ? new Date(body.dueDate) : null,
        hoursLogged: Number(body.hoursLogged || 0).toFixed(2),
      },
    });
    return NextResponse.json({ success: true, task: { ...task, hoursLogged: Number(task.hoursLogged || 0) } }, { status: 201 });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || "Failed to create task" }, { status: 500 });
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
    const existing = await prisma.projectTask.findFirst({ where: { id, companyId: tenant.companyId } });
    if (!existing) {
      return NextResponse.json({ success: false, error: "Task not found." }, { status: 404 });
    }
    const updated = await prisma.projectTask.update({
      where: { id },
      data: {
        ...(body.title !== undefined ? { title: String(body.title).trim() } : {}),
        ...(body.description !== undefined ? { description: body.description ? String(body.description).trim() : null } : {}),
        ...(body.stage !== undefined ? { stage: String(body.stage) } : {}),
        ...(body.priority !== undefined ? { priority: String(body.priority) } : {}),
        ...(body.assigneeName !== undefined ? { assigneeName: body.assigneeName ? String(body.assigneeName).trim() : null } : {}),
        ...(body.hoursLogged !== undefined ? { hoursLogged: Number(body.hoursLogged || 0).toFixed(2) } : {}),
        ...(body.dueDate !== undefined ? { dueDate: body.dueDate ? new Date(body.dueDate) : null } : {}),
      },
    });
    return NextResponse.json({ success: true, task: { ...updated, hoursLogged: Number(updated.hoursLogged || 0) } });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || "Failed to update task" }, { status: 500 });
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
    const existing = await prisma.projectTask.findFirst({ where: { id, companyId: tenant.companyId } });
    if (!existing) {
      return NextResponse.json({ success: false, error: "Task not found." }, { status: 404 });
    }
    await prisma.projectTask.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || "Failed to delete task" }, { status: 500 });
  }
}
