"use client";

import { useEffect, useState } from "react";
import {
  ShieldCheck,
  CheckCircle,
  XCircle,
  AlertCircle,
  Clock,
  Receipt,
  HardHat,
  ArrowRight,
  FileSpreadsheet,
  Building,
  User,
  Calendar,
} from "lucide-react";
import { formatINR } from "@/lib/decimal";
import ModuleHeaderWithAnalytics from "@/components/common/ModuleHeaderWithAnalytics";
import { exportToExcel, exportToPDF } from "@/lib/exportUtils";

export default function ApprovalsPage() {
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<{
    pendingExpenses: any[];
    pendingMilestones: any[];
    pendingReversals: any[];
    pendingChangeRequests: any[];
    pendingQuoteRevisions: any[];
    periodLocks: any[];
    totalPending: number;
  }>({
    pendingExpenses: [],
    pendingMilestones: [],
    pendingReversals: [],
    pendingChangeRequests: [],
    pendingQuoteRevisions: [],
    periodLocks: [],
    totalPending: 0,
  });

  const [activeTab, setActiveTab] = useState<"expenses" | "milestones" | "reversals" | "change_requests" | "quote_revisions" | "period_locks">("expenses");
  const [lockYear, setLockYear] = useState(new Date().getFullYear());
  const [lockMonth, setLockMonth] = useState(new Date().getMonth() + 1);
  const [lockReason, setLockReason] = useState("");
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; type: "success" | "error" } | null>(null);

  async function loadApprovals() {
    try {
      setLoading(true);
      const res = await fetch("/api/approvals");
      const json = await res.json();
      if (json.success) {
        setData({
          pendingExpenses: json.pendingExpenses || [],
          pendingMilestones: json.pendingMilestones || [],
          pendingReversals: json.pendingReversals || [],
          pendingChangeRequests: json.pendingChangeRequests || [],
          pendingQuoteRevisions: json.pendingQuoteRevisions || [],
          periodLocks: json.periodLocks || [],
          totalPending: json.totalPending || 0,
        });
      }
    } catch (e: any) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadApprovals();
  }, []);

  async function handleAction(type: "EXPENSE" | "MILESTONE" | "REVERSAL" | "CHANGE_REQUEST" | "QUOTE_REVISION", id: string, action: "APPROVE" | "REJECT") {
    try {
      setProcessingId(id);
      setMessage(null);
      const res = await fetch("/api/approvals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type, id, action }),
      });
      const json = await res.json();
      if (json.success) {
        setMessage({ text: json.message || `Action ${action} executed successfully.`, type: "success" });
        loadApprovals();
      } else {
        setMessage({ text: json.error || "Failed to process request.", type: "error" });
      }
    } catch (e: any) {
      setMessage({ text: e.message || "Network error occurred.", type: "error" });
    } finally {
      setProcessingId(null);
    }
  }

  const [searchQuery, setSearchQuery] = useState("");

  const handleExportExcel = () => {
    let exportData: any[] = [];
    if (activeTab === "expenses") {
      exportData = data.pendingExpenses.map((exp) => ({
        Purpose: exp.purpose,
        Amount: exp.amount,
        Mode: exp.paymentMode,
        Project: exp.project?.name || "-",
        Employee: exp.employee?.name || "-",
        Date: exp.date,
      }));
    } else if (activeTab === "milestones") {
      exportData = data.pendingMilestones.map((m) => ({
        Project: m.project?.name || "-",
        Contractor: m.contractor?.name || "-",
        Milestone: m.title || "-",
        Amount: m.amount,
      }));
    } else {
      exportData = data.pendingReversals.map((r) => ({
        Voucher: r.entryNumber,
        Reason: r.reversalReason || "-",
        Amount: r.totalDebit,
      }));
    }
    exportToExcel(exportData, `approvals_${activeTab}`);
  };

  const handleExportPDF = () => {
    const printRows = data.pendingExpenses.map((exp) => [
      exp.purpose,
      exp.project?.name || "-",
      formatINR(exp.amount),
      exp.paymentMode,
      new Date(exp.date).toLocaleDateString("en-IN"),
    ]);
    exportToPDF("Pending Approvals Queue", ["Purpose", "Project", "Amount (₹)", "Mode", "Date"], printRows, "pending_approvals");
  };

  return (
    <div className="space-y-6">
      <ModuleHeaderWithAnalytics
        title="Approvals & Compliance Queue"
        subtitle="Authorized queue for site expenses, contractor milestone payouts, and voucher reversals"
        badge="Manager Controls"
        icon={ShieldCheck}
        analyticsPreset="banking"
        analyticsCards={[
          {
            label: "Total Items Pending",
            value: data.totalPending.toString(),
            change: data.totalPending > 0 ? "Requires review" : "Queue clear",
            isPositive: data.totalPending === 0,
          },
          {
            label: "Site & Travel Expenses",
            value: data.pendingExpenses.length.toString(),
            change: "Field vouchers",
            isPositive: data.pendingExpenses.length === 0,
          },
          {
            label: "Contractor Milestones",
            value: data.pendingMilestones.length.toString(),
            change: "Works contract billing",
            isPositive: true,
          },
          {
            label: "Journal Reversals",
            value: data.pendingReversals.length.toString(),
            change: "Audit compliance",
            isPositive: true,
          },
        ]}
        searchPlaceholder="Search approvals by purpose, contractor, project..."
        searchValue={searchQuery}
        onSearchChange={setSearchQuery}
        views={[
          { id: "expenses", label: "Site & Travel Expenses", count: data.pendingExpenses.length },
          { id: "milestones", label: "Contractor Milestones", count: data.pendingMilestones.length },
          { id: "reversals", label: "Journal Reversals", count: data.pendingReversals.length },
          { id: "change_requests", label: "Edit / Cancel Requests", count: data.pendingChangeRequests.length },
          { id: "quote_revisions", label: "Quote Revisions", count: data.pendingQuoteRevisions.length },
          { id: "period_locks", label: "Period Locks", count: data.periodLocks.filter((p) => p.isLocked).length },
        ]}
        selectedView={activeTab}
        onViewChange={(v) => setActiveTab(v as any)}
        onExportExcel={handleExportExcel}
        onExportPDF={handleExportPDF}
      />

      {message && (
        <div
          className={`p-4 rounded-xl border flex items-center justify-between ${
            message.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-red-50 border-red-200 text-red-800"
          }`}
        >
          <div className="flex items-center gap-2">
            {message.type === "success" ? <CheckCircle className="w-5 h-5" /> : <AlertCircle className="w-5 h-5" />}
            <span className="text-sm font-medium">{message.text}</span>
          </div>
          <button onClick={() => setMessage(null)} className="text-xs font-bold underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Tabs */}
      <div className="flex border-b border-slate-200 overflow-x-auto">
        <button
          onClick={() => setActiveTab("expenses")}
          className={`px-5 py-3 text-sm font-medium border-b-2 flex items-center gap-2 transition-colors ${
            activeTab === "expenses"
              ? "border-blue-600 text-blue-600"
              : "border-transparent text-slate-500 hover:text-slate-700 hover:border-slate-300"
          }`}
        >
          <Receipt className="w-4 h-4" />
          Site & Travel Expenses
          <span className="ml-1.5 px-2 py-0.5 text-xs rounded-full bg-slate-100 text-slate-600">
            {data.pendingExpenses.length}
          </span>
        </button>

        <button
          onClick={() => setActiveTab("milestones")}
          className={`px-5 py-3 text-sm font-medium border-b-2 flex items-center gap-2 transition-colors ${
            activeTab === "milestones"
              ? "border-blue-600 text-blue-600"
              : "border-transparent text-slate-500 hover:text-slate-700 hover:border-slate-300"
          }`}
        >
          <HardHat className="w-4 h-4" />
          Contractor Milestones
          <span className="ml-1.5 px-2 py-0.5 text-xs rounded-full bg-slate-100 text-slate-600">
            {data.pendingMilestones.length}
          </span>
        </button>

        <button
          onClick={() => setActiveTab("reversals")}
          className={`px-5 py-3 text-sm font-medium border-b-2 flex items-center gap-2 transition-colors ${
            activeTab === "reversals"
              ? "border-blue-600 text-blue-600"
              : "border-transparent text-slate-500 hover:text-slate-700 hover:border-slate-300"
          }`}
        >
          <FileSpreadsheet className="w-4 h-4" />
          Journal Reversals
          <span className="ml-1.5 px-2 py-0.5 text-xs rounded-full bg-slate-100 text-slate-600">
            {data.pendingReversals.length}
          </span>
        </button>
      </div>

      {/* Tab 1: Site Expenses */}
      {activeTab === "expenses" && (
        <div className="space-y-4">
          {loading ? (
            <div className="p-12 text-center text-slate-400">Loading pending expenses...</div>
          ) : data.pendingExpenses.length === 0 ? (
            <div className="bg-white rounded-xl border border-slate-200 p-12 text-center">
              <CheckCircle className="w-12 h-12 text-emerald-500 mx-auto mb-3" />
              <h3 className="text-lg font-bold text-slate-900">All Expenses Clear</h3>
              <p className="text-sm text-slate-500 mt-1">There are no pending site or employee expense claims waiting for approval.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {data.pendingExpenses.map((exp) => (
                <div key={exp.id} className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
                  <div className="flex justify-between items-start">
                    <div>
                      <span className="inline-block px-2.5 py-0.5 rounded text-xs font-semibold bg-blue-50 text-blue-700">
                        {exp.account?.name || "Expense"}
                      </span>
                      <h4 className="text-base font-bold text-slate-900 mt-1.5">{exp.purpose}</h4>
                    </div>
                    <div className="text-right">
                      <span className="text-lg font-bold text-slate-900">{formatINR(exp.amount)}</span>
                      <div className="text-xs text-slate-400">via {exp.paymentMode}</div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs text-slate-600 bg-slate-50 p-3 rounded-lg">
                    {exp.project && (
                      <div>
                        <span className="text-slate-400">Project:</span> {exp.project.name}
                      </div>
                    )}
                    {exp.employee && (
                      <div>
                        <span className="text-slate-400">Employee:</span> {exp.employee.name}
                      </div>
                    )}
                    {exp.supplier && (
                      <div>
                        <span className="text-slate-400">Vendor:</span> {exp.supplier.name}
                      </div>
                    )}
                    <div>
                      <span className="text-slate-400">Date:</span> {new Date(exp.date).toLocaleDateString("en-IN")}
                    </div>
                  </div>

                  <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                    <button
                      onClick={() => handleAction("EXPENSE", exp.id, "REJECT")}
                      disabled={processingId === exp.id}
                      className="px-3.5 py-2 text-xs font-semibold text-red-600 bg-red-50 hover:bg-red-100 rounded-lg transition-colors flex items-center gap-1.5"
                    >
                      <XCircle className="w-4 h-4" />
                      Reject
                    </button>
                    <button
                      onClick={() => handleAction("EXPENSE", exp.id, "APPROVE")}
                      disabled={processingId === exp.id}
                      className="px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors flex items-center gap-1.5 shadow-sm"
                    >
                      <CheckCircle className="w-4 h-4" />
                      Approve & Post Double-Entry
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Contractor Milestones */}
      {activeTab === "milestones" && (
        <div className="space-y-4">
          {loading ? (
            <div className="p-12 text-center text-slate-400">Loading pending milestones...</div>
          ) : data.pendingMilestones.length === 0 ? (
            <div className="bg-white rounded-xl border border-slate-200 p-12 text-center">
              <CheckCircle className="w-12 h-12 text-emerald-500 mx-auto mb-3" />
              <h3 className="text-lg font-bold text-slate-900">All Contractor Milestones Clear</h3>
              <p className="text-sm text-slate-500 mt-1">There are no pending contractor work-stage bills waiting for approval.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {data.pendingMilestones.map((ms) => (
                <div key={ms.id} className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
                  <div className="flex justify-between items-start">
                    <div>
                      <span className="inline-block px-2.5 py-0.5 rounded text-xs font-semibold bg-purple-50 text-purple-700">
                        {ms.milestoneType} ({ms.milestonePercentage}%)
                      </span>
                      <h4 className="text-base font-bold text-slate-900 mt-1.5">{ms.contractor?.name}</h4>
                      <div className="text-xs text-slate-500">{ms.project?.name}</div>
                    </div>
                    <div className="text-right">
                      <span className="text-lg font-bold text-slate-900">{formatINR(ms.netPayable)}</span>
                      <div className="text-xs text-slate-400">Gross: {formatINR(ms.milestoneAmount)}</div>
                      <div className="text-xs text-red-500">TDS: {formatINR(ms.tdsAmount)}</div>
                    </div>
                  </div>

                  <p className="text-xs text-slate-600 bg-slate-50 p-3 rounded-lg">{ms.workStageDescription}</p>

                  <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                    <button
                      onClick={() => handleAction("MILESTONE", ms.id, "REJECT")}
                      disabled={processingId === ms.id}
                      className="px-3.5 py-2 text-xs font-semibold text-red-600 bg-red-50 hover:bg-red-100 rounded-lg transition-colors flex items-center gap-1.5"
                    >
                      <XCircle className="w-4 h-4" />
                      Reject
                    </button>
                    <button
                      onClick={() => handleAction("MILESTONE", ms.id, "APPROVE")}
                      disabled={processingId === ms.id}
                      className="px-4 py-2 text-xs font-semibold text-white bg-purple-600 hover:bg-purple-700 rounded-lg transition-colors flex items-center gap-1.5 shadow-sm"
                    >
                      <CheckCircle className="w-4 h-4" />
                      Approve & Post Bill
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tab 3: Reversals */}
      {activeTab === "reversals" && (
        <div className="space-y-4">
          {loading ? (
            <div className="p-12 text-center text-slate-400">Loading pending reversals...</div>
          ) : data.pendingReversals.length === 0 ? (
            <div className="bg-white rounded-xl border border-slate-200 p-12 text-center">
              <CheckCircle className="w-12 h-12 text-emerald-500 mx-auto mb-3" />
              <h3 className="text-lg font-bold text-slate-900">No Pending Reversals</h3>
              <p className="text-sm text-slate-500 mt-1">There are no draft journal reversals awaiting review.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {data.pendingReversals.map((rev) => (
                <div key={rev.id} className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
                  <div className="flex justify-between items-start">
                    <div>
                      <span className="inline-block px-2.5 py-0.5 rounded text-xs font-semibold bg-amber-50 text-amber-700">
                        {rev.entryNumber}
                      </span>
                      <h4 className="text-base font-bold text-slate-900 mt-1.5">{rev.narration}</h4>
                    </div>
                    <div className="text-right">
                      <span className="text-lg font-bold text-slate-900">{formatINR(rev.totalDebit)}</span>
                    </div>
                  </div>

                  <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                    <button
                      onClick={() => handleAction("REVERSAL", rev.id, "REJECT")}
                      disabled={processingId === rev.id}
                      className="px-3.5 py-2 text-xs font-semibold text-red-600 bg-red-50 hover:bg-red-100 rounded-lg transition-colors flex items-center gap-1.5"
                    >
                      <XCircle className="w-4 h-4" />
                      Reject
                    </button>
                    <button
                      onClick={() => handleAction("REVERSAL", rev.id, "APPROVE")}
                      disabled={processingId === rev.id}
                      className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors flex items-center gap-1.5 shadow-sm"
                    >
                      <CheckCircle className="w-4 h-4" />
                      Authorize Reversal
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: ACCOUNTANT EDIT / CANCEL REQUESTS */}
      {activeTab === "change_requests" && (
        <div className="space-y-4">
          {data.pendingChangeRequests.length === 0 ? (
            <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-sm text-slate-500">
              No pending Accountant edit/cancel requests.
            </div>
          ) : (
            data.pendingChangeRequests.map((req) => (
              <div key={req.id} className="bg-white rounded-xl border border-slate-200 p-5 space-y-3 shadow-xs">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded text-xs font-bold bg-amber-100 text-amber-800">{req.requestType}</span>
                      <span className="font-bold text-slate-900 text-sm">{req.entityType} ({req.entityId})</span>
                    </div>
                    <p className="text-xs text-slate-600 mt-1"><strong>Reason:</strong> {req.reason}</p>
                    <p className="text-xs text-slate-500 mt-0.5">Requested by: {req.requestedBy?.name || req.requestedBy?.email}</p>
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                    <div className="font-bold text-slate-500 uppercase text-[10px] mb-1">Old Values</div>
                    <pre className="whitespace-pre-wrap font-mono text-[11px] text-slate-700">{JSON.stringify(req.oldValues, null, 2)}</pre>
                  </div>
                  <div className="p-3 rounded-lg bg-blue-50 border border-blue-200">
                    <div className="font-bold text-blue-700 uppercase text-[10px] mb-1">Proposed Values</div>
                    <pre className="whitespace-pre-wrap font-mono text-[11px] text-blue-900">{JSON.stringify(req.proposedValues || { action: "CANCEL / REVERSE" }, null, 2)}</pre>
                  </div>
                </div>
                <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                  <button onClick={() => handleAction("CHANGE_REQUEST", req.id, "REJECT")} disabled={processingId === req.id} className="px-3.5 py-2 text-xs font-semibold text-red-600 bg-red-50 hover:bg-red-100 rounded-lg">Reject</button>
                  <button onClick={() => handleAction("CHANGE_REQUEST", req.id, "APPROVE")} disabled={processingId === req.id} className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg">Approve &amp; Apply</button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB 5: PROJECT QUOTE REVISIONS */}
      {activeTab === "quote_revisions" && (
        <div className="space-y-4">
          {data.pendingQuoteRevisions.length === 0 ? (
            <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-sm text-slate-500">
              No pending Project Quote Revisions.
            </div>
          ) : (
            data.pendingQuoteRevisions.map((rev) => (
              <div key={rev.id} className="bg-white rounded-xl border border-slate-200 p-5 space-y-3 shadow-xs">
                <div className="flex items-start justify-between">
                  <div>
                    <h4 className="font-bold text-slate-900 text-sm">{rev.project?.code} &mdash; {rev.project?.name} (Rev #{rev.revisionNumber})</h4>
                    <p className="text-xs text-slate-600 mt-1"><strong>Reason:</strong> {rev.reason} {rev.zohoCrmRef ? `• Zoho CRM: ${rev.zohoCrmRef}` : ""}</p>
                    <p className="text-xs text-slate-500 mt-0.5">Requested by: {rev.requestedBy?.name || rev.requestedBy?.email}</p>
                  </div>
                  <div className="text-right text-xs font-mono">
                    <div className="text-slate-500">Old: {formatINR(rev.previousValue)}</div>
                    <div className="text-base font-black text-blue-700">New: {formatINR(rev.newValue)}</div>
                  </div>
                </div>
                <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                  <button onClick={() => handleAction("QUOTE_REVISION", rev.id, "REJECT")} disabled={processingId === rev.id} className="px-3.5 py-2 text-xs font-semibold text-red-600 bg-red-50 hover:bg-red-100 rounded-lg">Reject</button>
                  <button onClick={() => handleAction("QUOTE_REVISION", rev.id, "APPROVE")} disabled={processingId === rev.id} className="px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg">Approve Revision</button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB 6: MONTHLY PERIOD LOCKS */}
      {activeTab === "period_locks" && (
        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
          <div className="flex flex-wrap items-end gap-3 pb-4 border-b border-slate-100 text-xs">
            <div>
              <label className="font-bold text-slate-700 block mb-1">Year</label>
              <input type="number" value={lockYear} onChange={(e) => setLockYear(Number(e.target.value))} className="w-24 p-2 border rounded-lg font-mono" />
            </div>
            <div>
              <label className="font-bold text-slate-700 block mb-1">Month (1–12)</label>
              <input type="number" min={1} max={12} value={lockMonth} onChange={(e) => setLockMonth(Number(e.target.value))} className="w-24 p-2 border rounded-lg font-mono" />
            </div>
            <div className="flex-1 min-w-[200px]">
              <label className="font-bold text-slate-700 block mb-1">Lock / Unlock Reason</label>
              <input type="text" placeholder="e.g. GSTR-3B filed & CA reconciled" value={lockReason} onChange={(e) => setLockReason(e.target.value)} className="w-full p-2 border rounded-lg" />
            </div>
            <button
              type="button"
              onClick={async () => {
                const res = await fetch("/api/approvals", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ type: "PERIOD_LOCK", action: "LOCK", year: lockYear, month: lockMonth, reason: lockReason }),
                });
                const json = await res.json();
                setMessage({ text: json.message || json.error, type: json.success ? "success" : "error" });
                loadApprovals();
              }}
              className="px-4 py-2 bg-rose-600 text-white font-bold rounded-lg"
            >
              Lock Month
            </button>
          </div>
          <div className="space-y-2 text-xs">
            {data.periodLocks.length === 0 ? (
              <p className="text-slate-500">No monthly periods locked yet.</p>
            ) : (
              data.periodLocks.map((pl) => (
                <div key={pl.id} className="flex items-center justify-between p-3 rounded-lg border border-slate-200 bg-slate-50">
                  <div>
                    <span className="font-mono font-bold text-slate-900">{String(pl.month).padStart(2, "0")}/{pl.year}</span>
                    <span className={`ml-2 px-2 py-0.5 rounded text-[10px] font-bold ${pl.isLocked ? "bg-rose-100 text-rose-800" : "bg-emerald-100 text-emerald-800"}`}>
                      {pl.isLocked ? "LOCKED" : "OPEN"}
                    </span>
                    {pl.reason && <span className="ml-2 text-slate-500">&bull; {pl.reason}</span>}
                  </div>
                  {pl.isLocked && (
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await fetch("/api/approvals", {
                          method: "POST",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({ type: "PERIOD_LOCK", action: "UNLOCK", year: pl.year, month: pl.month, reason: "Owner unlocked" }),
                        });
                        const json = await res.json();
                        setMessage({ text: json.message || json.error, type: json.success ? "success" : "error" });
                        loadApprovals();
                      }}
                      className="px-3 py-1 rounded bg-emerald-600 text-white font-bold"
                    >
                      Unlock
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
