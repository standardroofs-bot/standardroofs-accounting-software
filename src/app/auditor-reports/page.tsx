"use client";

import React, { useEffect, useState } from "react";
import { formatINR } from "@/lib/decimal";
import { Download, FileSpreadsheet, ShieldCheck, TrendingUp, BookOpen } from "lucide-react";

export default function AuditorReportsPage() {
  const [startDate, setStartDate] = useState("2026-04-01");
  const [endDate, setEndDate] = useState("2027-03-31");
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const loadStatements = async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/reports/statements?startDate=${startDate}&endDate=${endDate}`);
      const j = await res.json();
      if (j.success) setData(j);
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
            <Download className="w-4 h-4" /> Download 14-Sheet Auditor Pack (.xlsx)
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
        </>
      )}
    </div>
  );
}
