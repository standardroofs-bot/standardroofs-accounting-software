import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getActiveTenantContext } from "@/lib/tenant";
import { NO_CACHE_HEADERS } from "@/lib/noCache";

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

    const [records, distinctSites, customSites, projects] = await Promise.all([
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
        },
        select: { siteName: true, morningSite: true, eveningSite: true },
        distinct: ["siteName", "morningSite", "eveningSite"],
      }),
      prisma.attendanceSite.findMany({
        where: { companyId: tenant.companyId, isActive: true },
        select: { name: true, siteStatus: true, completedAt: true },
      }),
      prisma.project.findMany({
        select: { name: true, status: true },
      }),
    ]);

    const siteSet = new Set<string>();
    for (const s of distinctSites) {
      if (s.morningSite) siteSet.add(s.morningSite);
      if (s.eveningSite) siteSet.add(s.eveningSite);
      if (s.siteName && !s.siteName.includes("→")) siteSet.add(s.siteName);
    }
    for (const cs of customSites) {
      if (cs.name) siteSet.add(cs.name);
    }

    const customStatusMap = new Map(
      customSites.map((c) => [c.name.toLowerCase(), c.siteStatus || "UNFINISHED"])
    );
    const projectStatusMap = new Map(
      projects.map((p) => [p.name.toLowerCase(), p.status])
    );

    const availableSites = Array.from(siteSet).sort();
    const siteMeta = availableSites.map((name) => {
      const explicit = customStatusMap.get(name.toLowerCase());
      const prjSt = projectStatusMap.get(name.toLowerCase());
      const status: "UNFINISHED" | "FINISHED" =
        explicit === "FINISHED" || (!explicit && prjSt === "COMPLETED")
          ? "FINISHED"
          : "UNFINISHED";
      return { name, status };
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

    for (const rec of records) {
      const arrowParts =
        rec.siteName && rec.siteName.includes("→")
          ? rec.siteName.split("→").map((p) => p.trim()).filter(Boolean)
          : null;
      const mSite = rec.morningSite || (arrowParts ? arrowParts[0] : rec.siteName) || "Unassigned";
      const eSite = rec.eveningSite || (arrowParts ? arrowParts[1] || arrowParts[0] : mSite) || "Unassigned";
      const dayWeight = rec.status === "H" ? 0.5 : 1.0;
      const halfWeight = dayWeight / 2;

      let matchedManDays = 0;
      let sessionLabel = "";

      if (site === "ALL") {
        matchedManDays = dayWeight;
        sessionLabel = mSite === eSite ? `Full Day (${mSite})` : `AM: ${mSite} → PM: ${eSite}`;
      } else {
        const amMatch = mSite.toLowerCase() === site.toLowerCase();
        const pmMatch = eSite.toLowerCase() === site.toLowerCase();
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
      const isRecent = rec.date.getTime() >= recentCutoffMs;

      totalManDays += matchedManDays;
      totalSpend += spend;

      const existing = workerAgg.get(rec.employeeId);
      if (existing) {
        existing.manDays = Math.round((existing.manDays + matchedManDays) * 100) / 100;
        existing.spend = Math.round((existing.spend + spend) * 100) / 100;
        if (dateIso > existing.lastDateWorked) existing.lastDateWorked = dateIso;
        if (isEmpActive && isRecent) existing.isCurrentlyWorking = true;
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
          isCurrentlyWorking: isEmpActive && isRecent,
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

    const selectedSiteMeta =
      site !== "ALL"
        ? siteMeta.find((s) => s.name.toLowerCase() === site.toLowerCase()) || {
            name: site,
            status: "UNFINISHED" as const,
          }
        : null;

    return NextResponse.json({
      success: true,
      filters: { site, allTime, startDate: startDateStr, endDate: endDateStr },
      availableSites,
      siteMeta,
      selectedSiteStatus: selectedSiteMeta?.status || null,
      summary: {
        startDateWorked: startWorked,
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
