import { prisma } from "@/lib/prisma";

export interface DualApprovalState {
  managerApproved: boolean;
  managerName: string | null;
  seniorManagerApproved: boolean;
  seniorManagerName: string | null;
  cleanRemarks: string | null;
}

const DUAL_TAG_RE = /^\[DUAL:MGR=([^|\]]*)\|SM=([^\]]*)\]\s*/;

export function parseDualApproval(
  batchApproval?: { status?: string | null; reviewRemarks?: string | null; reviewedByName?: string | null } | null
): DualApprovalState {
  const raw = String(batchApproval?.reviewRemarks || "");
  const m = DUAL_TAG_RE.exec(raw);
  if (m) {
    const mgr = m[1]?.trim() || null;
    const sm = m[2]?.trim() || null;
    const clean = raw.replace(DUAL_TAG_RE, "").trim() || null;
    return {
      managerApproved: Boolean(mgr),
      managerName: mgr,
      seniorManagerApproved: Boolean(sm),
      seniorManagerName: sm,
      cleanRemarks: clean,
    };
  }
  const isApproved = batchApproval?.status === "APPROVED";
  return {
    managerApproved: isApproved,
    managerName: isApproved ? batchApproval?.reviewedByName || "Manager" : null,
    seniorManagerApproved: isApproved,
    seniorManagerName: isApproved ? batchApproval?.reviewedByName || "Senior Manager" : null,
    cleanRemarks: raw.trim() || null,
  };
}

export function encodeDualApproval(state: DualApprovalState): string {
  const mgr = (state.managerApproved ? state.managerName || "Manager" : "").replace(/[|\]]/g, "");
  const sm = (state.seniorManagerApproved ? state.seniorManagerName || "Senior Manager" : "").replace(/[|\]]/g, "");
  const prefix = `[DUAL:MGR=${mgr}|SM=${sm}]`;
  return state.cleanRemarks ? `${prefix} ${state.cleanRemarks}` : prefix;
}

export function resolveApproverSlot(email?: string | null, role?: string | null): "MANAGER" | "SENIOR_MANAGER" | "SUPER_ADMIN" {
  const em = String(email || "").trim().toLowerCase();
  const r = String(role || "").trim().toUpperCase();
  if (em === "manager@standardroofs.in" || em === "sivakumar@standardroofs.in" || r === "PROJECT_MANAGER") {
    return "MANAGER";
  }
  if (
    em === "seniormanager@standardroofs.in" ||
    em === "gowrishanker.g@standardroofs.in" ||
    em === "info@standardroofs.in" ||
    r === "MANAGING_DIRECTOR" ||
    r === "ADMIN"
  ) {
    return "SENIOR_MANAGER";
  }
  if (r === "SUPER_ADMIN" || em === "superadmin@standardroofs.in" || em === "technical@standardroofs.in") {
    return "SUPER_ADMIN";
  }
  return "MANAGER";
}

export async function notifyManagersOfHrAttendanceUpdate(params: {
  companyId: string;
  dateStr: string;
  actorName: string;
  detail?: string;
}) {
  try {
    const targetDate = new Date(`${params.dateStr}T00:00:00.000Z`);
    await prisma.attendanceBatchApproval.upsert({
      where: { companyId_date: { companyId: params.companyId, date: targetDate } },
      create: {
        companyId: params.companyId,
        date: targetDate,
        status: "PENDING_REVIEW",
        submittedByName: params.actorName,
        submittedAt: new Date(),
        reviewRemarks: encodeDualApproval({
          managerApproved: false,
          managerName: null,
          seniorManagerApproved: false,
          seniorManagerName: null,
          cleanRemarks: params.detail || null,
        }),
      },
      update: {
        status: "PENDING_REVIEW",
        submittedByName: params.actorName,
        submittedAt: new Date(),
        reviewRemarks: encodeDualApproval({
          managerApproved: false,
          managerName: null,
          seniorManagerApproved: false,
          seniorManagerName: null,
          cleanRemarks: params.detail || null,
        }),
      },
    });

    const recipients = await prisma.user.findMany({
      where: {
        active: true,
        OR: [
          { email: { in: ["manager@standardroofs.in", "seniormanager@standardroofs.in", "sivakumar@standardroofs.in", "gowrishanker.g@standardroofs.in", "superadmin@standardroofs.in", "info@standardroofs.in"] } },
          { role: { in: ["SUPER_ADMIN", "MANAGING_DIRECTOR", "PROJECT_MANAGER"] } },
        ],
      },
      select: { id: true, email: true },
    });

    if (recipients.length > 0) {
      await prisma.notification.createMany({
        data: recipients.map((u) => ({
          companyId: params.companyId,
          userId: u.id,
          userEmail: u.email,
          title: "HR updated attendance — Action Required: Manager & Senior Manager Approval",
          message: `${params.actorName} updated attendance (${params.dateStr})${params.detail ? ` — ${params.detail}` : ""}. Both Manager and Senior Manager approvals are required.`,
          type: "APPROVAL",
          link: `/attendance?date=${encodeURIComponent(params.dateStr)}`,
          isRead: false,
        })),
      });
    }
  } catch (err) {
    console.warn("[notifyManagersOfHrAttendanceUpdate] Warning:", err);
  }
}
