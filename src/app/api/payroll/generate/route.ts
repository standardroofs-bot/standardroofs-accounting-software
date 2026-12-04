import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  computeAttendanceBreakdownMap,
  computeGrossForCycle,
  computeHourlyOtAmount,
  computeMonthWorkingDaysInfo,
  computePendingEmployeeAdvancesMap,
  computePreviousCycleBalanceMap,
  getCycleDateRange,
  syncLinkedCashBookForPaidRun,
} from "@/lib/payrollAttendanceSync";
import { getActiveTenantContext } from "@/lib/tenant";
import { requireHrOrAdminSession } from "@/lib/auth";

function getPreviousCycle(month: string, halfPeriod: string): { month: string; halfPeriod: string } {
  const [yStr, mStr] = month.split("-");
  let y = Number(yStr);
  let m = Number(mStr);

  if (halfPeriod === "SECOND_HALF") {
    return { month, halfPeriod: "FIRST_HALF" };
  }
  m -= 1;
  if (m < 1) {
    m = 12;
    y -= 1;
  }
  const prevMonth = `${y}-${String(m).padStart(2, "0")}`;
  return {
    month: prevMonth,
    halfPeriod: halfPeriod === "FIRST_HALF" ? "SECOND_HALF" : "FULL",
  };
}

function fmtJoining(d: Date | null | undefined): string | null {
  if (!d) return null;
  const months = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
  return `${String(d.getUTCDate()).padStart(2, "0")}-${months[d.getUTCMonth()]}-${d.getUTCFullYear()}`;
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireHrOrAdminSession();
    if (auth.errorResponse) return auth.errorResponse;
    const tenant = await getActiveTenantContext();
    const body = await req.json();
    const cycleType = body.cycleType || "MONTHLY_OFFICE";
    const month = body.month || "2026-11";
    const halfPeriod = body.halfPeriod || (cycleType === "MONTHLY_OFFICE" ? "FULL" : "FIRST_HALF");
    const customWorkingDays = body.workingDays ? Number(body.workingDays) : null;
    const defaultFullDaysIfNoAttendance = body.defaultFullDaysIfNoAttendance !== false;

    const empCategory =
      cycleType === "MONTHLY_OFFICE"
        ? "OFFICE_STAFF"
        : cycleType === "BI_MONTHLY_TAMIL"
        ? "TAMIL_LABOUR"
        : "HINDI_LABOUR";

    const itemCategory =
      cycleType === "MONTHLY_OFFICE"
        ? "OFFICE"
        : cycleType === "BI_MONTHLY_TAMIL"
        ? "TAMIL_LABOUR"
        : "HINDI_CREW";

    const { start, end, defaultWorkingDays } = getCycleDateRange(month, halfPeriod);
    const monthInfo =
      cycleType === "MONTHLY_OFFICE"
        ? await computeMonthWorkingDaysInfo(month, halfPeriod, tenant.companyId)
        : null;
    const effectiveDefaultWorkingDays =
      customWorkingDays || monthInfo?.scheduledWorkingDays || defaultWorkingDays;

    const employees = await prisma.employeeOrLabour.findMany({
      where: {
        active: true,
        status: "ACTIVE",
        employmentStatus: { not: "RELIEVED" },
        category: empCategory,
        companyId: tenant.companyId,
      },
      orderBy: { name: "asc" },
    });

    const attendance = await prisma.attendanceRecord.findMany({
      where: {
        date: { gte: start, lte: end },
        employeeId: { in: employees.map((e) => e.id) },
      },
    });

    const attByEmp = new Map<string, typeof attendance>();
    for (const rec of attendance) {
      const list = attByEmp.get(rec.employeeId) || [];
      list.push(rec);
      attByEmp.set(rec.employeeId, list);
    }

    const advanceCategory = cycleType === "MONTHLY_OFFICE" ? "Employee Advance" : "Labour Advance";
    const [existingRun, prevBalMap, attBreakdownMap, cbAdvances, empAdvMap, linkedCbRows] = await Promise.all([
      prisma.payrollRun.findUnique({
        where: {
          cycleType_month_halfPeriod_companyFilter_companyId: {
            cycleType,
            month,
            halfPeriod,
            companyFilter: "ALL",
            companyId: tenant.companyId,
          },
        },
        include: { items: true },
      }),
      computePreviousCycleBalanceMap(tenant.companyId, cycleType, month, halfPeriod),
      computeAttendanceBreakdownMap(
        employees.map((e) => e.id),
        month,
        halfPeriod,
        tenant.companyId
      ),
      prisma.cashBookEntry.findMany({
        where: {
          companyId: tenant.companyId,
          date: { gte: start, lte: new Date(end.getTime() + 86399999) },
          category: advanceCategory,
        },
        select: { id: true, amount: true, counterpartyName: true, purpose: true },
      }),
      computePendingEmployeeAdvancesMap(
        employees.map((e) => e.id),
        month,
        halfPeriod,
        tenant.companyId
      ),
      prisma.employeeAdvance.findMany({
        where: { companyId: tenant.companyId, cashBookEntryId: { not: null } },
        select: { cashBookEntryId: true },
      }),
    ]);
    const linkedCbSet = new Set(linkedCbRows.map((x) => x.cashBookEntryId).filter(Boolean));
    const legacyCbAdvances = cbAdvances.filter((a) => !linkedCbSet.has(a.id));

    const existingByEmp = new Map(existingRun?.items.map((it) => [it.employeeId, it]) || []);

    const newItems = employees.map((emp) => {
      const recs = attByEmp.get(emp.id) || [];
      const summary = attBreakdownMap.get(emp.id);
      let daysPresent =
        cycleType === "MONTHLY_OFFICE"
          ? summary?.projectedPayableDays ?? 0
          : summary?.markedPayableSoFar ?? 0;
      const dailyAdvSum = summary?.dailyAdvanceSum ?? 0;
      const totalOtHours = summary?.otHours ?? 0;

      const prevIt = existingByEmp.get(emp.id);
      const totalWorkingDays =
        customWorkingDays ||
        (cycleType === "MONTHLY_OFFICE" ? monthInfo?.scheduledWorkingDays : undefined) ||
        prevIt?.totalWorkingDays ||
        effectiveDefaultWorkingDays;

      // For future/unmarked cycles with 0 attendance records, allow full-days planning default
      if (recs.length === 0 && defaultFullDaysIfNoAttendance && !prevIt) {
        daysPresent = totalWorkingDays;
      } else if (recs.length === 0 && prevIt) {
        daysPresent = prevIt.daysPresent;
      }

      const leaveDays = Math.max(0, Math.round((totalWorkingDays - daysPresent) * 100) / 100);

      const baseRate =
        cycleType === "MONTHLY_OFFICE"
          ? Number(emp.monthlySalary || emp.baseWage || 0)
          : Number(emp.dailyWage || emp.baseWage || 0);

      const isOffice = cycleType === "MONTHLY_OFFICE";
      const grossSalary = computeGrossForCycle(isOffice, baseRate, daysPresent, totalWorkingDays);

      const computedOt = computeHourlyOtAmount(isOffice, baseRate, totalOtHours, totalWorkingDays);
      const otAndIncentive = recs.length > 0 ? computedOt : (prevIt?.otAndIncentive ?? 0);
      const performanceIncentive = prevIt?.performanceIncentive || 0;
      const nightDutyAmount = prevIt?.nightDutyAmount || 0;
      const isDriver = (emp.designation || emp.role || "").toLowerCase().includes("driver");
      const vehicleAllowance = isDriver || Number(emp.defaultVehicleAllowance || 0) > 0
        ? (prevIt ? prevIt.vehicleAllowance : Number(emp.defaultVehicleAllowance || 0))
        : 0;
      const lastMonthBalance =
        prevBalMap.get(emp.id) ??
        (emp.employeeCode ? prevBalMap.get(`CODE:${emp.employeeCode}`) : undefined) ??
        0;
      const firstWord = emp.name.toLowerCase().trim().split(/[\s.]+/)[0];
      const escapedFirst = firstWord.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const wordRe = firstWord.length >= 3 ? new RegExp(`\\b${escapedFirst}\\b`, "i") : null;
      const specRe = firstWord.length >= 3 ? new RegExp(`\\b${escapedFirst}[^0-9]{0,6}(\\d+)`, "i") : null;
      const cashBookAdv = wordRe
        ? legacyCbAdvances.reduce((s, a) => {
            const text = `${a.counterpartyName || ""} ${a.purpose || ""}`;
            if (!wordRe.test(text)) return s;
            const m = specRe ? text.match(specRe) : null;
            if (m) return s + Number(m[1]);
            return text.includes(",") ? s : s + Number(a.amount || 0);
          }, 0)
        : 0;
      const empAdvSum = empAdvMap.get(emp.id)?.sum || 0;
      const advanceDeduction = prevIt
        ? Math.max(prevIt.advanceDeduction, Math.round(dailyAdvSum + cashBookAdv + empAdvSum))
        : Math.round(dailyAdvSum + cashBookAdv + empAdvSum);
      const expenseBalanceDeduction = prevIt?.expenseBalanceDeduction || 0;

      const netSalary = Math.round(
        grossSalary + otAndIncentive + performanceIncentive + nightDutyAmount + vehicleAllowance + lastMonthBalance - advanceDeduction - expenseBalanceDeduction
      );

      const paidCash = prevIt?.paidCash || 0;
      const paidBankOrGpay = prevIt?.paidBankOrGpay || 0;
      const paidGpay = prevIt?.paidGpay || 0;
      const totalPaid = Math.round((paidCash + paidBankOrGpay + paidGpay) * 100) / 100;
      const carryForwardBalance = Math.round((netSalary - totalPaid) * 100) / 100;
      const paymentStatus =
        prevIt?.paymentStatus === "HOLD"
          ? "HOLD"
          : totalPaid >= netSalary && (netSalary > 0 || totalPaid > 0)
          ? "PAID"
          : totalPaid > 0
          ? "PARTIAL"
          : "UNPAID";

      return {
        existingId: prevIt?.id || null,
        employeeId: emp.id,
        employeeName: emp.name,
        employeeCode: emp.employeeCode,
        category: itemCategory,
        company: emp.companyUnit === "INVI_CREATION" ? "INVI_CREATION" : "STANDARD_ROOFS",
        totalWorkingDays,
        daysPresent,
        leaveDays,
        baseRate,
        grossSalary,
        otAndIncentive,
        performanceIncentive,
        nightDutyAmount,
        vehicleAllowance,
        lastMonthBalance,
        advanceDeduction,
        expenseBalanceDeduction,
        netSalary,
        paidCash,
        paidBankOrGpay,
        paidGpay,
        gpayWallet: prevIt?.gpayWallet || null,
        paymentChannel: prevIt?.paymentChannel || "CASH",
        paymentStatus,
        paymentReason: prevIt?.paymentReason || null,
        paymentRef: prevIt?.paymentRef || null,
        paidDate: prevIt?.paidDate || null,
        performanceScore: prevIt?.performanceScore ?? null,
        carryForwardBalance,
        isCleared: paymentStatus === "PAID",
        notes: prevIt?.notes || (recs.length > 0 ? `Synced from ${recs.length} attendance records` : "Planned / Default Working Days"),
        designation: emp.designation || emp.role || null,
        joiningDate: fmtJoining(emp.dateOfJoining),
        location: emp.location || "ERODE",
        state: emp.state || "TAMIL NADU",
        mobileNo: emp.phone || null,
        aadhaarNo: emp.aadhaarNumber || null,
        bankName: emp.bankName || null,
        accountNo: emp.bankAccountNo || emp.bankAccountNumber || null,
      };
    });

    const totalGross = newItems.reduce((s, x) => s + x.grossSalary, 0);
    const totalDeductions = newItems.reduce((s, x) => s + x.advanceDeduction + x.expenseBalanceDeduction, 0);
    const totalNet = newItems.reduce((s, x) => s + x.netSalary, 0);
    const paidCash = newItems.reduce((s, x) => s + x.paidCash, 0);
    const paidBank = newItems.reduce((s, x) => s + x.paidBankOrGpay + (x.paidGpay || 0), 0);

    const run = await prisma.payrollRun.upsert({
      where: {
        cycleType_month_halfPeriod_companyFilter_companyId: {
          cycleType,
          month,
          halfPeriod,
          companyFilter: "ALL",
          companyId: tenant.companyId,
        },
      },
      update: {
        totalGross,
        totalDeductions,
        totalNet,
        paidCash,
        paidBank,
      },
      create: {
        cycleType,
        month,
        halfPeriod,
        companyFilter: "ALL",
        companyId: tenant.companyId,
        status: "DRAFT",
        totalGross,
        totalDeductions,
        totalNet,
        paidCash,
        paidBank,
      },
    });

    // Preserve existing PayrollItem IDs so payment proof & CashBook voucher links never break
    const activeEmpIds = new Set(newItems.map((it) => it.employeeId));
    const staleIds = (existingRun?.items || [])
      .filter((it) => !activeEmpIds.has(it.employeeId) && !it.employeeId.startsWith("ADHOC_"))
      .map((it) => it.id);
    if (staleIds.length > 0) {
      await prisma.payrollItem.deleteMany({ where: { id: { in: staleIds } } });
    }

    const toCreate: Array<Omit<(typeof newItems)[number], "existingId"> & { payrollRunId: string }> = [];
    for (const item of newItems) {
      const { existingId, ...data } = item;
      if (existingId) {
        await prisma.payrollItem.update({
          where: { id: existingId },
          data,
        });
      } else {
        toCreate.push({ ...data, payrollRunId: run.id });
      }
    }
    if (toCreate.length > 0) {
      await prisma.payrollItem.createMany({ data: toCreate });
    }

    const updated = await prisma.payrollRun.findUnique({
      where: { id: run.id },
      include: { items: { orderBy: { employeeName: "asc" } } },
    });

    if (updated?.status === "PAID") {
      await syncLinkedCashBookForPaidRun(updated.id);
    }

    const empIds = updated ? Array.from(new Set(updated.items.map((it) => it.employeeId).filter(Boolean))) : [];
    const attMap = updated ? await computeAttendanceBreakdownMap(empIds, updated.month, updated.halfPeriod, tenant.companyId) : new Map();

    return NextResponse.json({
      success: true,
      run: updated
        ? {
            ...updated,
            items: updated.items.map((it) => {
              const att = attMap.get(it.employeeId);
              const isOfficeItem = it.category === "OFFICE";
              const hasAtt = Boolean(att && att.totalRecords > 0);
              const actualMarkedDays = isOfficeItem
                ? hasAtt
                  ? Math.min(it.totalWorkingDays, att!.markedPayableSoFar)
                  : it.daysPresent
                : it.daysPresent;
              const remainingWorkingDays =
                isOfficeItem && hasAtt
                  ? Math.max(0, Math.min(att!.remainingScheduledDays, Math.max(0, it.totalWorkingDays - actualMarkedDays)))
                  : 0;
              const earnedTillDate = isOfficeItem
                ? computeGrossForCycle(true, it.baseRate, actualMarkedDays, it.totalWorkingDays)
                : it.grossSalary;

              return {
                ...it,
                actualMarkedDays,
                remainingWorkingDays,
                earnedTillDate,
                attendanceSummary: att || {
                  presentCount: 0,
                  halfDayCount: 0,
                  paidLeaveCount: 0,
                  absentCount: 0,
                  otHours: 0,
                  payableDays: 0,
                  markedPayableSoFar: actualMarkedDays,
                  remainingScheduledDays: remainingWorkingDays,
                  projectedPayableDays: it.daysPresent,
                  scheduledWorkingDays: it.totalWorkingDays,
                  dailyAdvanceSum: 0,
                  totalRecords: 0,
                },
              };
            }),
          }
        : updated,
      syncedEmployees: newItems.length,
    });
  } catch (error: any) {
    console.error("[POST /api/payroll/generate]", error);
    return NextResponse.json(
      { success: false, error: error.message || "Failed to generate payroll" },
      { status: 500 }
    );
  }
}
