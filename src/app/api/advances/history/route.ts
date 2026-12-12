import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUserSession, hasModulePermission } from "@/lib/auth";
import { getActiveTenantContext } from "@/lib/tenant";
import { NO_CACHE_HEADERS } from "@/lib/noCache";

export const dynamic = "force-dynamic";

export interface AdvanceTimelineEvent {
  id: string;
  date: string;
  type: "DAILY_ADVANCE" | "EMPLOYEE_ADVANCE" | "PAYROLL_DEDUCTION";
  description: string;
  issued: number;
  deducted: number;
  runningBalance: number;
  status: string;
}

export async function GET(req: NextRequest) {
  try {
    const session = await getCurrentUserSession();
    if (!session) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }
    if (
      !hasModulePermission(session, "advances", "view") &&
      !hasModulePermission(session, "labour", "view")
    ) {
      return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
    }

    const tenant = await getActiveTenantContext();
    const { searchParams } = new URL(req.url);
    const employeeId = searchParams.get("employeeId");
    if (!employeeId) {
      return NextResponse.json(
        { success: false, error: "employeeId query parameter is required" },
        { status: 400 }
      );
    }

    const employee = await prisma.employeeOrLabour.findFirst({
      where: {
        id: employeeId,
        companyId: tenant.companyId,
        companyUnit: tenant.companyUnit,
      },
      select: { id: true, name: true, employeeCode: true, category: true },
    });
    if (!employee) {
      return NextResponse.json({ success: false, error: "Worker not found" }, { status: 404 });
    }

    const [dailyAdvances, empAdvances, payrollItems] = await Promise.all([
      prisma.attendanceRecord.findMany({
        where: { employeeId, dailyAdvance: { gt: 0 } },
        orderBy: { date: "asc" },
        select: { id: true, date: true, dailyAdvance: true, siteName: true },
      }),
      prisma.employeeAdvance.findMany({
        where: { employeeId, companyId: tenant.companyId },
        orderBy: { advanceDate: "asc" },
        select: { id: true, advanceDate: true, amount: true, status: true, notes: true },
      }),
      prisma.payrollItem.findMany({
        where: {
          employeeId,
          advanceDeduction: { gt: 0 },
          payrollRun: {
            companyId: tenant.companyId,
            status: { in: ["APPROVED", "PAID"] },
          },
        },
        include: {
          payrollRun: { select: { id: true, month: true, halfPeriod: true, status: true, createdAt: true } },
        },
      }),
    ]);

    const rawEvents: Omit<AdvanceTimelineEvent, "runningBalance">[] = [];

    for (const d of dailyAdvances) {
      rawEvents.push({
        id: `daily-${d.id}`,
        date: d.date.toISOString().slice(0, 10),
        type: "DAILY_ADVANCE",
        description: `Daily site advance${d.siteName ? ` (${d.siteName})` : ""}`,
        issued: Number(d.dailyAdvance || 0),
        deducted: 0,
        status: "ISSUED",
      });
    }

    for (const a of empAdvances) {
      rawEvents.push({
        id: `emp-${a.id}`,
        date: a.advanceDate.toISOString().slice(0, 10),
        type: "EMPLOYEE_ADVANCE",
        description: a.notes ? `Employee advance: ${a.notes}` : "Employee advance",
        issued: Number(a.amount || 0),
        deducted: 0,
        status: a.status,
      });
    }

    for (const p of payrollItems) {
      const month = p.payrollRun.month;
      const half = p.payrollRun.halfPeriod || "FULL";
      const approxDate = half === "FIRST_HALF" ? `${month}-15` : `${month}-28`;
      rawEvents.push({
        id: `pay-${p.id}`,
        date: approxDate,
        type: "PAYROLL_DEDUCTION",
        description: `Payroll deduction (${month} • ${half})`,
        issued: 0,
        deducted: Number(p.advanceDeduction || 0),
        status: p.payrollRun.status,
      });
    }

    rawEvents.sort((a, b) => a.date.localeCompare(b.date));

    let running = 0;
    let totalIssued = 0;
    let totalDeducted = 0;
    const timeline: AdvanceTimelineEvent[] = rawEvents.map((ev) => {
      totalIssued += ev.issued;
      totalDeducted += ev.deducted;
      running = Number((running + ev.issued - ev.deducted).toFixed(2));
      return { ...ev, runningBalance: running };
    });

    return NextResponse.json({
      success: true,
      employee,
      summary: {
        totalIssued: Number(totalIssued.toFixed(2)),
        totalDeducted: Number(totalDeducted.toFixed(2)),
        remainingBalance: running,
      },
      timeline,
    }, { headers: NO_CACHE_HEADERS });
  } catch (err: any) {
    console.error("[GET /api/advances/history] Error:", err);
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to load advance history" },
      { status: 500 }
    );
  }
}
