import { requireTrialWriteAccess } from "@/lib/trial";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUserSession, hasModulePermission } from "@/lib/auth";
import { getActiveTenantContext, STANDARD_ROOFS_COMPANY_ID } from "@/lib/tenant";
import { computeWorkforceAnalytics } from "@/lib/workforceOrg";
import { ensureAjayConvertedToContractor } from "@/lib/ajayContractorMigration";
import { NO_CACHE_HEADERS } from "@/lib/noCache";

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

const STANDARD_ROOFS_DOBS: Array<{ code: string; nameSub: string; mmdd: string }> = [
  { code: "SRE-009", nameSub: "gowri", mmdd: "04-09" },
  { code: "SRE-003", nameSub: "periyasamy", mmdd: "06-24" },
  { code: "SRE-010", nameSub: "kaviya", mmdd: "07-05" },
  { code: "SRE-005", nameSub: "sivakumar", mmdd: "07-14" },
  { code: "SRE-001", nameSub: "thiyagu", mmdd: "08-06" },
  { code: "SRE-002", nameSub: "monika", mmdd: "09-24" },
  { code: "SRE-004", nameSub: "sabari", mmdd: "12-03" },
  { code: "SRE-007", nameSub: "kavin", mmdd: "12-16" },
  { code: "SRE-006", nameSub: "manikandan", mmdd: "12-23" },
  { code: "SRE-008", nameSub: "adhi", mmdd: "02-26" },
];

function mergeDobMonthDay(existingDob: string | null | undefined, mmdd: string): string {
  if (existingDob) {
    const m = /^(\d{4})-\d{2}-\d{2}/.exec(existingDob.trim());
    if (m) return `${m[1]}-${mmdd}`;
  }
  return `1995-${mmdd}`;
}

async function applyStandardRoofsHierarchyAndBirthdays(companyId: string, companyUnit: string): Promise<number> {
  let ceo = await prisma.employeeOrLabour.findFirst({
    where: {
      companyId,
      companyUnit,
      OR: [{ employeeCode: "SR-CEO" }, { name: { contains: "Prabhakaran", mode: "insensitive" } }],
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
        companyId,
        companyUnit,
        status: "ACTIVE",
        employmentStatus: "ACTIVE",
        active: true,
        isActive: true,
        reportingManagerId: null,
        secondaryManagerId: null,
      },
    });
  } else {
    ceo = await prisma.employeeOrLabour.update({
      where: { id: ceo.id },
      data: {
        designation: "CEO",
        role: "CEO",
        status: "ACTIVE",
        employmentStatus: "ACTIVE",
        active: true,
        isActive: true,
        reportingManagerId: null,
        secondaryManagerId: null,
        reportingManagerCode: null,
      },
    });
  }

  let ravi = await prisma.employeeOrLabour.findFirst({
    where: {
      companyId,
      companyUnit,
      OR: [{ employeeCode: "SR-CTO" }, { employeeCode: "SRE-014" }, { name: { equals: "Ravi", mode: "insensitive" } }],
    },
  });
  if (!ravi) {
    ravi = await prisma.employeeOrLabour.create({
      data: {
        employeeCode: "SR-CTO",
        empCode: "SR-CTO",
        name: "Ravi",
        designation: "CTO",
        role: "CTO",
        category: "OFFICE_STAFF",
        companyId,
        companyUnit,
        status: "ACTIVE",
        employmentStatus: "ACTIVE",
        active: true,
        isActive: true,
        reportingManagerId: null,
        secondaryManagerId: null,
      },
    });
  } else {
    ravi = await prisma.employeeOrLabour.update({
      where: { id: ravi.id },
      data: {
        employeeCode: "SR-CTO",
        empCode: "SR-CTO",
        designation: "CTO",
        role: "CTO",
        category: "OFFICE_STAFF",
        status: "ACTIVE",
        employmentStatus: "ACTIVE",
        active: true,
        isActive: true,
        reportingManagerId: null,
        secondaryManagerId: null,
        reportingManagerCode: null,
      },
    });
  }

  const all = await prisma.employeeOrLabour.findMany({
    where: { companyId, companyUnit, employmentStatus: { not: "RELIEVED" } },
    select: { id: true, employeeCode: true, name: true, category: true, dob: true },
  });

  const byCode = new Map(all.map((e) => [(e.employeeCode || "").toUpperCase(), e]));
  const findByCodeOrName = (code: string, nameSub: string) =>
    byCode.get(code.toUpperCase()) ||
    all.find((e) => e.name.toLowerCase().includes(nameSub.toLowerCase()));

  const gowri = findByCodeOrName("SRE-009", "gowri");
  const sivakumar = findByCodeOrName("SRE-005", "sivakumar");
  const thiyagu = findByCodeOrName("SRE-001", "thiyagu");
  const periyasamy = findByCodeOrName("SRE-003", "periyasamy");
  const monika = findByCodeOrName("SRE-002", "monika");
  const sabari = findByCodeOrName("SRE-004", "sabari");
  const sriMani = findByCodeOrName("SRE-006", "manikandan");
  const kaviya = findByCodeOrName("SRE-010", "kaviya");
  const adhi = findByCodeOrName("SRE-008", "adhi");
  const kavin = findByCodeOrName("SRE-007", "kavin");

  const updates: Promise<any>[] = [];
  updates.push(
    prisma.employeeOrLabour.updateMany({
      where: { companyId, companyUnit },
      data: { reportingManagerCode: null },
    })
  );

  if (gowri) {
    updates.push(
      prisma.employeeOrLabour.update({
        where: { id: gowri.id },
        data: {
          reportingManagerId: ceo.id,
          secondaryManagerId: ravi.id,
          designation: "Senior Manager",
          role: "Senior Manager",
        },
      })
    );
  }

  if (sivakumar) {
    updates.push(
      prisma.employeeOrLabour.update({
        where: { id: sivakumar.id },
        data: {
          reportingManagerId: gowri?.id || ceo.id,
          secondaryManagerId: ravi.id,
          designation: "Manager",
          role: "Manager",
        },
      })
    );
  }

  if (thiyagu && sivakumar) {
    updates.push(
      prisma.employeeOrLabour.update({
        where: { id: thiyagu.id },
        data: {
          reportingManagerId: sivakumar.id,
          secondaryManagerId: gowri?.id || null,
          designation: "Supervisor",
          role: "Supervisor",
        },
      })
    );
  }

  if (periyasamy && sivakumar) {
    updates.push(
      prisma.employeeOrLabour.update({
        where: { id: periyasamy.id },
        data: {
          reportingManagerId: sivakumar.id,
          secondaryManagerId: null,
          designation: "Project Lead & Accountant",
          role: "Project Lead & Accountant",
        },
      })
    );
  }
  if (monika && sivakumar) {
    updates.push(
      prisma.employeeOrLabour.update({
        where: { id: monika.id },
        data: {
          reportingManagerId: sivakumar.id,
          secondaryManagerId: null,
          designation: "HR",
          role: "HR",
        },
      })
    );
  }
  if (sabari && sivakumar) {
    updates.push(
      prisma.employeeOrLabour.update({
        where: { id: sabari.id },
        data: {
          reportingManagerId: sivakumar.id,
          secondaryManagerId: null,
          designation: "Digital Marketer",
          role: "Digital Marketer",
        },
      })
    );
  }

  if (sriMani) {
    updates.push(
      prisma.employeeOrLabour.update({
        where: { id: sriMani.id },
        data: {
          reportingManagerId: ceo.id,
          secondaryManagerId: null,
          designation: "Team Lead - Technical Team & AI Project Lead",
          role: "Team Lead - Technical Team & AI Project Lead",
        },
      })
    );
  }

  if (adhi && sriMani) {
    updates.push(
      prisma.employeeOrLabour.update({
        where: { id: adhi.id },
        data: {
          reportingManagerId: sriMani.id,
          secondaryManagerId: null,
          designation: "AI Engineer",
          role: "AI Engineer",
        },
      })
    );
  }
  if (kavin && sriMani) {
    updates.push(
      prisma.employeeOrLabour.update({
        where: { id: kavin.id },
        data: {
          reportingManagerId: sriMani.id,
          secondaryManagerId: null,
          designation: "AI Engineer",
          role: "AI Engineer",
        },
      })
    );
  }
  if (kaviya && sriMani) {
    updates.push(
      prisma.employeeOrLabour.update({
        where: { id: kaviya.id },
        data: {
          name: "Kaviya",
          reportingManagerId: sriMani.id,
          secondaryManagerId: null,
          designation: "AI Engineer & Inventory Management",
          role: "AI Engineer & Inventory Management",
        },
      })
    );
  }

  const fieldWorkers = all.filter((e) => e.category === "TAMIL_LABOUR" || e.category === "HINDI_LABOUR");
  if (fieldWorkers.length > 0) {
    updates.push(
      prisma.employeeOrLabour.updateMany({
        where: { id: { in: fieldWorkers.map((f) => f.id) } },
        data: {
          reportingManagerId: sivakumar?.id || gowri?.id || ceo.id,
          secondaryManagerId: gowri?.id || null,
        },
      })
    );
  }

  for (const item of STANDARD_ROOFS_DOBS) {
    const emp = findByCodeOrName(item.code, item.nameSub);
    if (emp) {
      const targetDob = mergeDobMonthDay(emp.dob, item.mmdd);
      if (emp.dob !== targetDob) {
        updates.push(
          prisma.employeeOrLabour.update({
            where: { id: emp.id },
            data: { dob: targetDob },
          })
        );
      }
    }
  }

  await Promise.all(updates);
  return updates.length;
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
    if (tenant.companyId === STANDARD_ROOFS_COMPANY_ID && tenant.companyUnit === "STANDARD_ROOFS") {
      const checkRows = await prisma.employeeOrLabour.findMany({
        where: {
          companyId: tenant.companyId,
          companyUnit: tenant.companyUnit,
          employeeCode: { in: ["SR-CEO", "SR-CTO", "SRE-014", "SRE-001", "SRE-003", "SRE-004", "SRE-006", "SRE-009", "SRE-010"] },
        },
        select: { id: true, employeeCode: true, status: true, designation: true, reportingManagerId: true, dob: true },
      });
      const raviRow = checkRows.find((r) => r.employeeCode === "SR-CTO") || checkRows.find((r) => r.employeeCode === "SRE-014");
      const ceoRow = checkRows.find((r) => r.employeeCode === "SR-CEO");
      const thiyaguRow = checkRows.find((r) => r.employeeCode === "SRE-001");
      const periyasamyRow = checkRows.find((r) => r.employeeCode === "SRE-003");
      const sabariRow = checkRows.find((r) => r.employeeCode === "SRE-004");
      const sriManiRow = checkRows.find((r) => r.employeeCode === "SRE-006");
      const gowriRow = checkRows.find((r) => r.employeeCode === "SRE-009");
      const kaviyaRow = checkRows.find((r) => r.employeeCode === "SRE-010");
      const needsSync =
        !ceoRow ||
        !raviRow ||
        raviRow.employeeCode !== "SR-CTO" ||
        raviRow.status !== "ACTIVE" ||
        raviRow.reportingManagerId !== null ||
        (thiyaguRow && !thiyaguRow.reportingManagerId) ||
        (sriManiRow && ceoRow && (sriManiRow.reportingManagerId !== ceoRow.id || sriManiRow.designation !== "Team Lead - Technical Team & AI Project Lead")) ||
        (periyasamyRow && periyasamyRow.designation !== "Project Lead & Accountant") ||
        (sabariRow && sabariRow.designation !== "Digital Marketer") ||
        (kaviyaRow && kaviyaRow.designation !== "AI Engineer & Inventory Management") ||
        (gowriRow && !gowriRow.dob);
      if (needsSync) {
        await applyStandardRoofsHierarchyAndBirthdays(tenant.companyId, tenant.companyUnit);
      }
    }

    const [employees, contractors] = await Promise.all([
      prisma.employeeOrLabour.findMany({
      where: {
        companyId: tenant.companyId,
        companyUnit: tenant.companyUnit,
        employmentStatus: { not: "RELIEVED" },
        status: { in: ["ACTIVE", "ORG_BRANCH"] },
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
        secondaryManagerId: true,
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
      secondaryManagerId: e.secondaryManagerId || null,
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
    }, { headers: NO_CACHE_HEADERS });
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

    const updatedCount = await applyStandardRoofsHierarchyAndBirthdays(tenant.companyId, tenant.companyUnit);
    await ensureAjayConvertedToContractor(tenant.companyId, tenant.companyUnit, true);
    return NextResponse.json({ success: true, updatedCount });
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
    const hasPrimary = Object.prototype.hasOwnProperty.call(body || {}, "reportingManagerId");
    const hasSecondary = Object.prototype.hasOwnProperty.call(body || {}, "secondaryManagerId");
    const reportingManagerId =
      typeof body?.reportingManagerId === "string" && body.reportingManagerId.trim()
        ? body.reportingManagerId.trim()
        : null;
    const secondaryManagerId =
      typeof body?.secondaryManagerId === "string" && body.secondaryManagerId.trim()
        ? body.secondaryManagerId.trim()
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

    if (hasPrimary && reportingManagerId) {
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

    if (hasSecondary && secondaryManagerId) {
      if (secondaryManagerId === employeeId) {
        return NextResponse.json({ success: false, error: "Cannot assign self as secondary manager." }, { status: 400 });
      }
      const secExists = employees.some((e) => e.id === secondaryManagerId);
      if (!secExists) {
        return NextResponse.json({ success: false, error: "Secondary manager not found" }, { status: 404 });
      }
    }

    const updateData: { reportingManagerId?: string | null; secondaryManagerId?: string | null } = {};
    if (hasPrimary) updateData.reportingManagerId = reportingManagerId;
    if (hasSecondary) updateData.secondaryManagerId = secondaryManagerId;

    const updated = await prisma.employeeOrLabour.update({
      where: { id: employeeId },
      data: updateData,
      select: { id: true, reportingManagerId: true, secondaryManagerId: true },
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


export async function PUT(req: NextRequest) {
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
    if (!tenant.companyId) {
      return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
    }

    const body = await req.json();
    const name = typeof body?.name === "string" ? body.name.trim() : "";
    const branchType = typeof body?.branchType === "string" ? body.branchType.trim() : "Department Branch";
    const reportingManagerId =
      typeof body?.reportingManagerId === "string" && body.reportingManagerId.trim()
        ? body.reportingManagerId.trim()
        : null;

    if (!name) {
      return NextResponse.json({ success: false, error: "Branch name is required." }, { status: 400 });
    }

    const existingBranches = await prisma.employeeOrLabour.findMany({
      where: { employeeCode: { startsWith: "BRN-" } },
      select: { employeeCode: true },
    });
    let maxNum = 0;
    for (const r of existingBranches) {
      const m = /^BRN-(d+)$/i.exec(r.employeeCode || "");
      if (m) maxNum = Math.max(maxNum, Number(m[1]));
    }
    const branchCode = `BRN-${String(maxNum + 1).padStart(3, "0")}`;

    const branch = await prisma.employeeOrLabour.create({
      data: {
        employeeCode: branchCode,
        empCode: branchCode,
        name,
        designation: branchType || "Department Branch",
        role: branchType || "Department Branch",
        category: "ORG_BRANCH",
        status: "ORG_BRANCH",
        employmentStatus: "ACTIVE",
        active: true,
        isActive: true,
        companyId: tenant.companyId,
        companyUnit: tenant.companyUnit,
        reportingManagerId,
      },
      select: { id: true, employeeCode: true, name: true, role: true, category: true, reportingManagerId: true },
    });

    return NextResponse.json({ success: true, branch });
  } catch (err: any) {
    console.error("[PUT /api/labour/org-chart] Error:", err);
    return NextResponse.json({ success: false, error: err?.message || "Failed to create branch" }, { status: 500 });
  }
}
