"use client";

import React, { useState } from "react";
import * as XLSX from "xlsx";
import { X, Upload, Download, CheckCircle2, AlertTriangle, FileSpreadsheet } from "lucide-react";

interface HistoricalExcelImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultTab?: "attendance" | "salary";
  onImported?: () => void;
}

export function HistoricalExcelImportModal({
  isOpen,
  onClose,
  defaultTab = "attendance",
  onImported,
}: HistoricalExcelImportModalProps) {
  const [importType, setImportType] = useState<"attendance" | "salary">(defaultTab);
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [preview, setPreview] = useState<any>(null);
  const [commitResult, setCommitResult] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleDownloadTemplate = () => {
    const wb = XLSX.utils.book_new();
    if (importType === "attendance") {
      const sample = [
        {
          employeeCode: "SRE-001",
          date: "2026-06-01",
          status: "P",
          morningSite: "Headquarters Office",
          eveningSite: "Headquarters Office",
          dailyAdvance: 0,
          otHours: 0,
          remarks: "Historical import",
        },
        {
          employeeCode: "SRL-003",
          date: "2026-06-01",
          status: "P",
          morningSite: "Ravichandran Chennai",
          eveningSite: "SSM School",
          dailyAdvance: 200,
          otHours: 1.5,
          remarks: "Shifted to SSM School in afternoon",
        },
      ];
      const ws = XLSX.utils.json_to_sheet(sample);
      XLSX.utils.book_append_sheet(wb, ws, "AttendanceTemplate");
      XLSX.writeFile(wb, "SRBooks_Historical_Attendance_Template.xlsx");
    } else {
      const sample = [
        {
          employeeCode: "SRE-001",
          month: "2026-06",
          halfPeriod: "FULL",
          totalWorkingDays: 26,
          daysPresent: 25,
          leaveDays: 1,
          grossSalary: 32000,
          otAndIncentive: 1500,
          advanceDeduction: 2000,
          netSalary: 31500,
          paymentStatus: "PAID",
          notes: "June 2026 historical payroll",
        },
        {
          employeeCode: "SRL-003",
          month: "2026-06",
          halfPeriod: "FIRST_HALF",
          totalWorkingDays: 15,
          daysPresent: 14,
          leaveDays: 1,
          grossSalary: 11200,
          otAndIncentive: 600,
          advanceDeduction: 1000,
          netSalary: 10800,
          paymentStatus: "PAID",
          notes: "June 1-15 cycle",
        },
      ];
      const ws = XLSX.utils.json_to_sheet(sample);
      XLSX.utils.book_append_sheet(wb, ws, "SalaryTemplate");
      XLSX.writeFile(wb, "SRBooks_Historical_Salary_Template.xlsx");
    }
  };

  const handleFileSelected = async (selectedFile: File) => {
    setFile(selectedFile);
    setCommitResult(null);
    setErrorMsg(null);
    setPreview(null);

    try {
      setLoading(true);
      const fd = new FormData();
      fd.append("file", selectedFile);
      fd.append("importType", importType);
      fd.append("mode", "preview");

      const res = await fetch("/api/historical-import", { method: "POST", body: fd });
      const data = await res.json();
      if (data?.success) {
        setPreview(data);
      } else {
        setErrorMsg(data?.error || "Failed to parse file.");
      }
    } catch {
      setErrorMsg("Network error validating Excel file.");
    } finally {
      setLoading(false);
    }
  };

  const handleCommit = async () => {
    if (!file) return;
    try {
      setLoading(true);
      setErrorMsg(null);
      const fd = new FormData();
      fd.append("file", file);
      fd.append("importType", importType);
      fd.append("mode", "commit");

      const res = await fetch("/api/historical-import", { method: "POST", body: fd });
      const data = await res.json();
      if (data?.success) {
        setCommitResult(
          `Successfully imported ${data.importedCount} ${importType} records (idempotent upsert, 0 duplicates).`
        );
        onImported?.();
      } else {
        setErrorMsg(data?.error || "Import failed.");
      }
    } catch {
      setErrorMsg("Network error committing import.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 max-w-4xl w-full max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <FileSpreadsheet size={18} />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-slate-100">
                Import Historical Excel (Attendance &amp; Salary Archive)
              </h3>
              <p className="text-[11px] text-slate-500">
                Supports .xlsx, .xls &amp; .csv • Idempotent upsert by SRE/SRL code + date/month
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 flex-1 overflow-y-auto space-y-4">
          {/* Type Switcher + Template Download */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
              {(
                [
                  { key: "attendance", label: "1. Historical Attendance" },
                  { key: "salary", label: "2. Historical Salary" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => {
                    setImportType(tab.key);
                    setPreview(null);
                    setFile(null);
                    setCommitResult(null);
                    setErrorMsg(null);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                    importType === tab.key
                      ? "bg-white dark:bg-slate-900 text-blue-600 shadow-2xs"
                      : "text-slate-600 dark:text-slate-400"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handleDownloadTemplate}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer"
            >
              <Download size={14} /> Download Sample Template (.xlsx)
            </button>
          </div>

          {/* File Upload */}
          <label className="block border-2 border-dashed border-slate-300 dark:border-slate-700 rounded-2xl p-6 text-center cursor-pointer hover:border-blue-500 transition bg-slate-50/60 dark:bg-slate-800/30">
            <Upload size={22} className="mx-auto text-blue-600 mb-2" />
            <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
              {file ? `Selected: ${file.name}` : `Click to upload ${importType} Excel / CSV file`}
            </div>
            <div className="text-[11px] text-slate-400 mt-1">
              Validates all SRE- and SRL- codes before committing to PostgreSQL
            </div>
            <input
              type="file"
              accept=".xlsx,.xls,.csv"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleFileSelected(f);
              }}
            />
          </label>

          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 font-semibold">
              {errorMsg}
            </div>
          )}

          {commitResult && (
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-700 dark:text-emerald-300 font-bold flex items-center gap-2">
              <CheckCircle2 size={16} />
              <span>{commitResult}</span>
            </div>
          )}

          {preview && (
            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-3">
                <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800">
                  <div className="text-[10px] font-bold uppercase text-slate-400">Total Rows</div>
                  <div className="text-base font-black">{preview.totalRows}</div>
                </div>
                <div className="p-3 rounded-xl border border-emerald-200 bg-emerald-50/50 dark:bg-emerald-950/20">
                  <div className="text-[10px] font-bold uppercase text-emerald-700">Matched (SRE / SRL)</div>
                  <div className="text-base font-black text-emerald-700">{preview.matchedCount}</div>
                </div>
                <div className="p-3 rounded-xl border border-amber-200 bg-amber-50/50 dark:bg-amber-950/20">
                  <div className="text-[10px] font-bold uppercase text-amber-700">Unmatched Rows</div>
                  <div className="text-base font-black text-amber-700">{preview.unmatchedCount}</div>
                </div>
              </div>

              {preview.unmatchedRows?.length > 0 && (
                <div className="p-3 rounded-xl border border-amber-200 bg-amber-50/50 dark:bg-amber-950/20 text-[11px] space-y-1 max-h-32 overflow-y-auto">
                  <div className="font-bold text-amber-800 flex items-center gap-1">
                    <AlertTriangle size={13} /> Unmatched Rows (Skipped on Import):
                  </div>
                  {preview.unmatchedRows.map((u: any, idx: number) => (
                    <div key={idx} className="text-amber-700 font-mono">
                      Row {u.rowNumber} ({u.employeeCode}): {u.reason}
                    </div>
                  ))}
                </div>
              )}

              {preview.previewRows?.length > 0 && (
                <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto max-h-56 overflow-y-auto">
                  <table className="w-full text-left text-[11px]">
                    <thead className="bg-slate-50 dark:bg-slate-800 font-bold text-slate-500 uppercase">
                      <tr>
                        <th className="py-2 px-3">Code</th>
                        <th className="py-2 px-3">Name</th>
                        {importType === "attendance" ? (
                          <>
                            <th className="py-2 px-3">Date</th>
                            <th className="py-2 px-3">Status</th>
                            <th className="py-2 px-3">AM Site</th>
                            <th className="py-2 px-3">PM Site</th>
                          </>
                        ) : (
                          <>
                            <th className="py-2 px-3">Month</th>
                            <th className="py-2 px-3 text-right">Present</th>
                            <th className="py-2 px-3 text-right">Adv Ded.</th>
                            <th className="py-2 px-3 text-right">Net Paid</th>
                          </>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {preview.previewRows.map((r: any, i: number) => (
                        <tr key={i}>
                          <td className="py-1.5 px-3 font-mono font-bold">{r.employeeCode}</td>
                          <td className="py-1.5 px-3">{r.employeeName}</td>
                          {importType === "attendance" ? (
                            <>
                              <td className="py-1.5 px-3 font-mono">{r.date}</td>
                              <td className="py-1.5 px-3 font-bold">{r.status}</td>
                              <td className="py-1.5 px-3">{r.morningSite || "—"}</td>
                              <td className="py-1.5 px-3">{r.eveningSite || "—"}</td>
                            </>
                          ) : (
                            <>
                              <td className="py-1.5 px-3 font-mono">{r.month} ({r.halfPeriod})</td>
                              <td className="py-1.5 px-3 text-right">{r.daysPresent}</td>
                              <td className="py-1.5 px-3 text-right">₹{r.advanceDeduction}</td>
                              <td className="py-1.5 px-3 text-right font-bold">₹{r.netSalary}</td>
                            </>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold cursor-pointer"
          >
            Close
          </button>
          <button
            type="button"
            disabled={loading || !preview || preview.matchedCount === 0}
            onClick={handleCommit}
            className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
          >
            {loading ? "Processing..." : `Confirm & Import (${preview?.matchedCount || 0} rows)`}
          </button>
        </div>
      </div>
    </div>
  );
}
