import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getActiveTenantContext } from "@/lib/tenant";
import { NO_CACHE_HEADERS } from "@/lib/noCache";
import { normalizeSiteKey, formatCanonicalSiteName, parseLockedStartDate } from "@/lib/siteNormalization";

export const dynamic = "force-dynamic";

function classifyWorkerRole(
  designation?: string | null,
  role?: string | null
): "welders" | "layers" | "helpers" | "others" {
  const txt = `${designation || ""} ${role || ""}`.toLowerCase();
  if (txt.includes("welder") || txt.includes("fabricat")) return "welders";
  if (txt.includes("layer") || txt.includes("sheet")) return "layers";
  if (txt.includes("helper")) return "helpers";
  return "others";
}

export async function GET(request: Request) {
  try {
    const tenant = await getActiveTenantContext();
    const { searchParams } = new URL(request.url);
    const site = (searchParams.get("site") || "ALL").trim();
    const allTime = searchParams.get("allTime") === "true";
    const today = new Date().toLocaleDateString("en-CA");
    const startDateStr = (searchParams.get("startDate") || `${today.slice(0, 7)}-01`).slice(0, 10);
    const endDateStr = (searchParams.get("endDate") || today).slice(0, 10);

    const startDate = new Date(`${startDateStr}T00:00:00.000Z`);
    const endDate = new Date(`${endDateStr}T23:59:59.999Z`);

    const recordWhere: any = {
      companyId: tenant.companyId,
      category: { in: ["TAMIL_LABOUR", "HINDI_LABOUR"] },
      status: { in: ["P", "H", "1H", "PL"] },
    };
    if (!allTime) {
      recordWhere.date = { gte: startDate, lte: endDate };
    }

    const contractorRangeWhere: any = {
      companyId: tenant.companyId,
    };
    if (!allTime) {
      contractorRangeWhere.date = { gte: startDate, lte: endDate };
    }

    const [
      records,
      allTimeSiteRecords,
      customSites,
      projects,
      contractorLogsInRange,
      allTimeContractorLogs,
      contractorEmployees,
      subContractors,
    ] = await Promise.all([
      prisma.attendanceRecord.findMany({
        where: recordWhere,
        include: {
          employee: {
            select: {
              id: true,
              name: true,
              employeeCode: true,
              category: true,
              designation: true,
              role: true,
              dailyWage: true,
              baseWage: true,
              isActive: true,
              employmentStatus: true,
            },
          },
        },
        orderBy: [{ date: "asc" }, { employee: { employeeCode: "asc" } }],
      }),
      prisma.attendanceRecord.findMany({
        where: {
          companyId: tenant.companyId,
          category: { in: ["TAMIL_LABOUR", "HINDI_LABOUR"] },
          status: { in: ["P", "H", "1H", "PL"] },
        },
        select: { employeeId: true, date: true, siteName: true, morningSite: true, eveningSite: true },
        orderBy: { date: "asc" },
      }),
      prisma.attendanceSite.findMany({
        where: { companyId: tenant.companyId, isActive: true },
        select: { name: true, location: true, siteStatus: true, completedAt: true },
      }),
      prisma.project.findMany({
        select: { name: true, status: true },
      }),
      prisma.contractorDailyLog.findMany({
        where: contractorRangeWhere,
        orderBy: { date: "asc" },
      }),
      prisma.contractorDailyLog.findMany({
        where: { companyId: tenant.companyId },
        select: { contractorTeamName: true, date: true, siteName: true },
        orderBy: { date: "asc" },
      }),
      prisma.employeeOrLabour.findMany({
        where: {
          companyId: tenant.companyId,
          category: { in: ["CONTRACTOR", "CONTRACTOR_TEAM"] },
          status: { not: "ARCHIVED" },
        },
        select: {
          id: true,
          name: true,
          employeeCode: true,
          contractorLeadName: true,
          defaultHeadcount: true,
          baseWage: true,
          cashAdvanceBalance: true,
          dailyWage: true,
        },
      }),
      prisma.subContractor.findMany({
        include: {
          entries: true,
        },
      }),
    ]);

    const siteVariants = new Map<string, string[]>();
    const addSiteVariant = (raw?: string | null) => {
      const k = normalizeSiteKey(raw);
      if (!k) return;
      const arr = siteVariants.get(k) || [];
      arr.push(String(raw).trim().replace(/\s+/g, " "));
      siteVariants.set(k, arr);
    };

    const earliestSiteDateMap = new Map<string, string>();
    const latestWorkerSiteMap = new Map<
      string,
      { date: string; morningKey: string; eveningKey: string }
    >();

    for (const s of allTimeSiteRecords) {
      const arrowParts =
        s.siteName && s.siteName.includes("→")
          ? s.siteName.split("→").map((p) => p.trim()).filter(Boolean)
          : null;
      const mRaw = s.morningSite || (arrowParts ? arrowParts[0] : s.siteName) || "";
      const eRaw = s.eveningSite || (arrowParts ? arrowParts[1] || arrowParts[0] : mRaw) || "";
      addSiteVariant(mRaw);
      addSiteVariant(eRaw);

      const dIso = s.date.toISOString().slice(0, 10);
      const mKey = normalizeSiteKey(mRaw);
      const eKey = normalizeSiteKey(eRaw);
      for (const k of [mKey, eKey]) {
        if (k) {
          const prev = earliestSiteDateMap.get(k);
          if (!prev || dIso < prev) earliestSiteDateMap.set(k, dIso);
        }
      }
      const prevLatest = latestWorkerSiteMap.get(s.employeeId);
      if (!prevLatest || dIso >= prevLatest.date) {
        latestWorkerSiteMap.set(s.employeeId, {
          date: dIso,
          morningKey: mKey,
          eveningKey: eKey,
        });
      }
    }
    for (const cs of customSites) {
      addSiteVariant(cs.name);
    }
    for (const cl of allTimeContractorLogs) {
      if (!cl.siteName) continue;
      addSiteVariant(cl.siteName);
      const k = normalizeSiteKey(cl.siteName);
      const dIso = cl.date.toISOString().slice(0, 10);
      if (k) {
        const prev = earliestSiteDateMap.get(k);
        if (!prev || dIso < prev) earliestSiteDateMap.set(k, dIso);
      }
    }

    const canonicalNameByKey = new Map<string, string>();
    for (const [k, vars] of siteVariants.entries()) {
      canonicalNameByKey.set(k, formatCanonicalSiteName(vars));
    }

    const customStatusMap = new Map<string, string>();
    const lockedStartMap = new Map<string, string>();
    for (const c of customSites) {
      const k = normalizeSiteKey(c.name);
      if (!k) continue;
      if (c.siteStatus) customStatusMap.set(k, c.siteStatus);
      const locked = parseLockedStartDate(c.location);
      if (locked) lockedStartMap.set(k, locked);
    }
    const projectStatusMap = new Map(
      projects.map((p) => [normalizeSiteKey(p.name), p.status])
    );

    const availableSites = Array.from(canonicalNameByKey.values()).sort((a, b) => a.localeCompare(b));
    const siteMeta = availableSites.map((name) => {
      const k = normalizeSiteKey(name);
      const explicit = customStatusMap.get(k);
      const prjSt = projectStatusMap.get(k);
      const status: "UNFINISHED" | "FINISHED" =
        explicit === "FINISHED" || (!explicit && prjSt === "COMPLETED")
          ? "FINISHED"
          : "UNFINISHED";
      const fixedStartDate = lockedStartMap.get(k) || earliestSiteDateMap.get(k) || null;
      return { name, status, fixedStartDate };
    });

    const activeDates = new Set<string>();
    const workerAgg = new Map<
      string,
      {
        id: string;
        employeeCode: string;
        name: string;
        role: string;
        bucket: "welders" | "layers" | "helpers" | "others";
        dailyWage: number;
        manDays: number;
        spend: number;
        lastDateWorked: string;
        currentSite: string | null;
        isCurrentlyWorking: boolean;
      }
    >();

    const logs: Array<{
      date: string;
      employeeId: string;
      employeeCode: string;
      employeeName: string;
      role: string;
      category: string;
      morningSite: string;
      eveningSite: string;
      sessionsWorked: string;
      manDays: number;
      dailyWage: number;
      spend: number;
    }> = [];

    let totalManDays = 0;
    let totalSpend = 0;

    // Recent threshold: within 3 days of today
    const refMs = new Date(`${today}T00:00:00.000Z`).getTime();
    const recentCutoffMs = refMs - 3 * 24 * 60 * 60 * 1000;

    const selectedSiteKey = site === "ALL" ? "ALL" : normalizeSiteKey(site);
    const selectedSiteMeta =
      selectedSiteKey === "ALL"
        ? null
        : siteMeta.find((m) => normalizeSiteKey(m.name) === selectedSiteKey) || null;

    for (const rec of records) {
      const arrowParts =
        rec.siteName && rec.siteName.includes("→")
          ? rec.siteName.split("→").map((p) => p.trim()).filter(Boolean)
          : null;
      const mRaw = rec.morningSite || (arrowParts ? arrowParts[0] : rec.siteName) || "Unassigned";
      const eRaw = rec.eveningSite || (arrowParts ? arrowParts[1] || arrowParts[0] : mRaw) || "Unassigned";
      const mKey = normalizeSiteKey(mRaw);
      const eKey = normalizeSiteKey(eRaw);
      const mSite = canonicalNameByKey.get(mKey) || mRaw;
      const eSite = canonicalNameByKey.get(eKey) || eRaw;
      const dayWeight = rec.status === "H" ? 0.5 : 1.0;
      const halfWeight = dayWeight / 2;

      let matchedManDays = 0;
      let sessionLabel = "";

      if (selectedSiteKey === "ALL") {
        matchedManDays = dayWeight;
        sessionLabel = mSite === eSite ? `Full Day (${mSite})` : `AM: ${mSite} → PM: ${eSite}`;
      } else {
        const amMatch = mKey === selectedSiteKey;
        const pmMatch = eKey === selectedSiteKey;
        if (!amMatch && !pmMatch) continue;
        if (amMatch && pmMatch) {
          matchedManDays = dayWeight;
          sessionLabel = "Morning & Evening";
        } else if (amMatch) {
          matchedManDays = halfWeight;
          sessionLabel = "Morning Only";
        } else {
          matchedManDays = halfWeight;
          sessionLabel = "Evening Only";
        }
      }

      const dateIso = rec.date.toISOString().slice(0, 10);
      activeDates.add(dateIso);

      const wage = Number(rec.employee.dailyWage ?? rec.employee.baseWage ?? 0);
      const spend = Math.round(wage * matchedManDays * 100) / 100;
      const roleLabel = rec.employee.designation || rec.employee.role || "Worker";
      const bucket = classifyWorkerRole(rec.employee.designation, rec.employee.role);
      const isEmpActive =
        rec.employee.isActive !== false && rec.employee.employmentStatus !== "RELIEVED";
      const latestDeploy = latestWorkerSiteMap.get(rec.employeeId);
      const latestSiteName = latestDeploy
        ? canonicalNameByKey.get(latestDeploy.eveningKey || latestDeploy.morningKey) || null
        : null;
      const isLatestAtSelectedSite =
        selectedSiteKey === "ALL"
          ? Boolean(latestDeploy && rec.date.getTime() >= recentCutoffMs)
          : Boolean(
              latestDeploy &&
                (latestDeploy.morningKey === selectedSiteKey || latestDeploy.eveningKey === selectedSiteKey) &&
                selectedSiteMeta?.status !== "FINISHED"
            );

      totalManDays += matchedManDays;
      totalSpend += spend;

      const existing = workerAgg.get(rec.employeeId);
      if (existing) {
        existing.manDays = Math.round((existing.manDays + matchedManDays) * 100) / 100;
        existing.spend = Math.round((existing.spend + spend) * 100) / 100;
        if (dateIso > existing.lastDateWorked) existing.lastDateWorked = dateIso;
        existing.currentSite = latestSiteName;
        existing.isCurrentlyWorking = isEmpActive && isLatestAtSelectedSite;
      } else {
        workerAgg.set(rec.employeeId, {
          id: rec.employee.id,
          employeeCode: rec.employee.employeeCode,
          name: rec.employee.name,
          role: roleLabel,
          bucket,
          dailyWage: wage,
          manDays: matchedManDays,
          spend,
          lastDateWorked: dateIso,
          currentSite: latestSiteName,
          isCurrentlyWorking: isEmpActive && isLatestAtSelectedSite,
        });
      }

      logs.push({
        date: dateIso,
        employeeId: rec.employee.id,
        employeeCode: rec.employee.employeeCode,
        employeeName: rec.employee.name,
        role: roleLabel,
        category: rec.employee.category,
        morningSite: mSite,
        eveningSite: eSite,
        sessionsWorked: sessionLabel,
        manDays: matchedManDays,
        dailyWage: wage,
        spend,
      });
    }

    const sortedDates = Array.from(activeDates).sort();
    const startWorked = sortedDates[0] || null;
    const finishWorked = sortedDates[sortedDates.length - 1] || null;
    const calendarDurationDays =
      startWorked && finishWorked
        ? Math.floor(
            (new Date(`${finishWorked}T00:00:00.000Z`).getTime() -
              new Date(`${startWorked}T00:00:00.000Z`).getTime()) /
              86400000
          ) + 1
        : 0;

    const allWorkers = Array.from(workerAgg.values()).sort((a, b) => b.spend - a.spend);
    const currentlyWorkingCount = allWorkers.filter((w) => w.isCurrentlyWorking).length;
    const previouslyWorkedCount = allWorkers.length - currentlyWorkingCount;

    const buildBucket = (bucket: "welders" | "layers" | "helpers" | "others") => {
      const list = allWorkers.filter((w) => w.bucket === bucket);
      return {
        count: list.length,
        currentlyWorkingCount: list.filter((w) => w.isCurrentlyWorking).length,
        previouslyWorkedCount: list.filter((w) => !w.isCurrentlyWorking).length,
        manDays: Math.round(list.reduce((s, w) => s + w.manDays, 0) * 100) / 100,
        totalSpend: Math.round(list.reduce((s, w) => s + w.spend, 0) * 100) / 100,
        workers: list,
      };
    };

    // Aggregate Contractor Teams deployed at this site (from ContractorDailyLog + SubContractor + EmployeeOrLabour)
    const normalizeTeamKey = (name?: string | null) =>
      String(name || "")
        .trim()
        .toLowerCase()
        .replace(/\bteam\b/g, "")
        .replace(/[^a-z0-9]/g, "");

    const empByTeamKey = new Map<string, (typeof contractorEmployees)[number]>();
    for (const ce of contractorEmployees) {
      const k = normalizeTeamKey(ce.name);
      if (k) empByTeamKey.set(k, ce);
    }

    const subByTeamKey = new Map<string, (typeof subContractors)[number]>();
    for (const sc of subContractors) {
      const k = normalizeTeamKey(sc.name);
      if (k) subByTeamKey.set(k, sc);
    }

    const contractorAgg = new Map<
      string,
      {
        teamName: string;
        teamCode: string;
        teamLead: string;
        members: number;
        manDays: number;
        daysSet: Set<string>;
        lastWorkedDate: string;
        siteWorkStatus: string;
        totalSiteAmount: number;
        amountGivenSoFar: number;
        balanceAmount: number;
      }
    >();

    for (const cl of contractorLogsInRange) {
      const sKey = normalizeSiteKey(cl.siteName);
      if (selectedSiteKey !== "ALL" && sKey !== selectedSiteKey) continue;
      const dIso = cl.date.toISOString().slice(0, 10);
      activeDates.add(dIso);

      const tKey = normalizeTeamKey(cl.contractorTeamName) || cl.contractorTeamName.toLowerCase();
      const matchedEmp = empByTeamKey.get(tKey);
      const matchedSub = subByTeamKey.get(tKey);

      let totalSiteAmount = 0;
      let amountGivenSoFar = 0;

      if (matchedSub && matchedSub.entries && matchedSub.entries.length > 0) {
        const relevantEntries =
          selectedSiteKey === "ALL"
            ? matchedSub.entries
            : matchedSub.entries.filter((e) => normalizeSiteKey(e.siteName) === selectedSiteKey);
        const entriesToSum = relevantEntries.length > 0 ? relevantEntries : [];
        totalSiteAmount = entriesToSum.reduce((s, e) => s + Number(e.amountToGive || 0), 0);
        amountGivenSoFar = entriesToSum.reduce((s, e) => s + Number(e.givenAmount || 0), 0);
      }

      if (totalSiteAmount === 0 && matchedEmp) {
        totalSiteAmount = Number(matchedEmp.baseWage || 0);
      }
      if (amountGivenSoFar === 0 && matchedEmp) {
        amountGivenSoFar = Number(matchedEmp.cashAdvanceBalance || 0);
      }

      const existing = contractorAgg.get(tKey);
      if (!existing) {
        contractorAgg.set(tKey, {
          teamName: matchedEmp?.name || cl.contractorTeamName,
          teamCode: matchedEmp?.employeeCode || "CONT",
          teamLead: matchedEmp?.contractorLeadName || matchedSub?.teamLead || cl.contractorTeamName,
          members: Number(cl.headcount || matchedEmp?.defaultHeadcount || 1),
          manDays: Number(cl.headcount || 0),
          daysSet: new Set([dIso]),
          lastWorkedDate: dIso,
          siteWorkStatus: cl.siteWorkStatus || "Active",
          totalSiteAmount: Math.round(totalSiteAmount * 100) / 100,
          amountGivenSoFar: Math.round(amountGivenSoFar * 100) / 100,
          balanceAmount: Math.round((totalSiteAmount - amountGivenSoFar) * 100) / 100,
        });
      } else {
        existing.daysSet.add(dIso);
        existing.manDays += Number(cl.headcount || 0);
        if (dIso >= existing.lastWorkedDate) {
          existing.lastWorkedDate = dIso;
          if (cl.headcount > 0) existing.members = Number(cl.headcount);
          if (cl.siteWorkStatus) existing.siteWorkStatus = cl.siteWorkStatus;
        }
      }
    }

    const contractorTeams = Array.from(contractorAgg.values())
      .map(({ daysSet, ...rest }) => ({
        ...rest,
        daysWorked: daysSet.size,
      }))
      .sort((a, b) => b.totalSiteAmount - a.totalSiteAmount || b.manDays - a.manDays);

    const contractorSummary = {
      totalTeams: contractorTeams.length,
      totalMembers: contractorTeams.reduce((s, t) => s + t.members, 0),
      totalManDays: contractorTeams.reduce((s, t) => s + t.manDays, 0),
      totalSiteAmount: Math.round(contractorTeams.reduce((s, t) => s + t.totalSiteAmount, 0) * 100) / 100,
      totalGivenSoFar: Math.round(contractorTeams.reduce((s, t) => s + t.amountGivenSoFar, 0) * 100) / 100,
      totalBalance: Math.round(contractorTeams.reduce((s, t) => s + t.balanceAmount, 0) * 100) / 100,
    };

    const fixedStartDate = selectedSiteMeta?.fixedStartDate || startWorked;
    return NextResponse.json({
      success: true,
      filters: { site, allTime, startDate: startDateStr, endDate: endDateStr },
      availableSites,
      siteMeta,
      selectedSiteStatus: selectedSiteMeta?.status || null,
      fixedStartDate,
      summary: {
        startDateWorked: fixedStartDate,
        firstActiveInRange: startWorked,
        finishDateWorked: finishWorked,
        calendarDurationDays,
        activeSiteDays: sortedDates.length,
        totalManDays: Math.round(totalManDays * 100) / 100,
        totalSpend: Math.round(totalSpend * 100) / 100,
        uniqueWorkersCount: allWorkers.length,
        currentlyWorkingCount,
        previouslyWorkedCount,
      },
      roleBreakdown: {
        welders: buildBucket("welders"),
        layers: buildBucket("layers"),
        helpers: buildBucket("helpers"),
        others: buildBucket("others"),
      },
      workers: allWorkers,
      contractorTeams,
      contractorSummary,
      logs,
    }, { headers: NO_CACHE_HEADERS });
  } catch (err: any) {
    console.error("Site Spend Report Error:", err);
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to generate site report" },
      { status: 500 }
    );
  }
}
