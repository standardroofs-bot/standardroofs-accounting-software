import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUserSession } from "@/lib/auth";
import { getActiveTenantContext, isInternalStandardRoofsEmail } from "@/lib/tenant";
import { resolveActorRoleLabel } from "@/lib/attendanceActivity";
import { NO_CACHE_HEADERS } from "@/lib/noCache";

export const dynamic = "force-dynamic";

const ALLOWED_AUDIT_ROLES = new Set(["SUPER_ADMIN", "MANAGING_DIRECTOR", "HR_MANAGER"]);

export async function GET(req: NextRequest) {
  try {
    const session = await getCurrentUserSession();
    if (!session) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }
    if (!ALLOWED_AUDIT_ROLES.has(session.role) && !isInternalStandardRoofsEmail(session.email)) {
      return NextResponse.json(
        { success: false, error: "Forbidden: MD, Super Admin, or HR access required" },
        { status: 403 }
      );
    }

    const tenant = await getActiveTenantContext();
    const { searchParams } = new URL(req.url);
    const startDate = searchParams.get("startDate")?.trim();
    const endDate = searchParams.get("endDate")?.trim();
    const actorEmail = searchParams.get("actorEmail")?.trim();
    const workerCode = searchParams.get("workerCode")?.trim();
    const actionType = searchParams.get("actionType")?.trim();
    const search = searchParams.get("search")?.trim().toLowerCase();
    const limit = Math.min(Math.max(Number(searchParams.get("limit") || 200), 1), 500);

    const where: any = {
      companyId: tenant.companyId,
    };
    if (startDate || endDate) {
      where.date = {
        ...(startDate ? { gte: startDate } : {}),
        ...(endDate ? { lte: endDate } : {}),
      };
    }
    if (actorEmail) where.actorEmail = actorEmail;
    if (workerCode) where.workerCode = workerCode;
    if (actionType) where.actionType = actionType;

    const logs = await prisma.attendanceAuditLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: limit,
    });

    const filtered = search
      ? logs.filter(
          (l) =>
            l.actorName.toLowerCase().includes(search) ||
            l.actorEmail.toLowerCase().includes(search) ||
            (l.workerName || "").toLowerCase().includes(search) ||
            (l.workerCode || "").toLowerCase().includes(search) ||
            l.summary.toLowerCase().includes(search)
        )
      : logs;

    const enriched = filtered.map((l) => ({
      ...l,
      actorRole: resolveActorRoleLabel(l.actorEmail),
    }));

    return NextResponse.json({
      success: true,
      companyId: tenant.companyId,
      count: enriched.length,
      logs: enriched,
    }, { headers: NO_CACHE_HEADERS });
  } catch (err: any) {
    console.error("[GET /api/attendance/audit] Error:", err);
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to load attendance audit logs" },
      { status: 500 }
    );
  }
}
