"use client";

import React, { useState, useEffect, useMemo } from "react";
import {
  X,
  MapPin,
  Calendar,
  FileSpreadsheet,
  Printer,
  Users2,
  Wrench,
  HardHat,
  IndianRupee,
  CheckCircle2,
  Clock,
} from "lucide-react";
import { ViewportPortal } from "@/components/ui/ViewportPortal";
import { exportToExcel } from "@/lib/exportUtils";
import { formatINR } from "@/lib/decimal";
import { ReportPreviewModal, ReportPreviewConfig } from "@/components/common/ReportPreviewModal";

interface SiteSpendReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialSite?: string;
}

type PeriodPreset = "all_time" | "daily" | "cycle_1_15" | "cycle_16_end" | "monthly" | "fy_26_27" | "custom";
type SiteStatusFilter = "ALL" | "UNFINISHED" | "FINISHED";

function computePresetRange(preset: PeriodPreset, refDate: string): { start: string; end: string } {
  const ym = refDate.slice(0, 7);
  const [y, m] = ym.split("-").map(Number);
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const lastStr = String(lastDay).padStart(2, "0");

  if (preset === "daily") return { start: refDate, end: refDate };
  if (preset === "cycle_1_15") return { start: `${ym}-01`, end: `${ym}-15` };
  if (preset === "cycle_16_end") return { start: `${ym}-16`, end: `${ym}-${lastStr}` };
  if (preset === "fy_26_27") return { start: "2026-04-01", end: "2027-03-31" };
  return { start: `${ym}-01`, end: `${ym}-${lastStr}` };
}

export function SiteSpendReportModal({ isOpen, onClose, initialSite }: SiteSpendReportModalProps) {
  const today = new Date().toLocaleDateString("en-CA");
  const [site, setSite] = useState(initialSite || "ALL");
  const [siteStatusFilter, setSiteStatusFilter] = useState<SiteStatusFilter>("ALL");
  const [preset, setPreset] = useState<PeriodPreset>(
    initialSite && initialSite !== "ALL" ? "all_time" : "all_time"
  );
  const [startDate, setStartDate] = useState(`${today.slice(0, 7)}-01`);
  const [endDate, setEndDate] = useState(today);
  const [loading, setLoading] = useState(false);
  const [togglingSite, setTogglingSite] = useState(false);
  const [lockingStart, setLockingStart] = useState(false);
  const [previewCfg, setPreviewCfg] = useState<ReportPreviewConfig | null>(null);
  const [data, setData] = useState<any>(null);

  useEffect(() => {
    if (initialSite) {
      setSite(initialSite);
      if (initialSite !== "ALL") setPreset("all_time");
    }
  }, [initialSite]);

  const handlePresetChange = (next: PeriodPreset) => {
    setPreset(next);
    if (next !== "custom" && next !== "all_time") {
      const r = computePresetRange(next, today);
      setStartDate(r.start);
      setEndDate(r.end);
    }
  };

  const handleSiteSelect = (nextSite: string) => {
    setSite(nextSite);
    if (nextSite !== "ALL") {
      setPreset("all_time");
    }
  };

  const fetchReport = async () => {
    try {
      setLoading(true);
      const isAllTime = preset === "all_time";
      const res = await fetch(
        `/api/attendance/site-report?site=${encodeURIComponent(site)}&allTime=${isAllTime}&startDate=${startDate}&endDate=${endDate}`,
        { cache: "no-store" }
      );
      const json = await res.json();
      if (json?.success) {
        setData(json);
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      fetchReport();
    }
  }, [isOpen, site, preset, startDate, endDate]);

  const siteMeta: Array<{ name: string; status: "UNFINISHED" | "FINISHED" }> = data?.siteMeta || [];
  const unfinishedSites = useMemo(
    () => siteMeta.filter((s) => s.status === "UNFINISHED"),
    [siteMeta]
  );
  const finishedSites = useMemo(
    () => siteMeta.filter((s) => s.status === "FINISHED"),
    [siteMeta]
  );

  if (!isOpen) return null;

  const summary = data?.summary || {};
  const roles = data?.roleBreakdown || { welders: {}, layers: {}, helpers: {}, others: {} };
  const workers: any[] = data?.workers || [];
  const contractorTeams: any[] = data?.contractorTeams || [];
  const contractorSummary = data?.contractorSummary || {};
  const logs: any[] = data?.logs || [];
  const selectedSiteStatus: "UNFINISHED" | "FINISHED" | null = data?.selectedSiteStatus || null;

  const handleToggleSiteStatus = async () => {
    if (site === "ALL") return;
    const nextStatus = selectedSiteStatus === "FINISHED" ? "UNFINISHED" : "FINISHED";
    try {
      setTogglingSite(true);
      const res = await fetch("/api/attendance/sites", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: site, siteStatus: nextStatus }),
      });
      if (res.ok) {
        await fetchReport();
      }
    } finally {
      setTogglingSite(false);
    }
  };

  const handleLockStartDate = async () => {
    if (site === "ALL") return;
    const defaultDate = summary.startDateWorked || today;
    const chosen = window.prompt(`Set & Lock Fixed Start Date for "${site}" (YYYY-MM-DD):`, defaultDate);
    if (!chosen || !/^\d{4}-\d{2}-\d{2}$/.test(chosen.trim())) return;
    try {
      setLockingStart(true);
      const res = await fetch("/api/attendance/sites", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: site, lockedStartDate: chosen.trim() }),
      });
      if (res.ok) await fetchReport();
    } finally {
      setLockingStart(false);
    }
  };

  const openPreviewReport = () => {
    const workerRows = workers.map((w: any) => ({
      Category: "Labour",
      "Code & Name": `${w.employeeCode} — ${w.name}`,
      "Team Lead / Role": w.role,
      "Members / Days": `${w.manDays} md`,
      "Rate / Site Value (₹)": w.dailyWage,
      "Paid / Spend (₹)": w.spend,
      "Balance (₹)": 0,
      "Last Worked": w.lastDateWorked,
      Status: w.isCurrentlyWorking ? "Currently Working" : "Previously Worked",
    }));
    const contractorRows = contractorTeams.map((c: any) => ({
      Category: "Contractor Team",
      "Code & Name": `${c.teamCode} — ${c.teamName}`,
      "Team Lead / Role": `Lead: ${c.teamLead}`,
      "Members / Days": `${c.members} members (${c.daysWorked}d / ${c.manDays} md)`,
      "Rate / Site Value (₹)": c.totalSiteAmount,
      "Paid / Spend (₹)": c.amountGivenSoFar,
      "Balance (₹)": c.balanceAmount,
      "Last Worked": c.lastWorkedDate,
      Status: c.siteWorkStatus || "Active",
    }));
    const rows = [...workerRows, ...contractorRows];
    const columns = Object.keys(
      rows[0] || {
        Category: "",
        "Code & Name": "",
        "Team Lead / Role": "",
        "Members / Days": "",
        "Rate / Site Value (₹)": "",
        "Paid / Spend (₹)": "",
        "Balance (₹)": "",
        "Last Worked": "",
        Status: "",
      }
    );
    setPreviewCfg({
      title: `Site-Wise Labour & Contractor Spend Report — ${site === "ALL" ? "All Sites" : site}`,
      subtitle: `Period: ${preset === "all_time" ? "All Time" : `${startDate} to ${endDate}`} • Started: ${summary.startDateWorked || "—"} • Status: ${selectedSiteStatus === "FINISHED" ? "Completed" : "Currently Active"}`,
      filename: `Site_Labour_Contractor_Spend_${site}_${preset === "all_time" ? "AllTime" : `${startDate}_to_${endDate}`}`,
      sheetName: "SiteSpend",
      summaryKpis: [
        { label: "Start Date", value: summary.startDateWorked || "—" },
        { label: "Labours Deployed", value: summary.uniqueWorkersCount || 0 },
        { label: "Labour Spend", value: formatINR(summary.totalSpend || 0) },
        { label: "Contractor Teams", value: contractorSummary.totalTeams || 0 },
        { label: "Contractor Site Value", value: formatINR(contractorSummary.totalSiteAmount || 0) },
        { label: "Contractor Paid So Far", value: formatINR(contractorSummary.totalGivenSoFar || 0) },
        { label: "Contractor Balance", value: formatINR(contractorSummary.totalBalance || 0) },
      ],
      columns,
      rows,
    });
  };

  return (
    <ViewportPortal printScope onBackdropClick={onClose}>
      <div
        className="w-full max-w-6xl max-h-[90vh] flex flex-col overflow-hidden rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl"
        onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Sticky Header */}
        <div className="shrink-0 px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col gap-3 bg-slate-50 dark:bg-slate-900 print:hidden">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
                <MapPin size={18} />
              </div>
              <div>
                <h2 className="text-base font-extrabold text-slate-900 dark:text-slate-100">
                  Site-Wise Labour &amp; Contractor Spend Report
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Complete project history, role breakdown (Welders, Layers, Helpers &amp; Others) &amp; Contractor Teams
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-full bg-slate-200/70 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-500 hover:text-slate-800 dark:text-slate-300 flex items-center justify-center cursor-pointer shrink-0"
              title="Close"
            >
              <X size={18} />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 bg-slate-200/70 dark:bg-slate-800 p-1 rounded-xl">
              {(
                [
                  { key: "ALL", label: `All Sites (${siteMeta.length})` },
                  { key: "UNFINISHED", label: `Unfinished (${unfinishedSites.length})` },
                  { key: "FINISHED", label: `Finished (${finishedSites.length})` },
                ] as const
              ).map((pill) => (
                <button
                  key={pill.key}
                  type="button"
                  onClick={() => setSiteStatusFilter(pill.key)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                    siteStatusFilter === pill.key
                      ? "bg-white dark:bg-slate-900 text-blue-600 shadow-2xs"
                      : "text-slate-600 dark:text-slate-400"
                  }`}
                >
                  {pill.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={openPreviewReport}
              disabled={workers.length === 0 && contractorTeams.length === 0}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
            >
              <FileSpreadsheet size={14} /> Preview &amp; Export (.xlsx / A4)
            </button>
            <button
              type="button"
              onClick={openPreviewReport}
              disabled={workers.length === 0 && contractorTeams.length === 0}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold disabled:opacity-50 cursor-pointer"
            >
              <Printer size={14} /> Clean A4 PDF
            </button>
          </div>
        </div>

        {/* Filters Bar */}
        <div className="shrink-0 px-5 py-3 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-3 bg-white dark:bg-slate-900 print:hidden">
          <div className="flex items-center gap-2">
            <label className="text-xs font-bold text-slate-500">Site:</label>
            <select
              value={site}
              onChange={(e) => handleSiteSelect(e.target.value)}
              className="bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-1.5 text-xs font-bold max-w-xs"
            >
              <option value="ALL">All Sites</option>
              {(siteStatusFilter === "ALL" || siteStatusFilter === "UNFINISHED") &&
                unfinishedSites.length > 0 && (
                  <optgroup label="── Unfinished / Active Sites ──">
                    {unfinishedSites.map((s) => (
                      <option key={s.name} value={s.name}>
                        {s.name}
                      </option>
                    ))}
                  </optgroup>
                )}
              {(siteStatusFilter === "ALL" || siteStatusFilter === "FINISHED") &&
                finishedSites.length > 0 && (
                  <optgroup label="── Finished Sites ──">
                    {finishedSites.map((s) => (
                      <option key={s.name} value={s.name}>
                        {s.name}
                      </option>
                    ))}
                  </optgroup>
                )}
            </select>

            {site !== "ALL" && (
              <>
                <button
                  type="button"
                  disabled={lockingStart}
                  onClick={handleLockStartDate}
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-bold border bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100 cursor-pointer disabled:opacity-50"
                  title="Fix & lock project start date"
                >
                  <Calendar size={12} /> {summary.startDateWorked ? `Started: ${summary.startDateWorked}` : "Set / Lock Start Date"}
                </button>
                <button
                  type="button"
                  disabled={togglingSite}
                  onClick={handleToggleSiteStatus}
                  className={`flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-bold border transition cursor-pointer disabled:opacity-50 ${
                    selectedSiteStatus === "FINISHED"
                      ? "bg-emerald-50 text-emerald-700 border-emerald-300 hover:bg-emerald-100"
                      : "bg-amber-50 text-amber-800 border-amber-300 hover:bg-amber-100"
                  }`}
                >
                  {selectedSiteStatus === "FINISHED" ? (
                    <>
                      <CheckCircle2 size={13} /> Completed (Reopen Site)
                    </>
                  ) : (
                    <>
                      <Clock size={13} /> Currently Working (Mark Completed)
                    </>
                  )}
                </button>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
            {(
              [
                { key: "all_time", label: "All Time (Full Project)" },
                { key: "daily", label: "Daily" },
                { key: "cycle_1_15", label: "1–15 Cycle" },
                { key: "cycle_16_end", label: "16–End Cycle" },
                { key: "monthly", label: "Monthly" },
                { key: "fy_26_27", label: "FY 2026–27" },
                { key: "custom", label: "Custom Range" },
              ] as const
            ).map((p) => (
              <button
                key={p.key}
                type="button"
                onClick={() => handlePresetChange(p.key)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                  preset === p.key
                    ? "bg-white dark:bg-slate-900 text-blue-600 shadow-2xs"
                    : "text-slate-600 dark:text-slate-400"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          {preset !== "all_time" && (
            <div className="flex items-center gap-1.5 text-xs">
              <Calendar size={13} className="text-slate-400" />
              <input
                type="date"
                value={startDate}
                onChange={(e) => {
                  setPreset("custom");
                  setStartDate(e.target.value);
                }}
                className="bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-xs font-semibold"
              />
              <span className="text-slate-400">to</span>
              <input
                type="date"
                value={endDate}
                onChange={(e) => {
                  setPreset("custom");
                  setEndDate(e.target.value);
                }}
                className="bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-xs font-semibold"
              />
            </div>
          )}
        </div>

        {/* Scrollable Report Body */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-6 space-y-5">
          {loading ? (
            <div className="py-12 text-center text-xs text-slate-400">Calculating site spend &amp; headcount...</div>
          ) : (
            <>
              {/* Project Timeline & Cost KPIs */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
                  <div className="text-[10px] font-bold uppercase text-slate-400">Start Date Worked</div>
                  <div className="text-sm font-black text-slate-900 dark:text-slate-100 mt-1">
                    {summary.startDateWorked || "—"}
                  </div>
                </div>
                <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
                  <div className="text-[10px] font-bold uppercase text-slate-400">Finish / Latest Date</div>
                  <div className="text-sm font-black text-slate-900 dark:text-slate-100 mt-1">
                    {summary.finishDateWorked || "—"}
                  </div>
                </div>
                <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
                  <div className="text-[10px] font-bold uppercase text-slate-400">Duration / Active Days</div>
                  <div className="text-sm font-black text-blue-600 mt-1">
                    {summary.calendarDurationDays || 0}d span / {summary.activeSiteDays || 0}d active
                  </div>
                </div>
                <div className="p-3 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/50 dark:bg-emerald-950/20">
                  <div className="text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-400">Headcount (Now / Past)</div>
                  <div className="text-sm font-black text-emerald-700 dark:text-emerald-300 mt-1">
                    {summary.currentlyWorkingCount || 0} now • {summary.previouslyWorkedCount || 0} past
                  </div>
                </div>
                <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
                  <div className="text-[10px] font-bold uppercase text-slate-400">Total Man-Days</div>
                  <div className="text-sm font-black text-indigo-600 mt-1">
                    {summary.totalManDays || 0} md ({summary.uniqueWorkersCount || 0} total)
                  </div>
                </div>
                <div className="p-3 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30">
                  <div className="text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-400">Total Labour Spend</div>
                  <div className="text-base font-black text-emerald-700 dark:text-emerald-300 mt-1">
                    {formatINR(summary.totalSpend || 0)}
                  </div>
                </div>
              </div>

              {/* Role-Wise Headcount & Spend Breakdown (4 Role Cards) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                {[
                  { key: "welders", title: "Welders (Welder / A.Welder)", icon: Wrench, bucket: roles.welders },
                  { key: "layers", title: "Layers (Sheet / Tile Layer)", icon: HardHat, bucket: roles.layers },
                  { key: "helpers", title: "Helpers", icon: Users2, bucket: roles.helpers },
                  { key: "others", title: "Other Roles (Driver / Sup.)", icon: Users2, bucket: roles.others },
                ].map((card) => {
                  const Icon = card.icon;
                  const b = card.bucket || { count: 0, totalSpend: 0, manDays: 0, workers: [] };
                  return (
                    <div key={card.key} className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 bg-white dark:bg-slate-900 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-extrabold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                          <Icon size={14} className="text-blue-600 shrink-0" />
                          {card.title}
                        </span>
                        <span className="text-[10.5px] font-black px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 shrink-0">
                          {b.count || 0}
                        </span>
                      </div>
                      <div className="flex items-baseline justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
                        <span className="text-base font-black text-slate-900 dark:text-slate-100">
                          {formatINR(b.totalSpend || 0)}
                        </span>
                        <span className="text-[11px] text-slate-500 font-semibold">
                          {b.manDays || 0} md
                        </span>
                      </div>
                      <div className="max-h-40 overflow-y-auto space-y-1.5 text-[11px]">
                        {(b.workers || []).length === 0 ? (
                          <p className="text-slate-400">No workers in this role</p>
                        ) : (
                          b.workers.map((w: any) => (
                            <div key={w.id} className="flex items-center justify-between gap-2 py-0.5">
                              <div className="min-w-0">
                                <div className="truncate text-slate-800 dark:text-slate-200 font-semibold">
                                  <span className="font-mono text-[10px] text-slate-400 mr-1">{w.employeeCode}</span>
                                  {w.name}
                                </div>
                                <span
                                  className={`inline-block text-[9px] font-bold px-1.5 py-0.2 rounded-full ${
                                    w.isCurrentlyWorking
                                      ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300"
                                      : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400"
                                  }`}
                                >
                                  {w.isCurrentlyWorking
                                    ? `Currently Working${w.currentSite ? ` • ${w.currentSite}` : ""}`
                                    : `Previously Worked (${w.lastDateWorked})`}
                                </span>
                              </div>
                              <div className="text-right shrink-0 tabular-nums">
                                <div className="font-bold text-slate-900 dark:text-slate-100">{formatINR(w.spend)}</div>
                                <div className="text-[9.5px] text-slate-400">{w.manDays}d • ₹{w.dailyWage}/d</div>
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Worker-by-Worker Summary Table */}
              {workers.length > 0 && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                  <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                    <span className="text-xs font-extrabold text-slate-800 dark:text-slate-200">
                      Worker-by-Worker Summary ({workers.length} unique workers)
                    </span>
                  </div>
                  <div className="overflow-x-auto max-h-60 overflow-y-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800 text-[10.5px] uppercase font-bold text-slate-500 border-b border-slate-200 dark:border-slate-700">
                        <tr>
                          <th className="py-2 px-3">Code &amp; Name</th>
                          <th className="py-2 px-3">Role</th>
                          <th className="py-2 px-3">Status</th>
                          <th className="py-2 px-3">Last Worked</th>
                          <th className="py-2 px-3 text-right">Man-Days</th>
                          <th className="py-2 px-3 text-right">Daily Wage</th>
                          <th className="py-2 px-3 text-right">Total Spend (₹)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {workers.map((w: any) => (
                          <tr key={w.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                            <td className="py-2 px-3 font-semibold">
                              <span className="text-[10px] font-mono text-slate-400 mr-1.5">{w.employeeCode}</span>
                              {w.name}
                            </td>
                            <td className="py-2 px-3 text-slate-600 dark:text-slate-300">{w.role}</td>
                            <td className="py-2 px-3">
                              <span
                                className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                  w.isCurrentlyWorking
                                    ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300"
                                    : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400"
                                }`}
                              >
                                {w.isCurrentlyWorking ? "Currently Working" : "Previously Worked"}
                              </span>
                            </td>
                            <td className="py-2 px-3 font-mono text-[11px] text-slate-500">{w.lastDateWorked}</td>
                            <td className="py-2 px-3 text-right font-bold tabular-nums">{w.manDays}</td>
                            <td className="py-2 px-3 text-right tabular-nums text-slate-500">{formatINR(w.dailyWage)}</td>
                            <td className="py-2 px-3 text-right font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums">
                              {formatINR(w.spend)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Contractor Teams Deployed at This Site */}
              {contractorTeams.length > 0 && (
                <div className="rounded-xl border border-indigo-200 dark:border-indigo-900/60 overflow-hidden bg-white dark:bg-slate-900">
                  <div className="px-4 py-2.5 bg-indigo-50/70 dark:bg-indigo-950/30 border-b border-indigo-100 dark:border-indigo-900/60 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-indigo-900 dark:text-indigo-200">
                      Contractor Teams Deployed ({contractorTeams.length} team{contractorTeams.length > 1 ? "s" : ""} • {contractorSummary.totalMembers || 0} members)
                    </span>
                    <div className="flex flex-wrap items-center gap-3 text-[11px] font-bold">
                      <span className="text-slate-600 dark:text-slate-300">
                        Site Value: <strong className="text-slate-900 dark:text-white">{formatINR(contractorSummary.totalSiteAmount || 0)}</strong>
                      </span>
                      <span className="text-emerald-700 dark:text-emerald-400">
                        Given So Far: <strong>{formatINR(contractorSummary.totalGivenSoFar || 0)}</strong>
                      </span>
                      <span className="text-rose-700 dark:text-rose-400">
                        Balance: <strong>{formatINR(contractorSummary.totalBalance || 0)}</strong>
                      </span>
                    </div>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 dark:bg-slate-800 text-[10.5px] uppercase font-bold text-slate-500 border-b border-slate-200 dark:border-slate-700">
                        <tr>
                          <th className="py-2 px-3">Team</th>
                          <th className="py-2 px-3">Team Lead</th>
                          <th className="py-2 px-3 text-right">Members</th>
                          <th className="py-2 px-3 text-right">Days Worked</th>
                          <th className="py-2 px-3 text-right">Total Site Amount (₹)</th>
                          <th className="py-2 px-3 text-right">Given So Far (₹)</th>
                          <th className="py-2 px-3 text-right">Balance (₹)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {contractorTeams.map((c: any) => (
                          <tr key={c.teamCode + c.teamName} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                            <td className="py-2 px-3 font-bold text-slate-900 dark:text-slate-100">
                              <span className="text-[10px] font-mono text-indigo-600 mr-1.5">{c.teamCode}</span>
                              {c.teamName}
                            </td>
                            <td className="py-2 px-3 text-slate-600 dark:text-slate-300">{c.teamLead}</td>
                            <td className="py-2 px-3 text-right font-bold tabular-nums">{c.members} ({c.manDays} md)</td>
                            <td className="py-2 px-3 text-right font-mono text-[11px] text-slate-600">
                              {c.daysWorked}d <span className="text-slate-400">({c.lastWorkedDate})</span>
                            </td>
                            <td className="py-2 px-3 text-right font-bold tabular-nums text-slate-800 dark:text-slate-200">
                              {formatINR(c.totalSiteAmount)}
                            </td>
                            <td className="py-2 px-3 text-right font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                              {formatINR(c.amountGivenSoFar)}
                            </td>
                            <td className="py-2 px-3 text-right font-extrabold tabular-nums text-rose-700 dark:text-rose-400">
                              {formatINR(c.balanceAmount)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Date-by-Date & Worker-by-Worker Log */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                  <span className="text-xs font-extrabold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                    <IndianRupee size={13} className="text-emerald-600" />
                    Date-by-Date Attendance &amp; Spend Log ({logs.length} entries)
                  </span>
                </div>
                <div className="overflow-x-auto max-h-72 overflow-y-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800 text-[10.5px] uppercase font-bold text-slate-500 border-b border-slate-200 dark:border-slate-700">
                      <tr>
                        <th className="py-2 px-3">Date</th>
                        <th className="py-2 px-3">Worker</th>
                        <th className="py-2 px-3">Role</th>
                        <th className="py-2 px-3">Morning Site</th>
                        <th className="py-2 px-3">Evening Site</th>
                        <th className="py-2 px-3">Session</th>
                        <th className="py-2 px-3 text-right">Man-Days</th>
                        <th className="py-2 px-3 text-right">Wage/Day</th>
                        <th className="py-2 px-3 text-right">Spend (₹)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {logs.length === 0 ? (
                        <tr>
                          <td colSpan={9} className="py-8 text-center text-slate-400">
                            No site attendance records found for this filter.
                          </td>
                        </tr>
                      ) : (
                        logs.map((l, idx) => (
                          <tr key={`${l.date}_${l.employeeId}_${idx}`} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                            <td className="py-2 px-3 font-mono text-[11px]">{l.date}</td>
                            <td className="py-2 px-3 font-semibold">
                              <span className="text-[10px] font-mono text-slate-400 mr-1.5">{l.employeeCode}</span>
                              {l.employeeName}
                            </td>
                            <td className="py-2 px-3 text-slate-500">{l.role}</td>
                            <td className="py-2 px-3 text-[11px]">{l.morningSite}</td>
                            <td className="py-2 px-3 text-[11px]">{l.eveningSite}</td>
                            <td className="py-2 px-3">
                              {site === "ALL" && l.morningSite !== l.eveningSite ? (
                                <span className="text-[10px] px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:border-indigo-800 font-bold">
                                  Split Day ({l.morningSite} → {l.eveningSite})
                                </span>
                              ) : site !== "ALL" && (l.sessionsWorked === "Morning Only" || l.sessionsWorked === "Evening Only") ? (
                                <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800 font-bold">
                                  {l.sessionsWorked === "Morning Only" ? "0.5d AM" : "0.5d PM"} • {l.sessionsWorked}
                                </span>
                              ) : (
                                <span className="text-[10px] px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300 font-bold">
                                  {l.sessionsWorked}
                                </span>
                              )}
                            </td>
                            <td className="py-2 px-3 text-right font-bold tabular-nums">{l.manDays}</td>
                            <td className="py-2 px-3 text-right tabular-nums text-slate-500">{formatINR(l.dailyWage)}</td>
                            <td className="py-2 px-3 text-right font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums">
                              {formatINR(l.spend)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
      <ReportPreviewModal config={previewCfg} onClose={() => setPreviewCfg(null)} />
    </ViewportPortal>
  );
}
