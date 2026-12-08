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

function isWithinNextDays(monthDay: { month: number; day: number }, days: number): boolean {
  const now = new Date();
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  for (let offset = 0; offset <= days; offset++) {
    const d = new Date(today.getTime() + offset * 86400000);
    if (d.getUTCMonth() + 1 === monthDay.month && d.getUTCDate() === monthDay.day) {
      return true;
    }
  }
  return false;
}

export function computeWorkforceAnalytics(
  employees: Array<{
    id: string;
    name: string;
    employeeCode: string;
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
  const totalEmployees = employees.length;
  let kycCompletedCount = 0;
  let policySignedCount = 0;
  const upcomingBirthdays: Array<{ id: string; name: string; employeeCode: string; date: string }> = [];
  const upcomingAnniversaries: Array<{ id: string; name: string; employeeCode: string; date: string }> = [];

  for (const e of employees) {
    const hasKyc =
      Boolean(e.aadhaarNumber || e.aadhaarDocUrl) &&
      Boolean(e.panNumber || e.panDocUrl) &&
      Boolean(e.bankAccountNo || e.bankAccountNumber) &&
      Boolean(e.bankIfsc || e.ifscCode);
    if (hasKyc) kycCompletedCount += 1;
    if (e.policySigned) policySignedCount += 1;

    if (e.dob) {
      const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(e.dob);
      if (m && isWithinNextDays({ month: Number(m[2]), day: Number(m[3]) }, 30)) {
        upcomingBirthdays.push({ id: e.id, name: e.name, employeeCode: e.employeeCode, date: e.dob.slice(0, 10) });
      }
    }

    if (e.createdAt) {
      const d = new Date(e.createdAt);
      if (isWithinNextDays({ month: d.getUTCMonth() + 1, day: d.getUTCDate() }, 30)) {
        upcomingAnniversaries.push({
          id: e.id,
          name: e.name,
          employeeCode: e.employeeCode,
          date: d.toISOString().slice(0, 10),
        });
      }
    }
  }

  const kycCompletionPct =
    totalEmployees > 0 ? Math.round((kycCompletedCount / totalEmployees) * 100) : 0;

  return {
    totalEmployees,
    kycCompletedCount,
    kycCompletionPct,
    policySignedCount,
    upcomingBirthdays,
    upcomingAnniversaries,
  };
}
