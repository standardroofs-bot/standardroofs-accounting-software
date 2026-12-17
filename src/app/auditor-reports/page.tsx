"use client";

import React, { useEffect, useState } from "react";
import { formatINR } from "@/lib/decimal";
import { Download, FileSpreadsheet, ShieldCheck, TrendingUp, BookOpen } from "lucide-react";

export default function AuditorReportsPage() {
  const [startDate, setStartDate] = useState("2026-04-01");
  const [endDate, setEndDate] = useState("2027-03-31");
  const [data, setData] = useState<any>(null);
  const [queries, setQueries] = useState<any[]>([]);
  const [queryForm, setQueryForm] = useState({ entityType: "Invoice", entityId: "", voucherNumber: "", question: "" });
  const [loading, setLoading] = useState(true);

  const loadStatements = async () => {
    setLoading(true);
    try {
      const [sRes, qRes] = await Promise.all([
        fetch(`/api/reports/statements?startDate=${startDate}&endDate=${endDate}`),
        fetch("/api/auditor-queries"),
      ]);
      const j = await sRes.json();
      const qj = await qRes.json();
      if (j.success) setData(j);
      if (qj.success) setQueries(qj.queries || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStatements();
  }, [startDate, endDate]);

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-20">
      {/* Header & 1-Click Auditor Data Export Pack */}
      <div className="bg-slate-900 text-white rounded-2xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-lg">
        <div>
          <div className="flex items-center gap-2 text-amber-400 text-xs font-bold uppercase tracking-wider">
            <ShieldCheck className="w-4 h-4" /> Auditor Office Reports &amp; Single Source of Truth
          </div>
          <h1 className="text-2xl font-black mt-1">Auditor Data Export Pack &amp; Management Statements</h1>
          <p className="text-xs text-slate-300 mt-1">
            All figures computed from posted Double-Entry Journal Entries with traceable ERP IDs &amp; attachment status.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="px-3 py-2 rounded-lg bg-slate-800 border border-slate-700 text-xs font-mono" />
          <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="px-3 py-2 rounded-lg bg-slate-800 border border-slate-700 text-xs font-mono" />
          <a
            href={`/api/reports/auditor-pack?startDate=${startDate}&endDate=${endDate}`}
            className="px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs inline-flex items-center gap-2 shadow-md"
          >
            <Download className="w-4 h-4" /> Download 14-Sheet Pack (.xlsx)
          </a>
          <a
            href={`/api/reports/auditor-pack?startDate=${startDate}&endDate=${endDate}&format=zip`}
            className="px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs inline-flex items-center gap-2 shadow-md"
          >
            <Download className="w-4 h-4" /> Download ZIP (+ Attachments)
          </a>
        </div>
      </div>

      {loading || !data ? (
        <div className="py-16 text-center text-sm text-slate-500">Loading live management KPIs &amp; financial statements...</div>
      ) : (
        <>
          {/* Management Dashboard KPIs */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
            <div className="p-4 rounded-xl bg-white border border-slate-200">
              <div className="text-[10px] font-bold uppercase text-slate-500">Today&apos;s Collections</div>
              <div className="text-lg font-black font-mono text-emerald-700 mt-1">{formatINR(data.kpis.todaysCollections)}</div>
            </div>
            <div className="p-4 rounded-xl bg-white border border-slate-200">
              <div className="text-[10px] font-bold uppercase text-slate-500">Customer Receivable (Billed / Unbilled)</div>
              <div className="text-sm font-black font-mono text-blue-700 mt-1">{formatINR(data.kpis.billedReceivable)} / {formatINR(data.kpis.unbilledReceivable)}</div>
            </div>
            <div className="p-4 rounded-xl bg-white border border-slate-200">
              <div className="text-[10px] font-bold uppercase text-slate-500">Payables (Supplier / Contractor)</div>
              <div className="text-sm font-black font-mono text-rose-700 mt-1">{formatINR(data.kpis.supplierPayable)} / {formatINR(data.kpis.contractorPayable)}</div>
              <div className="text-[10px] text-rose-600 mt-0.5">Overdue Bills: {data.kpis.overdueBillsCount}</div>
            </div>
            <div className="p-4 rounded-xl bg-white border border-slate-200">
              <div className="text-[10px] font-bold uppercase text-slate-500">Loans Payable vs Advances Recoverable</div>
              <div className="text-sm font-black font-mono text-slate-900 mt-1">{formatINR(data.kpis.loansPayable)} vs {formatINR(data.kpis.advancesRecoverable)}</div>
            </div>
          </div>

          {/* Account-Wise Cash / Bank / UPI Balances */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h3 className="font-bold text-sm flex items-center gap-2"><TrendingUp className="w-4 h-4 text-blue-600" /> Account-Wise Cash, Bank &amp; Personal UPI Balances</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 text-xs">
              {data.accountBalances.map((b: any) => (
                <div key={b.id} className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="text-[10px] font-bold uppercase text-slate-500">{b.ledgerType}</div>
                  <div className="font-bold text-slate-900">{b.accountName}</div>
                  <div className="font-mono font-black text-blue-700 mt-1">{formatINR(b.currentBalance)}</div>
                </div>
              ))}
            </div>
          </div>

          {/* Core Statements: P&L + Balance Sheet + Trial Balance */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
              <h3 className="font-bold text-sm flex items-center gap-2"><BookOpen className="w-4 h-4 text-emerald-600" /> Profit &amp; Loss (Posted Journals)</h3>
              <div className="flex justify-between p-2 rounded bg-emerald-50"><span>Total Income</span><strong className="font-mono">{formatINR(data.statements.pnl.totalIncome)}</strong></div>
              <div className="flex justify-between p-2 rounded bg-rose-50"><span>Total Expense</span><strong className="font-mono">{formatINR(data.statements.pnl.totalExpense)}</strong></div>
              <div className="flex justify-between p-3 rounded bg-slate-900 text-white font-black"><span>Net Profit / (Loss)</span><span className="font-mono">{formatINR(data.statements.pnl.netProfit)}</span></div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
              <h3 className="font-bold text-sm flex items-center gap-2"><FileSpreadsheet className="w-4 h-4 text-blue-600" /> Balance Sheet Summary</h3>
              <div className="flex justify-between p-2 rounded bg-blue-50"><span>Total Assets</span><strong className="font-mono">{formatINR(data.statements.balanceSheet.totalAssets)}</strong></div>
              <div className="flex justify-between p-2 rounded bg-amber-50"><span>Total Liabilities</span><strong className="font-mono">{formatINR(data.statements.balanceSheet.totalLiabilities)}</strong></div>
              <div className="flex justify-between p-2 rounded bg-emerald-50"><span>Total Equity (incl. Net Profit)</span><strong className="font-mono">{formatINR(data.statements.balanceSheet.totalEquity)}</strong></div>
            </div>
          </div>

          {/* Trial Balance Table */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="p-4 border-b border-slate-200 font-bold text-sm">Trial Balance (Posted Journal Entries)</div>
            <div className="overflow-x-auto max-h-96">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-100 font-bold sticky top-0">
                  <tr><th className="p-3">Code</th><th className="p-3">Account</th><th className="p-3">Type</th><th className="p-3 text-right">Debit</th><th className="p-3 text-right">Credit</th><th className="p-3 text-right">Closing</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.statements.trialBalance.map((t: any) => (
                    <tr key={t.code} className="hover:bg-slate-50">
                      <td className="p-2.5 font-mono font-bold">{t.code}</td>
                      <td className="p-2.5">{t.name}</td>
                      <td className="p-2.5 text-[10px] font-bold">{t.type}</td>
                      <td className="p-2.5 text-right font-mono">{formatINR(t.debit)}</td>
                      <td className="p-2.5 text-right font-mono">{formatINR(t.credit)}</td>
                      <td className="p-2.5 text-right font-mono font-bold">{formatINR(t.closingBalance)} {t.side}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          {/* Auditor Review & Query Tracking (OPEN -> REPLIED -> CLOSED) */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 text-xs">
            <h3 className="font-bold text-sm">Auditor Review &amp; Query Tracking ({queries.length})</h3>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const res = await fetch("/api/auditor-queries", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ action: "RAISE", ...queryForm, entityId: queryForm.entityId || queryForm.voucherNumber || "GENERAL" }),
                });
                const j = await res.json();
                if (j.success) {
                  setQueryForm({ entityType: "Invoice", entityId: "", voucherNumber: "", question: "" });
                  loadStatements();
                } else alert(j.error);
              }}
              className="grid grid-cols-1 md:grid-cols-5 gap-2"
            >
              <select value={queryForm.entityType} onChange={(e) => setQueryForm({ ...queryForm, entityType: e.target.value })} className="p-2 border rounded-lg font-bold">
                <option value="Invoice">Invoice</option>
                <option value="PurchaseBill">Purchase Bill</option>
                <option value="ExpenseClaim">Expense Voucher</option>
                <option value="BankTransaction">Bank Transaction</option>
                <option value="JournalEntry">Journal Entry</option>
              </select>
              <input placeholder="Voucher # (e.g. SR/26-27/0033)" value={queryForm.voucherNumber} onChange={(e) => setQueryForm({ ...queryForm, voucherNumber: e.target.value })} className="p-2 border rounded-lg font-mono" />
              <input required placeholder="Auditor Question / Observation *" value={queryForm.question} onChange={(e) => setQueryForm({ ...queryForm, question: e.target.value })} className="md:col-span-2 p-2 border rounded-lg" />
              <button type="submit" className="py-2 bg-blue-600 text-white font-bold rounded-lg">Raise Query</button>
            </form>
            <div className="space-y-2">
              {queries.map((q) => (
                <div key={q.id} className="p-3 rounded-lg border bg-slate-50 flex flex-col md:flex-row md:items-center justify-between gap-2">
                  <div>
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800 mr-2">{q.status}</span>
                    <strong className="font-mono">{q.entityType} {q.voucherNumber || q.entityId}</strong>: {q.question}
                    {q.replyText && <div className="text-emerald-700 mt-1"><strong>Reply:</strong> {q.replyText}</div>}
                  </div>
                  <div className="flex gap-1.5">
                    {q.status === "OPEN" && (
                      <button
                        type="button"
                        onClick={async () => {
                          const replyText = prompt("Accountant reply / explanation:");
                          if (!replyText) return;
                          await fetch("/api/auditor-queries", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "REPLY", queryId: q.id, replyText }) });
                          loadStatements();
                        }}
                        className="px-2.5 py-1 rounded bg-blue-600 text-white font-bold"
                      >
                        Reply
                      </button>
                    )}
                    {q.status !== "CLOSED" && (
                      <button
                        type="button"
                        onClick={async () => {
                          await fetch("/api/auditor-queries", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "CLOSE", queryId: q.id }) });
                          loadStatements();
                        }}
                        className="px-2.5 py-1 rounded bg-emerald-600 text-white font-bold"
                      >
                        Close
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
