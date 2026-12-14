"use client";

import React, { useState, useEffect } from "react";
import { ViewportPortal } from "@/components/ui/ViewportPortal";
import {
  X,
  Download,
  Calendar,
  Briefcase,
  FileSpreadsheet,
  Printer,
  Clock,
  MapPin,
  CheckCircle2,
  AlertCircle,
  Building,
  Palmtree,
  ShieldCheck,
  Users2,
  Timer,
  Flame,
  Award,
  BarChart3,
  TrendingUp,
  PieChart,
  Activity,
} from "lucide-react";
import { exportToExcel } from "@/lib/exportUtils";
import { ReportPreviewModal, ReportPreviewConfig } from "@/components/common/ReportPreviewModal";
import { formatINR } from "@/lib/decimal";
import { WORKFORCE_YEAR_STRINGS } from "@/lib/workforceYears";

interface EmployeeHeader {
  id: string;
  name: string;
  employeeCode: string;
  empCode?: string | null;
  designation?: string | null;
  role?: string | null;
  category: string;
  companyUnit?: string | null;
}

interface Props {
  isOpen: boolean;
  onClose: () => void;
  employee: EmployeeHeader | null;
  isContractorTeam?: boolean;
}

export default function EmployeeMultiYearDossierModal({
  isOpen,
  onClose,
  employee,
  isContractorTeam = false,
}: Props) {
  const [loading, setLoading] = useState(false);
  const [dossierData, setDossierData] = useState<any>(null);
  const [activeYear, setActiveYear] = useState<string>("2026");
  const [selectedMonthIndex, setSelectedMonthIndex] = useState<number>(10); // Nov = 10 (0-indexed)
  const [activeTab, setActiveTab] = useState<"SCORECARD" | "MONTHLY" | "OVERTIME" | "PERMISSIONS">("SCORECARD");
  const [downloadPeriod, setDownloadPeriod] = useState<
    "SPECIFIC_DAY" | "CYCLE_1_15" | "CYCLE_16_END" | "SELECTED_MONTH" | "FISCAL_YEAR" | "FULL_YEAR" | "CUSTOM_RANGE"
  >("FISCAL_YEAR");
  const [specificDate, setSpecificDate] = useState<string>(new Date().toISOString().slice(0, 10));
  const [customStartDate, setCustomStartDate] = useState<string>(`${new Date().toISOString().slice(0, 7)}-01`);
  const [customEndDate, setCustomEndDate] = useState<string>(new Date().toISOString().slice(0, 10));
  const [previewCfg, setPreviewCfg] = useState<ReportPreviewConfig | null>(null);

  const supportedYears = WORKFORCE_YEAR_STRINGS;

  useEffect(() => {
    if (!isOpen || !employee) {
      setDossierData(null);
      return;
    }

    const fetchHistory = async () => {
      setLoading(true);
      try {
        const url = isContractorTeam
          ? `/api/attendance/history?contractorTeamName=${encodeURIComponent(employee.name)}`
          : `/api/attendance/history?employeeId=${employee.id}`;
        const res = await fetch(url, { cache: "no-store" });
        const data = await res.json();
        if (data.success) {
          setDossierData(data);
          if (data.yearsList && data.yearsList.length > 0) {
            setActiveYear(data.yearsList.includes("2026") ? "2026" : data.yearsList[0]);
          }
        }
      } catch (err) {
        console.error("Failed to load attendance dossier:", err);
      } finally {
        setLoading(false);
      }
    };

    fetchHistory();
  }, [isOpen, employee, isContractorTeam]);

  if (!isOpen || !employee) return null;

  const currentYearData = dossierData?.yearlyData?.[activeYear];
  const activeMonthData = currentYearData?.months?.[selectedMonthIndex];
  const codeUpper = String(employee.employeeCode || employee.empCode || "").toUpperCase();
  const isOffice =
    employee.category === "OFFICE_STAFF" ||
    codeUpper.startsWith("SR-") ||
    codeUpper.startsWith("SRE-");

  // Exact HRIS calendar math for selected activeYear (Standard Roofs 6-Day Work Week Rule)
  const yearNum = parseInt(activeYear, 10);
  const isLeap = (yearNum % 4 === 0 && yearNum % 100 !== 0) || yearNum % 400 === 0;
  const totalDaysInYear = isLeap ? 366 : 365;

  // Exact count of Sundays across all 12 calendar months in the selected year
  let sundaysInYear = 0;
  for (let m = 0; m < 12; m++) {
    const daysInM = new Date(yearNum, m + 1, 0).getDate();
    for (let d = 1; d <= daysInM; d++) {
      if (new Date(yearNum, m, d).getDay() === 0) sundaysInYear++;
    }
  }
  const companyHolidaysCount = 2; // Declared Company Public Holidays (Pongal, Diwali, May Day)
  const totalSundaysAndLeaves = sundaysInYear + companyHolidaysCount; // 52 Sundays + 2 Holidays = 54 Non-Working Days
  const scheduledOrgWorkingDays = totalDaysInYear - totalSundaysAndLeaves; // 365 - 54 = 311 Days (NOT 360!)

  const yearTotals = currentYearData?.totals || {};
  const actualDaysWorked = yearTotals.payableDays || 0;
  const attendancePercentage = Math.min(100, Math.round((actualDaysWorked / scheduledOrgWorkingDays) * 100));

  // Selected Month calculations
  const monthDaysCount = activeMonthData ? new Date(yearNum, selectedMonthIndex + 1, 0).getDate() : 30;
  let monthSundaysCount = 0;
  if (activeMonthData) {
    for (let d = 1; d <= monthDaysCount; d++) {
      if (new Date(yearNum, selectedMonthIndex, d).getDay() === 0) monthSundaysCount++;
    }
  }
  const monthHolidaysCount = selectedMonthIndex === 10 ? 2 : 0; // Nov has 2 holidays
  const monthOrgWorkingDays = monthDaysCount - monthSundaysCount - monthHolidaysCount;
  const monthDaysWorked = activeMonthData?.payableDays || 0;
  const monthAttendancePercentage = monthOrgWorkingDays > 0 ? Math.min(100, Math.round((monthDaysWorked / monthOrgWorkingDays) * 100)) : 0;

  const handlePrintPDF = () => {
    if (!dossierData || !employee) return;
    const yearData = dossierData.yearlyData?.[activeYear];
    const isMonthly = downloadPeriod === "SELECTED_MONTH" && activeMonthData;
    const periodLabel = isMonthly
      ? `${activeMonthData.monthName} ${activeYear}`
      : downloadPeriod === "FISCAL_YEAR"
      ? `FY ${activeYear}-${Number(activeYear) + 1}`
      : `Calendar Year ${activeYear}`;

    const scheduledDays = isMonthly ? monthOrgWorkingDays : scheduledOrgWorkingDays;
    const daysWorked = isMonthly ? monthDaysWorked : actualDaysWorked;
    const eff = isMonthly ? monthAttendancePercentage : attendancePercentage;
    const otHrs = isMonthly ? (activeMonthData.otHours || 0) : (yearTotals.otHours || 0);
    const p1h = isMonthly
      ? `${activeMonthData.permission || 0} (${activeMonthData.permissionMorning || 0}M / ${activeMonthData.permissionEvening || 0}E)`
      : `${yearTotals.permission || 0} (${yearTotals.permissionMorning || 0}M / ${yearTotals.permissionEvening || 0}E)`;

    // Calculate leaves breakdown
    let plCount = 0;
    let upCount = 0;
    let aCount = 0;
    if (isMonthly) {
      plCount = activeMonthData.paidLeave || 0;
      upCount = activeMonthData.unpaidLeave || 0;
      aCount = activeMonthData.absent || 0;
    } else {
      yearData?.months?.forEach((m: any) => {
        plCount += m.paidLeave || 0;
        upCount += m.unpaidLeave || 0;
        aCount += m.absent || 0;
      });
    }

    const printWin = window.open("", "_blank");
    if (!printWin) {
      window.print();
      return;
    }

    const dailyRowsHtml = (isMonthly ? (activeMonthData.dailyRecords || []) : []).map((r: any) => `
      <tr style="border-bottom: 1px solid #e2e8f0; font-size: 11px;">
        <td style="padding: 6px 8px; font-weight: bold; font-family: monospace;">${r.date}</td>
        <td style="padding: 6px 8px; text-align: center;">
          <span style="display: inline-block; padding: 2px 6px; border-radius: 4px; font-weight: bold; background: ${
            r.status === 'P' ? '#dcfce7; color: #166534;' :
            r.status === '1H' ? '#e0f2fe; color: #0369a1;' :
            r.status === 'H' ? '#fef3c7; color: #92400e;' :
            r.status === 'L' ? '#f1f5f9; color: #475569;' :
            '#fee2e2; color: #991b1b;'
          }">${r.status}</span>
        </td>
        <td style="padding: 6px 8px; text-align: center; font-family: monospace;">${r.inTime || '09:00 AM'} - ${r.outTime || '07:00 PM'}</td>
        <td style="padding: 6px 8px; text-align: center;">${r.otHours ? '+' + r.otHours + 'h' : '—'}</td>
        <td style="padding: 6px 8px;">${r.permissionNote || r.workNotes || r.otReason || '—'}</td>
      </tr>
    `).join("");

    const monthRowsHtml = (!isMonthly ? (yearData?.months || []) : []).map((m: any) => `
      <tr style="border-bottom: 1px solid #e2e8f0; font-size: 11px;">
        <td style="padding: 6px 8px; font-weight: bold;">${m.monthName}</td>
        <td style="padding: 6px 8px; text-align: center; color: #166534; font-weight: bold;">${m.present}</td>
        <td style="padding: 6px 8px; text-align: center; color: #0284c7;">${m.permission}</td>
        <td style="padding: 6px 8px; text-align: center; color: #d97706;">${m.halfDay}</td>
        <td style="padding: 6px 8px; text-align: center; color: #0d9488;">${m.paidLeave || 0}</td>
        <td style="padding: 6px 8px; text-align: center; color: #64748b;">${m.unpaidLeave || 0}</td>
        <td style="padding: 6px 8px; text-align: center; color: #e11d48; font-weight: bold;">${m.absent}</td>
        <td style="padding: 6px 8px; text-align: center; color: #b45309;">${m.otHours || 0}h</td>
        <td style="padding: 6px 8px; text-align: center; color: #64748b;">${m.leave}</td>
        <td style="padding: 6px 8px; text-align: center; font-weight: 900; color: #1d4ed8; background: #eff6ff;">${m.payableDays}</td>
      </tr>
    `).join("");

    printWin.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>Attendance Dossier - ${employee.employeeCode} ${employee.name}</title>
          <style>
            @page { size: A4 portrait; margin: 12mm; }
            body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; color: #0f172a; margin: 0; padding: 12px; }
            .header-table { width: 100%; border-bottom: 2px solid #0f172a; padding-bottom: 10px; margin-bottom: 14px; }
            .meta-box { width: 100%; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px; margin-bottom: 14px; font-size: 11px; }
            .kpi-table { width: 100%; border-collapse: collapse; margin-bottom: 14px; text-align: center; font-size: 11px; }
            .kpi-table th { background: #f1f5f9; border: 1px solid #cbd5e1; padding: 6px; }
            .kpi-table td { border: 1px solid #cbd5e1; padding: 8px; font-weight: bold; }
            .data-table { width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 11px; }
            .data-table th { background: #f1f5f9; border: 1px solid #cbd5e1; padding: 6px 8px; font-size: 10px; text-transform: uppercase; }
            .footer { margin-top: 24px; padding-top: 10px; border-top: 1px solid #cbd5e1; display: flex; justify-content: space-between; font-size: 10px; color: #64748b; }
          </style>
        </head>
        <body>
          <table class="header-table">
            <tr>
              <td style="width: 80px; vertical-align: middle;">
                <img src="/images/standard-roofs-logo.png" style="height: 52px; width: auto; object-fit: contain;" alt="Logo" onerror="this.onerror=null; this.src='/logo.png';" />
              </td>
              <td style="vertical-align: middle; padding-left: 10px;">
                <h1 style="margin: 0; font-size: 16px; font-weight: 900; letter-spacing: -0.5px; color: #0f172a;">STANDARD ROOFS</h1>
                <p style="margin: 2px 0 0 0; font-size: 10px; font-weight: bold; color: #2563eb; letter-spacing: 0.5px;">HIGH QUALITY ROOFING SOLUTIONS • HRIS & ATTENDANCE DOSSIER</p>
                <p style="margin: 2px 0 0 0; font-size: 9.5px; color: #64748b;">144, Vellakkal Medu, Nasiyanur Post, Erode 638107, Tamil Nadu &middot; State Code: 33</p>
              </td>
              <td style="text-align: right; vertical-align: middle; font-size: 10px; color: #475569;">
                <p style="margin: 0; font-weight: bold; font-size: 11px; color: #0f172a;">Report Period: ${periodLabel}</p>
                <p style="margin: 2px 0 0 0;">Generated: ${new Date().toLocaleDateString('en-IN', { dateStyle: 'medium' })}</p>
              </td>
            </tr>
          </table>

          <table class="meta-box">
            <tr>
              <td style="width: 25%;"><strong>Employee:</strong> ${employee.name}</td>
              <td style="width: 25%;"><strong>Code:</strong> <span style="font-family: monospace; font-weight: bold;">${employee.employeeCode}</span></td>
              <td style="width: 25%;"><strong>Role / Designation:</strong> ${employee.designation || employee.role || 'Workforce'}</td>
              <td style="width: 25%;"><strong>Company Unit:</strong> Standard Roofs</td>
            </tr>
          </table>

          <h3 style="font-size: 11px; text-transform: uppercase; margin: 0 0 6px 0; color: #0f172a;">1. Verified Performance & Attendance Metrics</h3>
          <table class="kpi-table">
            <thead>
              <tr>
                <th>Total Real Working Days</th>
                <th>Days Present & Worked</th>
                <th>Efficiency %</th>
                <th>Leaves / Absents (PL/UP/A)</th>
                <th>1-Hr Permissions</th>
                <th>Overtime (OT)</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td style="color: #1d4ed8; font-size: 14px;">${scheduledDays}</td>
                <td style="color: #166534; font-size: 14px;">${daysWorked}</td>
                <td style="color: #0f172a; font-size: 14px;">${eff}%</td>
                <td style="color: #e11d48;">PL: ${plCount} &middot; UP: ${upCount} &middot; A: ${aCount}</td>
                <td style="color: #0284c7;">${p1h}</td>
                <td style="color: #b45309;">${otHrs}h</td>
              </tr>
            </tbody>
          </table>

          <h3 style="font-size: 11px; text-transform: uppercase; margin: 10px 0 6px 0; color: #0f172a;">
            ${isMonthly ? '2. Day-by-Day Attendance Matrix Log' : '2. 12-Month Muster Roll Breakdown'}
          </h3>

          ${isMonthly ? `
            <table class="data-table">
              <thead>
                <tr>
                  <th style="text-align: left;">Date</th>
                  <th>Status</th>
                  <th>In / Out Time</th>
                  <th>OT Hours</th>
                  <th style="text-align: left;">Notes / Approvals</th>
                </tr>
              </thead>
              <tbody>
                ${dailyRowsHtml}
              </tbody>
            </table>
          ` : `
            <table class="data-table">
              <thead>
                <tr>
                  <th style="text-align: left;">Month</th>
                  <th>P (1.0)</th>
                  <th>1H (1.0)</th>
                  <th>H (0.5)</th>
                  <th>PL (1.0)</th>
                  <th>UP (0.0)</th>
                  <th>A (0.0)</th>
                  <th>OT</th>
                  <th>L (Sun)</th>
                  <th style="background: #dbeafe;">Net Payable</th>
                </tr>
              </thead>
              <tbody>
                ${monthRowsHtml}
              </tbody>
            </table>
          `}

          <div class="footer">
            <span>Standard Roofs Books &middot; Official HRIS Report</span>
            <span>Verified By HR & Accounts: _______________________</span>
          </div>

          <script>
            window.onload = function() {
              window.print();
            };
          </script>
        </body>
      </html>
    `);
    printWin.document.close();
  };

  const computePeriodData = () => {
    const allYears = dossierData?.yearlyData || {};
    const collectedRecords: any[] = [];
    let startIso = `${activeYear}-01-01`;
    let endIso = `${activeYear}-12-31`;

    if (downloadPeriod === "FISCAL_YEAR") {
      const y1 = Number(activeYear);
      const y2 = y1 + 1;
      startIso = `${y1}-04-01`;
      endIso = `${y2}-03-31`;
      (allYears[String(y1)]?.months || []).slice(3, 12).forEach((m: any) => {
        (m.dailyRecords || []).forEach((r: any) => collectedRecords.push(r));
      });
      (allYears[String(y2)]?.months || []).slice(0, 3).forEach((m: any) => {
        (m.dailyRecords || []).forEach((r: any) => collectedRecords.push(r));
      });
    } else if (downloadPeriod === "FULL_YEAR") {
      startIso = `${activeYear}-01-01`;
      endIso = `${activeYear}-12-31`;
      (allYears[activeYear]?.months || []).forEach((m: any) => {
        (m.dailyRecords || []).forEach((r: any) => collectedRecords.push(r));
      });
    } else if (downloadPeriod === "SPECIFIC_DAY" || downloadPeriod === "CUSTOM_RANGE") {
      startIso = downloadPeriod === "SPECIFIC_DAY" ? specificDate : (customStartDate <= customEndDate ? customStartDate : customEndDate);
      endIso = downloadPeriod === "SPECIFIC_DAY" ? specificDate : (customEndDate >= customStartDate ? customEndDate : customStartDate);
      Object.values(allYears).forEach((yObj: any) => {
        (yObj?.months || []).forEach((m: any) => {
          (m.dailyRecords || []).forEach((r: any) => {
            const dStr = String(r.date || "").slice(0, 10);
            if (dStr >= startIso && dStr <= endIso) collectedRecords.push(r);
          });
        });
      });
    } else {
      const mNum = String(selectedMonthIndex + 1).padStart(2, "0");
      const lastDay = new Date(Number(activeYear), selectedMonthIndex + 1, 0).getDate();
      if (downloadPeriod === "CYCLE_1_15") {
        startIso = `${activeYear}-${mNum}-01`;
        endIso = `${activeYear}-${mNum}-15`;
      } else if (downloadPeriod === "CYCLE_16_END") {
        startIso = `${activeYear}-${mNum}-16`;
        endIso = `${activeYear}-${mNum}-${String(lastDay).padStart(2, "0")}`;
      } else {
        startIso = `${activeYear}-${mNum}-01`;
        endIso = `${activeYear}-${mNum}-${String(lastDay).padStart(2, "0")}`;
      }
      const recs: any[] = activeMonthData?.dailyRecords || [];
      for (const r of recs) {
        const dStr = String(r.date || "").slice(0, 10);
        if (dStr >= startIso && dStr <= endIso) collectedRecords.push(r);
      }
    }

    collectedRecords.sort((a, b) => String(a.date).localeCompare(String(b.date)));

    const dailyRate = Number(dossierData?.employee?.dailyWage || 0);
    const monthlyRate = Number(dossierData?.employee?.monthlySalary || 0);
    const isDailyRate =
      dossierData?.employee?.payCycle === "DAILY" ||
      (!isOffice && dailyRate > 0) ||
      (dailyRate > 0 && monthlyRate === 0);

    const getWorkingDaysInMonth = (ym: string): number => {
      const [yStr, mStr] = ym.split("-");
      const yr = Number(yStr);
      const mo = Number(mStr);
      if (!yr || !mo) return 26;
      const lastDay = new Date(Date.UTC(yr, mo, 0)).getUTCDate();
      let working = 0;
      for (let d = 1; d <= lastDay; d++) {
        if (new Date(Date.UTC(yr, mo - 1, d)).getUTCDay() !== 0) working++;
      }
      return working || 26;
    };

    const refYm = `${activeYear}-${String(selectedMonthIndex + 1).padStart(2, "0")}`;
    const refMonthWorkingDays = getWorkingDaysInMonth(refYm);
    const effectiveRate = isDailyRate
      ? dailyRate
      : monthlyRate > 0
      ? Math.round((monthlyRate / refMonthWorkingDays) * 100) / 100
      : 0;

    const allAdvances: any[] = dossierData?.advancesList || [];
    const advancesInPeriod = allAdvances.filter((a) => a.date >= startIso && a.date <= endIso);
    const advanceByDate = new Map<string, number>();
    advancesInPeriod.forEach((a) => {
      const d = String(a.date || "").slice(0, 10);
      if (d) {
        advanceByDate.set(d, Math.round(((advanceByDate.get(d) || 0) + Number(a.amount || 0)) * 100) / 100);
      }
    });

    let daysWorked = 0;
    let earnedWages = 0;
    let totalOt = 0;
    const monthWorkedMap = new Map<string, number>();
    const siteList: string[] = [];
    const seenDates = new Set<string>();

    const rows = collectedRecords.map((r) => {
      const dStr = String(r.date || "").slice(0, 10);
      if (dStr) seenDates.add(dStr);
      const dtObj = dStr ? new Date(`${dStr}T00:00:00Z`) : null;
      const dayName = dtObj
        ? dtObj.toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" })
        : "—";
      const monthLabel = dtObj
        ? dtObj.toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" })
        : "—";
      const mSite = r.morningSite || r.siteName || (isOffice ? "Headquarters Office" : "—");
      const eSite = r.eveningSite || mSite;
      const isSplit = Boolean(r.morningSite && r.eveningSite && r.morningSite !== r.eveningSite);
      if (mSite && mSite !== "—") siteList.push(mSite);
      if (eSite && eSite !== "—") siteList.push(eSite);

      const wt = isContractorTeam
        ? Number(r.headcount || 1)
        : r.status === "P" || r.status === "1H" || r.status === "PL"
        ? 1
        : r.status === "H"
        ? 0.5
        : 0;
      const ym = dStr.slice(0, 7);
      const rowRate = isDailyRate
        ? dailyRate
        : monthlyRate > 0
        ? monthlyRate / getWorkingDaysInMonth(ym)
        : 0;
      const wageEarned = isContractorTeam ? 0 : Math.round(rowRate * wt * 100) / 100;
      daysWorked += wt;
      if (ym) {
        monthWorkedMap.set(ym, (monthWorkedMap.get(ym) || 0) + wt);
      }
      if (isDailyRate) {
        earnedWages = Math.round((earnedWages + wageEarned) * 100) / 100;
      }
      totalOt += Number(r.otHours || 0);
      const dayAdvance = Math.max(Number(r.dailyAdvance || 0), advanceByDate.get(dStr) || 0);

      if (isOffice) {
        const permMins = Number(r.permissionMinutes || 0);
        const otHrs = Number(r.otHours || 0);
        const permOtParts: string[] = [];
        if (permMins > 0) permOtParts.push(`${permMins}m Perm`);
        if (otHrs > 0) permOtParts.push(`+${otHrs}h OT`);
        const isPresentLike = ["P", "H", "1H", "PL"].includes(String(r.status || "").toUpperCase());
        const inOutTime = isPresentLike
          ? `${r.inTime || "09:00 AM"} – ${r.outTime || "07:00 PM"}`
          : "—";

        return {
          Date: dStr,
          Day: dayName,
          Month: monthLabel,
          Status: r.status,
          "In / Out Time": inOutTime,
          "Permission / OT": permOtParts.length > 0 ? permOtParts.join(" • ") : "—",
          "Advance (₹)": dayAdvance,
          "Earned Pay (₹)": wageEarned,
          _raw: r,
        };
      }

      return {
        Date: dStr,
        Day: dayName,
        Month: monthLabel,
        Status: r.status,
        "Morning Site (AM)": mSite,
        "Evening Site (PM)": eSite,
        "Split Day": isSplit ? "Yes (2 Sites)" : "No",
        "OT Hours": r.otHours || 0,
        "Advance (₹)": dayAdvance,
        "Wage Earned (₹)": wageEarned,
        _raw: r,
      };
    });

    advanceByDate.forEach((advAmt, dStr) => {
      if (!seenDates.has(dStr) && advAmt > 0) {
        const dtObj = new Date(`${dStr}T00:00:00Z`);
        const dayName = Number.isNaN(dtObj.getTime())
          ? "—"
          : dtObj.toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" });
        const monthLabel = Number.isNaN(dtObj.getTime())
          ? "—"
          : dtObj.toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
        if (isOffice) {
          rows.push({
            Date: dStr,
            Day: dayName,
            Month: monthLabel,
            Status: "ADV",
            "In / Out Time": "—",
            "Permission / OT": "—",
            "Advance (₹)": advAmt,
            "Earned Pay (₹)": 0,
            _raw: { date: dStr, status: "ADV" },
          });
        } else {
          rows.push({
            Date: dStr,
            Day: dayName,
            Month: monthLabel,
            Status: "ADV",
            "Morning Site (AM)": "—",
            "Evening Site (PM)": "—",
            "Split Day": "No",
            "OT Hours": 0,
            "Advance (₹)": advAmt,
            "Wage Earned (₹)": 0,
            _raw: { date: dStr, status: "ADV" },
          });
        }
      }
    });
    rows.sort((a, b) => a.Date.localeCompare(b.Date));

    if (!isContractorTeam && !isDailyRate && monthlyRate > 0) {
      let monthlyEarnedTotal = 0;
      monthWorkedMap.forEach((mWt, ym) => {
        const mWorkingDays = getWorkingDaysInMonth(ym);
        if (Math.abs(mWt - mWorkingDays) < 0.001 || mWt >= mWorkingDays) {
          monthlyEarnedTotal += monthlyRate;
        } else {
          monthlyEarnedTotal += (monthlyRate / mWorkingDays) * mWt;
        }
      });
      earnedWages = Math.round(monthlyEarnedTotal * 100) / 100;
    }

    const totalAdvance = Math.round(
      advancesInPeriod.reduce((s, a) => s + Number(a.amount || 0), 0) * 100
    ) / 100;
    const incentive = Number(dossierData?.incentiveTotal || 0);
    const netPayable = Math.round((earnedWages + incentive - totalAdvance) * 100) / 100;
    const totalCostToCompany = Math.round((earnedWages + incentive) * 100) / 100;
    const uniqueSites = Array.from(new Set(siteList));
    const currentSite = dossierData?.currentAssignedSite || uniqueSites[uniqueSites.length - 1] || "Not Assigned";
    const pastSites = uniqueSites.filter((s) => s !== currentSite).join(", ") || "None";

    const periodTitle =
      downloadPeriod === "SPECIFIC_DAY"
        ? `Day ${specificDate}`
        : downloadPeriod === "CUSTOM_RANGE"
        ? `Custom (${startIso} to ${endIso})`
        : downloadPeriod === "CYCLE_1_15"
        ? `1–15 Cycle (${activeMonthData?.monthName || ""} ${activeYear})`
        : downloadPeriod === "CYCLE_16_END"
        ? `16–End Cycle (${activeMonthData?.monthName || ""} ${activeYear})`
        : downloadPeriod === "SELECTED_MONTH"
        ? `${activeMonthData?.monthName || ""} ${activeYear}`
        : downloadPeriod === "FISCAL_YEAR"
        ? `FY ${activeYear}–${Number(activeYear) + 1} (Apr–Mar)`
        : `Calendar Year ${activeYear}`;

    return {
      rows,
      daysWorked,
      effectiveRate,
      earnedWages,
      incentive,
      advancesInPeriod,
      totalAdvance,
      netPayable,
      totalCostToCompany,
      totalOt,
      currentSite,
      pastSites,
      uniqueSites,
      periodTitle,
    };
  };

  const periodData = computePeriodData();

  const openDrillDownPreview = () => {
    if (!dossierData || !employee) return;
    const cleanRows = periodData.rows.map(({ _raw, ...rest }) => rest);
    const roleLabel = employee.designation || employee.role || (isOffice ? "Office Staff" : "Worker");
    const kpis: Array<{ label: string; value: string | number }> = [
      { label: "Name & Role", value: `${employee.name} (${roleLabel})` },
      { label: "Days Worked", value: isContractorTeam ? `${periodData.daysWorked} Headcount-Days` : `${periodData.daysWorked} Days` },
      { label: "Total OT Hours", value: `${periodData.totalOt}h` },
      { label: isOffice ? "Effective Daily Rate" : "Per-Day Wage", value: formatINR(periodData.effectiveRate) },
      { label: isOffice ? "Earned Salary" : "Earned Wages", value: formatINR(periodData.earnedWages) },
      ...(periodData.incentive > 0 ? [{ label: "Incentive", value: formatINR(periodData.incentive) }] : []),
      { label: "Advance Deducted", value: formatINR(periodData.totalAdvance) },
      { label: "Net Payable", value: formatINR(periodData.netPayable) },
      { label: "Total Cost to Company", value: formatINR(periodData.totalCostToCompany) },
    ];
    setPreviewCfg({
      title: isOffice
        ? `Office Staff Attendance & Salary Report — ${employee.name} (${employee.employeeCode})`
        : `Labour Site & Deployment Report — ${employee.name} (${employee.employeeCode})`,
      subtitle: isOffice
        ? `Period: ${periodData.periodTitle} • Role: ${roleLabel}`
        : `Period: ${periodData.periodTitle} • Sites Worked: ${periodData.uniqueSites.join(", ") || "—"}`,
      filename: isOffice
        ? `Office_Staff_Report_${employee.employeeCode}_${downloadPeriod}_${activeYear}`
        : `Labour_Report_${employee.employeeCode}_${downloadPeriod}_${activeYear}`,
      sheetName: isOffice ? "OfficeStaffReport" : "LabourSiteReport",
      summaryKpis: kpis,
      columns:
        cleanRows.length > 0
          ? Object.keys(cleanRows[0])
          : isOffice
          ? ["Date", "Day", "Month", "Status", "In / Out Time", "Permission / OT", "Advance (₹)", "Earned Pay (₹)"]
          : ["Date", "Day", "Month", "Status", "Morning Site (AM)", "Evening Site (PM)", "Split Day", "OT Hours", "Advance (₹)", "Wage Earned (₹)"],
      rows: cleanRows,
    });
  };

  const handleExportExcel = (mode: string) => {
    if (!dossierData || !employee) return;
    const yearData = dossierData.yearlyData?.[activeYear];
    if (!yearData) return;

    if (isContractorTeam) {
      const exportRows = yearData.months.map((m: any) => ({
        Company: "STANDARD ROOFS — HIGH QUALITY ROOFING SOLUTIONS",
        Address: "144, Vellakkal Medu, Nasiyanur Post, Erode 638107, Tamil Nadu",
        Team: employee.name,
        Year: activeYear,
        Month: m.monthName,
        "Total Labours (Headcount)": m.headcount,
        "Active Work Days": m.logsCount,
        "OT Hours": m.otHours || 0,
        "Sites Deployed": m.sites?.join(", ") || "-",
      }));
      exportToExcel(
        exportRows,
        `${employee.name}_Contractor_Dossier_${activeYear}`,
        "ContractorDossier"
      );
      return;
    }

    if (mode === "SELECTED_MONTH" && activeMonthData) {
      const exportRows: any[] = [
        {
          "Section / Record": "COMPANY HEADER",
          Date: "STANDARD ROOFS — HIGH QUALITY ROOFING SOLUTIONS",
          Status: "ERODE HQ",
          "In / Out Time": "144, Vellakkal Medu, Nasiyanur Post, Erode 638107, Tamil Nadu",
          "Location / Deployed Site": `Employee: ${employee.name} (${employee.employeeCode})`,
          "1H Permission": `Role: ${employee.designation || employee.role || "Workforce"}`,
          "OT Hours": `Period: ${activeMonthData.monthName} ${activeYear}`,
          "Remarks / Notes": `Scheduled Days: ${monthOrgWorkingDays} | Days Worked: ${monthDaysWorked} | Efficiency: ${monthAttendancePercentage}%`,
        },
        {
          "Section / Record": "--- MONTHLY SCORECARD ---",
          Date: `${activeMonthData.monthName} ${activeYear}`,
          Status: "SUMMARY",
          "In / Out Time": "-",
          "Location / Deployed Site": activeMonthData.sites?.join(", ") || (isOffice ? "Headquarters" : "-"),
          "1H Permission": `${activeMonthData.permission || 0} (${activeMonthData.permissionMorning || 0}M / ${activeMonthData.permissionEvening || 0}E)`,
          "OT Hours": activeMonthData.otHours || 0,
          "Remarks / Notes": `Net Payable: ${activeMonthData.payableDays} Days | Scheduled Days: ${monthOrgWorkingDays} | Efficiency: ${monthAttendancePercentage}%`,
        },
        ...((activeMonthData.dailyRecords || []).map((r: any) => ({
          "Section / Record": "Daily Attendance Log",
          Date: r.date,
          Status: r.status,
          "In / Out Time": `${r.inTime || "09:00 AM"} - ${r.outTime || "07:00 PM"}`,
          "Location / Deployed Site":
            r.morningSite && r.eveningSite && r.morningSite !== r.eveningSite
              ? `${r.morningSite} → ${r.eveningSite}`
              : r.morningSite || r.siteName || (isOffice ? "Headquarters Office" : "-"),
          "1H Permission": r.permissionNote ? `${r.permissionSlot || "1H"}: ${r.permissionNote}` : "-",
          "OT Hours": r.otHours ? `+${r.otHours}h (${r.otTimeRange || ""})` : 0,
          "Remarks / Notes": r.otReason || r.workNotes || "-",
        }))),
      ];

      exportToExcel(
        exportRows,
        `StandardRoofs_${employee.employeeCode}_${employee.name}_${activeMonthData.monthName}_${activeYear}`,
        "MonthAttendance"
      );
      return;
    }

    // Comprehensive 3-Section Annual or Fiscal Year Report
    const exportRows: any[] = [];

    // SECTION 0: BRANDED COMPANY & EMPLOYEE IDENTIFIER
    exportRows.push({
      "Report Type": "STANDARD ROOFS — HIGH QUALITY ROOFING SOLUTIONS",
      "Field / Month": "144, Vellakkal Medu, Nasiyanur Post, Erode 638107, Tamil Nadu",
      "Metric / Value": `Employee: ${employee.name} (${employee.employeeCode})`,
      "Payable / Status": `Role: ${employee.designation || employee.role || "Workforce"}`,
      "Overtime / Hours": `Company Unit: Standard Roofs`,
      Details: `Report Period: Annual ${activeYear}`,
    });

    // SECTION 1: ANNUAL SCORECARD
    exportRows.push({
      "Report Type": "SECTION 1: ANNUAL HRIS SCORECARD",
      "Field / Month": "Total Calendar Days",
      "Metric / Value": totalDaysInYear,
      "Payable / Status": "-",
      "Overtime / Hours": "-",
      Details: `${activeYear} Calendar Days`,
    });
    exportRows.push({
      "Report Type": "SECTION 1: ANNUAL HRIS SCORECARD",
      "Field / Month": "Sundays & Company Holidays",
      "Metric / Value": totalSundaysAndLeaves,
      "Payable / Status": "-",
      "Overtime / Hours": "-",
      Details: `${sundaysInYear} Sundays + ${companyHolidaysCount} Declared Public Holidays`,
    });
    exportRows.push({
      "Report Type": "SECTION 1: ANNUAL HRIS SCORECARD",
      "Field / Month": "Org Scheduled Working Days",
      "Metric / Value": scheduledOrgWorkingDays,
      "Payable / Status": "-",
      "Overtime / Hours": "-",
      Details: `365 - 54 = 311 Days Official Work Calendar`,
    });
    exportRows.push({
      "Report Type": "SECTION 1: ANNUAL HRIS SCORECARD",
      "Field / Month": "Net Days Worked (Net Payable)",
      "Metric / Value": actualDaysWorked,
      "Payable / Status": "-",
      "Overtime / Hours": "-",
      Details: `P(1.0) + 1H(1.0) + H(0.5)`,
    });
    exportRows.push({
      "Report Type": "SECTION 1: ANNUAL HRIS SCORECARD",
      "Field / Month": "Annual Attendance Efficiency",
      "Metric / Value": `${attendancePercentage}%`,
      "Payable / Status": "-",
      "Overtime / Hours": "-",
      Details: `Days Worked / Org Working Days (${actualDaysWorked}/${scheduledOrgWorkingDays})`,
    });
    exportRows.push({
      "Report Type": "SECTION 1: ANNUAL HRIS SCORECARD",
      "Field / Month": "Total Overtime Hours",
      "Metric / Value": `${yearTotals.otHours || 0}h`,
      "Payable / Status": "-",
      "Overtime / Hours": "-",
      Details: `Cumulative OT Hours across all 12 months`,
    });
    exportRows.push({
      "Report Type": "SECTION 1: ANNUAL HRIS SCORECARD",
      "Field / Month": "1-Hour Permissions",
      "Metric / Value": `${yearTotals.permission || 0} (${yearTotals.permissionMorning || 0}M / ${yearTotals.permissionEvening || 0}E)`,
      "Payable / Status": "-",
      "Overtime / Hours": "-",
      Details: `Morning (9-10 AM) / Evening (6:30-7:30 PM) Permissions`,
    });

    // Divider
    exportRows.push({ "Report Type": "---", "Field / Month": "---", "Metric / Value": "---", "Payable / Status": "---", "Overtime / Hours": "---", Details: "---" });

    // SECTION 2: 12-MONTH MATRIX BREAKDOWN
    yearData.months.forEach((m: any) => {
      exportRows.push({
        "Report Type": "SECTION 2: 12-MONTH MATRIX",
        "Field / Month": `${m.monthName} ${activeYear}`,
        "Metric / Value": `P:${m.present} | 1H:${m.permission} | H:${m.halfDay} | PL:${m.paidLeave || 0} | UP:${m.unpaidLeave || 0} | A:${m.absent} | L:${m.leave}`,
        "Payable / Status": `Payable: ${m.payableDays} Days`,
        "Overtime / Hours": `${m.otHours || 0}h`,
        Details: `Sites: ${m.sites?.join(", ") || "-"}`,
      });
    });

    // Divider
    exportRows.push({ "Report Type": "---", "Field / Month": "---", "Metric / Value": "---", "Payable / Status": "---", "Overtime / Hours": "---", Details: "---" });

    // SECTION 3: ALL LOGGED DAILY RECORDS
    yearData.months.forEach((m: any) => {
      (m.dailyRecords || []).forEach((r: any) => {
        exportRows.push({
          "Report Type": "SECTION 3: DAILY LOG",
          "Field / Month": r.date,
          "Metric / Value": `Status: ${r.status}`,
          "Payable / Status": `Timing: ${r.inTime || "09:00 AM"} - ${r.outTime || "07:00 PM"}`,
          "Overtime / Hours": r.otHours ? `+${r.otHours}h (${r.otTimeRange || ""})` : "0h",
          Details: `${(r.morningSite && r.eveningSite && r.morningSite !== r.eveningSite ? `${r.morningSite} → ${r.eveningSite}` : r.morningSite || r.siteName) ? `Site: ${r.morningSite && r.eveningSite && r.morningSite !== r.eveningSite ? `${r.morningSite} → ${r.eveningSite}` : r.morningSite || r.siteName} | ` : ""}${r.permissionNote ? `1H: ${r.permissionNote} | ` : ""}${r.otReason ? `OT: ${r.otReason} | ` : ""}${r.workNotes || ""}`,
        });
      });
    });

    const filePrefix = mode === "FISCAL_YEAR" ? `FY_${activeYear}_${Number(activeYear) + 1}` : `Annual_${activeYear}`;
    exportToExcel(
      exportRows,
      `${employee.employeeCode}_${employee.name}_Dossier_${filePrefix}`,
      "HRISAttendanceDossier"
    );
  };

  return (
    <ViewportPortal onBackdropClick={onClose}>
      <div
        className="relative bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl max-w-5xl w-full p-4 sm:p-6 space-y-4 max-h-[90vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Dedicated Close Button permanently in the Top-Right Corner */}
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 sm:top-5 sm:right-5 w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100 flex items-center justify-center transition cursor-pointer z-30 shadow-2xs border border-slate-200/60 dark:border-slate-700"
          title="Close (Esc)"
          aria-label="Close"
        >
          <X size={16} />
        </button>

        {/* Header - Pure Attendance */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3 pr-10">
          <div className="flex items-center gap-3">
            <div
              className={`w-11 h-11 rounded-2xl flex items-center justify-center font-black text-sm shrink-0 shadow-xs ${
                isOffice
                  ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                  : isContractorTeam
                  ? "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
                  : "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300"
              }`}
            >
              {isContractorTeam ? <Users2 size={20} /> : employee.employeeCode.slice(-3)}
            </div>
            <div>
              <h3 className="text-base font-extrabold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <span>{employee.name}</span>
                <span className="font-mono text-xs px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
                  {employee.employeeCode} {employee.empCode ? `(${employee.empCode})` : ""}
                </span>
                {employee.companyUnit && (
                  <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300">
                    Standard Roofs
                  </span>
                )}
                <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                  HRIS Attendance Dossier
                </span>
              </h3>
              <p className="text-xs text-slate-500 flex items-center gap-2 mt-0.5">
                <Briefcase size={12} />
                {(employee.designation || employee.role) ? (
                  <>
                    <span>{employee.designation || employee.role}</span>
                    <span>•</span>
                  </>
                ) : null}
                <span className="capitalize">{employee.category.replace(/_/g, " ").toLowerCase()}</span>
                <span>•</span>
                <span className="text-slate-400">Tenure Attendance Record (Pure HRIS)</span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Period Selector */}
            <div className="flex flex-wrap items-center p-0.5 bg-slate-100 dark:bg-slate-800 rounded-xl text-xs font-bold border border-slate-200 dark:border-slate-700 gap-0.5">
              {(
                [
                  { key: "SPECIFIC_DAY", label: "Day" },
                  { key: "CYCLE_1_15", label: "1–15" },
                  { key: "CYCLE_16_END", label: "16–End" },
                  { key: "SELECTED_MONTH", label: `Month (${activeMonthData?.monthName || "Nov"})` },
                  { key: "FISCAL_YEAR", label: `FY ${activeYear}–${String(Number(activeYear) + 1).slice(-2)}` },
                  { key: "FULL_YEAR", label: `Year (${activeYear})` },
                  { key: "CUSTOM_RANGE", label: "Custom" },
                ] as const
              ).map((p) => (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => setDownloadPeriod(p.key)}
                  className={`px-2 py-1 rounded-lg transition cursor-pointer text-[10px] ${
                    downloadPeriod === p.key
                      ? "bg-white dark:bg-slate-900 text-blue-600 shadow-2xs font-extrabold"
                      : "text-slate-600 dark:text-slate-400"
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
            {(downloadPeriod === "CYCLE_1_15" || downloadPeriod === "CYCLE_16_END" || downloadPeriod === "SELECTED_MONTH") && (
              <select
                value={selectedMonthIndex}
                onChange={(e) => setSelectedMonthIndex(Number(e.target.value))}
                className="px-2 py-1 rounded-lg border border-slate-200 text-[11px] font-bold bg-white"
              >
                {["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"].map((mName, idx) => (
                  <option key={mName} value={idx}>{mName} {activeYear}</option>
                ))}
              </select>
            )}
            {downloadPeriod === "SPECIFIC_DAY" && (
              <input
                type="date"
                value={specificDate}
                onChange={(e) => setSpecificDate(e.target.value)}
                className="px-2 py-1 rounded-lg border border-slate-200 text-[11px] font-mono bg-white"
              />
            )}
            {downloadPeriod === "CUSTOM_RANGE" && (
              <div className="flex items-center gap-1">
                <input
                  type="date"
                  value={customStartDate}
                  onChange={(e) => setCustomStartDate(e.target.value)}
                  className="px-2 py-1 rounded-lg border border-slate-200 text-[11px] font-mono bg-white"
                />
                <span className="text-[10px] font-bold text-slate-400">to</span>
                <input
                  type="date"
                  value={customEndDate}
                  onChange={(e) => setCustomEndDate(e.target.value)}
                  className="px-2 py-1 rounded-lg border border-slate-200 text-[11px] font-mono bg-white"
                />
              </div>
            )}

            <button
              type="button"
              onClick={openDrillDownPreview}
              disabled={!dossierData}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 font-bold text-xs transition disabled:opacity-50 cursor-pointer shadow-xs"
              title="Preview & Download (.xlsx or Clean A4 PDF)"
            >
              <Download size={13} className="text-emerald-600" />
              <span>Preview &amp; Export</span>
            </button>
            <button
              type="button"
              onClick={openDrillDownPreview}
              disabled={!dossierData}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 hover:bg-slate-100 dark:bg-slate-800 font-bold text-xs transition cursor-pointer shadow-xs"
              title="Print Clean A4 PDF"
            >
              <Printer size={13} className="text-blue-600" />
              <span>Print A4</span>
            </button>
          </div>
        </div>

        {loading ? (
          <div className="py-20 text-center text-slate-400 flex flex-col items-center justify-center gap-2">
            <div className="w-7 h-7 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
            <span className="text-xs font-semibold">Loading multi-year attendance dossier & permission log...</span>
          </div>
        ) : !dossierData ? (
          <div className="py-12 text-center text-slate-400 text-xs">
            No attendance records found for this person yet.
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto pr-1 space-y-4">
            {/* Top Navigation & Year Switcher Strip */}
            <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 dark:bg-slate-800/40 p-2.5 rounded-2xl border border-slate-200 dark:border-slate-700">
              {/* Year Switcher */}
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-slate-700 dark:text-slate-300">Year:</span>
                <div className="flex items-center gap-1">
                  {supportedYears.map((yr) => (
                    <button
                      key={yr}
                      type="button"
                      onClick={() => setActiveYear(yr)}
                      className={`px-3 py-1 rounded-xl text-xs font-bold transition cursor-pointer ${
                        activeYear === yr
                          ? "bg-blue-600 text-white shadow-2xs"
                          : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 hover:text-slate-900 border border-slate-200 dark:border-slate-700"
                      }`}
                    >
                      {yr}
                    </button>
                  ))}
                </div>
              </div>

              {/* View Tabs */}
              <div className="flex items-center p-0.5 bg-slate-200/60 dark:bg-slate-800 rounded-xl text-xs font-bold">
                <button
                  type="button"
                  onClick={() => setActiveTab("SCORECARD")}
                  className={`px-3 py-1 rounded-lg transition cursor-pointer ${
                    activeTab === "SCORECARD" ? "bg-white dark:bg-slate-900 text-blue-600 shadow-2xs" : "text-slate-600 dark:text-slate-400"
                  }`}
                >
                  Year Scorecard
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("MONTHLY")}
                  className={`px-3 py-1 rounded-lg transition cursor-pointer ${
                    activeTab === "MONTHLY" ? "bg-white dark:bg-slate-900 text-blue-600 shadow-2xs" : "text-slate-600 dark:text-slate-400"
                  }`}
                >
                  12-Month Matrix
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("OVERTIME")}
                  className={`px-3 py-1 rounded-lg transition cursor-pointer ${
                    activeTab === "OVERTIME" ? "bg-white dark:bg-slate-900 text-blue-600 shadow-2xs" : "text-slate-600 dark:text-slate-400"
                  }`}
                >
                  Overtime Log ({dossierData.overtimeLog?.length || 0})
                </button>
                {!isContractorTeam && (
                  <button
                    type="button"
                    onClick={() => setActiveTab("PERMISSIONS")}
                    className={`px-3 py-1 rounded-lg transition cursor-pointer ${
                      activeTab === "PERMISSIONS" ? "bg-white dark:bg-slate-900 text-blue-600 shadow-2xs" : "text-slate-600 dark:text-slate-400"
                    }`}
                  >
                    1-Hr Permissions ({dossierData.permissionsLog?.length || 0})
                  </button>
                )}
              </div>
            </div>

            {/* TAB 1: LABOUR ATTENDANCE, SITES & EARNINGS */}
            {activeTab === "SCORECARD" && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                  <div className="p-3 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-center">
                    <span className="text-[10px] uppercase font-bold text-emerald-700 dark:text-emerald-300 block">Days Worked</span>
                    <span className="text-xl font-black text-emerald-700 tabular-nums">
                      {periodData.daysWorked}
                    </span>
                    <span className="text-[10px] text-emerald-600 block mt-0.5 truncate">{periodData.periodTitle}</span>
                  </div>

                  {isOffice ? (
                    <div className="p-3 rounded-2xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 text-center">
                      <span className="text-[10px] uppercase font-bold text-blue-700 dark:text-blue-300 block">Department &amp; Role</span>
                      <span className="text-xs font-black text-blue-700 block mt-1 truncate">
                        {employee.designation || employee.role || "Office Staff"}
                      </span>
                      <span className="text-[10px] text-blue-500 block mt-0.5 truncate">
                        Office Staff
                      </span>
                    </div>
                  ) : (
                    <div className="p-3 rounded-2xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 text-center">
                      <span className="text-[10px] uppercase font-bold text-blue-700 dark:text-blue-300 block">Currently Assigned</span>
                      <span className="text-xs font-black text-blue-700 block mt-1 truncate" title={periodData.currentSite}>
                        {periodData.currentSite}
                      </span>
                      <span className="text-[10px] text-blue-500 block mt-0.5 truncate" title={periodData.pastSites}>
                        Past: {periodData.pastSites}
                      </span>
                    </div>
                  )}

                  {!isContractorTeam && (
                    <>
                      <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-center">
                        <span className="text-[10px] uppercase font-bold text-slate-500 block">Per-Day Wage</span>
                        <span className="text-lg font-black text-slate-900 dark:text-slate-100 tabular-nums">
                          {formatINR(periodData.effectiveRate)}
                        </span>
                        <span className="text-[10px] text-slate-400 block mt-0.5">Earned: {formatINR(periodData.earnedWages)}</span>
                      </div>

                      {periodData.incentive > 0 && (
                        <div className="p-3 rounded-2xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800 text-center">
                          <span className="text-[10px] uppercase font-bold text-indigo-700 block">Incentive</span>
                          <span className="text-lg font-black text-indigo-700 tabular-nums">
                            {formatINR(periodData.incentive)}
                          </span>
                          <span className="text-[10px] text-indigo-500 block mt-0.5">Added</span>
                        </div>
                      )}

                      <div className="p-3 rounded-2xl bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-center">
                        <span className="text-[10px] uppercase font-bold text-rose-700 block">Advance Deducted</span>
                        <span className="text-lg font-black text-rose-700 tabular-nums">
                          {formatINR(periodData.totalAdvance)}
                        </span>
                        <span className="text-[10px] text-rose-500 block mt-0.5">{periodData.advancesInPeriod.length} entry(s)</span>
                      </div>

                      <div className="p-3 rounded-2xl bg-emerald-600 text-white text-center shadow-xs">
                        <span className="text-[10px] uppercase font-bold text-emerald-100 block">Net Payable</span>
                        <span className="text-lg font-black tabular-nums">
                          {formatINR(periodData.netPayable)}
                        </span>
                        <span className="text-[10px] text-emerald-100 block mt-0.5">Cost: {formatINR(periodData.totalCostToCompany)}</span>
                      </div>
                    </>
                  )}

                  <div className="p-3 rounded-2xl bg-amber-50/60 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-center">
                    <span className="text-[10px] uppercase font-bold text-amber-700 dark:text-amber-300 block">Total OT</span>
                    <span className="text-xl font-black text-amber-600 tabular-nums">
                      {periodData.totalOt}h
                    </span>
                    <span className="text-[10px] text-amber-500 block mt-0.5">Overtime Hours</span>
                  </div>
                </div>

                {/* Date-by-Date Attendance, Site & Wages Table */}
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                  <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-slate-800 dark:text-slate-100">
                      {isOffice
                        ? `Date-by-Date Attendance & Salary Log (${periodData.periodTitle}) — ${periodData.rows.length} record(s)`
                        : `Date-by-Date Work & Site Log (${periodData.periodTitle}) — ${periodData.rows.length} record(s)`}
                    </span>
                    {!isOffice && (
                      <span className="text-[11px] font-semibold text-slate-500">
                        Sites: {periodData.uniqueSites.join(", ") || "—"}
                      </span>
                    )}
                  </div>
                  <div className="max-h-64 overflow-y-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="sticky top-0 bg-slate-100 dark:bg-slate-800 text-[10px] uppercase font-bold text-slate-500">
                        {isOffice ? (
                          <tr>
                            <th className="py-2 px-3">Date</th>
                            <th className="py-2 px-2">Day</th>
                            <th className="py-2 px-2">Month</th>
                            <th className="py-2 px-2">Status</th>
                            <th className="py-2 px-3">In / Out Time</th>
                            <th className="py-2 px-3">Permission / OT</th>
                            <th className="py-2 px-2 text-right">Advance (₹)</th>
                            <th className="py-2 px-3 text-right">Earned Pay (₹)</th>
                          </tr>
                        ) : (
                          <tr>
                            <th className="py-2 px-3">Date</th>
                            <th className="py-2 px-2">Day</th>
                            <th className="py-2 px-2">Status</th>
                            <th className="py-2 px-3">Morning Site (AM)</th>
                            <th className="py-2 px-3">Evening Site (PM)</th>
                            <th className="py-2 px-2">OT</th>
                            <th className="py-2 px-2 text-right">Advance</th>
                            {!isContractorTeam && <th className="py-2 px-3 text-right">Earned</th>}
                          </tr>
                        )}
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {periodData.rows.length === 0 ? (
                          <tr>
                            <td colSpan={8} className="py-6 text-center text-slate-400">
                              No attendance records in {periodData.periodTitle}. Try switching Year/Month or FY.
                            </td>
                          </tr>
                        ) : isOffice ? (
                          periodData.rows.map((r: any, idx) => (
                            <tr key={`${r.Date}-${idx}`} className="hover:bg-slate-50/70">
                              <td className="py-1.5 px-3 font-mono font-bold text-slate-800">{r.Date}</td>
                              <td className="py-1.5 px-2 text-slate-500">{r.Day}</td>
                              <td className="py-1.5 px-2 text-slate-500">{r.Month}</td>
                              <td className="py-1.5 px-2 font-black">{r.Status}</td>
                              <td className="py-1.5 px-3 font-mono text-slate-700">{r["In / Out Time"]}</td>
                              <td className="py-1.5 px-3 text-slate-700">{r["Permission / OT"]}</td>
                              <td className="py-1.5 px-2 text-right font-mono text-rose-600">
                                {r["Advance (₹)"] > 0 ? formatINR(r["Advance (₹)"]) : "—"}
                              </td>
                              <td className="py-1.5 px-3 text-right font-mono font-bold text-emerald-700">
                                {formatINR(r["Earned Pay (₹)"])}
                              </td>
                            </tr>
                          ))
                        ) : (
                          periodData.rows.map((r: any, idx) => (
                            <tr key={`${r.Date}-${idx}`} className="hover:bg-slate-50/70">
                              <td className="py-1.5 px-3 font-mono font-bold text-slate-800">{r.Date}</td>
                              <td className="py-1.5 px-2 text-slate-500">{r.Day}</td>
                              <td className="py-1.5 px-2 font-black">{r.Status}</td>
                              <td className="py-1.5 px-3 font-semibold text-slate-700">{r["Morning Site (AM)"]}</td>
                              <td className="py-1.5 px-3 font-semibold text-slate-700">
                                {r["Evening Site (PM)"]}
                                {String(r["Split Day"] || "").startsWith("Yes") && (
                                  <span className="ml-1.5 text-[9.5px] px-1.5 py-0.5 rounded bg-sky-100 text-sky-800 font-bold">Split</span>
                                )}
                              </td>
                              <td className="py-1.5 px-2">{r["OT Hours"] ? `+${r["OT Hours"]}h` : "—"}</td>
                              <td className="py-1.5 px-2 text-right font-mono text-rose-600">
                                {r["Advance (₹)"] > 0 ? formatINR(r["Advance (₹)"]) : "—"}
                              </td>
                              {!isContractorTeam && (
                                <td className="py-1.5 px-3 text-right font-mono font-bold text-emerald-700">
                                  {formatINR(r["Wage Earned (₹)"])}
                                </td>
                              )}
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Date-wise Advances Taken & Deducted */}
                {periodData.advancesInPeriod.length > 0 && (
                  <div className="rounded-2xl border border-rose-200 bg-rose-50/40 p-3 space-y-2">
                    <div className="text-xs font-extrabold text-rose-900">
                      Advances Taken &amp; Deducted ({formatINR(periodData.totalAdvance)})
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                      {periodData.advancesInPeriod.map((adv: any) => (
                        <div key={adv.id} className="bg-white rounded-xl border border-rose-200 px-3 py-2 text-xs flex items-center justify-between">
                          <div>
                            <div className="font-mono font-bold text-slate-800">{adv.date}</div>
                            <div className="text-[10.5px] text-slate-500">{adv.notes}</div>
                          </div>
                          <div className="text-right">
                            <div className="font-black text-rose-700">{formatINR(adv.amount)}</div>
                            <div className="text-[9.5px] font-bold text-slate-400">{adv.status}</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Executive Graphical Visualizations */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
                  {/* Jan - Dec Monthly Attendance Trajectory Bar Chart */}
                  <div className="lg:col-span-2 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <BarChart3 size={15} className="text-blue-600" />
                        <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200">
                          Monthly Attendance Trend ({activeYear})
                        </h4>
                      </div>
                      <span className="text-[10px] text-slate-400 font-medium">Days Worked vs Scheduled</span>
                    </div>

                    <div className="h-44 flex items-end justify-between gap-1.5 pt-4 px-2 border-b border-slate-100 dark:border-slate-800">
                      {(currentYearData?.months || []).map((m: any, idx: number) => {
                        const daysInM = new Date(parseInt(activeYear, 10), idx + 1, 0).getDate();
                        const worked = m.payableDays || 0;
                        const pct = Math.min(100, Math.round((worked / 26) * 100));
                        const isCurrentMonth = idx === selectedMonthIndex;

                        return (
                          <div
                            key={m.monthName}
                            onClick={() => setSelectedMonthIndex(idx)}
                            className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end group cursor-pointer"
                            title={`${m.monthName} ${activeYear}: ${worked} Days Worked\nPresent: ${m.present} | 1H: ${m.permission} | Half: ${m.halfDay}\nLeaves: ${m.absent + (m.unpaidLeave || 0)} | OT: ${m.otHours || 0}h`}
                          >
                            <span className="text-[9px] font-bold text-slate-600 dark:text-slate-300 opacity-0 group-hover:opacity-100 transition">
                              {worked}
                            </span>
                            <div className="w-full max-w-[28px] bg-slate-100 dark:bg-slate-800 rounded-t-md h-full flex items-end p-0.5 relative">
                              <div
                                style={{ height: `${pct}%` }}
                                className={`w-full rounded-t-sm transition-all duration-300 ${
                                  isCurrentMonth
                                    ? "bg-gradient-to-t from-blue-600 to-indigo-500 shadow-xs"
                                    : worked > 20
                                    ? "bg-gradient-to-t from-emerald-500 to-teal-400 group-hover:from-emerald-600 group-hover:to-teal-500"
                                    : worked > 0
                                    ? "bg-gradient-to-t from-amber-500 to-amber-400"
                                    : "bg-slate-200 dark:bg-slate-700"
                                }`}
                              />
                            </div>
                            <span
                              className={`text-[9.5px] font-bold truncate ${
                                isCurrentMonth
                                  ? "text-blue-600 font-black"
                                  : "text-slate-400 group-hover:text-slate-600 dark:group-hover:text-slate-200"
                              }`}
                            >
                              {m.monthName.slice(0, 3)}
                            </span>
                          </div>
                        );
                      })}
                    </div>

                    <div className="flex flex-wrap items-center justify-between text-[10.5px] text-slate-500 pt-1">
                      <div className="flex items-center gap-3">
                        <span className="flex items-center gap-1.5">
                          <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500" /> &ge; 20 Days (Optimal)
                        </span>
                        <span className="flex items-center gap-1.5">
                          <span className="w-2.5 h-2.5 rounded-xs bg-amber-500" /> &lt; 20 Days
                        </span>
                        <span className="flex items-center gap-1.5">
                          <span className="w-2.5 h-2.5 rounded-xs bg-blue-600" /> Selected Month
                        </span>
                      </div>
                      <span className="font-mono text-[10px] text-slate-400">Click bar to inspect month</span>
                    </div>
                  </div>

                  {/* Efficiency Donut & Work Distribution */}
                  <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs space-y-3 flex flex-col justify-between">
                    <div className="flex items-center gap-2">
                      <TrendingUp size={15} className="text-emerald-600" />
                      <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200">
                        Attendance Efficiency ({activeYear})
                      </h4>
                    </div>

                    {/* Donut Gauge */}
                    <div className="flex items-center justify-center relative py-2">
                      <svg className="w-28 h-28 transform -rotate-90" viewBox="0 0 100 100">
                        <circle
                          cx="50"
                          cy="50"
                          r="40"
                          className="text-slate-100 dark:text-slate-800"
                          strokeWidth="10"
                          stroke="currentColor"
                          fill="transparent"
                        />
                        <circle
                          cx="50"
                          cy="50"
                          r="40"
                          className="text-blue-600"
                          strokeWidth="10"
                          strokeDasharray={251.2}
                          strokeDashoffset={251.2 - (251.2 * Math.min(100, attendancePercentage)) / 100}
                          strokeLinecap="round"
                          stroke="currentColor"
                          fill="transparent"
                        />
                      </svg>
                      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                        <span className="text-xl font-black text-slate-900 dark:text-white tabular-nums">
                          {attendancePercentage}%
                        </span>
                        <span className="text-[9px] uppercase font-bold text-slate-400">Annual Ratio</span>
                      </div>
                    </div>

                    <div className="space-y-1.5 text-xs">
                      <div className="flex items-center justify-between p-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
                        <span className="text-slate-500 font-medium">Days Worked</span>
                        <span className="font-extrabold text-emerald-600">{actualDaysWorked} Days</span>
                      </div>
                      <div className="flex items-center justify-between p-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
                        <span className="text-slate-500 font-medium">Non-Working Offs</span>
                        <span className="font-extrabold text-slate-600 dark:text-slate-300">{totalSundaysAndLeaves} Days</span>
                      </div>
                      <div className="flex items-center justify-between p-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
                        <span className="text-slate-500 font-medium">Overtime Logged</span>
                        <span className="font-extrabold text-amber-600">{yearTotals.otHours || 0} Hours</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Lifetime Summary Tenure KPIs */}
                <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/20 space-y-3">
                  <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                    Tenure Summary Across All Years
                  </h4>
                  <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2">
                    <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-center">
                      <span className="text-[10px] text-slate-400 block font-bold">Total Present (P)</span>
                      <strong className="text-base text-emerald-600 font-black">{dossierData.lifetimeSummary?.present || 0}</strong>
                    </div>
                    <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-center">
                      <span className="text-[10px] text-slate-400 block font-bold">Half-Days (H)</span>
                      <strong className="text-base text-amber-500 font-black">{dossierData.lifetimeSummary?.halfDay || 0}</strong>
                    </div>
                    <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-center">
                      <span className="text-[10px] text-slate-400 block font-bold">1-Hr Perm (1H)</span>
                      <strong className="text-base text-sky-600 font-black">{dossierData.lifetimeSummary?.permission || 0}</strong>
                    </div>
                    <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-center">
                      <span className="text-[10px] text-slate-400 block font-bold">Total OT Hours</span>
                      <strong className="text-base text-amber-600 font-black">{dossierData.lifetimeSummary?.otHours || 0}h</strong>
                    </div>
                    <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-center">
                      <span className="text-[10px] text-slate-400 block font-bold">Total Absent (A)</span>
                      <strong className="text-base text-rose-500 font-black">{dossierData.lifetimeSummary?.absent || 0}</strong>
                    </div>
                    <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-center">
                      <span className="text-[10px] text-slate-400 block font-bold">Net Payable Days</span>
                      <strong className="text-base text-blue-600 font-black">{dossierData.lifetimeSummary?.payableDays || 0}</strong>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: 12-MONTH MATRIX & DAILY RECORD INSPECTOR */}
            {activeTab === "MONTHLY" && (
              <div className="space-y-4">
                <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800">
                  <table className="w-full text-left text-xs whitespace-nowrap">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-700 text-slate-400 font-bold uppercase text-[10px]">
                        <th className="py-2.5 px-3">Month</th>
                        <th className="py-2.5 px-2 text-center text-emerald-700">P (1.0)</th>
                        <th className="py-2.5 px-2 text-center text-sky-700">1H (1.0)</th>
                        <th className="py-2.5 px-2 text-center text-amber-700">H (0.5)</th>
                        <th className="py-2.5 px-2 text-center text-teal-700">PL (1.0)</th>
                        <th className="py-2.5 px-2 text-center text-slate-600">UP (0.0)</th>
                        <th className="py-2.5 px-2 text-center text-rose-700">A (0.0)</th>
                        <th className="py-2.5 px-2 text-center text-amber-600">OT (HRS)</th>
                        <th className="py-2.5 px-2 text-center text-slate-600">L (Sun)</th>
                        <th className="py-2.5 px-2 text-center font-black bg-blue-50 dark:bg-blue-950 text-blue-800 dark:text-blue-300">
                          Net Payable
                        </th>
                        <th className="py-2.5 px-3">Sites Deployed</th>
                        <th className="py-2.5 px-3 text-center">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {currentYearData?.months?.map((m: any, idx: number) => {
                        const isSelectedMonth = selectedMonthIndex === idx;
                        return (
                          <tr
                            key={m.monthName}
                            onClick={() => setSelectedMonthIndex(idx)}
                            className={`cursor-pointer transition ${
                              isSelectedMonth
                                ? "bg-blue-50/80 dark:bg-blue-950/40 font-semibold"
                                : "hover:bg-slate-50 dark:hover:bg-slate-800/30"
                            }`}
                          >
                            <td className="py-2.5 px-3 font-bold text-slate-900 dark:text-slate-100">
                              {m.monthName} {activeYear}
                            </td>
                            <td className="py-2 px-2 text-center font-bold text-emerald-600 tabular-nums">{m.present}</td>
                            <td className="py-2 px-2 text-center font-bold text-sky-600 tabular-nums">
                              {m.permission}
                              {m.permission > 0 && (
                                <span className="text-[9px] text-slate-400 block font-normal">
                                  {m.permissionMorning || 0}M / {m.permissionEvening || 0}E
                                </span>
                              )}
                            </td>
                            <td className="py-2 px-2 text-center font-bold text-amber-500 tabular-nums">{m.halfDay}</td>
                            <td className="py-2 px-2 text-center font-bold text-teal-600 tabular-nums">{m.paidLeave || 0}</td>
                            <td className="py-2 px-2 text-center font-bold text-slate-500 tabular-nums">{m.unpaidLeave || 0}</td>
                            <td className="py-2 px-2 text-center font-bold text-rose-500 tabular-nums">{m.absent}</td>
                            <td className="py-2 px-2 text-center font-bold text-amber-600 tabular-nums">{m.otHours || 0}h</td>
                            <td className="py-2 px-2 text-center font-bold text-slate-400 tabular-nums">{m.leave}</td>
                            <td className="py-2 px-2 text-center font-black text-blue-700 dark:text-blue-300 tabular-nums bg-blue-50/50 dark:bg-blue-950/30">
                              {m.payableDays}
                            </td>
                            <td className="py-2 px-3 text-slate-600 dark:text-slate-300 truncate max-w-[180px]">
                              {m.sites?.join(", ") || "—"}
                            </td>
                            <td className="py-2 px-3 text-center text-blue-600 font-bold text-[11px]">
                              {isSelectedMonth ? "Viewing" : "Click to view"}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Daily Records Inspector for Selected Month */}
                {activeMonthData && (
                  <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 space-y-3">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-extrabold text-slate-800 dark:text-slate-200">
                        Daily Attendance Inspector • {activeMonthData.monthName} {activeYear} ({activeMonthData.dailyRecords?.length || 0} Entries)
                      </h4>
                      <button
                        type="button"
                        onClick={() => handleExportExcel("SELECTED_MONTH")}
                        className="text-xs font-bold text-blue-600 hover:underline flex items-center gap-1"
                      >
                        <Download size={12} />
                        Export {activeMonthData.monthName} (.xlsx)
                      </button>
                    </div>

                    <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 max-h-60 overflow-y-auto">
                      <table className="w-full text-left text-xs whitespace-nowrap">
                        <thead>
                          <tr className="bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 text-slate-400 font-bold text-[10px] uppercase sticky top-0">
                            <th className="py-2 px-3">Date</th>
                            <th className="py-2 px-3 text-center">Status</th>
                            <th className="py-2 px-3 text-center">In / Out Time</th>
                            <th className="py-2 px-3 text-center">Overtime</th>
                            <th className="py-2 px-3">Site / Deployment</th>
                            <th className="py-2 px-3">Work Notes / Permission Reason</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {activeMonthData.dailyRecords?.length === 0 ? (
                            <tr>
                              <td colSpan={6} className="py-6 text-center text-slate-400">
                                No attendance records marked in {activeMonthData.monthName} {activeYear}.
                              </td>
                            </tr>
                          ) : (
                            activeMonthData.dailyRecords?.map((rec: any, idx: number) => (
                              <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                                <td className="py-2 px-3 font-mono font-bold text-slate-800 dark:text-slate-200">
                                  {rec.date}
                                </td>
                                <td className="py-2 px-3 text-center">
                                  <div className="relative inline-flex items-center justify-center gap-1.5">
                                    <span
                                      className={`px-2 py-0.5 rounded-md font-black text-[10px] ${
                                        rec.status === "P" || rec.status === "1H"
                                          ? "bg-emerald-600 text-white"
                                          : rec.status === "H"
                                          ? "bg-amber-500 text-white"
                                          : rec.status === "PL"
                                          ? "bg-teal-600 text-white"
                                          : rec.status === "UP"
                                          ? "bg-slate-600 text-white"
                                          : rec.status === "A"
                                          ? "bg-rose-600 text-white"
                                          : "bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-300"
                                      }`}
                                    >
                                      {rec.status === "1H" ? "P" : rec.status}
                                    </span>
                                    {rec.crewLabel && (
                                      <span className="px-1.5 py-0.5 rounded-md bg-blue-50 text-blue-700 border border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800 font-bold text-[10px]">
                                        {rec.crewLabel}
                                      </span>
                                    )}
                                    {rec.status === "1H" && (
                                      <span
                                        className="absolute -top-1.5 -right-1 h-[13px] px-1 text-[8.5px] font-extrabold leading-none rounded-[4px] tracking-tighter shadow-xs ring-1 ring-white dark:ring-slate-900 bg-rose-600 text-white z-10 whitespace-nowrap flex items-center justify-center"
                                      >
                                        {rec.permissionSlot === "EVENING" ? "-1hE" : "-1hM"}
                                      </span>
                                    )}
                                  </div>
                                </td>
                                <td className="py-2 px-3 text-center font-mono text-slate-500">
                                  {rec.inTime && rec.outTime ? `${rec.inTime} - ${rec.outTime}` : rec.inTime || rec.outTime || "—"}
                                </td>
                                <td className="py-2 px-3 text-center">
                                  {rec.otHours && rec.otHours > 0 ? (
                                    <span className="h-[13px] px-1 text-[8.5px] font-extrabold leading-none rounded-[4px] tracking-tighter shadow-xs ring-1 ring-white bg-violet-600 text-white inline-flex items-center justify-center">
                                      +{rec.otHours}h {rec.otTimeRange ? `(${rec.otTimeRange})` : ""}
                                    </span>
                                  ) : (
                                    <span className="text-slate-300">—</span>
                                  )}
                                </td>
                                <td className="py-2 px-3 text-slate-700 dark:text-slate-300">
                                  {rec.morningSite && rec.eveningSite && rec.morningSite !== rec.eveningSite
                                    ? `${rec.morningSite} → ${rec.eveningSite}`
                                    : rec.morningSite || rec.siteName || (isOffice ? "Headquarters Office" : "—")}
                                </td>
                                <td className="py-2 px-3 text-slate-500 italic max-w-[280px] truncate">
                                  {rec.permissionNote || rec.workNotes || rec.otReason || "—"}
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* TAB 3: DEDICATED OVERTIME (OT) LOG */}
            {activeTab === "OVERTIME" && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-extrabold text-slate-800 dark:text-slate-200 flex items-center gap-2">
                    <Flame className="text-amber-500" size={16} />
                    <span>Overtime (OT) Audit Log • Lifetime Total: {dossierData.lifetimeSummary?.otHours || 0} Hours</span>
                  </h4>
                  <span className="text-xs text-slate-500 font-bold">
                    {dossierData.overtimeLog?.length || 0} OT Sessions Logged
                  </span>
                </div>

                {(!dossierData.overtimeLog || dossierData.overtimeLog.length === 0) ? (
                  <div className="p-8 text-center text-slate-400 bg-slate-50 dark:bg-slate-800/40 rounded-2xl border border-slate-200 dark:border-slate-800 text-xs">
                    No overtime hours logged for this personnel yet.
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800">
                    <table className="w-full text-left text-xs whitespace-nowrap">
                      <thead>
                        <tr className="bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 text-slate-400 font-bold uppercase text-[10px]">
                          <th className="py-2.5 px-3">Date</th>
                          <th className="py-2.5 px-3 text-center">OT Hours</th>
                          <th className="py-2.5 px-3">Time Range</th>
                          <th className="py-2.5 px-3">Reason / Justification</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {dossierData.overtimeLog.map((ot: any, i: number) => (
                          <tr key={i} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                            <td className="py-2.5 px-3 font-mono font-bold text-slate-800 dark:text-slate-200">
                              {ot.date}
                            </td>
                            <td className="py-2.5 px-3 text-center">
                              <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 font-extrabold text-xs">
                                +{ot.otHours} Hours
                              </span>
                            </td>
                            <td className="py-2.5 px-3 font-mono text-slate-600 dark:text-slate-300">
                              {ot.otTimeRange || "Standard Extended Shift"}
                            </td>
                            <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300 italic">
                              {ot.otReason || "Urgent site work / fabrication"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* TAB 4: 1-HOUR PERMISSION AUDIT LOG (MORNING VS. EVENING) */}
            {activeTab === "PERMISSIONS" && !isContractorTeam && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-extrabold text-slate-800 dark:text-slate-200 flex items-center gap-2">
                    <Timer className="text-cyan-600" size={16} />
                    <span>1-Hour Permission History ({dossierData.permissionsLog?.length || 0} Total Permissions)</span>
                  </h4>
                  <div className="flex items-center gap-2 text-xs">
                    <span className="px-2 py-0.5 rounded-lg bg-sky-100 text-sky-800 font-bold">
                      Morning: {dossierData.lifetimeSummary?.permissionMorning || 0}
                    </span>
                    <span className="px-2 py-0.5 rounded-lg bg-cyan-100 text-cyan-800 font-bold">
                      Evening: {dossierData.lifetimeSummary?.permissionEvening || 0}
                    </span>
                  </div>
                </div>

                {(!dossierData.permissionsLog || dossierData.permissionsLog.length === 0) ? (
                  <div className="p-8 text-center text-slate-400 bg-slate-50 dark:bg-slate-800/40 rounded-2xl border border-slate-200 dark:border-slate-800 text-xs">
                    No 1-hour permission slips logged for this personnel.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                    {dossierData.permissionsLog.map((p: any, i: number) => {
                      const isEve = p.slot === "EVENING";
                      return (
                        <div key={i} className="p-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs shadow-2xs space-y-1.5">
                          <div className="flex items-center justify-between font-bold text-slate-800 dark:text-slate-200">
                            <span className="font-mono">{p.date}</span>
                            <span
                              className={`text-[10px] px-2 py-0.5 rounded-full font-black ${
                                isEve ? "bg-cyan-100 text-cyan-800 dark:bg-cyan-950 dark:text-cyan-300" : "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300"
                              }`}
                            >
                              {isEve ? "Evening 1H·E" : "Morning 1H·M"}
                            </span>
                          </div>
                          {p.time && (
                            <p className="text-[11px] font-mono text-slate-400">
                              Time: {p.time}
                            </p>
                          )}
                          <p className="text-[11px] text-slate-600 dark:text-slate-400 italic">
                            "{p.note || "Official 1-Hour Permission"}"
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Modal Footer */}
        <div className="flex items-center justify-between border-t border-slate-100 dark:border-slate-800 pt-3 print:hidden">
          <span className="text-xs text-slate-400">
            Attendance verification record • Standard Roofs Books HRIS (Workspace 3)
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold text-xs rounded-xl transition cursor-pointer"
          >
            Close
          </button>
        </div>

        {/* PRINTABLE A4 DOSSIER LAYOUT (Visible only during window.print()) */}
        <div className="hidden print:block p-4 space-y-4 text-black bg-white">
          <div className="border-b-2 border-slate-800 pb-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <img src="/images/standard-roofs-logo.png" className="h-12 w-auto object-contain" alt="Standard Roofs" />
                <div>
                  <h1 className="text-xl font-black tracking-tight text-slate-900">STANDARD ROOFS</h1>
                  <h2 className="text-xs font-bold text-blue-600 uppercase tracking-wider mt-0.5">
                    HIGH QUALITY ROOFING SOLUTIONS • HRIS ATTENDANCE DOSSIER
                  </h2>
                  <p className="text-[10px] text-slate-500">
                    144, Vellakkal Medu, Nasiyanur Post, Erode 638107, Tamil Nadu &middot; State Code: 33
                  </p>
                </div>
              </div>
              <div className="text-right text-[11px] text-slate-600">
                <p className="font-bold">Period: {downloadPeriod === "SELECTED_MONTH" ? `${activeMonthData?.monthName} ${activeYear}` : downloadPeriod === "FISCAL_YEAR" ? `FY ${activeYear}-${Number(activeYear) + 1}` : `Annual Jan–Dec ${activeYear}`}</p>
                <p>Printed: {new Date().toLocaleDateString("en-IN", { dateStyle: "long" })}</p>
              </div>
            </div>

            <div className="grid grid-cols-4 gap-2 mt-3 p-2.5 bg-slate-100 border border-slate-300 rounded-lg text-xs">
              <div><span className="text-[9px] font-bold text-slate-500 uppercase block">Name</span><strong>{employee.name}</strong></div>
              <div><span className="text-[9px] font-bold text-slate-500 uppercase block">Code</span><strong className="font-mono">{employee.employeeCode}</strong></div>
              <div><span className="text-[9px] font-bold text-slate-500 uppercase block">Role</span><strong>{employee.designation || employee.role || "Workforce"}</strong></div>
              <div><span className="text-[9px] font-bold text-slate-500 uppercase block">Unit</span><strong>Standard Roofs</strong></div>
            </div>
          </div>

          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800 mb-1.5">
              1. Attendance Scorecard Summary ({activeYear})
            </h3>
            <table className="w-full text-xs border-collapse border border-slate-400 text-center">
              <thead className="bg-slate-100 font-bold">
                <tr>
                  <th className="border border-slate-400 p-1.5">Calendar Days</th>
                  <th className="border border-slate-400 p-1.5">Sundays & Off</th>
                  <th className="border border-slate-400 p-1.5">Org Working Days</th>
                  <th className="border border-slate-400 p-1.5">Days Worked</th>
                  <th className="border border-slate-400 p-1.5">Efficiency %</th>
                  <th className="border border-slate-400 p-1.5">Total OT</th>
                  <th className="border border-slate-400 p-1.5">1H Permissions</th>
                </tr>
              </thead>
              <tbody>
                <tr className="font-mono font-bold">
                  <td className="border border-slate-400 p-1.5">{totalDaysInYear}</td>
                  <td className="border border-slate-400 p-1.5">{totalSundaysAndLeaves}</td>
                  <td className="border border-slate-400 p-1.5 text-blue-800">{scheduledOrgWorkingDays}</td>
                  <td className="border border-slate-400 p-1.5 text-emerald-800">{actualDaysWorked}</td>
                  <td className="border border-slate-400 p-1.5">{attendancePercentage}%</td>
                  <td className="border border-slate-400 p-1.5">{yearTotals.otHours || 0}h</td>
                  <td className="border border-slate-400 p-1.5">{yearTotals.permission || 0} ({yearTotals.permissionMorning || 0}M/{yearTotals.permissionEvening || 0}E)</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800 mb-1.5">
              2. 12-Month Attendance Breakdown ({activeYear})
            </h3>
            <table className="w-full text-[10px] border-collapse border border-slate-400 text-center">
              <thead className="bg-slate-100 font-bold">
                <tr>
                  <th className="border border-slate-400 p-1 text-left">Month</th>
                  <th className="border border-slate-400 p-1">P (1.0)</th>
                  <th className="border border-slate-400 p-1">1H (1.0)</th>
                  <th className="border border-slate-400 p-1">H (0.5)</th>
                  <th className="border border-slate-400 p-1">PL (1.0)</th>
                  <th className="border border-slate-400 p-1">UP (0.0)</th>
                  <th className="border border-slate-400 p-1">A (0.0)</th>
                  <th className="border border-slate-400 p-1">OT (Hrs)</th>
                  <th className="border border-slate-400 p-1">L (Sun)</th>
                  <th className="border border-slate-400 p-1 font-black">Net Payable</th>
                </tr>
              </thead>
              <tbody>
                {currentYearData?.months?.map((m: any) => (
                  <tr key={m.monthName} className="font-mono">
                    <td className="border border-slate-400 p-1 text-left font-sans font-bold">{m.monthName}</td>
                    <td className="border border-slate-400 p-1">{m.present}</td>
                    <td className="border border-slate-400 p-1">{m.permission}</td>
                    <td className="border border-slate-400 p-1">{m.halfDay}</td>
                    <td className="border border-slate-400 p-1">{m.paidLeave || 0}</td>
                    <td className="border border-slate-400 p-1">{m.unpaidLeave || 0}</td>
                    <td className="border border-slate-400 p-1">{m.absent}</td>
                    <td className="border border-slate-400 p-1">{m.otHours || 0}h</td>
                    <td className="border border-slate-400 p-1">{m.leave}</td>
                    <td className="border border-slate-400 p-1 font-bold">{m.payableDays}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="pt-4 border-t border-slate-300 flex items-center justify-between text-[10px] text-slate-500">
            <span>HR & Accounts Department • Standard Roofs Books</span>
            <span>Authorized Signatory: _________________________</span>
          </div>
        </div>
      </div>
      <ReportPreviewModal config={previewCfg} onClose={() => setPreviewCfg(null)} />
    </ViewportPortal>
  );
}
