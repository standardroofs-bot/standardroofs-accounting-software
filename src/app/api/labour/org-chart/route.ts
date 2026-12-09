import { requireTrialWriteAccess } from "@/lib/trial";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUserSession, hasModulePermission } from "@/lib/auth";
import { getActiveTenantContext, STANDARD_ROOFS_COMPANY_ID } from "@/lib/tenant";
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
    if (!tenant.companyId) {
      return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
    }
    const [employees, contractors] = await Promise.all([
      prisma.employeeOrLabour.findMany({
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
        designation: true,
        reportingManagerId: true,
        reportingManagerCode: true,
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
    }),
      prisma.contractor.findMany({
        where: { companyId: tenant.companyId, status: "ACTIVE" },
        orderBy: { name: "asc" },
        select: { id: true, code: true, name: true, specialty: true },
      }),
    ]);

    const analytics = computeWorkforceAnalytics(employees);

    const nodes = employees.map((e) => ({
      id: e.id,
      employeeCode: e.employeeCode,
      name: e.name,
      role: e.designation || e.role || e.category,
      category: e.category,
      reportingManagerId: e.reportingManagerId,
      reportingManagerCode: e.reportingManagerCode || null,
      maritalStatus: e.maritalStatus || "Single",
      policySigned: Boolean(e.policySigned),
    }));

    return NextResponse.json({
      success: true,
      companyId: tenant.companyId,
      companyUnit: tenant.companyUnit,
      analytics,
      nodes,
      contractors,
    });
  } catch (err: any) {
    console.error("[GET /api/labour/org-chart] Error:", err);
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to load org chart" },
      { status: 500 }
    );
  }
}

export async function POST() {
  const trialBlock = await requireTrialWriteAccess();
  if (trialBlock) return trialBlock;
  try {
    const session = await getCurrentUserSession();
    if (!session) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }
    if (!hasModulePermission(session, "labour", "edit")) {
      return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
    }
    const tenant = await getActiveTenantContext();
    if (tenant.companyId !== STANDARD_ROOFS_COMPANY_ID) {
      return NextResponse.json(
        { success: false, error: "Standard Roofs hierarchy preset applies only to Standard Roofs." },
        { status: 400 }
      );
    }

    // 1. Ensure Prabhakaran T exists as CEO top node without disturbing SRE- sequence
    let ceo = await prisma.employeeOrLabour.findFirst({
      where: {
        companyId: tenant.companyId,
        companyUnit: tenant.companyUnit,
        OR: [
          { employeeCode: "SR-CEO" },
          { name: { contains: "Prabhakaran", mode: "insensitive" } },
        ],
      },
    });
    if (!ceo) {
      ceo = await prisma.employeeOrLabour.create({
        data: {
          employeeCode: "SR-CEO",
          empCode: "SR-CEO",
          name: "Prabhakaran T",
          designation: "CEO",
          role: "CEO",
          category: "OFFICE_STAFF",
          companyId: tenant.companyId,
          companyUnit: tenant.companyUnit,
          status: "ACTIVE",
          employmentStatus: "ACTIVE",
          active: true,
          isActive: true,
          reportingManagerId: null,
        },
      });
    } else {
      ceo = await prisma.employeeOrLabour.update({
        where: { id: ceo.id },
        data: { designation: "CEO", role: "CEO", reportingManagerId: null },
      });
    }

    const all = await prisma.employeeOrLabour.findMany({
      where: { companyId: tenant.companyId, companyUnit: tenant.companyUnit, employmentStatus: { not: "RELIEVED" } },
      select: { id: true, employeeCode: true, name: true, category: true },
    });

    const byCode = new Map(all.map((e) => [(e.employeeCode || "").toUpperCase(), e]));
    const findByCodeOrName = (code: string, nameSub: string) =>
      byCode.get(code.toUpperCase()) ||
      all.find((e) => e.name.toLowerCase().includes(nameSub.toLowerCase()));

    const gowri = findByCodeOrName("SRE-009", "gowri");
    const sivakumar = findByCodeOrName("SRE-005", "sivakumar");
    const periyasamy = findByCodeOrName("SRE-003", "periyasamy");
    const monika = findByCodeOrName("SRE-002", "monika");
    const sabari = findByCodeOrName("SRE-004", "sabari");
    const sriMani = findByCodeOrName("SRE-006", "manikandan");
    const kaviya = findByCodeOrName("SRE-010", "kaviya");
    const adhi = findByCodeOrName("SRE-008", "adhi");
    const kavin = findByCodeOrName("SRE-007", "kavin");

    const updates: Promise<any>[] = [];
    if (gowri) {
      updates.push(
        prisma.employeeOrLabour.update({
          where: { id: gowri.id },
          data: { reportingManagerId: ceo.id, designation: "Senior Manager", role: "Senior Manager" },
        })
      );
    }
    if (sivakumar && gowri) {
      updates.push(
        prisma.employeeOrLabour.update({
          where: { id: sivakumar.id },
          data: { reportingManagerId: gowri.id, designation: "Manager", role: "Manager" },
        })
      );
    }
    for (const rep of [periyasamy, monika, sabari]) {
      if (rep && sivakumar) {
        updates.push(
          prisma.employeeOrLabour.update({
            where: { id: rep.id },
            data: { reportingManagerId: sivakumar.id },
          })
        );
      }
    }
    if (sriMani && sivakumar) {
      updates.push(
        prisma.employeeOrLabour.update({
          where: { id: sriMani.id },
          data: {
            reportingManagerId: sivakumar.id,
            reportingManagerCode: gowri?.employeeCode || "SRE-009",
          },
        })
      );
    }
    for (const rep of [kaviya, adhi, kavin]) {
      if (rep && sriMani) {
        updates.push(
          prisma.employeeOrLabour.update({
            where: { id: rep.id },
            data: { reportingManagerId: sriMani.id },
          })
        );
      }
    }

    // Group Tamil & Hindi field workforce under Sivakumar (Manager) or Gowri (Senior Manager)
    const fieldManagerId = sivakumar?.id || gowri?.id || ceo.id;
    const fieldWorkers = all.filter(
      (e) => e.category === "TAMIL_LABOUR" || e.category === "HINDI_LABOUR"
    );
    if (fieldWorkers.length > 0) {
      updates.push(
        prisma.employeeOrLabour.updateMany({
          where: { id: { in: fieldWorkers.map((f) => f.id) } },
          data: { reportingManagerId: fieldManagerId },
        })
      );
    }

    await Promise.all(updates);
    return NextResponse.json({ success: true, updatedCount: updates.length });
  } catch (err: any) {
    console.error("[POST /api/labour/org-chart] Error:", err);
    return NextResponse.json({ success: false, error: err?.message || "Failed to apply hierarchy" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  const trialBlock = await requireTrialWriteAccess();
  if (trialBlock) return trialBlock;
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
