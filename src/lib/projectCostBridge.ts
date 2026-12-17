import { prisma } from "./prisma";
import { toDecimal } from "./decimal";

export interface BridgedWorkforceCost {
  attendanceLabourCost: string;
  contractorDailyCost: string;
  manDays: number;
  contractorWorkers: number;
}

/**
 * Bridges direct labour & contractor costs from existing AttendanceRecord
 * and ContractorDailyLog tables for projects linked by `attendanceSiteName`
 * (or exact project name / siteLocation match).
 */
export async function computeBridgedWorkforceCosts(
  projects: Array<{ id: string; name: string; siteLocation: string; attendanceSiteName?: string | null }>
): Promise<Record<string, BridgedWorkforceCost>> {
  const result: Record<string, BridgedWorkforceCost> = {};
  if (projects.length === 0) return result;

  const siteNames = new Set<string>();
  const projectSiteMap = new Map<string, string[]>();

  for (const p of projects) {
    const keys = [p.attendanceSiteName, p.name, p.siteLocation]
      .filter((k): k is string => Boolean(k && k.trim()))
      .map((k) => k.trim().toLowerCase());
    projectSiteMap.set(p.id, keys);
    keys.forEach((k) => siteNames.add(k));
  }

  if (siteNames.size === 0) return result;

  const [attendanceRows, contractorLogs] = await Promise.all([
    prisma.attendanceRecord.findMany({
      where: {
        OR: [{ siteName: { not: null } }, { morningSite: { not: null } }, { eveningSite: { not: null } }],
      },
      select: {
        siteName: true,
        morningSite: true,
        eveningSite: true,
        status: true,
        otHours: true,
        employee: {
          select: {
            payCycle: true,
            dailyWage: true,
            monthlySalary: true,
          },
        },
      },
    }),
    prisma.contractorDailyLog.findMany({
      where: { siteName: { not: null } },
      select: {
        siteName: true,
        headcount: true,
      },
    }),
  ]);

  for (const p of projects) {
    const keys = new Set(projectSiteMap.get(p.id) || []);
    let labourCost = toDecimal(0);
    let manDays = 0;

    for (const row of attendanceRows) {
      const mSite = (row.morningSite || "").trim().toLowerCase();
      const eSite = (row.eveningSite || "").trim().toLowerCase();
      const sSite = (row.siteName || "").trim().toLowerCase();

      const matchesMain = sSite && keys.has(sSite);
      const matchesMorning = mSite && keys.has(mSite);
      const matchesEvening = eSite && keys.has(eSite);
      if (!matchesMain && !matchesMorning && !matchesEvening) continue;

      const code = (row.status || "").toUpperCase();
      let dayFactor = 0;
      if (code === "P" || code === "PRESENT" || code === "1H" || code === "PL" || code === "PAID_LEAVE") {
        dayFactor = 1;
      } else if (code === "H" || code === "HALF_DAY") {
        dayFactor = 0.5;
      }
      if (dayFactor === 0) continue;

      const isSplit = Boolean(mSite && eSite && mSite !== eSite);
      if (isSplit && (matchesMorning !== matchesEvening)) {
        dayFactor = dayFactor * 0.5;
      }

      const emp = row.employee;
      const dailyRate =
        emp.payCycle === "DAILY"
          ? toDecimal(emp.dailyWage)
          : toDecimal(emp.monthlySalary).dividedBy(26);

      const otPay = row.otHours ? dailyRate.dividedBy(8).times(row.otHours) : toDecimal(0);
      labourCost = labourCost.plus(dailyRate.times(dayFactor)).plus(otPay);
      manDays += dayFactor;
    }

    const contractorCost = toDecimal(0);
    let contractorWorkers = 0;
    for (const log of contractorLogs) {
      const lSite = (log.siteName || "").trim().toLowerCase();
      if (!lSite || !keys.has(lSite)) continue;
      contractorWorkers += Number(log.headcount || 0);
    }

    result[p.id] = {
      attendanceLabourCost: labourCost.toFixed(2),
      contractorDailyCost: contractorCost.toFixed(2),
      manDays: Number(manDays.toFixed(1)),
      contractorWorkers,
    };
  }

  return result;
}
