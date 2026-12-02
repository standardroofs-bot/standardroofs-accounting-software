"use client";

import React, { useState, useEffect } from "react";
import { X, MapPin, Calendar, FileSpreadsheet, Printer, Users2, Wrench, HardHat, IndianRupee } from "lucide-react";
import { exportToExcel } from "@/lib/exportUtils";
import { formatINR } from "@/lib/decimal";

interface SiteSpendReportModalProps {
  isOpen: boolean;
  onClose: () => void;
}

type PeriodPreset = "daily" | "cycle_1_15" | "cycle_16_end" | "monthly" | "custom";

function computePresetRange(preset: PeriodPreset, refDate: string): { start: string; end: string } {
  const ym = refDate.slice(0, 7);
  const [y, m] = ym.split("-").map(Number);
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const lastStr = String(lastDay).padStart(2, "0");

  if (preset === "daily") return { start: refDate, end: refDate };
  if (preset === "cycle_1_15") return { start: `${ym}-01`, end: `${ym}-15` };
  if (preset === "cycle_16_end") return { start: `${ym}-16`, end: `${ym}-${lastStr}` };
  return { start: `${ym}-01`, end: `${ym}-${lastStr}` };
}

export function SiteSpendReportModal({ isOpen, onClose }: SiteSpendReportModalProps) {
  const today = new Date().toLocaleDateString("en-CA");
  const [site, setSite] = useState("ALL");
  const [preset, setPreset] = useState<PeriodPreset>("monthly");
  const [startDate, setStartDate] = useState(`${today.slice(0, 7)}-01`);
  const [endDate, setEndDate] = useState(today);
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<any>(null);

  const handlePresetChange = (next: PeriodPreset) => {
    setPreset(next);
    if (next !== "custom") {
      const r = computePresetRange(next, today);
      setStartDate(r.start);
      setEndDate(r.end);
    }
  };

  const fetchReport = async () => {
    try {
      setLoading(true);
      const res = await fetch(
        `/api/attendance/site-report?site=${encodeURIComponent(site)}&startDate=${startDate}&endDate=${endDate}`,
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
  }, [isOpen, site, startDate, endDate]);

  if (!isOpen) return null;

  const summary = data?.summary || {};
  const roles = data?.roleBreakdown || { welders: {}, helpers: {}, others: {} };
  const logs: any[] = data?.logs || [];
  const availableSites: string[] = data?.availableSites || [];

  const handleExportExcel = () => {
    const rows = logs.map((l) => ({
      Date: l.date,
      Code: l.employeeCode,
      Worker: l.employeeName,
      Role: l.role,
      Category: l.category === "TAMIL_LABOUR" ? "Tamil Labour" : "Hindi Crew",
      "Morning Site": l.morningSite,
      "Evening Site": l.eveningSite,
      Sessions: l.sessionsWorked,
      "Man-Days": l.manDays,
      "Daily Wage (₹)": l.dailyWage,
      "Spend (₹)": l.spend,
    }));
    exportToExcel(rows, `Site_Labour_Spend_${site}_${startDate}_to_${endDate}`, "SiteSpend");
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 max-w-6xl w-full max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-slate-50 dark:bg-slate-900">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
              <MapPin size={18} />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-slate-900 dark:text-slate-100">
                Site-Wise Labour &amp; Spend Report
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Morning (0.5d) + Evening (0.5d) split tracking across Tamil &amp; Hindi crews
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExportExcel}
              disabled={logs.length === 0}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
            >
              <FileSpreadsheet size={14} /> Export Excel
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer"
            >
              <Printer size={14} /> Print PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Filters Bar */}
        <div className="px-5 py-3 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-3 bg-white dark:bg-slate-900">
          <div className="flex items-center gap-2">
            <label className="text-xs font-bold text-slate-500">Site:</label>
            <select
              value={site}
              onChange={(e) => setSite(e.target.value)}
              className="bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-1.5 text-xs font-bold"
            >
              <option value="ALL">All Sites</option>
              {availableSites.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
            {(
              [
                { key: "daily", label: "Daily" },
                { key: "cycle_1_15", label: "1–15 Cycle" },
                { key: "cycle_16_end", label: "16–End Cycle" },
                { key: "monthly", label: "Monthly" },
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
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {loading ? (
            <div className="py-12 text-center text-xs text-slate-400">Calculating site spend &amp; headcount...</div>
          ) : (
            <>
              {/* Timeline Summary Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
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
                  <div className="text-[10px] font-bold uppercase text-slate-400">Active Site Days</div>
                  <div className="text-sm font-black text-blue-600 mt-1">
                    {summary.activeSiteDays || 0} days
                  </div>
                </div>
                <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
                  <div className="text-[10px] font-bold uppercase text-slate-400">Total Man-Days</div>
                  <div className="text-sm font-black text-indigo-600 mt-1">
                    {summary.totalManDays || 0} ({summary.uniqueWorkersCount || 0} workers)
                  </div>
                </div>
                <div className="p-3 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30">
                  <div className="text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-400">Total Labour Spend</div>
                  <div className="text-base font-black text-emerald-700 dark:text-emerald-300 mt-1">
                    {formatINR(summary.totalSpend || 0)}
                  </div>
                </div>
              </div>

              {/* Role-Wise Headcount & Spend Breakdown */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {[
                  { key: "welders", title: "Welders & Fabricators", icon: Wrench, color: "blue", bucket: roles.welders },
                  { key: "helpers", title: "Helpers", icon: HardHat, color: "amber", bucket: roles.helpers },
                  { key: "others", title: "Other Roles (Drivers, Supervisors)", icon: Users2, color: "purple", bucket: roles.others },
                ].map((card) => {
                  const Icon = card.icon;
                  const b = card.bucket || { count: 0, totalSpend: 0, manDays: 0, workers: [] };
                  return (
                    <div key={card.key} className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 bg-white dark:bg-slate-900 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-extrabold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                          <Icon size={14} className="text-blue-600" />
                          {card.title}
                        </span>
                        <span className="text-[11px] font-black px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                          {b.count || 0} workers
                        </span>
                      </div>
                      <div className="flex items-baseline justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
                        <span className="text-lg font-black text-slate-900 dark:text-slate-100">
                          {formatINR(b.totalSpend || 0)}
                        </span>
                        <span className="text-[11px] text-slate-500 font-semibold">
                          {b.manDays || 0} man-days
                        </span>
                      </div>
                      <div className="max-h-36 overflow-y-auto space-y-1 text-[11px]">
                        {(b.workers || []).length === 0 ? (
                          <p className="text-slate-400">No workers in this role</p>
                        ) : (
                          b.workers.map((w: any) => (
                            <div key={w.id} className="flex items-center justify-between gap-2">
                              <span className="truncate text-slate-700 dark:text-slate-300">
                                <span className="font-mono text-[10px] text-slate-400 mr-1">{w.employeeCode}</span>
                                {w.name}
                              </span>
                              <span className="font-bold text-slate-900 dark:text-slate-100 shrink-0 tabular-nums">
                                {formatINR(w.spend)} ({w.manDays}d)
                              </span>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Date-by-Date & Worker-by-Worker Log */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                  <span className="text-xs font-extrabold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                    <IndianRupee size={13} className="text-emerald-600" />
                    Date-by-Date &amp; Worker-by-Worker Site Log ({logs.length} entries)
                  </span>
                </div>
                <div className="overflow-x-auto max-h-80 overflow-y-auto">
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
                              <span className="text-[10px] px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300 font-bold">
                                {l.sessionsWorked}
                              </span>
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
    </div>
  );
}
