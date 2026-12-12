import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUserSession, hasModulePermission } from "@/lib/auth";
import { getActiveTenantContext } from "@/lib/tenant";
import { getSiteScopeForSession, matchesAllowedSite } from "@/lib/siteScope";

export const dynamic = "force-dynamic";

type ReportTab = "OFFICE_STAFF" | "TAMIL_LABOUR" | "HINDI_LABOUR" | "CONTRACTOR";

function toDateOnlyUTC(ymd: string): Date {
  return new Date(`${ymd}T00:00:00.000Z`);
}

function formatYMD(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function resolvePeriodRange(preset: string, customStart?: string | null, customEnd?: string | null) {
  const now = new Date();
  // IST offset (+05:30)
  const istNow = new Date(now.getTime() + 5.5 * 60 * 60 * 1000);
  const year = istNow.getUTCFullYear();
  const month = istNow.getUTCMonth(); // 0-indexed
  const ym = `${year}-${String(month + 1).padStart(2, "0")}`;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();

  let startYmd = `${ym}-01`;
  let endYmd = `${ym}-${String(lastDay).padStart(2, "0")}`;

  if (preset === "first_half") {
    startYmd = `${ym}-01`;
    endYmd = `${ym}-15`;
  } else if (preset === "second_half") {
    startYmd = `${ym}-16`;
    endYmd = `${ym}-${String(lastDay).padStart(2, "0")}`;
  } else if (preset === "fy_2026_27") {
    startYmd = "2026-04-01";
    endYmd = "2027-03-31";
  } else if (preset === "custom" && customStart && customEnd) {
    startYmd = customStart.slice(0, 10);
    endYmd = customEnd.slice(0, 10);
  }

  return { startYmd, endYmd };
}

function getFiscalYearFromYm(ym: string): string {
  const [yStr, mStr] = ym.split("-");
  const y = Number(yStr);
  const m = Number(mStr);
  if (!y || !m) return "FY Unknown";
  const startYr = m >= 4 ? y : y - 1;
  return `FY ${startYr}-${String((startYr + 1) % 100).padStart(2, "0")}`;
}

function getFyMonths(fyParam: string): { fyLabel: string; months: string[]; startYmd: string; endYmd: string } {
  const m = /^(\d{4})-(\d{2})$/.exec(fyParam.trim());
  const startYear = m ? Number(m[1]) : 2026;
  const months: string[] = [];
  for (let i = 0; i < 12; i++) {
    const mo = ((3 + i) % 12) + 1;
    const yr = mo >= 4 ? startYear : startYear + 1;
    months.push(`${yr}-${String(mo).padStart(2, "0")}`);
  }
  return {
    fyLabel: `FY ${startYear}-${String((startYear + 1) % 100).padStart(2, "0")}`,
    months,
    startYmd: `${startYear}-04-01`,
    endYmd: `${startYear + 1}-03-31`,
  };
}

function getOverlappingMonths(startYmd: string, endYmd: string): string[] {
  const months: string[] = [];
  const [sy, sm] = startYmd.split("-").map(Number);
  const [ey, em] = endYmd.split("-").map(Number);
  if (!sy || !sm || !ey || !em) return months;

  let y = sy;
  let m = sm;
  while (y < ey || (y === ey && m <= em)) {
    months.push(`${y}-${String(m).padStart(2, "0")}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
    if (months.length > 36) break;
  }
  return months;
}

function computeKycStatus(rec: {
  aadhaarNumber?: string | null;
  aadhaarDocUrl?: string | null;
  panNumber?: string | null;
  panDocUrl?: string | null;
  bankAccountNo?: string | null;
  bankAccountNumber?: string | null;
  bankIfsc?: string | null;
  ifscCode?: string | null;
}): "COMPLETE" | "PARTIAL" | "MISSING" {
  const hasAadhaar = Boolean(rec.aadhaarNumber || rec.aadhaarDocUrl);
  const hasPan = Boolean(rec.panNumber || rec.panDocUrl);
  const hasBank = Boolean(rec.bankAccountNo || rec.bankAccountNumber);
  const hasIfsc = Boolean(rec.bankIfsc || rec.ifscCode);
  const count = [hasAadhaar, hasPan, hasBank, hasIfsc].filter(Boolean).length;
  if (count === 4) return "COMPLETE";
  if (count > 0) return "PARTIAL";
  return "MISSING";
}

function last4(val?: string | null): string | null {
  if (!val) return null;
  const clean = val.trim();
  if (clean.length <= 4) return clean;
  return clean.slice(-4);
}

export async function GET(req: NextRequest) {
  try {
    const session = await getCurrentUserSession();
    if (!session) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }
    if (!hasModulePermission(session, "labour", "view")) {
      return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
    }

    const tenant = await getActiveTenantContext();
    if (!tenant.companyId) {
      return NextResponse.json({ success: false, error: "Forbidden: No active company workspace." }, { status: 403 });
    }
    const siteScope = await getSiteScopeForSession(session);
    const canViewAmounts = ["SUPER_ADMIN", "MANAGING_DIRECTOR", "HR_MANAGER"].includes(session.role);

    const { searchParams } = new URL(req.url);
    const viewModeParam = (searchParams.get("viewMode") || "worker").toLowerCase();
    const viewMode: "worker" | "month" | "year" =
      viewModeParam === "month" || viewModeParam === "year" ? viewModeParam : "worker";
    const fyParam = searchParams.get("fy") || "2026-27";
    const fyInfo = getFyMonths(fyParam);
    const tabParam = (searchParams.get("tab") || "OFFICE_STAFF").toUpperCase();
    const tab: ReportTab = ["OFFICE_STAFF", "TAMIL_LABOUR", "HINDI_LABOUR", "CONTRACTOR"].includes(tabParam)
      ? (tabParam as ReportTab)
      : "OFFICE_STAFF";

    const preset = searchParams.get("preset") || "this_month";
    const { startYmd, endYmd } = resolvePeriodRange(
      preset,
      searchParams.get("startDate"),
      searchParams.get("endDate")
    );
    const effectiveStartYmd =
      viewMode === "month" ? fyInfo.startYmd : viewMode === "year" ? "2023-04-01" : startYmd;
    const effectiveEndYmd =
      viewMode === "month" ? fyInfo.endYmd : viewMode === "year" ? "2030-03-31" : endYmd;
    const startDt = toDateOnlyUTC(effectiveStartYmd);
    const endDt = new Date(`${effectiveEndYmd}T23:59:59.999Z`);
    const matchedMonths =
      viewMode === "month" ? fyInfo.months : getOverlappingMonths(effectiveStartYmd, effectiveEndYmd);
    const statusFilter = (searchParams.get("status") || "ALL").toUpperCase();
    const search = (searchParams.get("search") || "").trim().toLowerCase();

    if (tab === "CONTRACTOR") {
      const contractors = await prisma.contractor.findMany({
        where: {
          companyId: tenant.companyId,
          ...(statusFilter !== "ALL" ? { status: statusFilter } : {}),
        },
        orderBy: { name: "asc" },
      });

      const filteredContractors = search
        ? contractors.filter(
            (c) =>
              c.name.toLowerCase().includes(search) ||
              (c.code || "").toLowerCase().includes(search) ||
              (c.specialty || "").toLowerCase().includes(search)
          )
        : contractors;

      const contractorIds = filteredContractors.map((c) => c.id);
      const [dailyLogs, milestones] = await Promise.all([
        contractorIds.length > 0
          ? prisma.contractorDailyLog.findMany({
              where: {
                companyId: tenant.companyId,
                date: { gte: startDt, lte: endDt },
              },
            })
          : Promise.resolve([]),
        contractorIds.length > 0
          ? prisma.contractorMilestone.findMany({
              where: { contractorId: { in: contractorIds } },
            })
          : Promise.resolve([]),
      ]);

      const rows = filteredContractors.map((c) => {
        const rawLogs = dailyLogs.filter(
          (l) =>
            l.contractorId === c.id ||
            l.contractorTeamName.toLowerCase() === c.name.toLowerCase()
        );
        const logs = siteScope.isSiteScoped
          ? rawLogs.filter((l) => matchesAllowedSite(l.siteName, siteScope.allowedSites))
          : rawLogs;
        if (siteScope.isSiteScoped && logs.length === 0) return null;
        const uniqueDates = new Set(logs.map((l) => formatYMD(l.date)));
        const sites = Array.from(
          new Set(logs.map((l) => l.siteName?.trim()).filter((s): s is string => Boolean(s)))
        );
        const totalHeadcount = logs.reduce((sum, l) => sum + (l.headcount || 0), 0);
        const totalOtHours = logs.reduce((sum, l) => sum + (l.otHours || 0), 0);

        const cMilestones = milestones.filter((m) => m.contractorId === c.id);
        const milestoneTotal = cMilestones.reduce((sum, m) => sum + Number(m.netPayable || 0), 0);
        const milestonePaid = cMilestones
          .filter((m) => m.status === "PAID")
          .reduce((sum, m) => sum + Number(m.netPayable || 0), 0);
        const milestonePending = milestoneTotal - milestonePaid;

        return {
          id: c.id,
          code: c.code || "—",
          name: c.name,
          roleOrSpecialty: c.specialty,
          status: c.status,
          kycStatus: computeKycStatus(c),
          bankLast4: last4(c.bankAccountNo),
          daysLogged: uniqueDates.size,
          totalHeadcount,
          totalOtHours: Number(totalOtHours.toFixed(2)),
          sitesWorked: sites,
          contractValue: canViewAmounts ? Number(c.contractValue || 0) : null,
          milestoneTotal: canViewAmounts ? Number(milestoneTotal.toFixed(2)) : null,
          milestonePaid: canViewAmounts ? Number(milestonePaid.toFixed(2)) : null,
          milestonePending: canViewAmounts ? Number(milestonePending.toFixed(2)) : null,
        };
      }).filter((r): r is NonNullable<typeof r> => r !== null);

      const fyYearsSet = new Set<string>();
      const contractorMatrix = rows.map((r) => {
        const rawLogs = dailyLogs.filter(
          (l) => l.contractorId === r.id || l.contractorTeamName.toLowerCase() === r.name.toLowerCase()
        );
        const logs = siteScope.isSiteScoped
          ? rawLogs.filter((l) => matchesAllowedSite(l.siteName, siteScope.allowedSites))
          : rawLogs;
        const byMonth: Record<string, { payableDays: number; otHours: number; advances: number | null; netPay: number | null; paidPay: number | null }> = {};
        const byYear: Record<string, { payableDays: number; otHours: number; advances: number | null; netPay: number | null; paidPay: number | null }> = {};
        const seenDatesM = new Set<string>();
        const seenDatesY = new Set<string>();
        for (const l of logs) {
          const dStr = formatYMD(l.date);
          const ym = dStr.slice(0, 7);
          const fy = getFiscalYearFromYm(ym);
          fyYearsSet.add(fy);
          if (!byMonth[ym]) byMonth[ym] = { payableDays: 0, otHours: 0, advances: null, netPay: null, paidPay: null };
          if (!byYear[fy]) byYear[fy] = { payableDays: 0, otHours: 0, advances: null, netPay: null, paidPay: null };
          if (!seenDatesM.has(ym + "|" + dStr)) {
            seenDatesM.add(ym + "|" + dStr);
            byMonth[ym].payableDays += 1;
          }
          if (!seenDatesY.has(fy + "|" + dStr)) {
            seenDatesY.add(fy + "|" + dStr);
            byYear[fy].payableDays += 1;
          }
          byMonth[ym].otHours += Number(l.otHours || 0);
          byYear[fy].otHours += Number(l.otHours || 0);
        }
        return { ...r, months: byMonth, yearly: byYear };
      });
      const availableYears = Array.from(fyYearsSet).sort();
      if (availableYears.length === 0) availableYears.push(fyInfo.fyLabel);

      const summary = {
        totalWorkforce: rows.length,
        payableDays: rows.reduce((s, r) => s + (r.daysLogged || 0), 0),
        totalOtHours: Number(rows.reduce((s, r) => s + (r.totalOtHours || 0), 0).toFixed(2)),
        pendingOtHours: 0,
        advancesIssued: null,
        advancesAdjusted: null,
        payrollNet: canViewAmounts ? Number(rows.reduce((s, r) => s + (r.milestoneTotal || 0), 0).toFixed(2)) : null,
        payrollPaid: canViewAmounts ? Number(rows.reduce((s, r) => s + (r.milestonePaid || 0), 0).toFixed(2)) : null,
      };

      return NextResponse.json({
        success: true,
        tab,
        viewMode,
        fy: fyInfo.fyLabel,
        fyMonths: fyInfo.months,
        availableYears,
        canViewAmounts,
        siteScope,
        period: { preset, startDate: effectiveStartYmd, endDate: effectiveEndYmd, matchedMonths },
        companyUnit: tenant.companyUnit,
        summary,
        rows: viewMode === "worker" ? rows : contractorMatrix,
      }, { headers: { "Cache-Control": "no-store, no-cache, must-revalidate", Pragma: "no-cache" } });
    }

    // Employee / Labour tabs
    const employees = await prisma.employeeOrLabour.findMany({
      where: {
        companyId: tenant.companyId,
        companyUnit: tenant.companyUnit,
        category: tab,
        ...(statusFilter !== "ALL" ? { employmentStatus: statusFilter } : {}),
      },
      orderBy: [{ employeeCode: "asc" }, { name: "asc" }],
    });

    const filteredEmployees = search
      ? employees.filter(
          (e) =>
            e.name.toLowerCase().includes(search) ||
            (e.employeeCode || "").toLowerCase().includes(search) ||
            (e.role || "").toLowerCase().includes(search)
        )
      : employees;

    const empIds = filteredEmployees.map((e) => e.id);

    const [attendances, empAdvances, payrollRuns] = await Promise.all([
      empIds.length > 0
        ? prisma.attendanceRecord.findMany({
            where: {
              employeeId: { in: empIds },
              date: { gte: startDt, lte: endDt },
            },
          })
        : Promise.resolve([]),
      empIds.length > 0
        ? prisma.employeeAdvance.findMany({
            where: {
              employeeId: { in: empIds },
              advanceDate: { gte: startDt, lte: endDt },
            },
          })
        : Promise.resolve([]),
      empIds.length > 0 && matchedMonths.length > 0
        ? prisma.payrollRun.findMany({
            where: {
              companyId: tenant.companyId,
              month: { in: matchedMonths },
            },
            include: {
              items: {
                where: { employeeId: { in: empIds } },
              },
            },
          })
        : Promise.resolve([]),
    ]);

    const rows = filteredEmployees.map((emp) => {
      const rawAtt = attendances.filter((a) => a.employeeId === emp.id);
      const empAtt = siteScope.isSiteScoped
        ? rawAtt.filter(
            (a) =>
              matchesAllowedSite(a.siteName, siteScope.allowedSites) ||
              matchesAllowedSite(a.morningSite, siteScope.allowedSites) ||
              matchesAllowedSite(a.eveningSite, siteScope.allowedSites)
          )
        : rawAtt;
      if (siteScope.isSiteScoped && empAtt.length === 0) return null;

      let countP = 0;
      let countH = 0;
      let count1H = 0;
      let countPL = 0;
      let countA = 0;
      let countL = 0;
      let totalOtHours = 0;
      let pendingOtHours = 0;
      let totalPermHours = 0;
      let pendingPermHours = 0;
      let dailyAdvance = 0;
      const siteSet = new Set<string>();

      for (const a of empAtt) {
        const st = (a.status || "").trim().toUpperCase();
        if (st === "P" || st === "PRESENT") countP += 1;
        else if (st === "H" || st === "HALF_DAY") countH += 1;
        else if (st === "1H" || st === "PERMISSION_1H") count1H += 1;
        else if (st === "PL" || st === "PAID_LEAVE") countPL += 1;
        else if (st === "A" || st === "ABSENT") countA += 1;
        else if (st === "L" || st === "WEEKLY_OFF" || st === "HOLIDAY" || st === "LEAVE") countL += 1;

        const ot = Number(a.otHours || 0);
        totalOtHours += ot;
        if (ot > 0 && a.otApprovalStatus !== "APPROVED") {
          pendingOtHours += ot;
        }

        const perm =
          Number((a as any).permissionMinutes || 0) > 0
            ? Math.round((Number((a as any).permissionMinutes) / 60) * 100) / 100
            : Number(a.permissionHours || 0);
        totalPermHours += perm;
        if (perm > 0 && a.permissionStatus !== "APPROVED") {
          pendingPermHours += perm;
        }

        dailyAdvance += Number(a.dailyAdvance || 0);

        if (a.morningSite?.trim()) siteSet.add(a.morningSite.trim());
        if (a.eveningSite?.trim()) siteSet.add(a.eveningSite.trim());
        if (!a.morningSite?.trim() && !a.eveningSite?.trim() && a.siteName?.trim()) {
          if (a.siteName.includes("→")) {
            a.siteName
              .split("→")
              .map((s) => s.trim())
              .filter(Boolean)
              .forEach((s) => siteSet.add(s));
          } else {
            siteSet.add(a.siteName.trim());
          }
        }
      }

      const workedDays = countP + countH * 0.5 + count1H;
      const payableDays = workedDays + countPL;

      const employeeAdvance = empAdvances
        .filter((adv) => adv.employeeId === emp.id)
        .reduce((sum, adv) => sum + Number(adv.amount || 0), 0);

      let payrollGross = 0;
      let payrollDeduction = 0;
      let payrollNet = 0;
      let payrollPaid = 0;
      let draftNet = 0;
      const runStatusSet = new Set<string>();

      for (const run of payrollRuns) {
        const item = run.items.find((i) => i.employeeId === emp.id);
        if (!item) continue;
        runStatusSet.add(run.status);
        const gross = Number(item.grossSalary || 0);
        const ded = Number(item.advanceDeduction || 0) + Number(item.expenseBalanceDeduction || 0);
        const net = Number(item.netSalary || 0);
        if (run.status === "DRAFT") {
          draftNet += net;
        } else {
          payrollGross += gross;
          payrollDeduction += ded;
          payrollNet += net;
          if (run.status === "PAID") {
            payrollPaid += net;
          }
        }
      }

      return {
        id: emp.id,
        code: emp.employeeCode || "—",
        name: emp.name,
        roleOrSpecialty: emp.role || emp.category,
        status: emp.employmentStatus,
        kycStatus: computeKycStatus(emp),
        bankLast4: last4(emp.bankAccountNo || emp.bankAccountNumber),
        attendance: {
          P: countP,
          H: countH,
          "1H": count1H,
          PL: countPL,
          A: countA,
          L: countL,
        },
        workedDays: Number(workedDays.toFixed(2)),
        payableDays: Number(payableDays.toFixed(2)),
        totalOtHours: Number(totalOtHours.toFixed(2)),
        approvedOtHours: Number(Math.max(0, totalOtHours - pendingOtHours).toFixed(2)),
        pendingOtHours: Number(pendingOtHours.toFixed(2)),
        totalPermHours: Number(totalPermHours.toFixed(2)),
        pendingPermHours: Number(pendingPermHours.toFixed(2)),
        sitesWorked: Array.from(siteSet),
        dailyAdvance: canViewAmounts ? Number(dailyAdvance.toFixed(2)) : null,
        employeeAdvance: canViewAmounts ? Number(employeeAdvance.toFixed(2)) : null,
        payrollGross: canViewAmounts ? Number(payrollGross.toFixed(2)) : null,
        payrollDeduction: canViewAmounts ? Number(payrollDeduction.toFixed(2)) : null,
        payrollNet: canViewAmounts ? Number(payrollNet.toFixed(2)) : null,
        payrollPaid: canViewAmounts ? Number(payrollPaid.toFixed(2)) : null,
        draftNet: canViewAmounts ? Number(draftNet.toFixed(2)) : null,
        runStatuses: Array.from(runStatusSet),
      };
    }).filter((r): r is NonNullable<typeof r> => r !== null);

    // Build month-wise & year-wise rollups for Employee/Labour
    const fyYearsSet = new Set<string>();
    const matrixRows = filteredEmployees.map((emp) => {
      const base = rows.find((r) => r.id === emp.id);
      if (!base) return null;
      const rawAtt = attendances.filter((a) => a.employeeId === emp.id);
      const empAtt = siteScope.isSiteScoped
        ? rawAtt.filter(
            (a) =>
              matchesAllowedSite(a.siteName, siteScope.allowedSites) ||
              matchesAllowedSite(a.morningSite, siteScope.allowedSites) ||
              matchesAllowedSite(a.eveningSite, siteScope.allowedSites)
          )
        : rawAtt;

      const byMonth: Record<string, { payableDays: number; otHours: number; advances: number; netPay: number; paidPay: number }> = {};
      const byYear: Record<string, { payableDays: number; otHours: number; advances: number; netPay: number; paidPay: number }> = {};

      const ensureBucket = (map: Record<string, { payableDays: number; otHours: number; advances: number; netPay: number; paidPay: number }>, key: string) => {
        if (!map[key]) map[key] = { payableDays: 0, otHours: 0, advances: 0, netPay: 0, paidPay: 0 };
        return map[key];
      };

      for (const a of empAtt) {
        const ym = formatYMD(a.date).slice(0, 7);
        const fy = getFiscalYearFromYm(ym);
        fyYearsSet.add(fy);
        const st = (a.status || "").trim().toUpperCase();
        let dayVal = 0;
        if (
          st === "P" ||
          st === "PRESENT" ||
          st === "1H" ||
          st === "PERMISSION_1H" ||
          st === "PL" ||
          st === "PAID_LEAVE" ||
          st === "L" ||
          st === "WEEKLY_OFF" ||
          st === "HOLIDAY" ||
          st === "LEAVE"
        ) {
          dayVal = 1;
        } else if (st === "H" || st === "HALF_DAY") {
          dayVal = 0.5;
        }
        const ot = Number(a.otHours || 0);
        const adv = Number(a.dailyAdvance || 0);
        const mb = ensureBucket(byMonth, ym);
        mb.payableDays += dayVal;
        mb.otHours += ot;
        mb.advances += adv;
        const yb = ensureBucket(byYear, fy);
        yb.payableDays += dayVal;
        yb.otHours += ot;
        yb.advances += adv;
      }

      for (const adv of empAdvances.filter((x) => x.employeeId === emp.id)) {
        const ym = formatYMD(adv.advanceDate).slice(0, 7);
        const fy = getFiscalYearFromYm(ym);
        fyYearsSet.add(fy);
        const amt = Number(adv.amount || 0);
        ensureBucket(byMonth, ym).advances += amt;
        ensureBucket(byYear, fy).advances += amt;
      }

      for (const run of payrollRuns) {
        const item = run.items.find((i) => i.employeeId === emp.id);
        if (!item || run.status === "DRAFT") continue;
        const ym = run.month;
        const fy = getFiscalYearFromYm(ym);
        fyYearsSet.add(fy);
        const net = Number(item.netSalary || 0);
        const paid = run.status === "PAID" ? net : 0;
        const mb = ensureBucket(byMonth, ym);
        mb.netPay += net;
        mb.paidPay += paid;
        const yb = ensureBucket(byYear, fy);
        yb.netPay += net;
        yb.paidPay += paid;
      }

      const maskBucket = (b: { payableDays: number; otHours: number; advances: number; netPay: number; paidPay: number }) => ({
        payableDays: Number(b.payableDays.toFixed(2)),
        otHours: Number(b.otHours.toFixed(2)),
        advances: canViewAmounts ? Number(b.advances.toFixed(2)) : null,
        netPay: canViewAmounts ? Number(b.netPay.toFixed(2)) : null,
        paidPay: canViewAmounts ? Number(b.paidPay.toFixed(2)) : null,
      });

      const maskedMonths: Record<string, ReturnType<typeof maskBucket>> = {};
      for (const [k, v] of Object.entries(byMonth)) maskedMonths[k] = maskBucket(v);
      const maskedYears: Record<string, ReturnType<typeof maskBucket>> = {};
      for (const [k, v] of Object.entries(byYear)) maskedYears[k] = maskBucket(v);

      return {
        ...base,
        months: maskedMonths,
        yearly: maskedYears,
      };
    }).filter((r): r is NonNullable<typeof r> => r !== null);

    const summary = {
      totalWorkforce: rows.length,
      payableDays: Number(rows.reduce((s, r) => s + (r.payableDays || 0), 0).toFixed(2)),
      totalOtHours: Number(rows.reduce((s, r) => s + (r.totalOtHours || 0), 0).toFixed(2)),
      pendingOtHours: Number(rows.reduce((s, r) => s + (r.pendingOtHours || 0), 0).toFixed(2)),
      totalPermHours: Number(rows.reduce((s, r) => s + (r.totalPermHours || 0), 0).toFixed(2)),
      advancesIssued: canViewAmounts
        ? Number(rows.reduce((s, r) => s + (r.dailyAdvance || 0) + (r.employeeAdvance || 0), 0).toFixed(2))
        : null,
      advancesAdjusted: canViewAmounts
        ? Number(rows.reduce((s, r) => s + (r.payrollDeduction || 0), 0).toFixed(2))
        : null,
      payrollNet: canViewAmounts ? Number(rows.reduce((s, r) => s + (r.payrollNet || 0), 0).toFixed(2)) : null,
      payrollPaid: canViewAmounts ? Number(rows.reduce((s, r) => s + (r.payrollPaid || 0), 0).toFixed(2)) : null,
    };

    const availableYears = Array.from(fyYearsSet).sort();
    if (availableYears.length === 0) availableYears.push(fyInfo.fyLabel);

    return NextResponse.json({
      success: true,
      tab,
      viewMode,
      fy: fyInfo.fyLabel,
      fyMonths: fyInfo.months,
      availableYears,
      canViewAmounts,
      siteScope,
      period: { preset, startDate: effectiveStartYmd, endDate: effectiveEndYmd, matchedMonths },
      companyUnit: tenant.companyUnit,
      summary,
      rows: viewMode === "worker" ? rows : matrixRows,
    }, { headers: { "Cache-Control": "no-store, no-cache, must-revalidate", Pragma: "no-cache" } });
  } catch (err: any) {
    console.error("[GET /api/labour/reports] Error:", err);
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to generate workforce report" },
      { status: 500 }
    );
  }
}
