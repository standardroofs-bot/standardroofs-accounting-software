import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getActiveTenantContext } from "@/lib/tenant";
import { NO_CACHE_HEADERS } from "@/lib/noCache";

export const dynamic = "force-dynamic";

function isInFinancialYear(month: string, fy: string): boolean {
  if (!fy || fy === "ALL") return true;
  const [startYearStr] = fy.split("-");
  const startYear = Number(startYearStr);
  if (!startYear) return true;
  const [yStr, mStr] = month.split("-");
  const y = Number(yStr);
  const m = Number(mStr);
  // Indian FY: Apr (4) of startYear .. Mar (3) of startYear + 1
  if (y === startYear && m >= 4) return true;
  if (y === startYear + 1 && m <= 3) return true;
  return false;
}

export async function GET(req: NextRequest) {
  try {
    const tenant = await getActiveTenantContext();
    if (!tenant.userId) {
      return NextResponse.json({ success: false, error: "Authentication required." }, { status: 401 });
    }
    const { searchParams } = new URL(req.url);
    const employeeId = searchParams.get("employeeId");
    const employeeCode = searchParams.get("employeeCode");
    const employeeName = searchParams.get("employeeName");
    const fy = searchParams.get("fy") || "ALL";
    const startDateStr = searchParams.get("startDate");
    const endDateStr = searchParams.get("endDate");

    let employee = null;
    if (employeeId) {
      employee = await prisma.employeeOrLabour.findFirst({
        where: { id: employeeId, companyId: tenant.companyId },
        select: {
          id: true,
          name: true,
          employeeCode: true,
          designation: true,
          category: true,
          companyUnit: true,
          dateOfJoining: true,
          monthlySalary: true,
          dailyWage: true,
        },
      });
    } else if (employeeCode) {
      employee = await prisma.employeeOrLabour.findFirst({
        where: { employeeCode, companyId: tenant.companyId },
        select: {
          id: true,
          name: true,
          employeeCode: true,
          designation: true,
          category: true,
          companyUnit: true,
          dateOfJoining: true,
          monthlySalary: true,
          dailyWage: true,
        },
      });
    }

    const whereOr: any[] = [];
    if (employee?.id) whereOr.push({ employeeId: employee.id });
    else if (employeeId) whereOr.push({ employeeId });
    if (employee?.employeeCode || employeeCode) {
      whereOr.push({ employeeCode: employee?.employeeCode || employeeCode });
    }
    if (employee?.name || employeeName) {
      whereOr.push({
        employeeName: {
          equals: employee?.name || employeeName || "",
          mode: "insensitive",
        },
      });
    }

    if (whereOr.length === 0) {
      return NextResponse.json({ success: false, error: "Employee identifier required" }, { status: 400 });
    }

    const rawItems = await prisma.payrollItem.findMany({
      where: {
        OR: whereOr,
        payrollRun: { companyId: tenant.companyId },
      },
      include: {
        payrollRun: {
          select: {
            id: true,
            month: true,
            cycleType: true,
            halfPeriod: true,
            status: true,
          },
        },
      },
      orderBy: [{ payrollRun: { month: "asc" } }, { payrollRun: { halfPeriod: "asc" } }],
    });

    const filtered = rawItems.filter((it) => {
      if (!isInFinancialYear(it.payrollRun.month, fy)) return false;
      if (startDateStr && it.payrollRun.month < startDateStr.slice(0, 7)) return false;
      if (endDateStr && it.payrollRun.month > endDateStr.slice(0, 7)) return false;
      return true;
    });

    // Fetch Date-by-Date Attendance Archive for Appraisal Review
    const attWhere: any = { companyId: tenant.companyId };
    if (employee?.id || employeeId) {
      attWhere.employeeId = employee?.id || employeeId;
    } else if (filtered[0]?.employeeId) {
      attWhere.employeeId = filtered[0].employeeId;
    }
    if (startDateStr || endDateStr) {
      attWhere.date = {};
      if (startDateStr) attWhere.date.gte = new Date(`${startDateStr}T00:00:00.000Z`);
      if (endDateStr) attWhere.date.lte = new Date(`${endDateStr}T23:59:59.999Z`);
    }

    const attendanceRecords = attWhere.employeeId
      ? await prisma.attendanceRecord.findMany({
          where: attWhere,
          orderBy: { date: "desc" },
          take: 365,
          select: {
            id: true,
            date: true,
            status: true,
            morningSite: true,
            eveningSite: true,
            siteName: true,
            dailyAdvance: true,
            otHours: true,
            workNotes: true,
          },
        })
      : [];

    const attendanceSummary = attendanceRecords.reduce(
      (acc, r) => {
        if (r.status === "P" || r.status === "1H" || r.status === "PL") acc.presentDays += 1;
        else if (r.status === "H") acc.halfDays += 1;
        else if (r.status === "A") acc.absentDays += 1;
        else if (r.status === "L" || r.status === "UP") acc.leaveDays += 1;
        acc.totalOtHours += Number(r.otHours || 0);
        acc.totalDailyAdvance += Number(r.dailyAdvance || 0);
        return acc;
      },
      { presentDays: 0, halfDays: 0, absentDays: 0, leaveDays: 0, totalOtHours: 0, totalDailyAdvance: 0 }
    );

    const totals = filtered.reduce(
      (acc, it) => {
        const otLastInc =
          it.otAndIncentive +
          (it.performanceIncentive || 0) +
          it.nightDutyAmount +
          (it.vehicleAllowance || 0) +
          it.lastMonthBalance;
        const bankTotal = (it.paidBankOrGpay || 0) + (it.paidGpay || 0);
        acc.totalWorkingDays += it.totalWorkingDays;
        acc.daysPresent += it.daysPresent;
        acc.grossSalary += it.grossSalary;
        acc.expenseBalanceDeduction += it.expenseBalanceDeduction || 0;
        acc.advanceDeduction += it.advanceDeduction || 0;
        acc.otLastInc += otLastInc;
        acc.netSalary += it.netSalary;
        acc.paidCash += it.paidCash || 0;
        acc.paidBank += bankTotal;
        acc.carryForwardBalance += it.carryForwardBalance || 0;
        return acc;
      },
      {
        totalWorkingDays: 0,
        daysPresent: 0,
        grossSalary: 0,
        expenseBalanceDeduction: 0,
        advanceDeduction: 0,
        otLastInc: 0,
        netSalary: 0,
        paidCash: 0,
        paidBank: 0,
        carryForwardBalance: 0,
      }
    );

    const safeEmployee = employee
      ? tenant.isSuperAdmin
        ? { ...employee, salaryMasked: false }
        : { ...employee, monthlySalary: null, dailyWage: null, salaryMasked: true }
      : {
          id: employeeId || "",
          name: employeeName || filtered[0]?.employeeName || "Employee",
          employeeCode: employeeCode || filtered[0]?.employeeCode || "",
          designation: filtered[0]?.designation || null,
          dateOfJoining: filtered[0]?.joiningDate || null,
          monthlySalary: null,
          dailyWage: null,
          salaryMasked: !tenant.isSuperAdmin,
        };

    return NextResponse.json({
      success: true,
      employee: safeEmployee,
      fy,
      items: filtered,
      totals,
      attendanceRecords: attendanceRecords.map((r) => ({
        ...r,
        date: r.date.toISOString().slice(0, 10),
        dailyAdvance: Number(r.dailyAdvance || 0),
      })),
      attendanceSummary,
    }, { headers: NO_CACHE_HEADERS });
  } catch (error: any) {
    console.error("[GET /api/payroll/employee-history]", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
