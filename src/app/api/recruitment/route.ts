import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getActiveTenantContext } from "@/lib/tenant";
import { requireTrialWriteAccess } from "@/lib/trial";
import { NO_CACHE_HEADERS } from "@/lib/noCache";

export const dynamic = "force-dynamic";

async function allocateNextFreeEmployeeCode(category: string): Promise<string> {
  const prefix = category === "OFFICE_STAFF" ? "SRE-" : "SRL-";
  const rows = await prisma.employeeOrLabour.findMany({
    where: { employeeCode: { startsWith: prefix, mode: "insensitive" } },
    select: { employeeCode: true },
  });
  const used = new Set<number>();
  for (const r of rows) {
    const m = new RegExp(`^${prefix}(\\d+)$`, "i").exec(String(r.employeeCode || "").trim());
    if (m) used.add(parseInt(m[1], 10));
  }
  let n = 1;
  while (used.has(n)) n++;
  return `${prefix}${String(n).padStart(3, "0")}`;
}

export async function GET() {
  try {
    const tenant = await getActiveTenantContext();
    if (!tenant.userId) {
      return NextResponse.json({ success: false, error: "Authentication required." }, { status: 401 });
    }
    const openings = await prisma.jobOpening.findMany({
      where: { companyId: tenant.companyId },
      include: {
        applicants: { orderBy: { createdAt: "desc" } },
      },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json(
      {
        success: true,
        openings: openings.map((o) => ({
          ...o,
          applicants: o.applicants.map((a) => ({
            ...a,
            expectedPay: a.expectedPay ? Number(a.expectedPay) : null,
          })),
        })),
      },
      { headers: NO_CACHE_HEADERS }
    );
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || "Failed to load recruitment" }, { status: 500 });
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

    if (body.type === "APPLICANT") {
      const jobOpeningId = String(body.jobOpeningId || "");
      const name = String(body.name || "").trim();
      if (!jobOpeningId || !name) {
        return NextResponse.json({ success: false, error: "Job opening and applicant name are required." }, { status: 400 });
      }
      const opening = await prisma.jobOpening.findFirst({ where: { id: jobOpeningId, companyId: tenant.companyId } });
      if (!opening) {
        return NextResponse.json({ success: false, error: "Job opening not found." }, { status: 404 });
      }
      const applicant = await prisma.jobApplicant.create({
        data: {
          companyId: tenant.companyId,
          jobOpeningId,
          name,
          phone: body.phone ? String(body.phone).trim() : null,
          email: body.email ? String(body.email).trim() : null,
          experience: body.experience ? String(body.experience).trim() : null,
          expectedPay: body.expectedPay ? Number(body.expectedPay).toFixed(2) : null,
          stage: body.stage || "APPLIED",
          notes: body.notes ? String(body.notes).trim() : null,
        },
      });
      return NextResponse.json({ success: true, applicant }, { status: 201 });
    }

    if (body.action === "hire" && body.applicantId) {
      const applicant = await prisma.jobApplicant.findFirst({
        where: { id: String(body.applicantId), companyId: tenant.companyId },
        include: { jobOpening: true },
      });
      if (!applicant) {
        return NextResponse.json({ success: false, error: "Applicant not found." }, { status: 404 });
      }
      if (applicant.hiredEmpId) {
        return NextResponse.json({ success: true, employeeId: applicant.hiredEmpId, alreadyHired: true });
      }
      const cat = applicant.jobOpening.category || "OFFICE_STAFF";
      const code = await allocateNextFreeEmployeeCode(cat);
      const isOffice = cat === "OFFICE_STAFF";
      const payVal = Number(applicant.expectedPay || (isOffice ? 15000 : 800));
      const emp = await prisma.employeeOrLabour.create({
        data: {
          employeeCode: code,
          empCode: code,
          name: applicant.name,
          phone: applicant.phone,
          designation: applicant.jobOpening.title,
          role: applicant.jobOpening.title,
          category: cat,
          roleType: isOffice ? "PERMANENT_STAFF" : "DAILY_LABOUR",
          payCycle: isOffice ? "MONTHLY" : "DAILY",
          monthlySalary: isOffice ? payVal.toFixed(2) : undefined,
          dailyWage: !isOffice ? payVal.toFixed(2) : undefined,
          companyId: tenant.companyId,
          companyUnit: tenant.companyUnit,
          status: "ACTIVE",
          employmentStatus: "ACTIVE",
          active: true,
          isActive: true,
          dateOfJoining: new Date(),
        },
      });
      await prisma.jobApplicant.update({
        where: { id: applicant.id },
        data: { stage: "HIRED", hiredEmpId: emp.id },
      });
      return NextResponse.json({ success: true, employee: emp });
    }

    const title = String(body.title || "").trim();
    if (!title) {
      return NextResponse.json({ success: false, error: "Job title is required." }, { status: 400 });
    }
    const opening = await prisma.jobOpening.create({
      data: {
        companyId: tenant.companyId,
        title,
        department: body.department || "Site Operations",
        category: body.category || "OFFICE_STAFF",
        location: body.location || "Erode",
        openings: Math.max(1, Number(body.openings || 1)),
        salaryRange: body.salaryRange ? String(body.salaryRange).trim() : null,
        status: body.status || "OPEN",
        description: body.description ? String(body.description).trim() : null,
      },
    });
    return NextResponse.json({ success: true, opening }, { status: 201 });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || "Failed to save recruitment record" }, { status: 500 });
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
    if (body.type === "APPLICANT") {
      const id = String(body.id || "");
      const existing = await prisma.jobApplicant.findFirst({ where: { id, companyId: tenant.companyId } });
      if (!existing) return NextResponse.json({ success: false, error: "Applicant not found." }, { status: 404 });
      const updated = await prisma.jobApplicant.update({
        where: { id },
        data: {
          ...(body.stage !== undefined ? { stage: String(body.stage) } : {}),
          ...(body.notes !== undefined ? { notes: body.notes ? String(body.notes).trim() : null } : {}),
        },
      });
      return NextResponse.json({ success: true, applicant: updated });
    }

    const id = String(body.id || "");
    const existing = await prisma.jobOpening.findFirst({ where: { id, companyId: tenant.companyId } });
    if (!existing) return NextResponse.json({ success: false, error: "Opening not found." }, { status: 404 });
    const updated = await prisma.jobOpening.update({
      where: { id },
      data: {
        ...(body.status !== undefined ? { status: String(body.status) } : {}),
        ...(body.openings !== undefined ? { openings: Math.max(1, Number(body.openings)) } : {}),
      },
    });
    return NextResponse.json({ success: true, opening: updated });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || "Failed to update recruitment" }, { status: 500 });
  }
}
