export const CONTROLLED_DESIGNATIONS = [
  "CEO / Managing Director",
  "Senior Manager",
  "Project Manager",
  "Site Supervisor",
  "HR Manager",
  "Accountant",
  "Accounts Executive",
  "Site Engineer",
  "Welder",
  "Layer",
  "Helper",
  "Driver",
  "Office Staff",
] as const;

export function isOwnerPerson(person: {
  employeeCode?: string | null;
  code?: string | null;
  designation?: string | null;
  role?: string | null;
}): boolean {
  const code = String(person.employeeCode || person.code || "").trim().toUpperCase();
  if (code === "SR-CEO" || code === "SR-CTO" || code === "SRE-014") {
    return true;
  }
  const roleStr = String(person.designation || person.role || "").trim().toLowerCase();
  return /^(ceo|cto|owner|co-owner|founder|co-founder)$/.test(roleStr);
}

export async function validateReportingManagerNoCycle(
  db: any,
  employeeId: string | null | undefined,
  reportingManagerId: string | null | undefined
): Promise<{ ok: boolean; error?: string }> {
  if (!reportingManagerId) return { ok: true };
  if (employeeId && reportingManagerId === employeeId) {
    return { ok: false, error: "A worker cannot report to themselves." };
  }

  let currentId: string | null = reportingManagerId;
  const visited = new Set<string>();
  while (currentId) {
    if (employeeId && currentId === employeeId) {
      return { ok: false, error: "Invalid reporting hierarchy: cycle detected." };
    }
    if (visited.has(currentId)) break;
    visited.add(currentId);
    const mgr: { reportingManagerId: string | null } | null =
      await db.employeeOrLabour.findUnique({
        where: { id: currentId },
        select: { reportingManagerId: true },
      });
    currentId = mgr?.reportingManagerId || null;
  }

  return { ok: true };
}

export function sanitizeMaritalFamilyFields(input: {
  maritalStatus?: string | null;
  spouseName?: string | null;
  kidsCount?: number | string | null;
  kidsDetails?: string | null;
}) {
  const status = input.maritalStatus === "Married" ? "Married" : "Single";
  if (status === "Single") {
    return {
      maritalStatus: "Single",
      spouseName: null,
      kidsCount: 0,
      kidsDetails: null,
    };
  }
  return {
    maritalStatus: "Married",
    spouseName: input.spouseName?.trim() || null,
    kidsCount: Math.max(0, Number(input.kidsCount || 0) || 0),
    kidsDetails: input.kidsDetails?.trim() || null,
  };
}

function getDaysUntilMonthDay(month: number, day: number): number | null {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const istNow = new Date(Date.now() + 5.5 * 3600 * 1000);
  const todayUTC = Date.UTC(istNow.getUTCFullYear(), istNow.getUTCMonth(), istNow.getUTCDate());
  let yr = istNow.getUTCFullYear();
  let candidate = Date.UTC(yr, month - 1, day);
  if (candidate < todayUTC) {
    yr += 1;
    candidate = Date.UTC(yr, month - 1, day);
  }
  return Math.round((candidate - todayUTC) / 86400000);
}

function parseDobMonthDay(raw: string): { month: number; day: number } | null {
  const s = raw.trim();
  if (!s) return null;
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
  if (m) return { month: Number(m[2]), day: Number(m[3]) };
  m = /^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})/.exec(s);
  if (m) return { day: Number(m[1]), month: Number(m[2]) };
  return null;
}

export function computeWorkforceAnalytics(
  employees: Array<{
    id: string;
    name: string;
    employeeCode: string;
    category?: string;
    dob?: string | null;
    createdAt: Date;
    policySigned?: boolean;
    aadhaarNumber?: string | null;
    aadhaarDocUrl?: string | null;
    panNumber?: string | null;
    panDocUrl?: string | null;
    bankAccountNo?: string | null;
    bankAccountNumber?: string | null;
    bankIfsc?: string | null;
    ifscCode?: string | null;
  }>
) {
  const realEmployees = employees.filter((e) => e.category !== "ORG_BRANCH");
  const totalEmployees = realEmployees.length;
  let kycCompletedCount = 0;
  let policySignedCount = 0;
  const upcomingBirthdays: Array<{
    id: string;
    name: string;
    employeeCode: string;
    date: string;
    dateLabel: string;
    daysUntil: number;
  }> = [];
  const upcomingAnniversaries: Array<{ id: string; name: string; employeeCode: string; date: string }> = [];

  for (const e of realEmployees) {
    const hasKyc =
      Boolean(e.aadhaarNumber || e.aadhaarDocUrl) &&
      Boolean(e.panNumber || e.panDocUrl) &&
      Boolean(e.bankAccountNo || e.bankAccountNumber) &&
      Boolean(e.bankIfsc || e.ifscCode);
    if (hasKyc) kycCompletedCount += 1;
    if (e.policySigned) policySignedCount += 1;

    if (e.dob) {
      const md = parseDobMonthDay(e.dob);
      if (md) {
        const daysUntil = getDaysUntilMonthDay(md.month, md.day);
        if (daysUntil !== null && daysUntil <= 30) {
          const dt = new Date(Date.UTC(2026, md.month - 1, md.day));
          const dateLabel = dt.toLocaleDateString("en-IN", { day: "2-digit", month: "short", timeZone: "UTC" });
          upcomingBirthdays.push({
            id: e.id,
            name: e.name,
            employeeCode: e.employeeCode,
            date: e.dob.slice(0, 10),
            dateLabel,
            daysUntil,
          });
        }
      }
    }

    if (e.createdAt) {
      const d = new Date(e.createdAt);
      const daysUntil = getDaysUntilMonthDay(d.getUTCMonth() + 1, d.getUTCDate());
      if (daysUntil !== null && daysUntil <= 30) {
        upcomingAnniversaries.push({
          id: e.id,
          name: e.name,
          employeeCode: e.employeeCode,
          date: d.toISOString().slice(0, 10),
        });
      }
    }
  }

  upcomingBirthdays.sort((a, b) => a.daysUntil - b.daysUntil);
  const todaysBirthdays = upcomingBirthdays.filter((b) => b.daysUntil === 0);

  const kycCompletionPct =
    totalEmployees > 0 ? Math.round((kycCompletedCount / totalEmployees) * 100) : 0;

  return {
    totalEmployees,
    kycCompletedCount,
    kycCompletionPct,
    policySignedCount,
    todaysBirthdays,
    upcomingBirthdays,
    upcomingAnniversaries,
  };
}
