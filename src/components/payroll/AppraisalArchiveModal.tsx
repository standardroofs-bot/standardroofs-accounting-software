"use client";

import React, { useState, useEffect, useMemo } from "react";
import { X, Search, Calendar, FileSpreadsheet, Award, Clock, IndianRupee } from "lucide-react";
import { exportToExcel } from "@/lib/exportUtils";
import { formatINR } from "@/lib/decimal";

interface AppraisalArchiveModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialEmployee?: { id: string; name: string; employeeCode: string } | null;
}

type RangePreset = "all" | "6m" | "1y" | "custom";

export function AppraisalArchiveModal({
  isOpen,
  onClose,
  initialEmployee,
}: AppraisalArchiveModalProps) {
  const today = new Date().toLocaleDateString("en-CA");
  const [directory, setDirectory] = useState<Array<{ id: string; name: string; employeeCode: string; category: string }>>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedEmp, setSelectedEmp] = useState<{ id: string; name: string; employeeCode: string } | null>(
    initialEmployee || null
  );
  const [preset, setPreset] = useState<RangePreset>("all");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [activeSubTab, setActiveSubTab] = useState<"salary" | "attendance">("salary");
  const [categoryFilter, setCategoryFilter] = useState<"ALL" | "OFFICE_STAFF" | "TAMIL_LABOUR" | "HINDI_LABOUR">("ALL");
  const [loading, setLoading] = useState(false);
  const [historyData, setHistoryData] = useState<any>(null);

  useEffect(() => {
    if (initialEmployee) {
      setSelectedEmp(initialEmployee);
    }
  }, [initialEmployee]);

  useEffect(() => {
    if (!isOpen || typeof document === "undefined") return;
    const prevBody = document.body.style.overflow;
    const prevHtml = document.documentElement.style.overflow;
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevBody;
      document.documentElement.style.overflow = prevHtml;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    fetch("/api/labour?status=ALL", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        const list = d?.labourers || d?.workers || [];
        if (d?.success && Array.isArray(list)) {
          setDirectory(list);
          if (!selectedEmp && !initialEmployee && list.length > 0) {
            setSelectedEmp(list[0]);
          }
        }
      })
      .catch(() => {});
  }, [isOpen]);

  const handlePreset = (next: RangePreset) => {
    setPreset(next);
    if (next === "all") {
      setStartDate("");
      setEndDate("");
    } else if (next === "6m") {
      const d = new Date();
      d.setMonth(d.getMonth() - 6);
      setStartDate(d.toISOString().slice(0, 10));
      setEndDate(today);
    } else if (next === "1y") {
      const d = new Date();
      d.setFullYear(d.getFullYear() - 1);
      setStartDate(d.toISOString().slice(0, 10));
      setEndDate(today);
    }
  };

  useEffect(() => {
    if (!isOpen || !selectedEmp?.id) return;
    setLoading(true);
    const params = new URLSearchParams();
    params.set("employeeId", selectedEmp.id);
    if (selectedEmp.employeeCode) params.set("employeeCode", selectedEmp.employeeCode);
    if (startDate) params.set("startDate", startDate);
    if (endDate) params.set("endDate", endDate);

    fetch(`/api/payroll/employee-history?${params.toString()}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (d?.success) setHistoryData(d);
      })
      .finally(() => setLoading(false));
  }, [isOpen, selectedEmp, startDate, endDate]);

  const filteredDirectory = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return directory.filter((w) => {
      if (categoryFilter !== "ALL" && w.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        w.name.toLowerCase().includes(q) ||
        w.employeeCode.toLowerCase().includes(q)
      );
    });
  }, [directory, searchQuery, categoryFilter]);

  if (!isOpen) return null;

  const salaryItems: any[] = historyData?.items || [];
  const salaryTotals = historyData?.totals || {};
  const attRecords: any[] = historyData?.attendanceRecords || [];
  const attSummary = historyData?.attendanceSummary || {};
  const empInfo = historyData?.employee || selectedEmp || {};

  const handleExport = () => {
    if (activeSubTab === "salary") {
      const rows = salaryItems.map((it) => ({
        Code: empInfo.employeeCode,
        Name: empInfo.name,
        Month: it.payrollRun?.month,
        Cycle: it.payrollRun?.halfPeriod,
        "Working Days": it.totalWorkingDays,
        "Present Days": it.daysPresent,
        "Leave/Absent Days": it.leaveDays,
        "Gross Salary (₹)": it.grossSalary,
        "Advances Deducted (₹)": it.advanceDeduction || 0,
        "Net Salary Paid (₹)": it.netSalary,
        Status: it.paymentStatus,
      }));
      exportToExcel(rows, `Appraisal_Salary_History_${empInfo.employeeCode || "Staff"}`, "SalaryHistory");
    } else {
      const rows = attRecords.map((r) => ({
        Date: r.date,
        Code: empInfo.employeeCode,
        Name: empInfo.name,
        Status: r.status,
        "Morning Site": r.morningSite || r.siteName || "—",
        "Evening Site": r.eveningSite || r.siteName || "—",
        "OT Hours": r.otHours || 0,
        "Daily Advance (₹)": r.dailyAdvance || 0,
        Notes: r.workNotes || "",
      }));
      exportToExcel(rows, `Appraisal_Attendance_History_${empInfo.employeeCode || "Staff"}`, "AttendanceHistory");
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6">
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 max-w-6xl w-full max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-slate-50 dark:bg-slate-900">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
              <Award size={18} />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-slate-900 dark:text-slate-100">
                All-Time Attendance &amp; Salary Archive (Appraisal View)
              </h2>
              <p className="text-[11px] text-slate-500">
                {empInfo.employeeCode ? `${empInfo.employeeCode} • ${empInfo.name}` : "Select any Office Staff (SRE) or Labour (SRL)"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExport}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
            >
              <FileSpreadsheet size={14} /> Export Excel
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

        {/* Search, Category Filter & Date Range Bar */}
        <div className="shrink-0 px-5 py-3 border-b border-slate-100 dark:border-slate-800 space-y-2.5 bg-white dark:bg-slate-900">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
              {(
                [
                  { key: "ALL", label: "All" },
                  { key: "OFFICE_STAFF", label: "Office (SRE)" },
                  { key: "TAMIL_LABOUR", label: "Tamil Labour (SRL)" },
                  { key: "HINDI_LABOUR", label: "Hindi Labour (SRL)" },
                ] as const
              ).map((cat) => (
                <button
                  key={cat.key}
                  type="button"
                  onClick={() => setCategoryFilter(cat.key)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                    categoryFilter === cat.key
                      ? "bg-white dark:bg-slate-900 text-indigo-600 shadow-2xs"
                      : "text-slate-600 dark:text-slate-400"
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            <div className="relative flex-1 min-w-[200px]">
              <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter by SRE- / SRL- code or name..."
                className="w-full pl-9 pr-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold"
              />
            </div>

            <select
              value={selectedEmp?.id || ""}
              onChange={(e) => {
                const found = directory.find((w) => w.id === e.target.value);
                if (found) setSelectedEmp(found);
              }}
              className="bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-1.5 text-xs font-bold min-w-[240px] max-w-sm"
            >
              {filteredDirectory.length === 0 ? (
                <option value="">No matching workers ({directory.length} total)</option>
              ) : (
                filteredDirectory.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.employeeCode} — {w.name}
                  </option>
                ))
              )}
            </select>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
              {(
                [
                  { key: "all", label: "All Time" },
                  { key: "6m", label: "Last 6 Months" },
                  { key: "1y", label: "Last 1 Year" },
                  { key: "custom", label: "Custom" },
                ] as const
              ).map((p) => (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => handlePreset(p.key)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                    preset === p.key
                      ? "bg-white dark:bg-slate-900 text-indigo-600 shadow-2xs"
                      : "text-slate-600 dark:text-slate-400"
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            {preset === "custom" && (
              <div className="flex items-center gap-1.5 text-xs">
                <Calendar size={13} className="text-slate-400" />
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-xs"
                />
                <span>to</span>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-xs"
                />
              </div>
            )}
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-5 space-y-4">
          {loading ? (
            <div className="py-12 text-center text-xs text-slate-400">Loading appraisal archive...</div>
          ) : (
            <>
              {/* Appraisal Summary KPIs */}
              <div className="grid grid-cols-2 sm:grid-cols-6 gap-3">
                <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800">
                  <div className="text-[10px] font-bold uppercase text-slate-400">Present Days</div>
                  <div className="text-base font-black text-emerald-600 mt-1">{attSummary.presentDays || 0}</div>
                </div>
                <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800">
                  <div className="text-[10px] font-bold uppercase text-slate-400">Half-Days</div>
                  <div className="text-base font-black text-amber-600 mt-1">{attSummary.halfDays || 0}</div>
                </div>
                <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800">
                  <div className="text-[10px] font-bold uppercase text-slate-400">Absent Days</div>
                  <div className="text-base font-black text-rose-600 mt-1">{attSummary.absentDays || 0}</div>
                </div>
                <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800">
                  <div className="text-[10px] font-bold uppercase text-slate-400">Leave / Off</div>
                  <div className="text-base font-black text-slate-600 dark:text-slate-300 mt-1">{attSummary.leaveDays || 0}</div>
                </div>
                <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800">
                  <div className="text-[10px] font-bold uppercase text-slate-400">Advances Deducted</div>
                  <div className="text-base font-black text-amber-700 dark:text-amber-400 mt-1">
                    {formatINR(salaryTotals.advanceDeduction || 0)}
                  </div>
                </div>
                <div className="p-3 rounded-xl border border-emerald-200 bg-emerald-50/60 dark:bg-emerald-950/30 dark:border-emerald-800">
                  <div className="text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-400">Net Salary Paid</div>
                  <div className="text-base font-black text-emerald-700 dark:text-emerald-300 mt-1">
                    {formatINR(salaryTotals.netSalary || 0)}
                  </div>
                </div>
              </div>

              {/* Sub-tab Switch */}
              <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
                <button
                  type="button"
                  onClick={() => setActiveSubTab("salary")}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                    activeSubTab === "salary"
                      ? "bg-indigo-600 text-white"
                      : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                  }`}
                >
                  <IndianRupee size={13} /> Month-by-Month Salary ({salaryItems.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveSubTab("attendance")}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                    activeSubTab === "attendance"
                      ? "bg-indigo-600 text-white"
                      : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                  }`}
                >
                  <Clock size={13} /> Date-by-Date Attendance ({attRecords.length})
                </button>
              </div>

              {activeSubTab === "salary" ? (
                <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto max-h-80 overflow-y-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800 text-[10.5px] uppercase font-bold text-slate-500 border-b border-slate-200 dark:border-slate-700">
                      <tr>
                        <th className="py-2 px-3">Month &amp; Cycle</th>
                        <th className="py-2 px-3 text-right">Working</th>
                        <th className="py-2 px-3 text-right">Present</th>
                        <th className="py-2 px-3 text-right">Leave</th>
                        <th className="py-2 px-3 text-right">Gross Salary</th>
                        <th className="py-2 px-3 text-right">Advances Ded.</th>
                        <th className="py-2 px-3 text-right">Net Paid</th>
                        <th className="py-2 px-3 text-center">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {salaryItems.length === 0 ? (
                        <tr>
                          <td colSpan={8} className="py-8 text-center text-slate-400">
                            No salary history found for this period.
                          </td>
                        </tr>
                      ) : (
                        salaryItems.map((it) => (
                          <tr key={it.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                            <td className="py-2 px-3 font-mono font-bold">
                              {it.payrollRun?.month} ({it.payrollRun?.halfPeriod || "FULL"})
                            </td>
                            <td className="py-2 px-3 text-right tabular-nums">{it.totalWorkingDays}</td>
                            <td className="py-2 px-3 text-right font-bold text-emerald-600 tabular-nums">{it.daysPresent}</td>
                            <td className="py-2 px-3 text-right tabular-nums">{it.leaveDays}</td>
                            <td className="py-2 px-3 text-right tabular-nums">{formatINR(it.grossSalary)}</td>
                            <td className="py-2 px-3 text-right text-amber-700 tabular-nums">
                              {formatINR(it.advanceDeduction || 0)}
                            </td>
                            <td className="py-2 px-3 text-right font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
                              {formatINR(it.netSalary)}
                            </td>
                            <td className="py-2 px-3 text-center">
                              <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 font-bold">
                                {it.paymentStatus}
                              </span>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto max-h-80 overflow-y-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800 text-[10.5px] uppercase font-bold text-slate-500 border-b border-slate-200 dark:border-slate-700">
                      <tr>
                        <th className="py-2 px-3">Date</th>
                        <th className="py-2 px-3">Status</th>
                        <th className="py-2 px-3">Morning Site</th>
                        <th className="py-2 px-3">Evening Site</th>
                        <th className="py-2 px-3 text-right">OT Hrs</th>
                        <th className="py-2 px-3 text-right">Daily Adv.</th>
                        <th className="py-2 px-3">Notes</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {attRecords.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-8 text-center text-slate-400">
                            No attendance records found for this period.
                          </td>
                        </tr>
                      ) : (
                        attRecords.map((r) => (
                          <tr key={r.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                            <td className="py-2 px-3 font-mono text-[11px]">{r.date}</td>
                            <td className="py-2 px-3 font-extrabold">{r.status}</td>
                            <td className="py-2 px-3 text-[11px]">{r.morningSite || r.siteName || "—"}</td>
                            <td className="py-2 px-3 text-[11px]">{r.eveningSite || r.siteName || "—"}</td>
                            <td className="py-2 px-3 text-right tabular-nums">{r.otHours || 0}</td>
                            <td className="py-2 px-3 text-right tabular-nums">{formatINR(r.dailyAdvance || 0)}</td>
                            <td className="py-2 px-3 text-[11px] text-slate-500 max-w-xs truncate">{r.workNotes || "—"}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
