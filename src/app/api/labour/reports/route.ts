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
    const siteScope = await getSiteScopeForSession(session);
    const canViewAmounts = ["SUPER_ADMIN", "MANAGING_DIRECTOR", "HR_MANAGER"].includes(session.role);

    const { searchParams } = new URL(req.url);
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
    const startDt = toDateOnlyUTC(startYmd);
    const endDt = toDateOnlyUTC(endYmd);
    const matchedMonths = getOverlappingMonths(startYmd, endYmd);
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

      return NextResponse.json({
        success: true,
        tab,
        canViewAmounts,
        siteScope,
        period: { preset, startDate: startYmd, endDate: endYmd, matchedMonths },
        companyUnit: tenant.companyUnit,
        rows,
      });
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
      let dailyAdvance = 0;
      const siteSet = new Set<string>();

      for (const a of empAtt) {
        const st = (a.status || "").toUpperCase();
        if (st === "PRESENT") countP += 1;
        else if (st === "HALF_DAY") countH += 1;
        else if (st === "PERMISSION_1H" || st === "1H") count1H += 1;
        else if (st === "PAID_LEAVE") countPL += 1;
        else if (st === "ABSENT") countA += 1;
        else if (st === "WEEKLY_OFF" || st === "HOLIDAY" || st === "LEAVE") countL += 1;

        const ot = Number(a.otHours || 0);
        totalOtHours += ot;
        if (ot > 0 && a.otApprovalStatus !== "APPROVED") {
          pendingOtHours += ot;
        }

        dailyAdvance += Number(a.dailyAdvance || 0);

        if (a.morningSite?.trim()) siteSet.add(a.morningSite.trim());
        if (a.eveningSite?.trim()) siteSet.add(a.eveningSite.trim());
        if (a.siteName?.trim()) siteSet.add(a.siteName.trim());
      }

      const workedDays = countP + countH * 0.5 + count1H;
      const payableDays = workedDays + countPL + countL;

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
        pendingOtHours: Number(pendingOtHours.toFixed(2)),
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

    return NextResponse.json({
      success: true,
      tab,
      canViewAmounts,
      siteScope,
      period: { preset, startDate: startYmd, endDate: endYmd, matchedMonths },
      companyUnit: tenant.companyUnit,
      rows,
    });
  } catch (err: any) {
    console.error("[GET /api/labour/reports] Error:", err);
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to generate workforce report" },
      { status: 500 }
    );
  }
}
