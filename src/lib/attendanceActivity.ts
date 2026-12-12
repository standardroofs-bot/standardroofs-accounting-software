import { prisma } from "@/lib/prisma";

const STAKEHOLDER_EMAILS = [
  "superadmin@standardroofs.in",
  "info@standardroofs.in",
  "monika@standardroofs.in",
  "hr@standardroofs.in",
  "gowrishanker.g@standardroofs.in",
  "seniormanager@standardroofs.in",
  "sivakumar@standardroofs.in",
  "manager@standardroofs.in",
  "srimanikandan@standardroofs.in",
  "technical@standardroofs.in",
  "accounts@standardroofs.in",
];

export function resolveActorRoleLabel(email?: string | null, role?: string | null): string {
  const em = String(email || "").trim().toLowerCase();
  if (em === "superadmin@standardroofs.in") return "Super Admin";
  if (em === "info@standardroofs.in") return "Admin / MD";
  if (em === "accounts@standardroofs.in") return "Accounts";
  if (em === "hr@standardroofs.in") return "HR Manager";
  if (em === "technical@standardroofs.in") return "Technical";
  if (em === "seniormanager@standardroofs.in") return "Senior Manager";
  if (em === "manager@standardroofs.in") return "Manager";
  const r = String(role || "").trim().toUpperCase();
  if (r === "SUPER_ADMIN") return "Super Admin";
  if (r === "MANAGING_DIRECTOR" || r === "ADMIN") return "Admin / MD";
  if (r === "ACCOUNTANT") return "Accounts";
  if (r === "HR_MANAGER" || r === "HR") return "HR Manager";
  if (r === "PROJECT_MANAGER") return "Manager";
  return role ? String(role) : "Staff";
}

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
  actorRole?: string | null;
  actionType: string;
  workerCode?: string | null;
  workerName?: string | null;
  summary: string;
  notifyTitle?: string;
  notifyMessage?: string;
  notifyType?: "ATTENDANCE" | "APPROVAL" | "ALERT";
}) {
  const istTimestamp = formatISTTimestamp();
  const roleLabel = resolveActorRoleLabel(params.actorEmail, params.actorRole);
  const displayActorName = params.actorName?.trim() || roleLabel;

  await prisma.attendanceAuditLog.create({
    data: {
      companyId: params.companyId,
      date: params.date,
      actorId: params.actorId,
      actorName: displayActorName,
      actorEmail: params.actorEmail,
      actionType: params.actionType,
      workerCode: params.workerCode || null,
      workerName: params.workerName || null,
      summary: params.summary,
      istTimestamp,
    },
  });

  // Deliver notification to all official stakeholders, MD, and Super Admin
  const recipients = await prisma.user.findMany({
    where: {
      active: true,
      OR: [
        { email: { in: STAKEHOLDER_EMAILS } },
        { role: { in: ["SUPER_ADMIN", "MANAGING_DIRECTOR"] } },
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
    `${displayActorName} (${roleLabel}): ${params.summary} (${istTimestamp})`;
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
