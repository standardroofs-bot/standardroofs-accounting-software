import { requireTrialWriteAccess } from "@/lib/trial";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUserSession, hasModulePermission } from "@/lib/auth";
import { getActiveTenantContext } from "@/lib/tenant";
import { recordAttendanceAuditAndNotify } from "@/lib/attendanceActivity";
import { getTodayISTDateString } from "@/lib/payrollAttendanceSync";

export async function POST(request: Request) {
  const trialBlock = await requireTrialWriteAccess();
  if (trialBlock) return trialBlock;
  try {
    const session = await getCurrentUserSession();
    if (!session) {
      return NextResponse.json({ success: false, error: "Authentication required." }, { status: 401 });
    }
    const tenant = await getActiveTenantContext();
    const body = await request.json();
    const dateStr = String(body.date || getTodayISTDateString()).slice(0, 10);
    const action = String(body.action || "").toLowerCase();
    const remarks = body.remarks ? String(body.remarks).trim() : null;
    const targetDate = new Date(`${dateStr}T00:00:00.000Z`);

    const canSubmit =
      hasModulePermission(session, "labour", "create") ||
      hasModulePermission(session, "labour", "edit") ||
      ["SUPER_ADMIN", "MANAGING_DIRECTOR", "HR_MANAGER"].includes(session.role);
    const canApprove =
      (hasModulePermission(session, "labour", "approve") ||
        hasModulePermission(session, "approvals", "approve") ||
        ["SUPER_ADMIN", "MANAGING_DIRECTOR", "PROJECT_MANAGER"].includes(session.role)) &&
      session.role !== "HR_MANAGER";

    if (action === "submit") {
      if (!canSubmit) {
        return NextResponse.json(
          { success: false, error: "Forbidden: Only HR or Admin can submit daily attendance for approval." },
          { status: 403 }
        );
      }
      const approval = await prisma.attendanceBatchApproval.upsert({
        where: { companyId_date: { companyId: tenant.companyId, date: targetDate } },
        create: {
          companyId: tenant.companyId,
          date: targetDate,
          status: "PENDING_REVIEW",
          submittedById: session.userId,
          submittedByName: session.name,
          submittedAt: new Date(),
        },
        update: {
          status: "PENDING_REVIEW",
          submittedById: session.userId,
          submittedByName: session.name,
          submittedAt: new Date(),
        },
      });

      await recordAttendanceAuditAndNotify({
        companyId: tenant.companyId,
        date: dateStr,
        actorId: session.userId,
        actorName: session.name,
        actorEmail: session.email,
        actionType: "SUBMIT_APPROVAL",
        summary: `Submitted ${dateStr} attendance batch for approval`,
        notifyTitle: `Attendance Pending Approval (${dateStr})`,
        notifyMessage: `${session.name} submitted ${dateStr} daily attendance for review & approval.`,
        notifyType: "APPROVAL",
      });

      return NextResponse.json({ success: true, approval });
    }

    if (action === "approve" || action === "request_changes") {
      if (!canApprove) {
        return NextResponse.json(
          { success: false, error: "Forbidden: Only Senior Manager (MD), Manager, or Super Admin can approve/review attendance." },
          { status: 403 }
        );
      }
      const nextStatus = action === "approve" ? "APPROVED" : "CHANGES_REQUESTED";
      const approval = await prisma.attendanceBatchApproval.upsert({
        where: { companyId_date: { companyId: tenant.companyId, date: targetDate } },
        create: {
          companyId: tenant.companyId,
          date: targetDate,
          status: nextStatus,
          reviewedById: session.userId,
          reviewedByName: session.name,
          reviewedAt: new Date(),
          reviewRemarks: remarks,
        },
        update: {
          status: nextStatus,
          reviewedById: session.userId,
          reviewedByName: session.name,
          reviewedAt: new Date(),
          reviewRemarks: remarks,
        },
      });

      await recordAttendanceAuditAndNotify({
        companyId: tenant.companyId,
        date: dateStr,
        actorId: session.userId,
        actorName: session.name,
        actorEmail: session.email,
        actionType: action === "approve" ? "APPROVE_ATTENDANCE" : "REQUEST_CHANGES",
        summary:
          action === "approve"
            ? `Approved ${dateStr} attendance${remarks ? ` (${remarks})` : ""}`
            : `Requested changes for ${dateStr} attendance${remarks ? `: ${remarks}` : ""}`,
        notifyTitle:
          action === "approve"
            ? `Attendance Approved (${dateStr})`
            : `Attendance Changes Requested (${dateStr})`,
        notifyMessage:
          action === "approve"
            ? `${session.name} approved daily attendance for ${dateStr}.`
            : `${session.name} requested changes on ${dateStr}${remarks ? `: ${remarks}` : "."}`,
        notifyType: action === "approve" ? "APPROVAL" : "ALERT",
      });

      return NextResponse.json({ success: true, approval });
    }

    return NextResponse.json({ success: false, error: "Unsupported approval action." }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || "Failed to update attendance approval." }, { status: 500 });
  }
}
