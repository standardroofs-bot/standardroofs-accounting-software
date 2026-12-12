import { requireTrialWriteAccess } from "@/lib/trial";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getActiveTenantContext } from "@/lib/tenant";
import { getTodayISTDateString } from "@/lib/payrollAttendanceSync";
import { recordAttendanceAuditAndNotify } from "@/lib/attendanceActivity";

export async function POST(req: NextRequest) {
  const trialBlock = await requireTrialWriteAccess();
  if (trialBlock) return trialBlock;
  try {
    const tenant = await getActiveTenantContext();
    const body = await req.json();
    const { payrollRunId } = body;

    if (!payrollRunId) {
      return NextResponse.json({ success: false, error: "payrollRunId is required" }, { status: 400 });
    }

    const run = await prisma.payrollRun.findFirst({ where: { id: payrollRunId, companyId: tenant.companyId } });
    if (!run) {
      return NextResponse.json({ success: false, error: "Payroll run not found in active organization" }, { status: 404 });
    }

    // Reverse/cleanup linked CashBook summary entry if posted on approval
    const isOffice = run.cycleType === "MONTHLY_OFFICE";
    const expenseCategory = isOffice ? "Employee Salary" : "Labour Wages";
    const purposeKey = `${expenseCategory} (${run.month} ${run.halfPeriod})`;

    await prisma.cashBookEntry.deleteMany({
      where: {
        category: expenseCategory,
        purpose: purposeKey,
      },
    });

    const updatedRun = await prisma.payrollRun.update({
      where: { id: payrollRunId },
      data: {
        status: "DRAFT",
        approvedBy: null,
        approvedAt: null,
      },
      include: {
        items: { orderBy: { employeeName: "asc" } },
      },
    });

    if (tenant.userId) {
      await recordAttendanceAuditAndNotify({
        companyId: tenant.companyId,
        date: getTodayISTDateString(),
        actorId: tenant.userId,
        actorName: tenant.session?.name || "Admin",
        actorEmail: tenant.session?.email || "",
        actorRole: tenant.role,
        actionType: "PAYROLL_REOPEN",
        summary: `Reopened ${run.cycleType} payroll for ${run.month} (${run.halfPeriod}) -> DRAFT`,
        notifyType: "APPROVAL",
      }).catch(() => {});
    }

    return NextResponse.json({
      success: true,
      run: updatedRun,
    });
  } catch (error: any) {
    console.error("[POST /api/payroll/reopen]", error);
    return NextResponse.json(
      { success: false, error: error.message || "Failed to reopen payroll cycle" },
      { status: 500 }
    );
  }
}
