import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUserSession, hasModulePermission } from "@/lib/auth";
import { getActiveTenantContext } from "@/lib/tenant";
import { computeWorkforceAnalytics } from "@/lib/workforceOrg";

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
