import { requireTrialWriteAccess } from "@/lib/trial";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUserSession, hasModulePermission } from "@/lib/auth";
import { getActiveTenantContext } from "@/lib/tenant";
import { recordAttendanceAuditAndNotify } from "@/lib/attendanceActivity";
import { getTodayISTDateString } from "@/lib/payrollAttendanceSync";
import { encodeDualApproval, notifyManagersOfHrAttendanceUpdate, parseDualApproval, resolveApproverSlot } from "@/lib/attendanceApproval";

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
          reviewRemarks: encodeDualApproval({
            managerApproved: false,
            managerName: null,
            seniorManagerApproved: false,
            seniorManagerName: null,
            cleanRemarks: null,
          }),
        },
        update: {
          status: "PENDING_REVIEW",
          submittedById: session.userId,
          submittedByName: session.name,
          submittedAt: new Date(),
          reviewRemarks: encodeDualApproval({
            managerApproved: false,
            managerName: null,
            seniorManagerApproved: false,
            seniorManagerName: null,
            cleanRemarks: null,
          }),
        },
      });

      await notifyManagersOfHrAttendanceUpdate({
        companyId: tenant.companyId,
        dateStr,
        actorName: session.name,
        detail: "Submitted for dual approval",
      });

      await recordAttendanceAuditAndNotify({
        companyId: tenant.companyId,
        date: dateStr,
        actorId: session.userId,
        actorName: session.name,
        actorEmail: session.email,
        actorRole: tenant.role,
        actionType: "SUBMIT_APPROVAL",
        summary: `Submitted ${dateStr} attendance batch for Manager & Senior Manager approval`,
        notifyTitle: `HR updated attendance — Action Required: Manager & Senior Manager Approval`,
        notifyMessage: `${session.name} submitted ${dateStr} daily attendance for mandatory Manager & Senior Manager approval.`,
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

      if (action === "request_changes") {
        const encoded = encodeDualApproval({
          managerApproved: false,
          managerName: null,
          seniorManagerApproved: false,
          seniorManagerName: null,
          cleanRemarks: remarks,
        });
        const approval = await prisma.attendanceBatchApproval.upsert({
          where: { companyId_date: { companyId: tenant.companyId, date: targetDate } },
          create: {
            companyId: tenant.companyId,
            date: targetDate,
            status: "CHANGES_REQUESTED",
            reviewedById: session.userId,
            reviewedByName: session.name,
            reviewedAt: new Date(),
            reviewRemarks: encoded,
          },
          update: {
            status: "CHANGES_REQUESTED",
            reviewedById: session.userId,
            reviewedByName: session.name,
            reviewedAt: new Date(),
            reviewRemarks: encoded,
          },
        });

        await recordAttendanceAuditAndNotify({
          companyId: tenant.companyId,
          date: dateStr,
          actorId: session.userId,
          actorName: session.name,
          actorEmail: session.email,
          actorRole: tenant.role,
          actionType: "REQUEST_CHANGES",
          summary: `Requested changes for ${dateStr} attendance${remarks ? `: ${remarks}` : ""}`,
          notifyTitle: `Attendance Changes Requested (${dateStr})`,
          notifyMessage: `${session.name} requested changes on ${dateStr}${remarks ? `: ${remarks}` : "."}`,
          notifyType: "ALERT",
        });

        return NextResponse.json({ success: true, approval });
      }

      const existing = await prisma.attendanceBatchApproval.findUnique({
        where: { companyId_date: { companyId: tenant.companyId, date: targetDate } },
      });
      const state = parseDualApproval(existing);
      const slot = resolveApproverSlot(session.email, session.role);

      if (slot === "MANAGER") {
        state.managerApproved = true;
        state.managerName = session.name || "Manager";
      } else if (slot === "SENIOR_MANAGER") {
        state.seniorManagerApproved = true;
        state.seniorManagerName = session.name || "Senior Manager";
      } else {
        // Super Admin completes remaining approvals (or both)
        if (!state.managerApproved) {
          state.managerApproved = true;
          state.managerName = session.name || "Super Admin";
        }
        if (!state.seniorManagerApproved) {
          state.seniorManagerApproved = true;
          state.seniorManagerName = session.name || "Super Admin";
        }
      }
      if (remarks) state.cleanRemarks = remarks;

      const bothApproved = state.managerApproved && state.seniorManagerApproved;
      const nextStatus = bothApproved ? "APPROVED" : "PENDING_REVIEW";
      const encodedRemarks = encodeDualApproval(state);
      const combinedReviewer = [state.managerName, state.seniorManagerName].filter(Boolean).join(" & ") || session.name;

      const approval = await prisma.attendanceBatchApproval.upsert({
        where: { companyId_date: { companyId: tenant.companyId, date: targetDate } },
        create: {
          companyId: tenant.companyId,
          date: targetDate,
          status: nextStatus,
          reviewedById: session.userId,
          reviewedByName: combinedReviewer,
          reviewedAt: new Date(),
          reviewRemarks: encodedRemarks,
        },
        update: {
          status: nextStatus,
          reviewedById: session.userId,
          reviewedByName: combinedReviewer,
          reviewedAt: new Date(),
          reviewRemarks: encodedRemarks,
        },
      });

      await recordAttendanceAuditAndNotify({
        companyId: tenant.companyId,
        date: dateStr,
        actorId: session.userId,
        actorName: session.name,
        actorEmail: session.email,
        actorRole: tenant.role,
        actionType: "APPROVE_ATTENDANCE",
        summary: bothApproved
          ? `FINAL APPROVED ${dateStr} attendance (Manager: ${state.managerName} + Senior Manager: ${state.seniorManagerName})`
          : `${slot === "MANAGER" ? "Manager" : "Senior Manager"} approved ${dateStr} attendance — awaiting ${slot === "MANAGER" ? "Senior Manager" : "Manager"} approval`,
        notifyTitle: bothApproved
          ? `Attendance FINAL APPROVED (${dateStr})`
          : `Partial Approval (${dateStr}) — Awaiting ${slot === "MANAGER" ? "Senior Manager" : "Manager"}`,
        notifyMessage: bothApproved
          ? `Both Manager (${state.managerName}) and Senior Manager (${state.seniorManagerName}) approved ${dateStr} attendance.`
          : `${session.name} approved ${dateStr}; awaiting ${slot === "MANAGER" ? "Senior Manager" : "Manager"} approval.`,
        notifyType: "APPROVAL",
      });

      return NextResponse.json({ success: true, approval, dualState: state });
    }

    return NextResponse.json({ success: false, error: "Unsupported approval action." }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || "Failed to update attendance approval." }, { status: 500 });
  }
}
