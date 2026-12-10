import { prisma } from "@/lib/prisma";

const STAKEHOLDER_EMAILS = [
  "monika@standardroofs.in",
  "hr@standardroofs.in",
  "gowrishanker.g@standardroofs.in",
  "seniormanager@standardroofs.in",
  "sivakumar@standardroofs.in",
  "manager@standardroofs.in",
  "srimanikandan@standardroofs.in",
  "technical@standardroofs.in",
];

export function formatISTTimestamp(date: Date = new Date()): string {
  return (
    new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    }).format(date) + " IST"
  );
}

export async function recordAttendanceAuditAndNotify(params: {
  companyId: string;
  date: string;
  actorId: string;
  actorName: string;
  actorEmail: string;
  actionType:
    | "MARK_ATTENDANCE"
    | "EDIT_ATTENDANCE"
    | "BULK_MARK"
    | "TOGGLE_ACTIVE"
    | "SUBMIT_APPROVAL"
    | "APPROVE_ATTENDANCE"
    | "REQUEST_CHANGES";
  workerCode?: string | null;
  workerName?: string | null;
  summary: string;
  notifyTitle?: string;
  notifyMessage?: string;
  notifyType?: "ATTENDANCE" | "APPROVAL" | "ALERT";
}) {
  const istTimestamp = formatISTTimestamp();

  await prisma.attendanceAuditLog.create({
    data: {
      companyId: params.companyId,
      date: params.date,
      actorId: params.actorId,
      actorName: params.actorName,
      actorEmail: params.actorEmail,
      actionType: params.actionType,
      workerCode: params.workerCode || null,
      workerName: params.workerName || null,
      summary: params.summary,
      istTimestamp,
    },
  });

  // Deliver notification to Monika, Gowri, Sivakumar, and Super Admin
  const recipients = await prisma.user.findMany({
    where: {
      active: true,
      OR: [
        { email: { in: STAKEHOLDER_EMAILS } },
        { role: "SUPER_ADMIN" },
      ],
    },
    select: { id: true, email: true },
  });

  if (recipients.length === 0) return;

  const title =
    params.notifyTitle ||
    (params.workerCode
      ? `Attendance Update: ${params.workerCode} (${params.workerName || "Worker"})`
      : `Attendance Update (${params.date})`);
  const message =
    params.notifyMessage ||
    `${params.actorName}: ${params.summary} (${istTimestamp})`;
  const link = `/attendance?date=${encodeURIComponent(params.date)}`;

  await prisma.notification.createMany({
    data: recipients.map((u) => ({
      companyId: params.companyId,
      userId: u.id,
      userEmail: u.email,
      title,
      message,
      type: params.notifyType || "ATTENDANCE",
      link,
      isRead: false,
    })),
  });
}
