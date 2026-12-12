"use client";

import React from "react";
import { X, FileSpreadsheet, Printer, Eye } from "lucide-react";
import { ViewportPortal } from "@/components/ui/ViewportPortal";
import { exportToExcel } from "@/lib/exportUtils";

export interface ReportPreviewConfig {
  title: string;
  subtitle?: string;
  filename: string;
  sheetName?: string;
  summaryKpis?: Array<{ label: string; value: string | number }>;
  columns: string[];
  rows: Array<Record<string, any>>;
}

function escapeHtml(val: unknown): string {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function printCleanA4Report(cfg: ReportPreviewConfig) {
  if (typeof document === "undefined") return;
  const existing = document.getElementById("sr-print-sheet");
  if (existing) existing.remove();

  const todayStr = new Date().toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });

  const kpisHtml =
    cfg.summaryKpis && cfg.summaryKpis.length > 0
      ? `<div style="display:flex;flex-wrap:wrap;gap:10px;margin:12px 0;">
          ${cfg.summaryKpis
            .map(
              (k) =>
                `<div style="flex:1;min-width:110px;border:1px solid #cbd5e1;border-radius:6px;padding:6px 10px;background:#f8fafc;">
                  <div style="font-size:9px;text-transform:uppercase;color:#64748b;font-weight:700;">${escapeHtml(k.label)}</div>
                  <div style="font-size:13px;font-weight:800;color:#0f172a;margin-top:2px;">${escapeHtml(k.value)}</div>
                </div>`
            )
            .join("")}
        </div>`
      : "";

  const headerHtml = cfg.columns
    .map((c) => `<th>${escapeHtml(c)}</th>`)
    .join("");

  const bodyHtml = cfg.rows
    .map(
      (r) =>
        `<tr>${cfg.columns
          .map((c) => `<td>${escapeHtml(r[c] ?? "")}</td>`)
          .join("")}</tr>`
    )
    .join("");

  const sheet = document.createElement("div");
  sheet.id = "sr-print-sheet";
  sheet.style.display = "none";
  sheet.innerHTML = `
    <div style="font-family:system-ui,-apple-system,sans-serif;color:#0f172a;padding:6px;">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #0f172a;padding-bottom:8px;margin-bottom:10px;">
        <div>
          <div style="font-size:17px;font-weight:900;letter-spacing:-0.02em;">STANDARD ROOFS</div>
          <div style="font-size:10px;color:#475569;">Construction &amp; Roofing • Erode • GSTIN: 33AEWFS5187G1ZD</div>
        </div>
        <div style="text-align:right;">
          <div style="font-size:13px;font-weight:800;color:#1e40af;">${escapeHtml(cfg.title)}</div>
          ${cfg.subtitle ? `<div style="font-size:10px;color:#475569;margin-top:2px;">${escapeHtml(cfg.subtitle)}</div>` : ""}
          <div style="font-size:9.5px;color:#64748b;margin-top:2px;">Generated: ${escapeHtml(todayStr)} • Records: ${cfg.rows.length}</div>
        </div>
      </div>
      ${kpisHtml}
      <table>
        <thead><tr>${headerHtml}</tr></thead>
        <tbody>${bodyHtml}</tbody>
      </table>
      <div style="display:flex;justify-content:space-between;margin-top:26px;padding-top:10px;border-top:1px solid #cbd5e1;font-size:10px;color:#475569;">
        <div>Prepared By: ____________________</div>
        <div>Manager / Senior Manager: ____________________</div>
        <div>Authorised Signatory (MD): ____________________</div>
      </div>
    </div>
  `;

  document.body.appendChild(sheet);
  document.body.classList.add("sr-print-sheet-active");

  const cleanup = () => {
    document.body.classList.remove("sr-print-sheet-active");
    const el = document.getElementById("sr-print-sheet");
    if (el) el.remove();
    window.removeEventListener("afterprint", cleanup);
  };
  window.addEventListener("afterprint", cleanup);
  window.print();
  setTimeout(cleanup, 1500);
}

interface Props {
  config: ReportPreviewConfig | null;
  onClose: () => void;
}

export function ReportPreviewModal({ config, onClose }: Props) {
  if (!config) return null;

  return (
    <ViewportPortal onBackdropClick={onClose}>
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center shrink-0">
              <Eye size={18} />
            </div>
            <div className="min-w-0">
              <h3 className="font-extrabold text-sm text-slate-900 dark:text-slate-100 truncate">
                Preview &amp; Review — {config.title}
              </h3>
              <p className="text-[11px] text-slate-500 truncate">
                {config.subtitle || `${config.rows.length} rows ready for export`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center cursor-pointer shrink-0"
            title="Close"
          >
            <X size={16} />
          </button>
        </div>

        {config.summaryKpis && config.summaryKpis.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 px-5 py-3 border-b border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900">
            {config.summaryKpis.map((k) => (
              <div key={k.label} className="rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-2 bg-slate-50/70 dark:bg-slate-800/40">
                <div className="text-[10px] font-bold uppercase text-slate-400">{k.label}</div>
                <div className="text-sm font-black text-slate-900 dark:text-slate-100 mt-0.5">{k.value}</div>
              </div>
            ))}
          </div>
        )}

        <div className="flex-1 overflow-auto p-4">
          {config.rows.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400">No records match the current filters.</div>
          ) : (
            <table className="w-full text-left text-xs border-collapse">
              <thead className="sticky top-0 bg-slate-100 dark:bg-slate-800 text-[10.5px] uppercase font-bold text-slate-600 dark:text-slate-300">
                <tr>
                  {config.columns.map((col) => (
                    <th key={col} className="py-2 px-2.5 border border-slate-200 dark:border-slate-700 whitespace-nowrap">
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {config.rows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                    {config.columns.map((col) => (
                      <td key={col} className="py-1.5 px-2.5 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 whitespace-nowrap">
                        {row[col] ?? ""}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60">
          <span className="text-[11px] font-semibold text-slate-500">
            Showing {config.rows.length} row(s) • Review before downloading
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-600 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => printCleanA4Report(config)}
              disabled={config.rows.length === 0}
              className="px-3.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Printer size={14} /> Print Clean A4 PDF
            </button>
            <button
              type="button"
              onClick={() => {
                exportToExcel(config.rows, config.filename, config.sheetName || "Report");
                onClose();
              }}
              disabled={config.rows.length === 0}
              className="px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <FileSpreadsheet size={14} /> Confirm &amp; Download Excel (.xlsx)
            </button>
          </div>
        </div>
      </div>
    </ViewportPortal>
  );
}
