import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getActiveTenantContext } from "@/lib/tenant";
import { getTodayISTDateString, syncEmployeeToOpenDraftRuns } from "@/lib/payrollAttendanceSync";
import { recordAttendanceAuditAndNotify } from "@/lib/attendanceActivity";

async function recalcEmployeeAdvanceBalance(employeeId: string) {
  const agg = await prisma.employeeAdvance.aggregate({
    where: { employeeId, status: { in: ["PENDING_DEDUCTION", "CARRY_FORWARD"] } },
    _sum: { amount: true },
  });
  await prisma.employeeOrLabour.update({
    where: { id: employeeId },
    data: { cashAdvanceBalance: Number(agg._sum.amount || 0).toFixed(2) },
  });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const tenant = await getActiveTenantContext();
    if (!tenant.session || !tenant.userId) {
      return NextResponse.json({ success: false, error: "Authentication required" }, { status: 401 });
    }

    const { id } = await context.params;
    const existing = await prisma.employeeAdvance.findFirst({
      where: { id, companyId: tenant.companyId },
      include: { employee: true },
    });
    if (!existing) {
      return NextResponse.json({ success: false, error: "Advance record not found" }, { status: 404 });
    }

    const body = await req.json();
    const amount = body.amount !== undefined ? Number(body.amount) : existing.amount;
    if (!amount || amount <= 0) {
      return NextResponse.json({ success: false, error: "Amount must be greater than zero" }, { status: 400 });
    }

    const advanceDate = body.advanceDate ? new Date(`${String(body.advanceDate).slice(0, 10)}T00:00:00.000Z`) : existing.advanceDate;
    const paymentMode = body.paymentMode !== undefined ? String(body.paymentMode) : existing.paymentMode;
    const notes = body.notes !== undefined ? (String(body.notes).trim() || null) : existing.notes;
    const status = body.status !== undefined ? String(body.status) : existing.status;

    const updated = await prisma.employeeAdvance.update({
      where: { id },
      data: {
        amount,
        advanceDate,
        paymentMode,
        notes,
        status,
        ...(body.deductedPayrollMonth !== undefined ? { deductedPayrollMonth: body.deductedPayrollMonth } : {}),
      },
      include: {
        employee: { select: { id: true, name: true, employeeCode: true, category: true, designation: true } },
      },
    });

    if (existing.cashBookEntryId) {
      await prisma.cashBookEntry
        .update({
          where: { id: existing.cashBookEntryId },
          data: {
            amount: amount.toFixed(2),
            date: advanceDate,
            walletName: paymentMode,
            purpose: notes
              ? `Salary Advance (${existing.employee.name}): ${notes}`
              : `Salary Advance (${existing.employee.name} • ${existing.employee.employeeCode})`,
          },
        })
        .catch(() => {});
    }

    await recalcEmployeeAdvanceBalance(existing.employeeId);
    await syncEmployeeToOpenDraftRuns(tenant.companyId, true);

    if (tenant.userId) {
      await recordAttendanceAuditAndNotify({
        companyId: tenant.companyId,
        date: getTodayISTDateString(),
        actorId: tenant.userId,
        actorName: tenant.session?.name || "Admin",
        actorEmail: tenant.session?.email || "",
        actorRole: tenant.role,
        actionType: "ADVANCE_UPDATE",
        workerCode: existing.employee.employeeCode,
        workerName: existing.employee.name,
        summary: `Advance ₹${Number(existing.amount)} (${existing.status}) -> ₹${Number(updated.amount)} (${updated.status})`,
        notifyType: "ATTENDANCE",
      }).catch(() => {});
    }

    return NextResponse.json({ success: true, advance: updated });
  } catch (err: any) {
    console.error("[PATCH /api/advances/[id]]", err);
    return NextResponse.json({ success: false, error: err.message || "Failed to update advance" }, { status: 500 });
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const tenant = await getActiveTenantContext();
    if (!tenant.session || !tenant.userId) {
      return NextResponse.json({ success: false, error: "Authentication required" }, { status: 401 });
    }

    const { id } = await context.params;
    const existing = await prisma.employeeAdvance.findFirst({
      where: { id, companyId: tenant.companyId },
    });
    if (!existing) {
      return NextResponse.json({ success: false, error: "Advance record not found" }, { status: 404 });
    }

    await prisma.employeeAdvance.delete({ where: { id } });

    if (existing.cashBookEntryId) {
      await prisma.cashBookEntry.delete({ where: { id: existing.cashBookEntryId } }).catch(() => {});
    }

    await recalcEmployeeAdvanceBalance(existing.employeeId);
    await syncEmployeeToOpenDraftRuns(tenant.companyId, true);

    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error("[DELETE /api/advances/[id]]", err);
    return NextResponse.json({ success: false, error: err.message || "Failed to delete advance" }, { status: 500 });
  }
}
