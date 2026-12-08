import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUserSession, hasModulePermission } from "@/lib/auth";
import { getActiveTenantContext } from "@/lib/tenant";
import { computeWorkforceAnalytics } from "@/lib/workforceOrg";

function wouldCreateReportingCycle(
  employeeId: string,
  newManagerId: string,
  rows: Array<{ id: string; reportingManagerId: string | null }>
): boolean {
  if (employeeId === newManagerId) return true;
  const parentMap = new Map(rows.map((r) => [r.id, r.reportingManagerId]));
  let cur: string | null | undefined = newManagerId;
  const visited = new Set<string>();
  while (cur) {
    if (cur === employeeId) return true;
    if (visited.has(cur)) break;
    visited.add(cur);
    cur = parentMap.get(cur);
  }
  return false;
}

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const session = await getCurrentUserSession();
    if (!session) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }
    if (!hasModulePermission(session, "labour", "view")) {
      return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
    }

    const tenant = await getActiveTenantContext();
    const employees = await prisma.employeeOrLabour.findMany({
      where: {
        companyId: tenant.companyId,
        companyUnit: tenant.companyUnit,
        employmentStatus: { not: "RELIEVED" },
      },
      orderBy: [{ employeeCode: "asc" }, { name: "asc" }],
      select: {
        id: true,
        employeeCode: true,
        name: true,
        role: true,
        category: true,
        reportingManagerId: true,
        maritalStatus: true,
        policySigned: true,
        dob: true,
        createdAt: true,
        aadhaarNumber: true,
        aadhaarDocUrl: true,
        panNumber: true,
        panDocUrl: true,
        bankAccountNo: true,
        bankAccountNumber: true,
        bankIfsc: true,
        ifscCode: true,
      },
    });

    const analytics = computeWorkforceAnalytics(employees);

    const nodes = employees.map((e) => ({
      id: e.id,
      employeeCode: e.employeeCode,
      name: e.name,
      role: e.role || e.category,
      category: e.category,
      reportingManagerId: e.reportingManagerId,
      maritalStatus: e.maritalStatus || "Single",
      policySigned: Boolean(e.policySigned),
    }));

    return NextResponse.json({
      success: true,
      companyUnit: tenant.companyUnit,
      analytics,
      nodes,
    });
  } catch (err: any) {
    console.error("[GET /api/labour/org-chart] Error:", err);
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to load org chart" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const session = await getCurrentUserSession();
    if (!session) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }
    if (!hasModulePermission(session, "labour", "edit")) {
      return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
    }

    const tenant = await getActiveTenantContext();
    const body = await req.json();
    const employeeId = typeof body?.employeeId === "string" ? body.employeeId.trim() : "";
    const reportingManagerId =
      typeof body?.reportingManagerId === "string" && body.reportingManagerId.trim()
        ? body.reportingManagerId.trim()
        : null;

    if (!employeeId) {
      return NextResponse.json({ success: false, error: "employeeId is required" }, { status: 400 });
    }

    const employees = await prisma.employeeOrLabour.findMany({
      where: {
        companyId: tenant.companyId,
        companyUnit: tenant.companyUnit,
        employmentStatus: { not: "RELIEVED" },
      },
      select: { id: true, reportingManagerId: true },
    });

    const target = employees.find((e) => e.id === employeeId);
    if (!target) {
      return NextResponse.json({ success: false, error: "Employee not found" }, { status: 404 });
    }

    if (reportingManagerId) {
      const managerExists = employees.some((e) => e.id === reportingManagerId);
      if (!managerExists) {
        return NextResponse.json({ success: false, error: "Reporting manager not found" }, { status: 404 });
      }
      if (wouldCreateReportingCycle(employeeId, reportingManagerId, employees)) {
        return NextResponse.json(
          { success: false, error: "Cannot assign self or a subordinate as reporting manager (cycle detected)." },
          { status: 400 }
        );
      }
    }

    const updated = await prisma.employeeOrLabour.update({
      where: { id: employeeId },
      data: { reportingManagerId },
      select: { id: true, reportingManagerId: true },
    });

    return NextResponse.json({ success: true, employee: updated });
  } catch (err: any) {
    console.error("[PATCH /api/labour/org-chart] Error:", err);
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to update reporting manager" },
      { status: 500 }
    );
  }
}
