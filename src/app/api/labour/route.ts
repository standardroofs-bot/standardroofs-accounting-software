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
import { serverCache, invalidateRouteCache } from "@/lib/cache";
import {
  syncEmployeeToOpenDraftRuns,
  computeAttendanceBreakdownMap,
  computeMonthWorkingDaysInfo,
  getTodayISTDateString,
} from "@/lib/payrollAttendanceSync";
import { getActiveTenantContext } from "@/lib/tenant";
import { recordAttendanceAuditAndNotify } from "@/lib/attendanceActivity";

export const dynamic = "force-dynamic";

async function computeOrgKycMetrics(companyId: string) {
  const [activeEmployees, activeContractors] = await Promise.all([
    prisma.employeeOrLabour.findMany({
      where: { companyId, status: "ACTIVE" },
      select: {
        category: true,
        companyUnit: true,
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
    inviOffice: mkBucket(),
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

  for (const e of activeEmployees) {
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
        e.photoUrl
    );

    if (e.category === "OFFICE_STAFF" && e.companyUnit === "INVI_CREATION") {
      addDocsToBucket(buckets.inviOffice, hasId, hasBank, hasSoft);
    } else if (e.category === "OFFICE_STAFF") {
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

  const pct = (b: Bucket) => (b.count > 0 ? Math.round((b.verifiedDocs / (b.count * 3)) * 100) : 0);
  const allBuckets = Object.values(buckets);
  return {
    kycHealth: {
      srOffice: pct(buckets.srOffice),
      inviOffice: pct(buckets.inviOffice),
      tamil: pct(buckets.tamil),
      hindi: pct(buckets.hindi),
      contractor: pct(buckets.contractor),
    },
    kycSummary: {
      full: allBuckets.reduce((s, b) => s + b.full, 0),
      partial: allBuckets.reduce((s, b) => s + b.partial, 0),
      pending: allBuckets.reduce((s, b) => s + b.pending, 0),
    },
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
    const companyUnit = searchParams.get("companyUnit");

    // Contractors handling (strictly scoped by tenant.companyId)
    if (category === "CONTRACTOR_TEAM" || category === "CONTRACTOR") {
      const [contractors, srOfficeCount, inviOfficeCount, tamilCount, hindiCount, contractorCount, kycMetrics] = await Promise.all([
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
        prisma.employeeOrLabour.count({ where: { companyId: tenant.companyId, status: "ACTIVE", category: "OFFICE_STAFF", companyUnit: "STANDARD_ROOFS" } }),
        prisma.employeeOrLabour.count({ where: { companyId: tenant.companyId, status: "ACTIVE", category: "OFFICE_STAFF", companyUnit: "INVI_CREATION" } }),
        prisma.employeeOrLabour.count({ where: { companyId: tenant.companyId, status: "ACTIVE", category: "TAMIL_LABOUR" } }),
        prisma.employeeOrLabour.count({ where: { companyId: tenant.companyId, status: "ACTIVE", category: "HINDI_LABOUR" } }),
        prisma.contractor.count({ where: { companyId: tenant.companyId, status: "ACTIVE" } }),
        computeOrgKycMetrics(tenant.companyId),
      ]);

      const currentMonthIST = getTodayISTDateString().slice(0, 7);
      const monthInfo = await computeMonthWorkingDaysInfo(currentMonthIST, "FULL", tenant.companyId);
      const monthStart = new Date(`${currentMonthIST}-01T00:00:00.000Z`);
      const enrichedContractors = contractors.map((c) => {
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
          inviOffice: inviOfficeCount,
          tamil: tamilCount,
          hindi: hindiCount,
          contractor: contractorCount,
          total: srOfficeCount + inviOfficeCount + tamilCount + hindiCount + contractorCount,
        },
        kycHealth: kycMetrics.kycHealth,
        kycSummary: kycMetrics.kycSummary,
      });
    }

    const where: any = { companyId: tenant.companyId };
    if (status !== "ALL") where.status = status;
    if (category) where.category = category;
    if (companyUnit) where.companyUnit = companyUnit;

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

    const [rawLabourers, srOfficeCount, inviOfficeCount, tamilCount, hindiCount, contractorCount, kycMetrics] = await Promise.all([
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
        },
        orderBy: [
          { companyUnit: "desc" },
          { employeeCode: "asc" },
        ],
      }),
      prisma.employeeOrLabour.count({ where: { companyId: tenant.companyId, status: "ACTIVE", category: "OFFICE_STAFF", companyUnit: "STANDARD_ROOFS" } }),
      prisma.employeeOrLabour.count({ where: { companyId: tenant.companyId, status: "ACTIVE", category: "OFFICE_STAFF", companyUnit: "INVI_CREATION" } }),
      prisma.employeeOrLabour.count({ where: { companyId: tenant.companyId, status: "ACTIVE", category: "TAMIL_LABOUR" } }),
      prisma.employeeOrLabour.count({ where: { companyId: tenant.companyId, status: "ACTIVE", category: "HINDI_LABOUR" } }),
      prisma.contractor.count({ where: { companyId: tenant.companyId, status: "ACTIVE" } }),
      computeOrgKycMetrics(tenant.companyId),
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
      return isSuperAdmin
        ? { ...w, attendanceRate, salaryMasked: false }
        : {
            ...w,
            attendanceRate,
            monthlySalary: null,
            dailyWage: null,
            baseWage: null,
            defaultVehicleAllowance: 0,
            salaryMasked: true,
          };
    });

    return NextResponse.json({
      success: true,
      labourers,
      isContractor: false,
      canRevealSalaries: isSuperAdmin,
      activeCompany: {
        id: tenant.companyId,
        code: tenant.companyCode,
        name: tenant.companyName,
        tagline: tenant.companyTagline,
      },
      segmentCounts: {
        srOffice: srOfficeCount,
        inviOffice: inviOfficeCount,
        tamil: tamilCount,
        hindi: hindiCount,
        contractor: contractorCount,
        total: srOfficeCount + inviOfficeCount + tamilCount + hindiCount + contractorCount,
      },
      kycHealth: kycMetrics.kycHealth,
      kycSummary: kycMetrics.kycSummary,
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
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
        designation: designation || (category === "OFFICE_STAFF" ? (targetUnit === "INVI_CREATION" ? null : "Staff") : "Site Helper"),
        role: role || designation || (category === "OFFICE_STAFF" ? (targetUnit === "INVI_CREATION" ? null : "Staff") : "Site Helper"),
        category,
        companyUnit: targetUnit,
        companyId: tenant.companyId,
        dailyWage: toDecimal(dailyWage || (baseWage ? Number(baseWage) / 15 : category === "OFFICE_STAFF" ? 0 : 850)).toFixed(2),
        monthlySalary: toDecimal(monthlySalary || (category === "OFFICE_STAFF" ? 15000 : 0)).toFixed(2),
        baseWage: toDecimal(baseWage || (dailyWage ? Number(dailyWage) * 15 : category === "OFFICE_STAFF" ? 15000 : 12750)).toFixed(2),
        dateOfJoining: dateOfJoining ? new Date(dateOfJoining) : new Date(),
        tenthDetails: tenthDetails || null,
        twelfthDetails: twelfthDetails || null,
        graduationDetails: graduationDetails || null,
        experienceJson: experienceJson || null,
        tradeSpecialty: tradeSpecialty || null,
        location: location || "Erode",
        state: state || "Tamil Nadu",
        defaultVehicleAllowance: Number(defaultVehicleAllowance) || 0,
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
      companyUnit,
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

    const cleanAccNo = bankAccountNumber || bankAccountNo || undefined;
    const cleanIfsc = bankIfsc ? bankIfsc.toUpperCase().trim() : undefined;
    const cleanPan = panNumber ? panNumber.toUpperCase().trim() : undefined;
    const cleanAadhaar = aadhaarNumber ? aadhaarNumber.replace(/\s+/g, "").trim() : undefined;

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

    const labourer = await prisma.employeeOrLabour.update({
      where: { id },
      data: {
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
        dailyWage: dailyWage !== undefined ? toDecimal(dailyWage).toFixed(2) : undefined,
        monthlySalary: monthlySalary !== undefined ? toDecimal(monthlySalary).toFixed(2) : undefined,
        baseWage: baseWage !== undefined ? toDecimal(baseWage).toFixed(2) : undefined,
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
