import { requireTrialWriteAccess } from "@/lib/trial";
import { isOwnerPerson } from "@/lib/workforceOrg";
async function nextFreeEmployeeCode(db: any, requested: string | null | undefined, prefix: string): Promise<string> {
  const clean = typeof requested === "string" ? requested.trim() : "";
  if (clean) {
    const taken = await db.employeeOrLabour.findUnique({ where: { employeeCode: clean }, select: { id: true } });
    if (!taken) return clean;
  }
  const rows = await db.employeeOrLabour.findMany({
    where: { employeeCode: { startsWith: prefix } },
    select: { employeeCode: true },
  });
  let max = 0;
  for (const r of rows) {
    const m = /^([A-Z]+-)(\d+)$/i.exec(r.employeeCode || "");
    if (m && m[1].toUpperCase() === prefix.toUpperCase()) {
      max = Math.max(max, Number(m[2]));
    }
  }
  return `${prefix}${String(max + 1).padStart(3, "0")}`;
}

import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { toDecimal } from "@/lib/decimal";
import { resolveUploadFile } from "@/lib/uploadPaths";
import { isR2Configured } from "@/lib/r2Storage";

function checkKycFileExists(url?: string | null): boolean {
  if (!url) return false;
  if (isR2Configured()) return true;
  if (url.startsWith("/api/files/")) {
    const segments = url.replace(/^\/api\/files\//, "").split("?")[0].split("/").filter(Boolean);
    if (segments.length === 0) return false;
    return resolveUploadFile(segments).found;
  }
  return true;
}
import { serverCache, invalidateRouteCache } from "@/lib/cache";
import {
  syncEmployeeToOpenDraftRuns,
  computeAttendanceBreakdownMap,
  computeMonthWorkingDaysInfo,
  getTodayISTDateString,
} from "@/lib/payrollAttendanceSync";
import { isInternalWorkforceFullAccessEmail } from "@/lib/auth";
import { getActiveTenantContext } from "@/lib/tenant";
import { recordAttendanceAuditAndNotify } from "@/lib/attendanceActivity";
import { ensureAjayConvertedToContractor } from "@/lib/ajayContractorMigration";

export const dynamic = "force-dynamic";

function maskLast4(val: string | null | undefined, prefix = "••••"): string | null {
  if (!val) return null;
  const clean = String(val).trim();
  if (!clean) return null;
  if (clean.length <= 4) return clean;
  return `${prefix}${clean.slice(-4)}`;
}

function isMaskedValue(val: unknown): boolean {
  if (typeof val !== "string") return false;
  return val.includes("•") || val.toUpperCase().includes("XXXX");
}

function parseMonthDay(raw: string | Date | null | undefined): { month: number; day: number; year?: number } | null {
  if (!raw) return null;
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return { month: raw.getUTCMonth() + 1, day: raw.getUTCDate(), year: raw.getUTCFullYear() };
  }
  const s = String(raw).trim();
  if (!s) return null;
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
  if (m) return { year: Number(m[1]), month: Number(m[2]), day: Number(m[3]) };
  m = /^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})/.exec(s);
  if (m) {
    const yr = m[3].length === 2 ? 1900 + Number(m[3]) : Number(m[3]);
    return { day: Number(m[1]), month: Number(m[2]), year: yr };
  }
  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) {
    return { month: parsed.getUTCMonth() + 1, day: parsed.getUTCDate(), year: parsed.getUTCFullYear() };
  }
  return null;
}

function daysUntilNextOccurrence(month: number, day: number, now: Date): { daysUntil: number; targetYear: number } | null {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const todayUTC = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  let yr = now.getUTCFullYear();
  let candidate = Date.UTC(yr, month - 1, day);
  if (candidate < todayUTC) {
    yr += 1;
    candidate = Date.UTC(yr, month - 1, day);
  }
  return { daysUntil: Math.round((candidate - todayUTC) / 86400000), targetYear: yr };
}

async function computeOrgKycMetrics(companyId: string, companyUnit: string) {
  const [activeEmployees, activeContractors] = await Promise.all([
    prisma.employeeOrLabour.findMany({
      where: { companyId, companyUnit, status: "ACTIVE", employmentStatus: { not: "RELIEVED" } },
      select: {
        id: true,
        name: true,
        employeeCode: true,
        category: true,
        companyUnit: true,
        dob: true,
        dateOfJoining: true,
        policySigned: true,
        aadhaarNumber: true,
        panNumber: true,
        drivingLicenseNumber: true,
        bankAccountNo: true,
        bankAccountNumber: true,
        bankIfsc: true,
        ifscCode: true,
        aadhaarDocUrl: true,
        panDocUrl: true,
        drivingLicenseDocUrl: true,
        bankPassbookDoc: true,
        edu10thDoc: true,
        edu12thDoc: true,
        eduDegreeDoc: true,
        experienceLetterDoc: true,
        photoUrl: true,
        kycDocumentsJson: true,
      },
    }),
    prisma.contractor.findMany({
      where: { companyId, status: "ACTIVE" },
      select: {
        code: true,
        aadhaarNumber: true,
        panNumber: true,
        bankAccountNo: true,
        bankIfsc: true,
        ifscCode: true,
      },
    }),
  ]);

  type Bucket = { count: number; verifiedDocs: number; full: number; partial: number; pending: number };
  const mkBucket = (): Bucket => ({ count: 0, verifiedDocs: 0, full: 0, partial: 0, pending: 0 });
  const buckets = {
    srOffice: mkBucket(),
    tamil: mkBucket(),
    hindi: mkBucket(),
    contractor: mkBucket(),
  };

  const addDocsToBucket = (b: Bucket, hasId: boolean, hasBank: boolean, hasSoft: boolean) => {
    b.count += 1;
    const docs = (hasId ? 1 : 0) + (hasBank ? 1 : 0) + (hasSoft ? 1 : 0);
    b.verifiedDocs += docs;
    if (docs === 3) b.full += 1;
    else if (docs > 0) b.partial += 1;
    else b.pending += 1;
  };

  let policySignedCount = 0;
  const now = new Date();
  const upcomingMilestones: Array<{
    id: string;
    name: string;
    employeeCode: string;
    type: "Birthday" | "Work Anniversary";
    dateLabel: string;
    daysUntil: number;
    years?: number;
  }> = [];

  for (const e of activeEmployees) {
    if (e.policySigned) policySignedCount += 1;
    const dobParsed = parseMonthDay(e.dob);
    if (dobParsed) {
      const nextBday = daysUntilNextOccurrence(dobParsed.month, dobParsed.day, now);
      if (nextBday && nextBday.daysUntil <= 30) {
        const dt = new Date(Date.UTC(nextBday.targetYear, dobParsed.month - 1, dobParsed.day));
        upcomingMilestones.push({
          id: `${e.id}-bday`,
          name: e.name,
          employeeCode: e.employeeCode,
          type: "Birthday",
          dateLabel: dt.toLocaleDateString("en-IN", { day: "2-digit", month: "short", timeZone: "UTC" }),
          daysUntil: nextBday.daysUntil,
        });
      }
    }
    const dojParsed = parseMonthDay(e.dateOfJoining);
    if (dojParsed) {
      const nextAnniv = daysUntilNextOccurrence(dojParsed.month, dojParsed.day, now);
      if (nextAnniv && nextAnniv.daysUntil <= 30) {
        const years = dojParsed.year ? Math.max(0, nextAnniv.targetYear - dojParsed.year) : 0;
        if (years >= 1) {
          const dt = new Date(Date.UTC(nextAnniv.targetYear, dojParsed.month - 1, dojParsed.day));
          upcomingMilestones.push({
            id: `${e.id}-anniv`,
            name: e.name,
            employeeCode: e.employeeCode,
            type: "Work Anniversary",
            dateLabel: dt.toLocaleDateString("en-IN", { day: "2-digit", month: "short", timeZone: "UTC" }),
            daysUntil: nextAnniv.daysUntil,
            years,
          });
        }
      }
    }
    let hasVaultDocs = false;
    if (e.kycDocumentsJson) {
      try {
        const parsed = JSON.parse(e.kycDocumentsJson);
        if (Array.isArray(parsed) && parsed.length > 0) hasVaultDocs = true;
      } catch {}
    }
    const hasId = Boolean(e.aadhaarNumber || e.panNumber || e.drivingLicenseNumber);
    const hasBank = Boolean((e.bankAccountNo || e.bankAccountNumber) && (e.bankIfsc || e.ifscCode));
    const hasSoft = Boolean(
      e.aadhaarDocUrl ||
        e.panDocUrl ||
        e.drivingLicenseDocUrl ||
        e.bankPassbookDoc ||
        e.edu10thDoc ||
        e.edu12thDoc ||
        e.eduDegreeDoc ||
        e.experienceLetterDoc ||
        e.photoUrl ||
        hasVaultDocs
    );

    if (e.category === "OFFICE_STAFF") {
      addDocsToBucket(buckets.srOffice, hasId, hasBank, hasSoft);
    } else if (e.category === "TAMIL_LABOUR") {
      addDocsToBucket(buckets.tamil, hasId, hasBank, hasSoft);
    } else if (e.category === "HINDI_LABOUR") {
      addDocsToBucket(buckets.hindi, hasId, hasBank, hasSoft);
    }
  }

  for (const c of activeContractors) {
    const hasId = Boolean(c.aadhaarNumber || c.panNumber);
    const hasBank = Boolean(c.bankAccountNo && (c.bankIfsc || c.ifscCode));
    const hasSoft = Boolean(c.aadhaarNumber && c.panNumber);
    addDocsToBucket(buckets.contractor, hasId, hasBank, hasSoft);
  }

  upcomingMilestones.sort((a, b) => a.daysUntil - b.daysUntil);
  const pct = (b: Bucket) => (b.count > 0 ? Math.round((b.verifiedDocs / (b.count * 3)) * 100) : 0);
  const allBuckets = Object.values(buckets);
  const totalCount = allBuckets.reduce((s, b) => s + b.count, 0);
  const totalVerifiedDocs = allBuckets.reduce((s, b) => s + b.verifiedDocs, 0);
  const fullCount = allBuckets.reduce((s, b) => s + b.full, 0);
  const partialCount = allBuckets.reduce((s, b) => s + b.partial, 0);
  const pendingCount = allBuckets.reduce((s, b) => s + b.pending, 0);
  const empTotal = activeEmployees.length;
  return {
    kycHealth: {
      srOffice: pct(buckets.srOffice),
      tamil: pct(buckets.tamil),
      hindi: pct(buckets.hindi),
      contractor: pct(buckets.contractor),
    },
    kycSummary: {
      full: fullCount,
      partial: partialCount,
      pending: pendingCount,
      verifiedCount: fullCount + partialCount,
      totalCount,
      percent: totalCount > 0 ? Math.round((totalVerifiedDocs / (totalCount * 3)) * 100) : 0,
    },
    policyStats: {
      signed: policySignedCount,
      total: empTotal,
      percent: empTotal > 0 ? Math.round((policySignedCount / empTotal) * 100) : 0,
    },
    upcomingMilestones,
  };
}

export async function GET(request: Request) {
  try {
    const tenant = await getActiveTenantContext();
    if (!tenant.userId) {
      return NextResponse.json({ success: false, error: "Authentication required." }, { status: 401 });
    }
    const { searchParams } = new URL(request.url);
    const category = searchParams.get("category"); // OFFICE_STAFF, TAMIL_LABOUR, HINDI_LABOUR, CONTRACTOR_TEAM
    const status = searchParams.get("status") || "ACTIVE"; // ACTIVE, ARCHIVED, ALL
    const search = searchParams.get("search")?.toLowerCase().trim();

    if (tenant.companyUnit === "STANDARD_ROOFS") {
      await ensureAjayConvertedToContractor(tenant.companyId, tenant.companyUnit);
    }

    // Contractors handling (strictly scoped by tenant.companyId)
    if (category === "CONTRACTOR_TEAM" || category === "CONTRACTOR") {
      const [
        contractors,
        srOfficeCount,
        tamilCount,
        hindiCount,
        contractorCount,
        srOfficeActiveCount,
        tamilActiveCount,
        hindiActiveCount,
        kycMetrics,
      ] = await Promise.all([
        prisma.contractor.findMany({
          where: {
            companyId: tenant.companyId,
            ...(status !== "ALL" ? { status } : {}),
            ...(search
              ? {
                  OR: [
                    { name: { contains: search, mode: "insensitive" } },
                    { code: { contains: search, mode: "insensitive" } },
                    { phone: { contains: search, mode: "insensitive" } },
                  ],
                }
              : {}),
          },
          include: {
            dailyLogs: {
              orderBy: { date: "desc" },
              take: 10,
            },
            milestones: true,
          },
          orderBy: { code: "asc" },
        }),
        prisma.employeeOrLabour.count({ where: { companyId: tenant.companyId, companyUnit: tenant.companyUnit, status: "ACTIVE", category: "OFFICE_STAFF" } }),
        prisma.employeeOrLabour.count({ where: { companyId: tenant.companyId, companyUnit: tenant.companyUnit, status: "ACTIVE", category: "TAMIL_LABOUR" } }),
        prisma.employeeOrLabour.count({ where: { companyId: tenant.companyId, companyUnit: tenant.companyUnit, status: "ACTIVE", category: "HINDI_LABOUR" } }),
        prisma.contractor.count({ where: { companyId: tenant.companyId, status: "ACTIVE" } }),
        prisma.employeeOrLabour.count({ where: { companyId: tenant.companyId, companyUnit: tenant.companyUnit, status: "ACTIVE", category: "OFFICE_STAFF", isActive: true, employmentStatus: "ACTIVE" } }),
        prisma.employeeOrLabour.count({ where: { companyId: tenant.companyId, companyUnit: tenant.companyUnit, status: "ACTIVE", category: "TAMIL_LABOUR", isActive: true, employmentStatus: "ACTIVE" } }),
        prisma.employeeOrLabour.count({ where: { companyId: tenant.companyId, companyUnit: tenant.companyUnit, status: "ACTIVE", category: "HINDI_LABOUR", isActive: true, employmentStatus: "ACTIVE" } }),
        computeOrgKycMetrics(tenant.companyId, tenant.companyUnit),
      ]);

      const currentMonthIST = getTodayISTDateString().slice(0, 7);
      const monthInfo = await computeMonthWorkingDaysInfo(currentMonthIST, "FULL", tenant.companyId);
      const monthStart = new Date(`${currentMonthIST}-01T00:00:00.000Z`);
      const contractorCodes = contractors.map((c) => c.code).filter((x): x is string => Boolean(x));
      const linkedEmpRows =
        contractorCodes.length > 0
          ? await prisma.employeeOrLabour.findMany({
              where: { companyId: tenant.companyId, employeeCode: { in: contractorCodes } },
              select: {
                id: true,
                employeeCode: true,
                reportingManagerId: true,
                secondaryManagerId: true,
                reportingManager: { select: { id: true, name: true, employeeCode: true, designation: true } },
                secondaryManager: { select: { id: true, name: true, employeeCode: true, designation: true } },
              },
            })
          : [];
      const linkedByCode = new Map(linkedEmpRows.map((e) => [e.employeeCode, e]));

      const enrichedContractors = contractors.map((c) => {
        const linked = c.code ? linkedByCode.get(c.code) : undefined;
        const activeLogDates = new Set(
          (c.dailyLogs || [])
            .filter((l) => l.date >= monthStart && (l.headcount || 0) > 0)
            .map((l) => l.date.toISOString().slice(0, 10))
        );
        const totalDays = monthInfo.scheduledWorkingDays || 24;
        const markedDays = activeLogDates.size;
        return {
          ...c,
          attendanceRate: {
            markedDays,
            totalDays,
            percent: totalDays > 0 ? Math.min(100, Math.round((markedDays / totalDays) * 100)) : 0,
            month: currentMonthIST,
          },
        };
      });

      return NextResponse.json({
        success: true,
        labourers: enrichedContractors,
        isContractor: true,
        canRevealSalaries: tenant.isSuperAdmin,
        activeCompany: {
          id: tenant.companyId,
          code: tenant.companyCode,
          name: tenant.companyName,
          tagline: tenant.companyTagline,
        },
        segmentCounts: {
          srOffice: srOfficeCount,
          tamil: tamilCount,
          hindi: hindiCount,
          contractor: contractorCount,
          srOfficeActive: srOfficeActiveCount,
          tamilActive: tamilActiveCount,
          hindiActive: hindiActiveCount,
          contractorActive: contractorCount,
          total: srOfficeCount + tamilCount + hindiCount + contractorCount,
          totalActive: srOfficeActiveCount + tamilActiveCount + hindiActiveCount + contractorCount,
        },
        kycHealth: kycMetrics.kycHealth,
        kycSummary: kycMetrics.kycSummary,
        policyStats: kycMetrics.policyStats,
        upcomingMilestones: kycMetrics.upcomingMilestones,
      }, { headers: { "Cache-Control": "no-store, no-cache, must-revalidate", Pragma: "no-cache" } });
    }

    const where: any = {
      companyId: tenant.companyId,
      companyUnit: tenant.companyUnit,
      category: { not: "ORG_BRANCH" },
    };
    if (status !== "ALL") where.status = status;
    else where.status = { not: "ORG_BRANCH" };
    if (category) where.category = category;

    if (search) {
      where.OR = [
        { name: { contains: search, mode: "insensitive" } },
        { employeeCode: { contains: search, mode: "insensitive" } },
        { empCode: { contains: search, mode: "insensitive" } },
        { phone: { contains: search, mode: "insensitive" } },
        { aadhaarNumber: { contains: search, mode: "insensitive" } },
        { panNumber: { contains: search, mode: "insensitive" } },
        { drivingLicenseNumber: { contains: search, mode: "insensitive" } },
        { designation: { contains: search, mode: "insensitive" } },
        { role: { contains: search, mode: "insensitive" } },
        { tradeSpecialty: { contains: search, mode: "insensitive" } },
      ];
    }

    const isSuperAdmin = tenant.isSuperAdmin;

    const [
      rawLabourers,
      srOfficeCount,
      tamilCount,
      hindiCount,
      contractorCount,
      srOfficeActiveCount,
      tamilActiveCount,
      hindiActiveCount,
      kycMetrics,
    ] = await Promise.all([
      prisma.employeeOrLabour.findMany({
        where,
        include: {
          attendances: {
            orderBy: { date: "desc" },
            take: 5,
          },
          advances: {
            orderBy: { date: "desc" },
            take: 5,
          },
          musters: {
            orderBy: { periodEnd: "desc" },
            take: 5,
          },
          performanceReviews: {
            orderBy: { month: "desc" },
            take: 3,
          },
          reportingManager: {
            select: { id: true, name: true, employeeCode: true, designation: true },
          },
          secondaryManager: {
            select: { id: true, name: true, employeeCode: true, designation: true },
          },
        },
        orderBy: [
          { companyUnit: "desc" },
          { employeeCode: "asc" },
        ],
      }),
      prisma.employeeOrLabour.count({ where: { companyId: tenant.companyId, companyUnit: tenant.companyUnit, status: "ACTIVE", category: "OFFICE_STAFF" } }),
      prisma.employeeOrLabour.count({ where: { companyId: tenant.companyId, companyUnit: tenant.companyUnit, status: "ACTIVE", category: "TAMIL_LABOUR" } }),
      prisma.employeeOrLabour.count({ where: { companyId: tenant.companyId, companyUnit: tenant.companyUnit, status: "ACTIVE", category: "HINDI_LABOUR" } }),
      prisma.contractor.count({ where: { companyId: tenant.companyId, status: "ACTIVE" } }),
      prisma.employeeOrLabour.count({ where: { companyId: tenant.companyId, companyUnit: tenant.companyUnit, status: "ACTIVE", category: "OFFICE_STAFF", isActive: true, employmentStatus: "ACTIVE" } }),
      prisma.employeeOrLabour.count({ where: { companyId: tenant.companyId, companyUnit: tenant.companyUnit, status: "ACTIVE", category: "TAMIL_LABOUR", isActive: true, employmentStatus: "ACTIVE" } }),
      prisma.employeeOrLabour.count({ where: { companyId: tenant.companyId, companyUnit: tenant.companyUnit, status: "ACTIVE", category: "HINDI_LABOUR", isActive: true, employmentStatus: "ACTIVE" } }),
      computeOrgKycMetrics(tenant.companyId, tenant.companyUnit),
    ]);

    const currentMonthIST = getTodayISTDateString().slice(0, 7);
    const [attMap, monthInfo] = await Promise.all([
      computeAttendanceBreakdownMap(
        rawLabourers.map((w) => w.id),
        currentMonthIST,
        "FULL",
        tenant.companyId
      ),
      computeMonthWorkingDaysInfo(currentMonthIST, "FULL", tenant.companyId),
    ]);

    const canAccessSalaries =
      isSuperAdmin || isInternalWorkforceFullAccessEmail(tenant.session?.email);

    const labourers = rawLabourers.map((w) => {
      const att = attMap.get(w.id);
      const totalDays = att?.scheduledWorkingDays || monthInfo.scheduledWorkingDays || 24;
      const markedDays = att ? att.markedPayableSoFar : 0;
      const attendanceRate = {
        markedDays,
        totalDays,
        percent: totalDays > 0 ? Math.min(100, Math.round((markedDays / totalDays) * 100)) : 0,
        month: currentMonthIST,
      };
      const sanitized = {
        ...w,
        aadhaarNumber: maskLast4(w.aadhaarNumber, "XXXX-XXXX-"),
        panNumber: maskLast4(w.panNumber, "XXXXXX"),
        bankAccountNo: maskLast4(w.bankAccountNo, "••••"),
        bankAccountNumber: maskLast4(w.bankAccountNumber, "••••"),
        bankIfsc: maskLast4(w.bankIfsc, "••••"),
        ifscCode: maskLast4(w.ifscCode, "••••"),
        hasAadhaar: Boolean(w.aadhaarNumber),
        hasPan: Boolean(w.panNumber),
        hasBank: Boolean((w.bankAccountNo || w.bankAccountNumber) && (w.bankIfsc || w.ifscCode)),
        attendanceRate,
      };
      return canAccessSalaries
        ? { ...sanitized, salaryMasked: false }
        : {
            ...sanitized,
            monthlySalary: null,
            dailyWage: null,
            baseWage: null,
            defaultVehicleAllowance: 0,
            salaryMasked: true,
          };
    });

    const dedupMap = new Map<string, (typeof labourers)[number]>();
    for (const item of labourers) {
      const codeKey = String(item.employeeCode || item.id).trim().toUpperCase();
      const existing = dedupMap.get(codeKey);
      if (!existing) {
        dedupMap.set(codeKey, item);
      } else if (item.companyId === "standard-roofs" && existing.companyId !== "standard-roofs") {
        dedupMap.set(codeKey, item);
      }
    }
    const dedupedLabourers = Array.from(dedupMap.values()).map((item) => ({
      ...item,
      kycFileStatus: {
        aadhaar: checkKycFileExists(item.aadhaarDocUrl),
        pan: checkKycFileExists(item.panDocUrl),
        drivingLicense: checkKycFileExists(item.drivingLicenseDocUrl),
        bankPassbook: checkKycFileExists(item.bankPassbookDoc),
      },
    }));

    return NextResponse.json(
      {
        success: true,
        labourers: dedupedLabourers,
        isContractor: false,
        canRevealSalaries: canAccessSalaries,
        activeCompany: {
          id: tenant.companyId,
          code: tenant.companyCode,
          name: tenant.companyName,
          tagline: tenant.companyTagline,
        },
        segmentCounts: {
          srOffice: srOfficeCount,
          tamil: tamilCount,
          hindi: hindiCount,
          contractor: contractorCount,
          srOfficeActive: srOfficeActiveCount,
          tamilActive: tamilActiveCount,
          hindiActive: hindiActiveCount,
          contractorActive: contractorCount,
          total: srOfficeCount + tamilCount + hindiCount + contractorCount,
          totalActive: srOfficeActiveCount + tamilActiveCount + hindiActiveCount + contractorCount,
        },
        kycHealth: kycMetrics.kycHealth,
        kycSummary: kycMetrics.kycSummary,
        policyStats: kycMetrics.policyStats,
        upcomingMilestones: kycMetrics.upcomingMilestones,
      },
      { headers: { "Cache-Control": "no-store, no-cache, must-revalidate", Pragma: "no-cache" } }
    );
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const trialBlock = await requireTrialWriteAccess();
  if (trialBlock) return trialBlock;
  try {
    const tenant = await getActiveTenantContext();
    if (!tenant.userId) {
      return NextResponse.json({ success: false, error: "Authentication required." }, { status: 401 });
    }
    const session = tenant.session;
    const body = await request.json();
    const {
      name,
      employeeCode,
      empCode,
      fatherName,
      dob,
      phone,
      address,
      photoUrl,
      aadhaarNumber,
      aadhaarDocUrl,
      panNumber,
      panDocUrl,
      drivingLicenseNumber,
      drivingLicenseDocUrl,
      bankPassbookDoc,
      edu10thDoc,
      edu12thDoc,
      eduDegreeDoc,
      experienceLetterDoc,
      bankAccountName,
      bankName,
      bankAccountNo,
      bankAccountNumber,
      bankIfsc,
      bankBranch,
      designation,
      role,
      category = "TAMIL_LABOUR",
      companyUnit = "STANDARD_ROOFS",
      dailyWage = 0,
      monthlySalary = 0,
      baseWage = 0,
      specialty,
      tradeSpecialty,
      contractorLeadName,
      defaultHeadcount = 1,
      dateOfJoining,
      tenthDetails,
      twelfthDetails,
      graduationDetails,
      experienceJson,
      location,
      state,
      defaultVehicleAllowance = 0,
    } = body;

    if (!name || !name.trim()) {
      return NextResponse.json({ success: false, error: "Name is required." }, { status: 400 });
    }

    const cleanAccNo = bankAccountNumber || bankAccountNo || null;
    const cleanIfsc = bankIfsc ? bankIfsc.toUpperCase().trim() : null;
    const cleanPan = panNumber ? panNumber.toUpperCase().trim() : null;
    const cleanAadhaar = aadhaarNumber ? aadhaarNumber.replace(/\s+/g, "").trim() : null;

    // Handle Contractor creation
    if (category === "CONTRACTOR_TEAM" || category === "CONTRACTOR") {
      let code = employeeCode || empCode;
      if (!code) {
        const count = await prisma.contractor.count();
        code = `CON-${String(count + 1).padStart(3, "0")}`;
      }
      const contractor = await prisma.contractor.create({
        data: {
          code,
          name: name.trim(),
          specialty: tradeSpecialty || specialty || designation || "Roofing Contractor",
          fatherName: fatherName || null,
          phone: phone || null,
          address: address || null,
          aadhaarNumber: cleanAadhaar,
          panNumber: cleanPan,
          bankName: bankName || null,
          bankAccountNo: cleanAccNo,
          bankIfsc: cleanIfsc,
          ifscCode: cleanIfsc,
          category: "CONTRACTOR_TEAM",
          companyId: tenant.companyId,
          status: "ACTIVE",
          active: true,
        },
      });

      // Also create corresponding EmployeeOrLabour entry so it is 100% unified with Attendance & Payroll
      const empOrLabour = await prisma.employeeOrLabour.upsert({
        where: { employeeCode: code },
        update: {
          name: name.trim(),
          phone: phone || null,
          address: address || null,
          fatherName: fatherName || null,
          dob: dob || null,
          photoUrl: photoUrl || null,
          aadhaarNumber: cleanAadhaar,
          aadhaarDocUrl: aadhaarDocUrl || null,
          panNumber: cleanPan,
          panDocUrl: panDocUrl || null,
          bankAccountName: bankAccountName || name.trim(),
          bankName: bankName || null,
          bankAccountNo: cleanAccNo,
          bankAccountNumber: cleanAccNo,
          bankIfsc: cleanIfsc,
          bankBranch: bankBranch || null,
          contractorLeadName: contractorLeadName || fatherName || name.trim(),
          defaultHeadcount: Number(defaultHeadcount) || 1,
          baseWage: baseWage !== undefined ? toDecimal(baseWage).toFixed(2) : undefined,
          cashAdvanceBalance: body.cashAdvanceBalance !== undefined ? toDecimal(body.cashAdvanceBalance).toFixed(2) : undefined,
          dailyWage: dailyWage !== undefined ? toDecimal(dailyWage).toFixed(2) : undefined,
          tradeSpecialty: tradeSpecialty || specialty || designation || "Roofing Contractor",
          designation: "Contractor Team",
          role: "Contractor Team",
          category: "CONTRACTOR_TEAM",
          companyUnit: tenant.companyUnit,
          companyId: tenant.companyId,
          status: "ACTIVE",
          active: true,
        },
        create: {
          employeeCode: code,
          empCode: code,
          name: name.trim(),
          phone: phone || null,
          address: address || null,
          fatherName: fatherName || null,
          dob: dob || null,
          photoUrl: photoUrl || null,
          aadhaarNumber: cleanAadhaar,
          aadhaarDocUrl: aadhaarDocUrl || null,
          panNumber: cleanPan,
          panDocUrl: panDocUrl || null,
          bankAccountName: bankAccountName || name.trim(),
          bankName: bankName || null,
          bankAccountNo: cleanAccNo,
          bankAccountNumber: cleanAccNo,
          bankIfsc: cleanIfsc,
          bankBranch: bankBranch || null,
          contractorLeadName: contractorLeadName || fatherName || name.trim(),
          defaultHeadcount: Number(defaultHeadcount) || 1,
          baseWage: toDecimal(baseWage || 0).toFixed(2),
          cashAdvanceBalance: toDecimal(body.cashAdvanceBalance || 0).toFixed(2),
          dailyWage: toDecimal(dailyWage || 0).toFixed(2),
          tradeSpecialty: tradeSpecialty || specialty || designation || "Roofing Contractor",
          designation: "Contractor Team",
          role: "Contractor Team",
          category: "CONTRACTOR_TEAM",
          companyUnit: tenant.companyUnit,
          companyId: tenant.companyId,
          status: "ACTIVE",
          active: true,
        },
      });

      invalidateRouteCache("/api/labour");
      await syncEmployeeToOpenDraftRuns(tenant.companyId);
      return NextResponse.json({ success: true, labourer: contractor, unifiedRecord: empOrLabour });
    }

    // Handle Employee / Labourer creation with standardized SRE- (Office) / SRL- (Labour) prefixes
    const targetUnit = tenant.companyUnit;
    const stdPrefix = category === "OFFICE_STAFF" ? "SRE-" : "SRL-";
    let code = (employeeCode || empCode || "").trim();
    if (!code) {
      const existingPrefixRows = await prisma.employeeOrLabour.findMany({
        where: { employeeCode: { startsWith: stdPrefix } },
        select: { employeeCode: true },
      });
      let maxNum = 0;
      for (const r of existingPrefixRows) {
        const m = r.employeeCode.match(/(\d+)$/);
        if (m) maxNum = Math.max(maxNum, parseInt(m[1], 10));
      }
      code = `${stdPrefix}${String(maxNum + 1).padStart(3, "0")}`;
    } else if (!code.startsWith(stdPrefix)) {
      const m = code.match(/(\d+)$/);
      const num = m ? parseInt(m[1], 10) : 1;
      code = `${stdPrefix}${String(num).padStart(3, "0")}`;
    }

    const finalCode = await nextFreeEmployeeCode(prisma, code, stdPrefix);
    const labourer = await prisma.employeeOrLabour.create({
      data: {
        employeeCode: finalCode,
        empCode: finalCode,
        name: name.trim(),
        fatherName: fatherName || null,
        dob: dob || null,
        phone: phone || null,
        address: address || null,
        photoUrl: photoUrl || null,
        aadhaarNumber: cleanAadhaar,
        aadhaarDocUrl: aadhaarDocUrl || null,
        panNumber: cleanPan,
        panDocUrl: panDocUrl || null,
        drivingLicenseNumber: drivingLicenseNumber || null,
        drivingLicenseDocUrl: drivingLicenseDocUrl || null,
        bankPassbookDoc: bankPassbookDoc || null,
        edu10thDoc: edu10thDoc || null,
        edu12thDoc: edu12thDoc || null,
        eduDegreeDoc: eduDegreeDoc || null,
        experienceLetterDoc: experienceLetterDoc || null,
        bankAccountName: bankAccountName || name.trim(),
        bankName: bankName || null,
        bankAccountNo: cleanAccNo,
        bankAccountNumber: cleanAccNo,
        bankIfsc: cleanIfsc,
        ifscCode: cleanIfsc,
        bankBranch: bankBranch || null,
        designation: designation || (category === "OFFICE_STAFF" ? "Staff" : "Site Helper"),
        role: role || designation || (category === "OFFICE_STAFF" ? "Staff" : "Site Helper"),
        category,
        companyUnit: targetUnit,
        companyId: tenant.companyId,
        payCycle:
          body.payCycle === "DAILY" || (category !== "OFFICE_STAFF" && body.payCycle !== "MONTHLY")
            ? "DAILY"
            : "MONTHLY",
        dailyWage: toDecimal(
          body.payCycle === "DAILY"
            ? dailyWage || 1000
            : dailyWage || (baseWage ? Number(baseWage) / 15 : category === "OFFICE_STAFF" ? 0 : 850)
        ).toFixed(2),
        monthlySalary: toDecimal(
          body.payCycle === "DAILY" ? 0 : monthlySalary || (category === "OFFICE_STAFF" ? 15000 : 0)
        ).toFixed(2),
        baseWage: toDecimal(
          body.payCycle === "DAILY"
            ? dailyWage || 1000
            : baseWage || (dailyWage ? Number(dailyWage) * 15 : category === "OFFICE_STAFF" ? 15000 : 12750)
        ).toFixed(2),
        dateOfJoining: dateOfJoining ? new Date(dateOfJoining) : new Date(),
        tenthDetails: tenthDetails || null,
        twelfthDetails: twelfthDetails || null,
        graduationDetails: graduationDetails || null,
        experienceJson: experienceJson || null,
        tradeSpecialty: tradeSpecialty || null,
        location: location || "Erode",
        state: state || "Tamil Nadu",
        defaultVehicleAllowance: Number(defaultVehicleAllowance) || 0,
        reportingManagerId: body.reportingManagerId || null,
        secondaryManagerId: body.secondaryManagerId || null,
        status: "ACTIVE",
        active: true,
      },
    });

    invalidateRouteCache("/api/labour");
    await syncEmployeeToOpenDraftRuns(tenant.companyId);
    return NextResponse.json({ success: true, labourer });
  } catch (error: any) {
    console.error("Labour POST error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  const trialBlock = await requireTrialWriteAccess();
  if (trialBlock) return trialBlock;
  try {
    const tenant = await getActiveTenantContext();
    const session = tenant.session;
    const body = await request.json();
    const {
      id,
      name,
      employeeCode,
      empCode,
      fatherName,
      dob,
      phone,
      address,
      photoUrl,
      aadhaarNumber,
      aadhaarDocUrl,
      panNumber,
      panDocUrl,
      drivingLicenseNumber,
      drivingLicenseDocUrl,
      bankPassbookDoc,
      edu10thDoc,
      edu12thDoc,
      eduDegreeDoc,
      experienceLetterDoc,
      bankAccountName,
      bankName,
      bankAccountNo,
      bankAccountNumber,
      bankIfsc,
      bankBranch,
      designation,
      role,
      category,
      dailyWage,
      monthlySalary,
      baseWage,
      specialty,
      tradeSpecialty,
      contractorLeadName,
      defaultHeadcount,
      dateOfJoining,
      tenthDetails,
      twelfthDetails,
      graduationDetails,
      experienceJson,
      status,
      isContractor,
    } = body;

    if (!id) {
      return NextResponse.json({ success: false, error: "Record ID is required." }, { status: 400 });
    }

    const rawAccNo = bankAccountNumber || bankAccountNo;
    const cleanAccNo = rawAccNo && !isMaskedValue(rawAccNo) ? String(rawAccNo).trim() : undefined;
    const cleanIfsc = bankIfsc && !isMaskedValue(bankIfsc) ? String(bankIfsc).toUpperCase().trim() : undefined;
    const cleanPan = panNumber && !isMaskedValue(panNumber) ? String(panNumber).toUpperCase().trim() : undefined;
    const cleanAadhaar = aadhaarNumber && !isMaskedValue(aadhaarNumber) ? String(aadhaarNumber).replace(/\s+/g, "").trim() : undefined;

    if (isContractor || category === "CONTRACTOR_TEAM" || category === "CONTRACTOR") {
      const existingCon = await prisma.contractor.findFirst({ where: { id, companyId: tenant.companyId } });
      if (!existingCon) {
        return NextResponse.json({ success: false, error: "Contractor not found in active organization." }, { status: 404 });
      }
      const contractor = await prisma.contractor.update({
        where: { id },
        data: {
          name: name ? name.trim() : undefined,
          fatherName: fatherName !== undefined ? fatherName : undefined,
          phone: phone !== undefined ? phone : undefined,
          address: address !== undefined ? address : undefined,
          aadhaarNumber: cleanAadhaar,
          panNumber: cleanPan,
          bankName: bankName !== undefined ? bankName : undefined,
          bankAccountNo: cleanAccNo,
          bankIfsc: cleanIfsc,
          ifscCode: cleanIfsc,
          specialty: tradeSpecialty || specialty || designation || undefined,
          status: status || undefined,
          active: status ? status !== "ARCHIVED" : undefined,
        },
      });

      // Also sync to EmployeeOrLabour if linked
      if (contractor.code) {
        await prisma.employeeOrLabour.updateMany({
          where: { employeeCode: contractor.code },
          data: {
            name: name ? name.trim() : undefined,
            phone: phone !== undefined ? phone : undefined,
            address: address !== undefined ? address : undefined,
            aadhaarNumber: cleanAadhaar,
            aadhaarDocUrl: aadhaarDocUrl !== undefined ? aadhaarDocUrl : undefined,
            panNumber: cleanPan,
            panDocUrl: panDocUrl !== undefined ? panDocUrl : undefined,
            photoUrl: photoUrl !== undefined ? photoUrl : undefined,
            bankAccountName: bankAccountName !== undefined ? bankAccountName : undefined,
            bankName: bankName !== undefined ? bankName : undefined,
            bankAccountNo: cleanAccNo,
            bankAccountNumber: cleanAccNo,
            bankIfsc: cleanIfsc,
            bankBranch: bankBranch !== undefined ? bankBranch : undefined,
            tradeSpecialty: tradeSpecialty || specialty || designation || undefined,
            contractorLeadName: contractorLeadName !== undefined ? contractorLeadName : undefined,
            defaultHeadcount: defaultHeadcount !== undefined ? Number(defaultHeadcount) : undefined,
            status: status || undefined,
            active: status ? status !== "ARCHIVED" : undefined,
          },
        });
      }

      invalidateRouteCache("/api/labour");
      await syncEmployeeToOpenDraftRuns(tenant.companyId);
      return NextResponse.json({ success: true, labourer: contractor });
    }

    const existingEmp = await prisma.employeeOrLabour.findFirst({ where: { id, companyId: tenant.companyId } });
    if (!existingEmp) {
      return NextResponse.json({ success: false, error: "Worker not found in active organization." }, { status: 404 });
    }

    const normalizedMaritalStatus =
      body.maritalStatus === "Married" ? "Married" : body.maritalStatus === "Single" ? "Single" : undefined;

    const labourer = await prisma.employeeOrLabour.update({
      where: { id },
      data: {
        reportingManagerId: body.reportingManagerId !== undefined ? body.reportingManagerId || null : undefined,
        secondaryManagerId: body.secondaryManagerId !== undefined ? body.secondaryManagerId || null : undefined,
        location: body.location !== undefined ? body.location : undefined,
        employmentStatus: body.employmentStatus !== undefined ? body.employmentStatus : undefined,
        isActive: body.employmentStatus !== undefined ? body.employmentStatus === "ACTIVE" : undefined,
        maritalStatus: normalizedMaritalStatus,
        spouseName: normalizedMaritalStatus === "Single" ? null : body.spouseName !== undefined ? body.spouseName || null : undefined,
        kidsCount: normalizedMaritalStatus === "Single" ? 0 : body.kidsCount !== undefined ? Number(body.kidsCount) || 0 : undefined,
        kidsDetails: normalizedMaritalStatus === "Single" ? null : body.kidsDetails !== undefined ? body.kidsDetails || null : undefined,
        policySigned: body.policySigned !== undefined ? Boolean(body.policySigned) : undefined,
        policySignedAt: body.policySigned === true ? new Date() : body.policySigned === false ? null : undefined,
        primaryResponsibilities: body.primaryResponsibilities !== undefined ? body.primaryResponsibilities || null : undefined,
        workTiming: body.workTiming !== undefined ? body.workTiming || null : undefined,
        timingCalendarNotes: body.timingCalendarNotes !== undefined ? body.timingCalendarNotes || null : undefined,
        bonusPolicyNote: body.bonusPolicyNote !== undefined ? body.bonusPolicyNote || null : undefined,
        name: name ? name.trim() : undefined,
        empCode: empCode || undefined,
        fatherName: fatherName !== undefined ? fatherName : undefined,
        dob: dob !== undefined ? dob : undefined,
        phone: phone !== undefined ? phone : undefined,
        address: address !== undefined ? address : undefined,
        photoUrl: photoUrl !== undefined ? photoUrl : undefined,
        aadhaarNumber: cleanAadhaar,
        aadhaarDocUrl: aadhaarDocUrl !== undefined ? aadhaarDocUrl : undefined,
        panNumber: cleanPan,
        panDocUrl: panDocUrl !== undefined ? panDocUrl : undefined,
        drivingLicenseNumber: drivingLicenseNumber !== undefined ? drivingLicenseNumber : undefined,
        drivingLicenseDocUrl: drivingLicenseDocUrl !== undefined ? drivingLicenseDocUrl || null : undefined,
        bankPassbookDoc: bankPassbookDoc !== undefined ? bankPassbookDoc || null : undefined,
        edu10thDoc: edu10thDoc !== undefined ? edu10thDoc || null : undefined,
        edu12thDoc: edu12thDoc !== undefined ? edu12thDoc || null : undefined,
        eduDegreeDoc: eduDegreeDoc !== undefined ? eduDegreeDoc || null : undefined,
        experienceLetterDoc: experienceLetterDoc !== undefined ? experienceLetterDoc || null : undefined,
        bankAccountName: bankAccountName !== undefined ? bankAccountName : undefined,
        bankName: bankName !== undefined ? bankName : undefined,
        bankAccountNo: cleanAccNo,
        bankAccountNumber: cleanAccNo,
        bankIfsc: cleanIfsc,
        ifscCode: cleanIfsc,
        bankBranch: bankBranch !== undefined ? bankBranch : undefined,
        designation: designation !== undefined ? designation : undefined,
        role: role !== undefined ? role : designation !== undefined ? designation : undefined,
        category: category || undefined,
        companyUnit: tenant.companyUnit,
        payCycle: body.payCycle === "DAILY" ? "DAILY" : body.payCycle === "MONTHLY" ? "MONTHLY" : undefined,
        dailyWage: dailyWage !== undefined ? toDecimal(dailyWage).toFixed(2) : undefined,
        monthlySalary: monthlySalary !== undefined ? toDecimal(monthlySalary).toFixed(2) : undefined,
        baseWage: baseWage !== undefined ? toDecimal(baseWage).toFixed(2) : undefined,
        cashAdvanceBalance: body.cashAdvanceBalance !== undefined ? toDecimal(body.cashAdvanceBalance).toFixed(2) : undefined,
        dateOfJoining: dateOfJoining ? new Date(dateOfJoining) : undefined,
        tenthDetails: tenthDetails !== undefined ? tenthDetails : undefined,
        twelfthDetails: twelfthDetails !== undefined ? twelfthDetails : undefined,
        graduationDetails: graduationDetails !== undefined ? graduationDetails : undefined,
        experienceJson: experienceJson !== undefined ? experienceJson : undefined,
        contractorLeadName: contractorLeadName !== undefined ? contractorLeadName : undefined,
        defaultHeadcount: defaultHeadcount !== undefined ? Number(defaultHeadcount) : undefined,
        tradeSpecialty: tradeSpecialty !== undefined ? tradeSpecialty : undefined,
        status: status || undefined,
        active: status ? status !== "ARCHIVED" : undefined,
      },
    });

    invalidateRouteCache("/api/labour");
    await syncEmployeeToOpenDraftRuns(tenant.companyId);
    return NextResponse.json({ success: true, labourer });
  } catch (error: any) {
    console.error("Labour PUT error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  const trialBlock = await requireTrialWriteAccess();
  if (trialBlock) return trialBlock;
  try {
    const tenant = await getActiveTenantContext();
    const body = await request.json();
    const { id, action = "archive", isContractor, isActive, employmentStatus, relievedDate, relievedReason } = body;

    if (!id) {
      return NextResponse.json({ success: false, error: "Record ID is required." }, { status: 400 });
    }

    if (action === "set_employment_status" && ["ACTIVE", "INACTIVE", "RELIEVED"].includes(String(employmentStatus)) && !isContractor) {
      const existingEmp = await prisma.employeeOrLabour.findFirst({
        where: { id, companyId: tenant.companyId },
      });
      if (!existingEmp) {
        return NextResponse.json({ success: false, error: "Worker not found in active organization." }, { status: 404 });
      }
      if (isOwnerPerson(existingEmp)) {
        return NextResponse.json({ success: false, error: "Owners do not have an employment status to modify." }, { status: 400 });
      }
      const nextStatus = String(employmentStatus) as "ACTIVE" | "INACTIVE" | "RELIEVED";
      const nextIsActive = nextStatus === "ACTIVE";
      const updatedEmp = await prisma.employeeOrLabour.update({
        where: { id },
        data: {
          employmentStatus: nextStatus,
          isActive: nextIsActive,
          relievedDate: nextStatus === "RELIEVED" ? (relievedDate ? new Date(relievedDate) : new Date()) : null,
          relievedReason: nextStatus === "RELIEVED" ? (relievedReason || null) : null,
          exitStatus: nextStatus === "RELIEVED" ? "EXITED" : "ACTIVE",
        },
      });
      await recordAttendanceAuditAndNotify({
        companyId: tenant.companyId,
        date: getTodayISTDateString(),
        actorId: tenant.userId || "system",
        actorName: tenant.session?.name || "System",
        actorEmail: tenant.session?.email || "",
        actionType: "TOGGLE_ACTIVE",
        workerCode: existingEmp.employeeCode,
        workerName: existingEmp.name,
        summary: `${existingEmp.employmentStatus || "ACTIVE"} -> ${nextStatus}${nextStatus === "RELIEVED" && relievedReason ? ` (${relievedReason})` : ""}`,
        notifyTitle: `Employment Status Updated: ${existingEmp.employeeCode}`,
        notifyMessage: `${tenant.session?.name || "Admin"} marked ${existingEmp.name} (${existingEmp.employeeCode}) as ${nextStatus}.`,
        notifyType: "ATTENDANCE",
      });
      invalidateRouteCache("/api/labour");
      invalidateRouteCache("/api/attendance");
      return NextResponse.json({ success: true, labourer: updatedEmp });
    }

    if (action === "toggle_active" && typeof isActive === "boolean" && !isContractor) {
      const existingEmp = await prisma.employeeOrLabour.findFirst({
        where: { id, companyId: tenant.companyId },
      });
      if (!existingEmp) {
        return NextResponse.json({ success: false, error: "Worker not found in active organization." }, { status: 404 });
      }
      if (isOwnerPerson(existingEmp)) {
        return NextResponse.json({ success: false, error: "Owners do not have an employment status to modify." }, { status: 400 });
      }
      const updatedEmp = await prisma.employeeOrLabour.update({
        where: { id },
        data: {
          isActive,
          employmentStatus: isActive ? "ACTIVE" : "INACTIVE",
        },
      });
      await recordAttendanceAuditAndNotify({
        companyId: tenant.companyId,
        date: getTodayISTDateString(),
        actorId: tenant.userId || "system",
        actorName: tenant.session?.name || "System",
        actorEmail: tenant.session?.email || "",
        actionType: "TOGGLE_ACTIVE",
        workerCode: existingEmp.employeeCode,
        workerName: existingEmp.name,
        summary: `${existingEmp.isActive ? "Active" : "On-Leave (Inactive)"} -> ${isActive ? "Active" : "On-Leave (Inactive)"}`,
        notifyTitle: `Rotational Worker Status: ${existingEmp.employeeCode}`,
        notifyMessage: `${tenant.session?.name || "Admin"} marked ${existingEmp.name} (${existingEmp.employeeCode}) as ${isActive ? "Active for Attendance" : "On-Leave (Inactive)"}.`,
        notifyType: "ATTENDANCE",
      });
      invalidateRouteCache("/api/labour");
      invalidateRouteCache("/api/attendance");
      return NextResponse.json({ success: true, labourer: updatedEmp });
    }

    const newStatus = action === "restore" ? "ACTIVE" : "ARCHIVED";
    const newActive = action === "restore";

    if (isContractor) {
      const existingCon = await prisma.contractor.findFirst({ where: { id, companyId: tenant.companyId } });
      if (!existingCon) {
        return NextResponse.json({ success: false, error: "Contractor not found in active organization." }, { status: 404 });
      }
      const contractor = await prisma.contractor.update({
        where: { id },
        data: { status: newStatus, active: newActive },
      });
      invalidateRouteCache("/api/labour");
      return NextResponse.json({ success: true, labourer: contractor });
    }

    const existingEmp = await prisma.employeeOrLabour.findFirst({ where: { id, companyId: tenant.companyId } });
    if (!existingEmp) {
      return NextResponse.json({ success: false, error: "Worker not found in active organization." }, { status: 404 });
    }

    const labourer = await prisma.employeeOrLabour.update({
      where: { id },
      data: { status: newStatus, active: newActive },
    });

    invalidateRouteCache("/api/labour");
    await syncEmployeeToOpenDraftRuns(tenant.companyId);
    return NextResponse.json({ success: true, labourer });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const trialBlock = await requireTrialWriteAccess();
  if (trialBlock) return trialBlock;
  try {
    const tenant = await getActiveTenantContext();
    const session = tenant.session;
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    const isContractor = searchParams.get("isContractor") === "true";

    if (!id) {
      return NextResponse.json({ success: false, error: "Record ID is required." }, { status: 400 });
    }

    if (isContractor) {
      const contractor = await prisma.contractor.findFirst({ where: { id, companyId: tenant.companyId } });
      if (!contractor) {
        return NextResponse.json({ success: false, error: "Contractor not found in active organization." }, { status: 404 });
      }

      // Archive record
      await prisma.contractor.update({
        where: { id },
        data: { status: "ARCHIVED", active: false },
      });

      // Soft delete to RecycleBinItem scoped to active company
      await prisma.recycleBinItem.create({
        data: {
          entityType: "EMPLOYEE_LABOUR",
          entityId: contractor.id,
          title: `Contractor: ${contractor.name} (${contractor.code || "CON"})`,
          subtitle: `Specialty: ${contractor.specialty} • Status: ARCHIVED`,
          payloadJson: JSON.stringify({ ...contractor, isContractor: true }),
          deletedBy: session?.email || "HR Manager",
          companyId: tenant.companyId,
        },
      });

      invalidateRouteCache("/api/labour");
      return NextResponse.json({ success: true, message: "Contractor safely moved to Recycle Bin." });
    }

    const labourer = await prisma.employeeOrLabour.findFirst({ where: { id, companyId: tenant.companyId } });
    if (!labourer) {
      return NextResponse.json({ success: false, error: "Worker not found in active organization." }, { status: 404 });
    }

    // Archive record
    await prisma.employeeOrLabour.update({
      where: { id },
      data: { status: "ARCHIVED", active: false },
    });

    // Soft delete to RecycleBinItem scoped to active company
    await prisma.recycleBinItem.create({
      data: {
        entityType: "EMPLOYEE_LABOUR",
        entityId: labourer.id,
        title: `${labourer.name} (${labourer.employeeCode})`,
        subtitle: `${labourer.category} • ${labourer.designation || labourer.role || "Workforce"} • Unit: ${labourer.companyUnit}`,
        payloadJson: JSON.stringify(labourer),
        deletedBy: session?.email || "HR Manager",
        companyId: tenant.companyId,
      },
    });

    invalidateRouteCache("/api/labour");
    await syncEmployeeToOpenDraftRuns(tenant.companyId);
    return NextResponse.json({ success: true, message: "Worker safely moved to Recycle Bin." });
  } catch (error: any) {
    console.error("Labour DELETE error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
