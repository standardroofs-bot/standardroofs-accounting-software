"use client";

import React, { useEffect, useState, useCallback } from "react";
import { useCrossAccountRefresh } from "@/hooks/useCrossAccountRefresh";
import Link from "next/link";
import {
  ArrowLeft,
  Download,
  FileSpreadsheet,
  Printer,
  Search,
  Users,
  Hammer,
  HardHat,
  Briefcase,
  ShieldCheck,
  Calendar,
  Clock,
  Wallet,
  Banknote,
  LayoutGrid,
  LayoutList,
  MapPin,
  AlertTriangle,
} from "lucide-react";
import { exportToExcel, exportToPDF } from "@/lib/exportUtils";
import { ReportPreviewModal, ReportPreviewConfig } from "@/components/common/ReportPreviewModal";
import { SiteSpendReportModal } from "@/components/attendance/SiteSpendReportModal";
import EmployeeMultiYearDossierModal from "@/components/attendance/EmployeeMultiYearDossierModal";

type ReportTab = "OFFICE_STAFF" | "TAMIL_LABOUR" | "HINDI_LABOUR" | "CONTRACTOR";
type ViewMode = "worker" | "month" | "year";

const MONTH_LABELS = ["Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec", "Jan", "Feb", "Mar"];

const TABS: { key: ReportTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { key: "OFFICE_STAFF", label: "Employee", icon: Users },
  { key: "TAMIL_LABOUR", label: "Tamil Labour", icon: Hammer },
  { key: "HINDI_LABOUR", label: "Hindi Labour", icon: HardHat },
  { key: "CONTRACTOR", label: "Contractor", icon: Briefcase },
];

const PRESETS = [
  { key: "this_month", label: "This Month" },
  { key: "first_half", label: "First Half (1-15)" },
  { key: "second_half", label: "Second Half (16-End)" },
  { key: "fy_2026_27", label: "FY 2026-27" },
  { key: "custom", label: "Custom Range" },
];

function fmtMoney(val: number | null | undefined, canView: boolean): string {
  if (!canView || val === null || val === undefined) return "—";
  return `₹${Number(val).toLocaleString("en-IN", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
}

function fmtPermLabel(hours?: number | null): string {
  const mins = Math.round(Number(hours || 0) * 60);
  if (mins <= 0) return "0m";
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h > 0 && m > 0) return `${h}h ${m}m Perm`;
  if (h > 0) return `${h}h Perm`;
  return `${m}m Perm`;
}

function fmtMoneyExport(val: number | null | undefined, canView: boolean): string | number {
  if (!canView || val === null || val === undefined) return "—";
  return Number(val);
}

export default function WorkforceReportsPage() {
  const [tab, setTab] = useState<ReportTab>("OFFICE_STAFF");
  const [viewMode, setViewMode] = useState<ViewMode>("worker");
  const [fy, setFy] = useState<string>("2026-27");
  const [preset, setPreset] = useState<string>("this_month");
  const [startDate, setStartDate] = useState<string>("");
  const [endDate, setEndDate] = useState<string>("");
  const [status, setStatus] = useState<string>("ALL");
  const [search, setSearch] = useState<string>("");
  const [layoutMode, setLayoutMode] = useState<"table" | "cards">("table");
  const [alertFilter, setAlertFilter] = useState<"ALL" | "MISSING_KYC" | "PENDING_OT" | "ACTIVE_ADVANCES">("ALL");

  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string>("");
  const [rows, setRows] = useState<any[]>([]);
  const [canViewAmounts, setCanViewAmounts] = useState<boolean>(false);
  const [periodInfo, setPeriodInfo] = useState<{
    startDate: string;
    endDate: string;
    matchedMonths: string[];
  }>({ startDate: "", endDate: "", matchedMonths: [] });
  const [companyUnit, setCompanyUnit] = useState<string>("");
  const [fyMonths, setFyMonths] = useState<string[]>([]);
  const [availableYears, setAvailableYears] = useState<string[]>([]);
  const [summary, setSummary] = useState<{
    totalWorkforce: number;
    payableDays: number;
    totalOtHours: number;
    pendingOtHours: number;
    advancesIssued: number | null;
    advancesAdjusted: number | null;
    payrollNet: number | null;
    payrollPaid: number | null;
  }>({
    totalWorkforce: 0,
    payableDays: 0,
    totalOtHours: 0,
    pendingOtHours: 0,
    advancesIssued: null,
    advancesAdjusted: null,
    payrollNet: null,
    payrollPaid: null,
  });

  const [dossierEmployee, setDossierEmployee] = useState<{
    id: string;
    name: string;
    employeeCode: string;
    category: string;
  } | null>(null);
  const [reportPreview, setReportPreview] = useState<ReportPreviewConfig | null>(null);
  const [showSiteReport, setShowSiteReport] = useState(false);

  const fetchReport = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({
        tab,
        viewMode,
        fy,
        preset,
        status,
      });
      if (search.trim()) params.set("search", search.trim());
      if (preset === "custom" && startDate && endDate) {
        params.set("startDate", startDate);
        params.set("endDate", endDate);
      }

      const res = await fetch(`/api/labour/reports?${params.toString()}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to load report");
      }
      setRows(data.rows || []);
      setCanViewAmounts(Boolean(data.canViewAmounts));
      setPeriodInfo(data.period || { startDate: "", endDate: "", matchedMonths: [] });
      setCompanyUnit(data.companyUnit || "");
      setFyMonths(data.fyMonths || []);
      setAvailableYears(data.availableYears || []);
      if (data.summary) setSummary(data.summary);
    } catch (e: any) {
      setError(e?.message || "Failed to load report");
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [tab, viewMode, fy, preset, startDate, endDate, status, search]);

  useEffect(() => {
    if (preset === "custom" && (!startDate || !endDate)) return;
    fetchReport();
  }, [fetchReport, preset, startDate, endDate]);

  useCrossAccountRefresh(() => {
    if (preset === "custom" && (!startDate || !endDate)) return;
    return fetchReport();
  }, false);

  const buildExportRows = () => {
    if (viewMode === "month") {
      return rows.map((r) => {
        const base: Record<string, any> = {
          Code: r.code,
          Name: r.name,
          Role: r.roleOrSpecialty,
        };
        fyMonths.forEach((ym, idx) => {
          const b = r.months?.[ym];
          const lbl = MONTH_LABELS[idx] || ym;
          base[`${lbl} Days`] = b?.payableDays ?? 0;
          base[`${lbl} Net`] = fmtMoneyExport(b?.netPay, canViewAmounts);
        });
        base["Total Payable Days"] = r.payableDays ?? r.daysLogged ?? 0;
        base["Total Net"] = fmtMoneyExport(r.payrollNet ?? r.milestoneTotal, canViewAmounts);
        return base;
      });
    }
    if (viewMode === "year") {
      return rows.map((r) => {
        const base: Record<string, any> = {
          Code: r.code,
          Name: r.name,
          Role: r.roleOrSpecialty,
        };
        availableYears.forEach((yr) => {
          const b = r.yearly?.[yr];
          base[`${yr} Days`] = b?.payableDays ?? 0;
          base[`${yr} OT(h)`] = b?.otHours ?? 0;
          base[`${yr} Net`] = fmtMoneyExport(b?.netPay, canViewAmounts);
        });
        return base;
      });
    }
    if (tab === "CONTRACTOR") {
      return rows.map((r) => ({
        Code: r.code,
        Name: r.name,
        Specialty: r.roleOrSpecialty,
        Status: r.status,
        KYC: r.kycStatus,
        "Days Logged": r.daysLogged,
        "Total Headcount": r.totalHeadcount,
        "OT Hours": r.totalOtHours,
        Sites: (r.sitesWorked || []).join(", ") || "—",
        "Contract Value": fmtMoneyExport(r.contractValue, canViewAmounts),
        "Milestone Total": fmtMoneyExport(r.milestoneTotal, canViewAmounts),
        "Milestone Paid": fmtMoneyExport(r.milestonePaid, canViewAmounts),
        "Milestone Pending": fmtMoneyExport(r.milestonePending, canViewAmounts),
      }));
    }
    return rows.map((r) => ({
      Code: r.code,
      Name: r.name,
      Role: r.roleOrSpecialty,
      Status: r.status,
      KYC: r.kycStatus,
      P: r.attendance?.P ?? 0,
      H: r.attendance?.H ?? 0,
      "1H": r.attendance?.["1H"] ?? 0,
      PL: r.attendance?.PL ?? 0,
      A: r.attendance?.A ?? 0,
      L: r.attendance?.L ?? 0,
      "Worked Days": r.workedDays,
      "Payable Days": r.payableDays,
      "Total OT (h)": r.totalOtHours,
      "Pending OT (h)": r.pendingOtHours,
      Sites: (r.sitesWorked || []).join(", ") || "—",
      "Daily Adv": fmtMoneyExport(r.dailyAdvance, canViewAmounts),
      "Emp Adv": fmtMoneyExport(r.employeeAdvance, canViewAmounts),
      "Payroll Gross": fmtMoneyExport(r.payrollGross, canViewAmounts),
      "Payroll Ded": fmtMoneyExport(r.payrollDeduction, canViewAmounts),
      "Payroll Net": fmtMoneyExport(r.payrollNet, canViewAmounts),
      "Payroll Paid": fmtMoneyExport(r.payrollPaid, canViewAmounts),
      "Draft Net": fmtMoneyExport(r.draftNet, canViewAmounts),
      "Run Status": (r.runStatuses || []).join(", ") || "—",
    }));
  };

  const openReportPreview = () => {
    const data = buildExportRows();
    if (!data.length) return;
    setReportPreview({
      title: `Workforce Report — ${tab.replace(/_/g, " ")}`,
      subtitle: `Period: ${periodInfo.startDate || "—"} to ${periodInfo.endDate || "—"} • View: ${viewMode.toUpperCase()}`,
      filename: `workforce-report-${tab.toLowerCase()}-${periodInfo.startDate || "current"}`,
      sheetName: "Report",
      summaryKpis: [
        { label: "Total Workforce", value: summary.totalWorkforce },
        { label: "Payable Days", value: summary.payableDays },
        { label: "OT Hours", value: summary.totalOtHours || 0 },
      ],
      columns: Object.keys(data[0]),
      rows: data,
    });
  };

  const handleExcelExport = () => {
    openReportPreview();
  };

  const handlePdfExport = () => {
    openReportPreview();
  };

  return (
    <div className="min-h-screen bg-slate-50 p-4 md:p-6 space-y-5">
      {/* Executive Hero Command Header */}
      <div className="bg-gradient-to-br from-[#0F172A] via-[#1E1B4B] to-[#0F172A] text-white rounded-2xl p-5 sm:p-6 shadow-xl border border-indigo-500/20 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3.5 min-w-0">
          <Link
            href="/people"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white text-xs font-bold shrink-0 transition"
          >
            <ArrowLeft className="w-4 h-4" />
            People
          </Link>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight">
              Workforce Intelligence &amp; Compliance Reports
            </h1>
            <p className="text-xs text-indigo-200/85 mt-0.5">
              Consolidated attendance, OT, advances, payroll &amp; KYC drill-down {companyUnit ? `• ${companyUnit}` : ""}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowSiteReport(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold shadow-xs cursor-pointer transition"
          >
            Site-Wise Report
          </button>
          <button
            onClick={handleExcelExport}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs cursor-pointer transition"
          >
            <FileSpreadsheet className="w-4 h-4" />
            Preview &amp; Export Excel
          </button>
          <button
            onClick={handlePdfExport}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs cursor-pointer transition"
          >
            <Download className="w-4 h-4" />
            Clean A4 PDF
          </button>
          <button
            onClick={handlePdfExport}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white text-xs font-bold cursor-pointer transition"
          >
            <Printer className="w-4 h-4" />
            Print
          </button>
        </div>
      </div>

      {/* Executive Summary KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-white border border-slate-200 border-t-4 border-t-indigo-600 rounded-xl p-4 shadow-2xs flex flex-col justify-between">
          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-500">
            <span>Total Workforce</span>
            <Users className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="text-2xl font-black text-slate-900 mt-1.5 tabular-nums">{summary.totalWorkforce}</div>
          <div className="mt-2 space-y-1">
            <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
              <div className="h-full bg-indigo-600 w-full rounded-full" />
            </div>
            <div className="text-[11px] text-slate-400">{TABS.find((t) => t.key === tab)?.label}</div>
          </div>
        </div>

        <div className="bg-white border border-slate-200 border-t-4 border-t-blue-600 rounded-xl p-4 shadow-2xs flex flex-col justify-between">
          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-500">
            <span>Payable Days</span>
            <Calendar className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-2xl font-black text-blue-700 mt-1.5 tabular-nums">{summary.payableDays}</div>
          <div className="mt-2 space-y-1">
            <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
              <div className="h-full bg-blue-600 rounded-full" style={{ width: summary.payableDays > 0 ? "85%" : "0%" }} />
            </div>
            <div className="text-[11px] text-slate-400">Worked + Paid Off</div>
          </div>
        </div>

        <div className="bg-white border border-slate-200 border-t-4 border-t-amber-500 rounded-xl p-4 shadow-2xs flex flex-col justify-between">
          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-500">
            <span>Total &amp; Pending OT</span>
            <Clock className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-2xl font-black text-slate-900 mt-1.5 tabular-nums">
            {summary.totalOtHours}h{" "}
            <span className="text-xs font-bold text-amber-600">({summary.pendingOtHours}h pend)</span>
          </div>
          <div className="mt-2 space-y-1">
            <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
              <div
                className="h-full bg-amber-500 rounded-full"
                style={{
                  width: summary.totalOtHours > 0 ? `${Math.min(100, Math.round((summary.pendingOtHours / summary.totalOtHours) * 100))}%` : "0%",
                }}
              />
            </div>
            <div className="text-[11px] text-slate-400">Overtime hours</div>
          </div>
        </div>

        <div className="bg-white border border-slate-200 border-t-4 border-t-rose-500 rounded-xl p-4 shadow-2xs flex flex-col justify-between">
          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-500">
            <span>Advances Issued / Adj.</span>
            <Wallet className="w-4 h-4 text-rose-500" />
          </div>
          <div className="text-lg font-black text-slate-900 mt-1.5 tabular-nums">
            {fmtMoney(summary.advancesIssued, canViewAmounts)}{" "}
            <span className="text-xs font-semibold text-slate-500">/ {fmtMoney(summary.advancesAdjusted, canViewAmounts)}</span>
          </div>
          <div className="mt-2 space-y-1">
            <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
              <div
                className="h-full bg-rose-500 rounded-full"
                style={{
                  width:
                    summary.advancesIssued && summary.advancesIssued > 0
                      ? `${Math.min(100, Math.round(((summary.advancesAdjusted || 0) / summary.advancesIssued) * 100))}%`
                      : "0%",
                }}
              />
            </div>
            <div className="text-[11px] text-slate-400">Daily + Employee Advances</div>
          </div>
        </div>

        <div className="bg-white border border-slate-200 border-t-4 border-t-emerald-600 rounded-xl p-4 shadow-2xs flex flex-col justify-between">
          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-500">
            <span>Payroll Net / Paid</span>
            <Banknote className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-lg font-black text-emerald-700 mt-1.5 tabular-nums">
            {fmtMoney(summary.payrollNet, canViewAmounts)}{" "}
            <span className="text-xs font-semibold text-slate-500">/ {fmtMoney(summary.payrollPaid, canViewAmounts)}</span>
          </div>
          <div className="mt-2 space-y-1">
            <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
              <div
                className="h-full bg-emerald-600 rounded-full"
                style={{
                  width:
                    summary.payrollNet && summary.payrollNet > 0
                      ? `${Math.min(100, Math.round(((summary.payrollPaid || 0) / summary.payrollNet) * 100))}%`
                      : "0%",
                }}
              />
            </div>
            <div className="text-[11px] text-slate-400">Approved &amp; Settled</div>
          </div>
        </div>
      </div>

      {/* Visual Workforce Breakdown & Attendance Analytics */}
      {rows.length > 0 && tab !== "CONTRACTOR" && (() => {
        const totP = rows.reduce((s, r) => s + (r.attendance?.P || 0), 0);
        const totH = rows.reduce((s, r) => s + (r.attendance?.H || 0), 0);
        const tot1H = rows.reduce((s, r) => s + (r.attendance?.["1H"] || 0), 0);
        const totPL = rows.reduce((s, r) => s + (r.attendance?.PL || 0), 0);
        const totA = rows.reduce((s, r) => s + (r.attendance?.A || 0), 0);
        const totL = rows.reduce((s, r) => s + (r.attendance?.L || 0), 0);
        const totAll = totP + totH + tot1H + totPL + totA + totL;
        const totWorked = rows.reduce((s, r) => s + (r.workedDays || 0), 0);
        const pct = (v: number) => (totAll > 0 ? Math.round((v / totAll) * 100) : 0);
        const advUtilPct =
          summary.advancesIssued && summary.advancesIssued > 0
            ? Math.min(100, Math.round(((summary.advancesAdjusted || 0) / summary.advancesIssued) * 100))
            : 0;
        const paidPct =
          summary.payrollNet && summary.payrollNet > 0
            ? Math.min(100, Math.round(((summary.payrollPaid || 0) / summary.payrollNet) * 100))
            : 0;

        return (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* 1. Horizontal Attendance Distribution Bar */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-extrabold text-slate-800">Attendance Distribution</h3>
                <span className="text-[11px] font-mono text-slate-500">{totAll} logs</span>
              </div>
              <div className="w-full h-3 rounded-full bg-slate-100 overflow-hidden flex">
                <div className="bg-emerald-500 h-full" style={{ width: `${pct(totP)}%` }} title={`Present: ${totP}`} />
                <div className="bg-amber-400 h-full" style={{ width: `${pct(totH)}%` }} title={`Half Day: ${totH}`} />
                <div className="bg-cyan-500 h-full" style={{ width: `${pct(tot1H)}%` }} title={`1H Perm: ${tot1H}`} />
                <div className="bg-indigo-500 h-full" style={{ width: `${pct(totPL)}%` }} title={`Paid Leave: ${totPL}`} />
                <div className="bg-rose-500 h-full" style={{ width: `${pct(totA)}%` }} title={`Absent: ${totA}`} />
                <div className="bg-slate-300 h-full" style={{ width: `${pct(totL)}%` }} title={`Off/Holiday: ${totL}`} />
              </div>
              <div className="flex flex-wrap gap-2.5 text-[10.5px] font-semibold text-slate-600">
                <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-emerald-500" /> P: {totP} ({pct(totP)}%)</span>
                <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-amber-400" /> H: {totH}</span>
                <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-indigo-500" /> PL: {totPL}</span>
                <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-rose-500" /> A: {totA}</span>
                <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-slate-300" /> L: {totL}</span>
              </div>
            </div>

            {/* 2. Payable vs Worked Days Comparison */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-extrabold text-slate-800">Payable vs. Worked Days</h3>
                <span className="text-[11px] font-bold text-indigo-700">{summary.payableDays} payable</span>
              </div>
              <div className="space-y-2 text-[11px]">
                <div>
                  <div className="flex justify-between font-semibold text-slate-600 mb-1">
                    <span>Worked Days</span>
                    <span className="font-mono">{totWorked.toFixed(1)}d</span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full bg-blue-600 rounded-full"
                      style={{ width: summary.payableDays > 0 ? `${Math.min(100, Math.round((totWorked / summary.payableDays) * 100))}%` : "0%" }}
                    />
                  </div>
                </div>
                <div>
                  <div className="flex justify-between font-semibold text-slate-600 mb-1">
                    <span>Paid Leaves &amp; Weekly Offs</span>
                    <span className="font-mono">{Math.max(0, summary.payableDays - totWorked).toFixed(1)}d</span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full bg-indigo-500 rounded-full"
                      style={{ width: summary.payableDays > 0 ? `${Math.min(100, Math.round((Math.max(0, summary.payableDays - totWorked) / summary.payableDays) * 100))}%` : "0%" }}
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* 3. Advance Utilization & Payroll Settlement Meter */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-extrabold text-slate-800">Advance Recovery &amp; Payout Meter</h3>
                <span className="text-[11px] font-bold text-emerald-700">{paidPct}% settled</span>
              </div>
              <div className="space-y-2 text-[11px]">
                <div>
                  <div className="flex justify-between font-semibold text-slate-600 mb-1">
                    <span>Advance Recovery Rate</span>
                    <span className="font-mono">{canViewAmounts ? `${advUtilPct}%` : "Masked"}</span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                    <div className="h-full bg-rose-500 rounded-full" style={{ width: `${advUtilPct}%` }} />
                  </div>
                </div>
                <div>
                  <div className="flex justify-between font-semibold text-slate-600 mb-1">
                    <span>Payroll Disbursed</span>
                    <span className="font-mono">{canViewAmounts ? `${paidPct}%` : "Masked"}</span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                    <div className="h-full bg-emerald-600 rounded-full" style={{ width: `${paidPct}%` }} />
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Tabs + View Mode + Density Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap gap-2">
        {TABS.map((t) => {
          const Icon = t.icon;
          const active = tab === t.key;
          return (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold border transition ${
                active
                  ? "bg-blue-600 text-white border-blue-600 shadow-sm"
                  : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
              }`}
            >
              <Icon className="w-4 h-4" />
              {t.label}
            </button>
          );
        })}
      </div>

        <div className="flex flex-wrap items-center gap-2">
          {viewMode === "worker" && (
            <div className="flex items-center gap-1 p-1 rounded-xl bg-white border border-slate-200 shadow-2xs">
              <button
                type="button"
                onClick={() => setLayoutMode("table")}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                  layoutMode === "table" ? "bg-slate-900 text-white shadow-xs" : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                <LayoutList className="w-3.5 h-3.5" />
                Executive Table
              </button>
              <button
                type="button"
                onClick={() => setLayoutMode("cards")}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                  layoutMode === "cards" ? "bg-slate-900 text-white shadow-xs" : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                Worker Cards Grid
              </button>
            </div>
          )}

          <div className="flex items-center gap-1 p-1 rounded-xl bg-white border border-slate-200 shadow-2xs">
            {(
              [
                { key: "worker", label: "Worker Wise" },
                { key: "month", label: "Month Wise (12M)" },
                { key: "year", label: "Year Wise (Multi-FY)" },
              ] as const
            ).map((vm) => (
              <button
                key={vm.key}
                type="button"
                onClick={() => setViewMode(vm.key)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                  viewMode === vm.key
                    ? "bg-indigo-600 text-white shadow-xs"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                {vm.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm flex flex-wrap items-end gap-3">
        {viewMode === "month" && (
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Financial Year</label>
            <select
              value={fy}
              onChange={(e) => setFy(e.target.value)}
              className="px-3 py-1.5 rounded-lg border border-slate-300 text-sm bg-white font-semibold"
            >
              <option value="2026-27">FY 2026-27 (Apr–Mar)</option>
              <option value="2025-26">FY 2025-26 (Apr–Mar)</option>
              <option value="2024-25">FY 2024-25 (Apr–Mar)</option>
            </select>
          </div>
        )}
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Period Preset</label>
          <select
            value={preset}
            onChange={(e) => setPreset(e.target.value)}
            className="px-3 py-1.5 rounded-lg border border-slate-300 text-sm bg-white"
          >
            {PRESETS.map((p) => (
              <option key={p.key} value={p.key}>
                {p.label}
              </option>
            ))}
          </select>
        </div>

        {preset === "custom" && (
          <>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Start Date</label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">End Date</label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 text-sm"
              />
            </div>
          </>
        )}

        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Status</label>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="px-3 py-1.5 rounded-lg border border-slate-300 text-sm bg-white"
          >
            <option value="ALL">All</option>
            <option value="ACTIVE">Active</option>
            <option value="INACTIVE">On Leave</option>
            <option value="RELIEVED">Relieved</option>
          </select>
        </div>

        <div className="flex-1 min-w-[200px]">
          <label className="block text-xs font-medium text-slate-600 mb-1">Search</label>
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, code, role..."
              className="w-full pl-9 pr-3 py-1.5 rounded-lg border border-slate-300 text-sm"
            />
          </div>
        </div>

        <div className="text-xs text-slate-500 flex items-center gap-1.5 ml-auto">
          <Calendar className="w-4 h-4 text-blue-600" />
          <span>
            {periodInfo.startDate} → {periodInfo.endDate}
          </span>
          {periodInfo.matchedMonths.length > 0 && (
            <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 font-medium">
              Payroll: {periodInfo.matchedMonths.join(", ")}
            </span>
          )}
        </div>
      </div>

      {/* Interactive Alerts & Site Summary Strip */}
      {!loading && !error && rows.length > 0 && (() => {
        const missingKycCount = rows.filter((r) => r.kycStatus !== "COMPLETE").length;
        const pendingOtCount = rows.filter((r) => (r.pendingOtHours || 0) > 0).length;
        const activeAdvCount = rows.filter((r) => ((r.dailyAdvance || 0) + (r.employeeAdvance || 0)) > 0).length;
        const siteMap = new Map<string, number>();
        rows.forEach((r) => {
          (r.sitesWorked || []).forEach((s: string) => {
            if (s) siteMap.set(s, (siteMap.get(s) || 0) + 1);
          });
        });
        const topSites = Array.from(siteMap.entries()).sort((a, b) => b[1] - a[1]).slice(0, 4);

        return (
          <div className="flex flex-wrap items-center justify-between gap-2.5 bg-white border border-slate-200 rounded-xl px-4 py-2.5 shadow-2xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mr-1">Quick Alerts:</span>
              <button
                type="button"
                onClick={() => setAlertFilter("ALL")}
                className={`px-2.5 py-1 rounded-full text-xs font-bold border transition cursor-pointer ${
                  alertFilter === "ALL"
                    ? "bg-slate-900 text-white border-slate-900"
                    : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                }`}
              >
                All ({rows.length})
              </button>
              <button
                type="button"
                onClick={() => setAlertFilter(alertFilter === "MISSING_KYC" ? "ALL" : "MISSING_KYC")}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold border transition cursor-pointer ${
                  alertFilter === "MISSING_KYC"
                    ? "bg-amber-600 text-white border-amber-600"
                    : missingKycCount > 0
                    ? "bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100"
                    : "bg-emerald-50 text-emerald-700 border-emerald-200"
                }`}
              >
                <AlertTriangle className="w-3 h-3" />
                Missing KYC: {missingKycCount}
              </button>
              <button
                type="button"
                onClick={() => setAlertFilter(alertFilter === "PENDING_OT" ? "ALL" : "PENDING_OT")}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold border transition cursor-pointer ${
                  alertFilter === "PENDING_OT"
                    ? "bg-orange-600 text-white border-orange-600"
                    : pendingOtCount > 0
                    ? "bg-orange-50 text-orange-800 border-orange-200 hover:bg-orange-100"
                    : "bg-slate-50 text-slate-500 border-slate-200"
                }`}
              >
                <Clock className="w-3 h-3" />
                Pending OT: {pendingOtCount}
              </button>
              <button
                type="button"
                onClick={() => setAlertFilter(alertFilter === "ACTIVE_ADVANCES" ? "ALL" : "ACTIVE_ADVANCES")}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold border transition cursor-pointer ${
                  alertFilter === "ACTIVE_ADVANCES"
                    ? "bg-rose-600 text-white border-rose-600"
                    : activeAdvCount > 0
                    ? "bg-rose-50 text-rose-800 border-rose-200 hover:bg-rose-100"
                    : "bg-slate-50 text-slate-500 border-slate-200"
                }`}
              >
                <Wallet className="w-3 h-3" />
                Active Advances: {activeAdvCount}
              </button>
            </div>
            {topSites.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-bold text-slate-400">Active Sites:</span>
                {topSites.map(([siteName, count]) => (
                  <span
                    key={siteName}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-100 text-[11px] font-semibold"
                  >
                    <MapPin className="w-3 h-3" />
                    {siteName} ({count})
                  </span>
                ))}
              </div>
            )}
          </div>
        );
      })()}

      {/* Table / Cards */}
      <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading workforce report...</div>
        ) : error ? (
          <div className="p-8 text-center text-sm text-red-600">{error}</div>
        ) : rows.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">No records found for this filter.</div>
        ) : (() => {
          const displayedRows = rows.filter((r) => {
            if (alertFilter === "MISSING_KYC") return r.kycStatus !== "COMPLETE";
            if (alertFilter === "PENDING_OT") return (r.pendingOtHours || 0) > 0;
            if (alertFilter === "ACTIVE_ADVANCES") return ((r.dailyAdvance || 0) + (r.employeeAdvance || 0)) > 0;
            return true;
          });
          if (displayedRows.length === 0) {
            return <div className="p-8 text-center text-sm text-slate-500">No workers match this quick alert filter.</div>;
          }
          if (viewMode === "month") return (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1100px] text-xs text-left">
              <thead className="bg-slate-100 text-slate-700 font-semibold border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2.5 sticky left-0 bg-slate-100 z-10">Code</th>
                  <th className="px-3 py-2.5 sticky left-16 bg-slate-100 z-10">Name</th>
                  {fyMonths.map((ym, idx) => (
                    <th key={ym} className="px-2.5 py-2.5 text-center whitespace-nowrap">
                      {MONTH_LABELS[idx] || ym}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {displayedRows.map((r) => (
                  <tr
                    key={r.id}
                    onClick={() =>
                      tab !== "CONTRACTOR" &&
                      setDossierEmployee({
                        id: r.id,
                        name: r.name,
                        employeeCode: r.code,
                        category: tab,
                      })
                    }
                    className="hover:bg-indigo-50/50 hover:shadow-2xs transition cursor-pointer"
                  >
                    <td className="px-3 py-2 font-mono text-slate-600 sticky left-0 bg-white">{r.code}</td>
                    <td className="px-3 py-2 font-semibold text-slate-900 sticky left-16 bg-white whitespace-nowrap">{r.name}</td>
                    {fyMonths.map((ym) => {
                      const b = r.months?.[ym];
                      return (
                        <td key={ym} className="px-2.5 py-2 text-center tabular-nums">
                          {b && (b.payableDays > 0 || (b.netPay ?? 0) > 0) ? (
                            <div>
                              <div className="font-bold text-indigo-700">{b.payableDays}d</div>
                              {b.otHours > 0 && <div className="text-[10px] text-amber-600">{b.otHours}h OT</div>}
                              {canViewAmounts && (b.netPay ?? 0) > 0 && (
                                <div className="text-[10px] text-emerald-700 font-medium">{fmtMoney(b.netPay, true)}</div>
                              )}
                            </div>
                          ) : (
                            <span className="text-slate-300">—</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
          if (viewMode === "year") return (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[800px] text-xs text-left">
              <thead className="bg-slate-100 text-slate-700 font-semibold border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2.5">Code</th>
                  <th className="px-3 py-2.5">Name</th>
                  <th className="px-3 py-2.5">Role</th>
                  {availableYears.map((yr) => (
                    <th key={yr} className="px-3 py-2.5 text-center whitespace-nowrap">
                      {yr}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {displayedRows.map((r) => (
                  <tr
                    key={r.id}
                    onClick={() =>
                      tab !== "CONTRACTOR" &&
                      setDossierEmployee({
                        id: r.id,
                        name: r.name,
                        employeeCode: r.code,
                        category: tab,
                      })
                    }
                    className="hover:bg-blue-50/50 cursor-pointer"
                  >
                    <td className="px-3 py-2 font-mono text-slate-600">{r.code}</td>
                    <td className="px-3 py-2 font-semibold text-slate-900">{r.name}</td>
                    <td className="px-3 py-2 text-slate-500">{r.roleOrSpecialty}</td>
                    {availableYears.map((yr) => {
                      const b = r.yearly?.[yr];
                      return (
                        <td key={yr} className="px-3 py-2 text-center tabular-nums">
                          {b && (b.payableDays > 0 || (b.netPay ?? 0) > 0) ? (
                            <div className="space-y-0.5">
                              <div className="font-bold text-indigo-700">{b.payableDays} days</div>
                              <div className="text-[10.5px] text-slate-500">{b.otHours}h OT</div>
                              <div className="text-[10.5px] text-emerald-700 font-semibold">
                                Net: {fmtMoney(b.netPay, canViewAmounts)}
                              </div>
                            </div>
                          ) : (
                            <span className="text-slate-300">—</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
          if (tab === "CONTRACTOR") return (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-100 text-slate-700 font-semibold border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2.5">Code</th>
                  <th className="px-3 py-2.5">Contractor</th>
                  <th className="px-3 py-2.5">Specialty</th>
                  <th className="px-3 py-2.5">KYC</th>
                  <th className="px-3 py-2.5 text-right">Days</th>
                  <th className="px-3 py-2.5 text-right">Headcount</th>
                  <th className="px-3 py-2.5 text-right">OT (h)</th>
                  <th className="px-3 py-2.5">Sites Worked</th>
                  <th className="px-3 py-2.5 text-right">Milestone Total</th>
                  <th className="px-3 py-2.5 text-right">Paid</th>
                  <th className="px-3 py-2.5 text-right">Pending</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {displayedRows.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50">
                    <td className="px-3 py-2 font-mono text-slate-600">{r.code}</td>
                    <td className="px-3 py-2 font-semibold text-slate-900">{r.name}</td>
                    <td className="px-3 py-2 text-slate-600">{r.roleOrSpecialty}</td>
                    <td className="px-3 py-2">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium ${
                          r.kycStatus === "COMPLETE"
                            ? "bg-emerald-50 text-emerald-700"
                            : r.kycStatus === "PARTIAL"
                            ? "bg-amber-50 text-amber-700"
                            : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        <ShieldCheck className="w-3 h-3" />
                        {r.kycStatus}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right font-medium">{r.daysLogged}</td>
                    <td className="px-3 py-2 text-right">{r.totalHeadcount}</td>
                    <td className="px-3 py-2 text-right">{r.totalOtHours}</td>
                    <td className="px-3 py-2 text-slate-600 max-w-[200px] truncate">
                      {(r.sitesWorked || []).join(", ") || "—"}
                    </td>
                    <td className="px-3 py-2 text-right">{fmtMoney(r.milestoneTotal, canViewAmounts)}</td>
                    <td className="px-3 py-2 text-right text-emerald-700 font-medium">
                      {fmtMoney(r.milestonePaid, canViewAmounts)}
                    </td>
                    <td className="px-3 py-2 text-right text-amber-700">
                      {fmtMoney(r.milestonePending, canViewAmounts)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
          if (layoutMode === "cards") return (
            <div className="p-4 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 bg-slate-50/60">
              {displayedRows.map((r) => {
                const tot =
                  (r.attendance.P || 0) +
                  (r.attendance.H || 0) +
                  (r.attendance["1H"] || 0) +
                  (r.attendance.PL || 0) +
                  (r.attendance.A || 0) +
                  (r.attendance.L || 0);
                const pct = (v: number) => `${tot > 0 ? Math.round((v / tot) * 100) : 0}%`;
                return (
                  <div
                    key={r.id}
                    onClick={() =>
                      setDossierEmployee({
                        id: r.id,
                        name: r.name,
                        employeeCode: r.code,
                        category: tab,
                      })
                    }
                    className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs hover:shadow-md hover:border-indigo-300 transition cursor-pointer flex flex-col justify-between gap-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-9 h-9 rounded-full bg-indigo-100 text-indigo-700 font-extrabold text-xs flex items-center justify-center shrink-0">
                          {String(r.name || "U").slice(0, 2).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <div className="font-bold text-sm text-slate-900 truncate">{r.name}</div>
                          <div className="flex items-center gap-1.5 mt-0.5">
                            <span className="font-mono text-[11px] text-slate-500">{r.code}</span>
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-semibold truncate">
                              {r.roleOrSpecialty}
                            </span>
                          </div>
                        </div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                          r.kycStatus === "COMPLETE"
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            : r.kycStatus === "PARTIAL"
                            ? "bg-amber-50 text-amber-700 border border-amber-200"
                            : "bg-slate-100 text-slate-600 border border-slate-200"
                        }`}
                      >
                        KYC: {r.kycStatus}
                      </span>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <div className="flex flex-wrap gap-1">
                          <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 border border-emerald-200 font-bold text-[10px]">P:{r.attendance.P || 0}</span>
                          <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-200 font-bold text-[10px]">H:{r.attendance.H || 0}</span>
                          <span className="px-1.5 py-0.5 rounded bg-cyan-100 text-cyan-800 border border-cyan-200 font-bold text-[10px]">1H:{r.attendance["1H"] || 0}</span>
                          <span className="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-800 border border-indigo-200 font-bold text-[10px]">PL:{r.attendance.PL || 0}</span>
                          <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 border border-rose-200 font-bold text-[10px]">A:{r.attendance.A || 0}</span>
                          <span className="px-1.5 py-0.5 rounded bg-purple-100 text-purple-800 border border-purple-200 font-bold text-[10px]">L:{r.attendance.L || 0}</span>
                        </div>
                        <span className="shrink-0 px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 border border-blue-200 font-extrabold text-[11px] tabular-nums">
                          {r.payableDays}d Payable
                        </span>
                      </div>
                      {tot > 0 && (
                        <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden flex">
                          <div className="bg-emerald-500 h-full" style={{ width: pct(r.attendance.P || 0) }} title={`Present: ${r.attendance.P || 0}`} />
                          <div className="bg-amber-400 h-full" style={{ width: pct(r.attendance.H || 0) }} title={`Half Day: ${r.attendance.H || 0}`} />
                          <div className="bg-cyan-500 h-full" style={{ width: pct(r.attendance["1H"] || 0) }} title={`1H: ${r.attendance["1H"] || 0}`} />
                          <div className="bg-indigo-500 h-full" style={{ width: pct(r.attendance.PL || 0) }} title={`Paid Leave: ${r.attendance.PL || 0}`} />
                          <div className="bg-purple-400 h-full" style={{ width: pct(r.attendance.L || 0) }} title={`Off/Leave: ${r.attendance.L || 0}`} />
                          <div className="bg-rose-500 h-full" style={{ width: pct(r.attendance.A || 0) }} title={`Absent: ${r.attendance.A || 0}`} />
                        </div>
                      )}
                      {(Number(r.totalPermHours || 0) > 0 || Number(r.totalOtHours || 0) > 0) && (
                        <div className="flex flex-wrap gap-1.5 pt-0.5">
                          {Number(r.totalPermHours || 0) > 0 && (
                            <span className="px-2 py-0.5 rounded-full bg-orange-100 text-orange-800 border border-orange-200 font-bold text-[10px]">
                              {fmtPermLabel(r.totalPermHours)}
                            </span>
                          )}
                          {Number(r.totalOtHours || 0) > 0 && (
                            <span className="px-2 py-0.5 rounded-full bg-violet-100 text-violet-800 border border-violet-200 font-bold text-[10px]">
                              OT: {r.totalOtHours}h{r.pendingOtHours > 0 ? ` (${r.pendingOtHours}h pend)` : ""}
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 text-[11px]">
                      <div>
                        <span className="text-slate-400 block">OT Hours</span>
                        <span className="font-bold text-slate-800">{r.totalOtHours}h</span>
                        {r.pendingOtHours > 0 && <span className="text-amber-600 ml-1">({r.pendingOtHours}h)</span>}
                      </div>
                      <div>
                        <span className="text-slate-400 block">Advances</span>
                        <span className="font-bold text-rose-700">
                          {fmtMoney((r.dailyAdvance || 0) + (r.employeeAdvance || 0), canViewAmounts)}
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="text-slate-400 block">Net / Paid</span>
                        <span className="font-bold text-emerald-700">{fmtMoney(r.payrollNet, canViewAmounts)}</span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1">
                      <div className="flex flex-wrap gap-1 min-w-0">
                        {(r.sitesWorked || []).length > 0 ? (
                          (r.sitesWorked || []).slice(0, 2).map((s: string) => (
                            <span key={s} className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-medium truncate max-w-[120px]">
                              <MapPin className="w-2.5 h-2.5 shrink-0" />
                              {s}
                            </span>
                          ))
                        ) : (
                          <span className="text-[10px] text-slate-400">No site logged</span>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-1 shrink-0">
                        {(r.runStatuses || []).length > 0 ? (
                          (r.runStatuses || []).map((st: string) => (
                            <span
                              key={st}
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                st === "PAID"
                                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                  : st === "APPROVED"
                                  ? "bg-blue-50 text-blue-700 border-blue-200"
                                  : "bg-amber-50 text-amber-700 border-amber-200"
                              }`}
                            >
                              {st}
                            </span>
                          ))
                        ) : (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold border bg-slate-50 text-slate-500 border-slate-200">
                            NO RUN
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          );
          return (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-100 text-slate-700 font-semibold border-b border-slate-200 sticky top-0 z-10">
                <tr>
                  <th className="px-3 py-2.5">Code</th>
                  <th className="px-3 py-2.5">Name</th>
                  <th className="px-3 py-2.5">KYC</th>
                  <th className="px-3 py-2.5 text-center">P / H / 1H / PL / A / L</th>
                  <th className="px-3 py-2.5 text-right">Worked</th>
                  <th className="px-3 py-2.5 text-right">Payable</th>
                  <th className="px-3 py-2.5 text-right">OT (Pend)</th>
                  <th className="px-3 py-2.5">Sites</th>
                  <th className="px-3 py-2.5 text-right">Daily Adv</th>
                  <th className="px-3 py-2.5 text-right">Emp Adv</th>
                  <th className="px-3 py-2.5 text-right">Gross</th>
                  <th className="px-3 py-2.5 text-right">Ded</th>
                  <th className="px-3 py-2.5 text-right">Net / Paid</th>
                  <th className="px-3 py-2.5">Run Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {displayedRows.map((r) => (
                  <tr
                    key={r.id}
                    onClick={() =>
                      setDossierEmployee({
                        id: r.id,
                        name: r.name,
                        employeeCode: r.code,
                        category: tab,
                      })
                    }
                    className="hover:bg-blue-50/50 cursor-pointer"
                    title="Click to view multi-year dossier"
                  >
                    <td className="px-3 py-2 font-mono text-slate-600">{r.code}</td>
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-2.5">
                        <div className="w-7 h-7 rounded-full bg-indigo-100 text-indigo-700 font-bold text-[10px] flex items-center justify-center shrink-0">
                          {String(r.name || "U").slice(0, 2).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900 truncate">{r.name}</div>
                          <span className="inline-block px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-medium">
                            {r.roleOrSpecialty}
                          </span>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-2">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium ${
                          r.kycStatus === "COMPLETE"
                            ? "bg-emerald-50 text-emerald-700"
                            : r.kycStatus === "PARTIAL"
                            ? "bg-amber-50 text-amber-700"
                            : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {r.kycStatus}
                      </span>
                    </td>
                    <td className="px-3 py-2 min-w-[230px]">
                      <div className="flex flex-wrap items-center justify-center gap-1">
                        <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 border border-emerald-200 font-bold text-[10px]" title="Present">P:{r.attendance.P || 0}</span>
                        <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-200 font-bold text-[10px]" title="Half Day">H:{r.attendance.H || 0}</span>
                        <span className="px-1.5 py-0.5 rounded bg-cyan-100 text-cyan-800 border border-cyan-200 font-bold text-[10px]" title="1-Hour / Short Day">1H:{r.attendance["1H"] || 0}</span>
                        <span className="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-800 border border-indigo-200 font-bold text-[10px]" title="Paid Leave">PL:{r.attendance.PL || 0}</span>
                        <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 border border-rose-200 font-bold text-[10px]" title="Absent">A:{r.attendance.A || 0}</span>
                        <span className="px-1.5 py-0.5 rounded bg-purple-100 text-purple-800 border border-purple-200 font-bold text-[10px]" title="Sunday / Weekly Off">L:{r.attendance.L || 0}</span>
                        {Number(r.totalPermHours || 0) > 0 && (
                          <span className="px-1.5 py-0.5 rounded-full bg-orange-100 text-orange-800 border border-orange-200 font-bold text-[10px]" title="Permissions">
                            {fmtPermLabel(r.totalPermHours)}
                          </span>
                        )}
                      </div>
                      {(() => {
                        const tot =
                          (r.attendance.P || 0) +
                          (r.attendance.H || 0) +
                          (r.attendance["1H"] || 0) +
                          (r.attendance.PL || 0) +
                          (r.attendance.A || 0) +
                          (r.attendance.L || 0);
                        if (tot <= 0) return null;
                        const pct = (v: number) => `${Math.round((v / tot) * 100)}%`;
                        return (
                          <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden flex mt-1.5">
                            <div className="bg-emerald-500 h-full" style={{ width: pct(r.attendance.P || 0) }} title={`Present: ${r.attendance.P || 0}`} />
                            <div className="bg-amber-400 h-full" style={{ width: pct(r.attendance.H || 0) }} title={`Half Day: ${r.attendance.H || 0}`} />
                            <div className="bg-cyan-500 h-full" style={{ width: pct(r.attendance["1H"] || 0) }} title={`1H: ${r.attendance["1H"] || 0}`} />
                            <div className="bg-indigo-500 h-full" style={{ width: pct(r.attendance.PL || 0) }} title={`Paid Leave: ${r.attendance.PL || 0}`} />
                            <div className="bg-purple-400 h-full" style={{ width: pct(r.attendance.L || 0) }} title={`Off / Leave: ${r.attendance.L || 0}`} />
                            <div className="bg-rose-500 h-full" style={{ width: pct(r.attendance.A || 0) }} title={`Absent: ${r.attendance.A || 0}`} />
                          </div>
                        );
                      })()}
                    </td>
                    <td className="px-3 py-2 text-right font-medium tabular-nums">{r.workedDays}</td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      <span className="inline-block px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 border border-blue-200 font-extrabold">
                        {r.payableDays}d
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-violet-100 text-violet-800 border border-violet-200 font-bold text-[11px]">
                        {r.totalOtHours}h
                        {r.pendingOtHours > 0 && (
                          <span className="text-amber-700 font-extrabold">({r.pendingOtHours}h pend)</span>
                        )}
                      </span>
                    </td>
                    <td className="px-3 py-2 max-w-[180px]">
                      {(r.sitesWorked || []).length > 0 ? (
                        <div className="flex flex-wrap gap-1">
                          {(r.sitesWorked || []).slice(0, 2).map((s: string) => (
                            <span
                              key={s}
                              className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-100 text-[10.5px] font-medium truncate max-w-[140px]"
                            >
                              <MapPin className="w-2.5 h-2.5 shrink-0" />
                              {s}
                            </span>
                          ))}
                          {(r.sitesWorked || []).length > 2 && (
                            <span className="text-[10px] text-slate-400 font-semibold">+{(r.sitesWorked || []).length - 2}</span>
                          )}
                        </div>
                      ) : (
                        <span className="px-1.5 py-0.5 rounded bg-slate-50 text-slate-400 text-[10.5px]">No site</span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {canViewAmounts && (r.dailyAdvance || 0) > 0 ? (
                        <span className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 font-semibold">
                          {fmtMoney(r.dailyAdvance, true)}
                        </span>
                      ) : (
                        fmtMoney(r.dailyAdvance, canViewAmounts)
                      )}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {canViewAmounts && (r.employeeAdvance || 0) > 0 ? (
                        <span className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 font-semibold">
                          {fmtMoney(r.employeeAdvance, true)}
                        </span>
                      ) : (
                        fmtMoney(r.employeeAdvance, canViewAmounts)
                      )}
                    </td>
                    <td className="px-3 py-2 text-right">{fmtMoney(r.payrollGross, canViewAmounts)}</td>
                    <td className="px-3 py-2 text-right">{fmtMoney(r.payrollDeduction, canViewAmounts)}</td>
                    <td className="px-3 py-2 text-right font-medium">
                      {fmtMoney(r.payrollNet, canViewAmounts)} /{" "}
                      <span className="text-emerald-700">{fmtMoney(r.payrollPaid, canViewAmounts)}</span>
                      {canViewAmounts && r.draftNet > 0 && (
                        <div className="text-[10px] text-amber-600">Draft: {fmtMoney(r.draftNet, true)}</div>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      {(r.runStatuses || []).length > 0 ? (
                        <div className="flex flex-wrap gap-1">
                          {(r.runStatuses || []).map((st: string) => (
                            <span
                              key={st}
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                st === "PAID"
                                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                  : st === "APPROVED"
                                  ? "bg-blue-50 text-blue-700 border-blue-200"
                                  : "bg-amber-50 text-amber-700 border-amber-200"
                              }`}
                            >
                              {st}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold border bg-slate-50 text-slate-500 border-slate-200">
                          NO RUN
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          );
        })()}
      </div>

      {dossierEmployee && (
        <EmployeeMultiYearDossierModal
          isOpen={true}
          onClose={() => setDossierEmployee(null)}
          employee={dossierEmployee}
        />
      )}
      <ReportPreviewModal config={reportPreview} onClose={() => setReportPreview(null)} />
      <SiteSpendReportModal isOpen={showSiteReport} onClose={() => setShowSiteReport(false)} />
    </div>
  );
}
