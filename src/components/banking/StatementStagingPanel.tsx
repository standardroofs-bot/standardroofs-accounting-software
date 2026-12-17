"use client";

import React, { useEffect, useState } from "react";
import * as XLSX from "xlsx";
import { formatINR } from "@/lib/decimal";
import { Upload, CheckCircle2, AlertTriangle, Ban, Link2, PlusCircle, FileSpreadsheet } from "lucide-react";

interface StatementStagingPanelProps {
  bankAccounts: any[];
  allAccounts: any[];
  onRefreshParent: () => void;
}

export function StatementStagingPanel({ bankAccounts, allAccounts, onRefreshParent }: StatementStagingPanelProps) {
  const [selectedAccountId, setSelectedAccountId] = useState("");
  const [imports, setImports] = useState<any[]>([]);
  const [lines, setLines] = useState<any[]>([]);
  const [report, setReport] = useState<any[]>([]);
  const [candidates, setCandidates] = useState<any[]>([]);
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [loading, setLoading] = useState(true);

  // Upload & Column Mapping
  const [rawHeaders, setRawHeaders] = useState<string[]>([]);
  const [rawRows, setRawRows] = useState<any[]>([]);
  const [fileName, setFileName] = useState("");
  const [openingBalance, setOpeningBalance] = useState("");
  const [closingBalance, setClosingBalance] = useState("");
  const [colMap, setColMap] = useState({
    transactionDate: "",
    valueDate: "",
    narration: "",
    debit: "",
    credit: "",
    utrReference: "",
    runningBalance: "",
  });
  const [staging, setStaging] = useState(false);

  // Match / Split Match Modal
  const [matchLine, setMatchLine] = useState<any>(null);
  const [selectedMatches, setSelectedMatches] = useState<Array<{ entityType: string; entityId: string; matchedAmount: number }>>([]);

  // Post Unmatched Modal
  const [postLine, setPostLine] = useState<any>(null);
  const [postTargetAccountId, setPostTargetAccountId] = useState("");
  const [postCategory, setPostCategory] = useState("UNCATEGORIZED");

  const loadStaging = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (selectedAccountId) qs.set("bankAccountId", selectedAccountId);
      if (statusFilter !== "ALL") qs.set("matchStatus", statusFilter);
      const res = await fetch(`/api/banking/statement-import?${qs.toString()}`);
      const j = await res.json();
      if (j.success) {
        setImports(j.imports || []);
        setLines(j.lines || []);
        setReport(j.report || []);
        setCandidates(j.candidates || []);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!selectedAccountId && bankAccounts.length > 0) {
      setSelectedAccountId(bankAccounts[0].id);
    }
  }, [bankAccounts]);

  useEffect(() => {
    loadStaging();
  }, [selectedAccountId, statusFilter]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    const buf = await file.arrayBuffer();
    const wb = XLSX.read(buf, { type: "array", cellDates: true });
    const ws = wb.Sheets[wb.SheetNames[0]];
    const jsonRows: any[] = XLSX.utils.sheet_to_json(ws, { defval: "" });
    if (jsonRows.length === 0) {
      alert("Uploaded sheet is empty.");
      return;
    }
    const headers = Object.keys(jsonRows[0]);
    setRawHeaders(headers);
    setRawRows(jsonRows);

    const pick = (patterns: string[]) =>
      headers.find((h) => patterns.some((p) => h.toLowerCase().includes(p))) || "";

    setColMap({
      transactionDate: pick(["txn date", "transaction date", "date"]),
      valueDate: pick(["value date"]),
      narration: pick(["narration", "description", "particulars", "remarks"]),
      debit: pick(["debit", "withdrawal", "dr"]),
      credit: pick(["credit", "deposit", "cr"]),
      utrReference: pick(["utr", "ref", "cheque", "chq"]),
      runningBalance: pick(["balance", "closing"]),
    });
  };

  const handleStageImport = async () => {
    if (!selectedAccountId || !colMap.transactionDate || !colMap.narration) {
      alert("Please select an account and map at least Transaction Date and Narration.");
      return;
    }
    setStaging(true);
    try {
      const mapped = rawRows.map((r) => ({
        transactionDate: r[colMap.transactionDate],
        valueDate: colMap.valueDate ? r[colMap.valueDate] : null,
        narration: r[colMap.narration],
        debit: colMap.debit ? r[colMap.debit] : 0,
        credit: colMap.credit ? r[colMap.credit] : 0,
        utrReference: colMap.utrReference ? r[colMap.utrReference] : "",
        runningBalance: colMap.runningBalance ? r[colMap.runningBalance] : "",
      }));

      const res = await fetch("/api/banking/statement-import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bankAccountId: selectedAccountId,
          fileName: fileName || "statement.xlsx",
          openingBalance,
          closingBalance,
          rows: mapped,
        }),
      });
      const j = await res.json();
      if (j.success) {
        setRawRows([]);
        setRawHeaders([]);
        setFileName("");
        loadStaging();
      } else {
        alert(j.error || "Failed to stage statement");
      }
    } finally {
      setStaging(false);
    }
  };

  const counts = {
    ALL: lines.length,
    MATCHED: lines.filter((l) => l.matchStatus === "MATCHED").length,
    POSSIBLE_MATCH: lines.filter((l) => l.matchStatus === "POSSIBLE_MATCH").length,
    UNMATCHED: lines.filter((l) => l.matchStatus === "UNMATCHED").length,
    DUPLICATE: lines.filter((l) => l.matchStatus === "DUPLICATE").length,
    IGNORED: lines.filter((l) => l.matchStatus === "IGNORED").length,
  };

  return (
    <div className="space-y-5">
      {/* 1. Upload & Column Mapper */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-black text-sm text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-blue-600" />
              Excel (.xlsx) / CSV Bank &amp; UPI Statement Import (Staging Only)
            </h3>
            <p className="text-xs text-slate-500">
              Staged rows are checked for duplicates &amp; matched against existing ERP entries before any posting.
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <select
              value={selectedAccountId}
              onChange={(e) => setSelectedAccountId(e.target.value)}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold"
            >
              {bankAccounts.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.accountName} ({b.ledgerType || "COMPANY_BANK"})
                </option>
              ))}
            </select>
            <label className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer inline-flex items-center gap-1.5">
              <Upload className="w-3.5 h-3.5" />
              <span>Upload .xlsx / .csv</span>
              <input type="file" accept=".xlsx,.xls,.csv" onChange={handleFileChange} className="hidden" />
            </label>
          </div>
        </div>

        {rawHeaders.length > 0 && (
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-3 text-xs">
            <div className="font-bold text-slate-800 dark:text-slate-200">
              Column Mapping ({fileName} &mdash; {rawRows.length} rows detected)
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
              {(
                [
                  ["transactionDate", "Transaction Date *"],
                  ["valueDate", "Value Date"],
                  ["narration", "Narration *"],
                  ["debit", "Debit"],
                  ["credit", "Credit"],
                  ["utrReference", "UTR / Reference"],
                  ["runningBalance", "Running Balance"],
                ] as const
              ).map(([key, label]) => (
                <div key={key}>
                  <label className="font-bold text-[11px] text-slate-600 block mb-1">{label}</label>
                  <select
                    value={(colMap as any)[key]}
                    onChange={(e) => setColMap({ ...colMap, [key]: e.target.value })}
                    className="w-full p-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  >
                    <option value="">-- Skip --</option>
                    {rawHeaders.map((h) => (
                      <option key={h} value={h}>{h}</option>
                    ))}
                  </select>
                </div>
              ))}
              <div className="grid grid-cols-2 gap-1.5">
                <div>
                  <label className="font-bold text-[11px] text-slate-600 block mb-1">Stmt Opening</label>
                  <input type="number" step="0.01" value={openingBalance} onChange={(e) => setOpeningBalance(e.target.value)} className="w-full p-1.5 rounded border font-mono" />
                </div>
                <div>
                  <label className="font-bold text-[11px] text-slate-600 block mb-1">Stmt Closing</label>
                  <input type="number" step="0.01" value={closingBalance} onChange={(e) => setClosingBalance(e.target.value)} className="w-full p-1.5 rounded border font-mono" />
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => { setRawRows([]); setRawHeaders([]); }} className="px-3 py-1.5 rounded-lg border border-slate-300">Cancel</button>
              <button type="button" disabled={staging} onClick={handleStageImport} className="px-4 py-1.5 rounded-lg bg-emerald-600 text-white font-bold">
                {staging ? "Staging..." : `Stage ${rawRows.length} Rows & Auto-Match`}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 2. Account-Wise Reconciliation Report */}
      {report.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          {report.map((r) => (
            <div key={r.bankAccountId} className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1">
              <div className="font-bold text-slate-900 dark:text-slate-100">{r.accountName}</div>
              <div className="flex justify-between text-slate-500"><span>ERP Closing:</span><span className="font-mono font-bold text-slate-800 dark:text-slate-200">{formatINR(r.erpClosing)}</span></div>
              {r.statementClosing !== null && (
                <div className="flex justify-between text-slate-500">
                  <span>Stmt Closing / Diff:</span>
                  <span className="font-mono font-bold text-amber-700">{formatINR(r.statementClosing)} ({formatINR(r.balanceDifference)})</span>
                </div>
              )}
              <div className="text-[11px] text-slate-500 pt-1">
                Matched: <strong className="text-emerald-600">{r.matchedCount}</strong> &bull; Unmatched: <strong className="text-blue-600">{r.unmatchedCount}</strong> &bull; Dup: <strong className="text-rose-600">{r.duplicateCount}</strong>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* 3. Status Filter Pills */}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {(["ALL", "MATCHED", "POSSIBLE_MATCH", "UNMATCHED", "DUPLICATE", "IGNORED"] as const).map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setStatusFilter(st)}
            className={`px-3 py-1.5 rounded-full font-bold border transition ${
              statusFilter === st
                ? "bg-slate-900 text-white border-slate-900"
                : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
            }`}
          >
            {st} ({(counts as any)[st]})
          </button>
        ))}
      </div>

      {/* 4. Staged Statement Lines Table */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold border-b border-slate-200 dark:border-slate-700">
              <tr>
                <th className="px-3 py-2.5">Date</th>
                <th className="px-3 py-2.5">Narration</th>
                <th className="px-3 py-2.5">UTR / Ref</th>
                <th className="px-3 py-2.5 text-right">Debit</th>
                <th className="px-3 py-2.5 text-right">Credit</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {loading ? (
                <tr><td colSpan={7} className="px-4 py-8 text-center text-slate-400">Loading staged statement lines...</td></tr>
              ) : lines.length === 0 ? (
                <tr><td colSpan={7} className="px-4 py-8 text-center text-slate-400">No staged statement lines found. Upload a statement above.</td></tr>
              ) : (
                lines.map((line) => (
                  <tr key={line.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-3 py-2.5 font-mono whitespace-nowrap">{new Date(line.transactionDate).toLocaleDateString("en-GB")}</td>
                    <td className="px-3 py-2.5 max-w-xs truncate">{line.narration}</td>
                    <td className="px-3 py-2.5 font-mono">{line.utrReference || "-"}</td>
                    <td className="px-3 py-2.5 text-right font-mono text-rose-600">{Number(line.debitAmount) > 0 ? formatINR(line.debitAmount) : "-"}</td>
                    <td className="px-3 py-2.5 text-right font-mono text-emerald-600">{Number(line.creditAmount) > 0 ? formatINR(line.creditAmount) : "-"}</td>
                    <td className="px-3 py-2.5">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          line.matchStatus === "MATCHED"
                            ? "bg-emerald-100 text-emerald-800"
                            : line.matchStatus === "POSSIBLE_MATCH"
                            ? "bg-amber-100 text-amber-800"
                            : line.matchStatus === "DUPLICATE"
                            ? "bg-rose-100 text-rose-800"
                            : line.matchStatus === "IGNORED"
                            ? "bg-slate-200 text-slate-600"
                            : "bg-blue-100 text-blue-800"
                        }`}
                      >
                        {line.matchStatus}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-center">
                      <div className="flex items-center justify-center gap-1">
                        {(line.matchStatus === "UNMATCHED" || line.matchStatus === "POSSIBLE_MATCH") && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setMatchLine(line);
                                setSelectedMatches([]);
                              }}
                              className="px-2 py-1 rounded bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-bold inline-flex items-center gap-1"
                            >
                              <Link2 className="w-3 h-3" /> Match
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setPostLine(line);
                                if (allAccounts.length > 0 && !postTargetAccountId) setPostTargetAccountId(allAccounts[0].id);
                              }}
                              className="px-2 py-1 rounded bg-emerald-600 text-white text-[10px] font-bold inline-flex items-center gap-1"
                            >
                              <PlusCircle className="w-3 h-3" /> Post
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                await fetch("/api/banking/statement-reconcile", {
                                  method: "POST",
                                  headers: { "Content-Type": "application/json" },
                                  body: JSON.stringify({ action: "IGNORE", statementLineId: line.id }),
                                });
                                loadStaging();
                              }}
                              className="px-2 py-1 rounded border border-slate-300 text-slate-600 text-[10px] font-bold inline-flex items-center gap-1"
                            >
                              <Ban className="w-3 h-3" /> Ignore
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Manual / Split Match Modal */}
      {matchLine && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4">
            <h3 className="font-black text-base">Match / Split-Match Statement Row</h3>
            <p className="text-xs text-slate-600">
              {matchLine.narration} &bull; Amount: <strong>{formatINR(Number(matchLine.creditAmount) || Number(matchLine.debitAmount))}</strong>
            </p>
            <div className="max-h-60 overflow-y-auto border rounded-lg divide-y text-xs">
              {candidates.map((c) => {
                const picked = selectedMatches.find((m) => m.entityId === c.entityId && m.entityType === c.entityType);
                return (
                  <label key={`${c.entityType}-${c.entityId}`} className="flex items-center justify-between p-2.5 hover:bg-slate-50 cursor-pointer">
                    <div className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={Boolean(picked)}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setSelectedMatches((p) => [...p, { entityType: c.entityType, entityId: c.entityId, matchedAmount: c.amount }]);
                          } else {
                            setSelectedMatches((p) => p.filter((m) => !(m.entityId === c.entityId && m.entityType === c.entityType)));
                          }
                        }}
                      />
                      <span>{c.label}</span>
                    </div>
                    <span className="font-mono font-bold">{formatINR(c.amount)}</span>
                  </label>
                );
              })}
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setMatchLine(null)} className="px-4 py-2 border rounded-lg text-xs">Cancel</button>
              <button
                type="button"
                onClick={async () => {
                  const res = await fetch("/api/banking/statement-reconcile", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      action: selectedMatches.length > 1 ? "SPLIT_MATCH" : "MANUAL_MATCH",
                      statementLineId: matchLine.id,
                      matches: selectedMatches,
                    }),
                  });
                  const j = await res.json();
                  if (j.success) {
                    setMatchLine(null);
                    loadStaging();
                  } else alert(j.error);
                }}
                className="px-4 py-2 bg-blue-600 text-white font-bold rounded-lg text-xs"
              >
                Confirm Match
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Post Verified Unmatched Row Modal */}
      {postLine && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="font-black text-base">Post Verified Unmatched Entry</h3>
            <p className="text-xs text-slate-600">{postLine.narration}</p>
            <div className="space-y-3 text-xs">
              <div>
                <label className="font-bold block mb-1">Counter Chart of Accounts Head *</label>
                <select value={postTargetAccountId} onChange={(e) => setPostTargetAccountId(e.target.value)} className="w-full p-2 border rounded-lg">
                  {allAccounts.map((a) => (
                    <option key={a.id} value={a.id}>{a.code} - {a.name} ({a.type})</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="font-bold block mb-1">Category</label>
                <select value={postCategory} onChange={(e) => setPostCategory(e.target.value)} className="w-full p-2 border rounded-lg">
                  <option value="CUSTOMER_PAYMENT">Customer Payment</option>
                  <option value="VENDOR_PAYMENT">Vendor Payment</option>
                  <option value="SITE_EXPENSE">Site Expense</option>
                  <option value="OFFICE_OVERHEAD">Office Overhead</option>
                  <option value="UNCATEGORIZED">Uncategorized</option>
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setPostLine(null)} className="px-4 py-2 border rounded-lg text-xs">Cancel</button>
              <button
                type="button"
                onClick={async () => {
                  const res = await fetch("/api/banking/statement-reconcile", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      action: "POST_UNMATCHED",
                      statementLineId: postLine.id,
                      targetAccountId: postTargetAccountId,
                      category: postCategory,
                    }),
                  });
                  const j = await res.json();
                  if (j.success) {
                    setPostLine(null);
                    loadStaging();
                    onRefreshParent();
                  } else alert(j.error);
                }}
                className="px-4 py-2 bg-emerald-600 text-white font-bold rounded-lg text-xs"
              >
                Post to Ledger
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
