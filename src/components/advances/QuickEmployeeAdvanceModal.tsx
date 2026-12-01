"use client";

import React, { useEffect, useState } from "react";
import { X, Wallet, Plus, Loader2, Trash2, CheckCircle2, Calendar, AlertCircle } from "lucide-react";
import { ViewportPortal } from "@/components/ui/ViewportPortal";
import { formatINR } from "@/lib/decimal";

export interface AdvanceEmployeeOption {
  id: string;
  name: string;
  employeeCode: string;
  category: string;
  designation?: string | null;
}

export interface EmployeeAdvanceRow {
  id: string;
  employeeId: string;
  amount: number;
  advanceDate: string;
  paymentMode: string;
  notes: string | null;
  status: string;
  deductedPayrollMonth?: string | null;
  createdBy?: string | null;
  employee?: AdvanceEmployeeOption;
}

interface QuickEmployeeAdvanceModalProps {
  isOpen: boolean;
  onClose: () => void;
  lockedEmployee?: AdvanceEmployeeOption | null;
  employees?: AdvanceEmployeeOption[];
  onSuccess?: () => void;
}

const WALLET_OPTIONS = [
  "Office Cash",
  "ICICI",
  "RBL",
  "Office Gpay",
  "Ravi Gpay",
  "Prabha Gpay",
  "Periyasamy Gpay",
  "Suji Cash",
];

const CATEGORY_OPTIONS = [
  { value: "OFFICE_STAFF", label: "Office Staff" },
  { value: "TAMIL_LABOUR", label: "Tamil Site Labours" },
  { value: "HINDI_LABOUR", label: "Hindi Helpers & Crew" },
];

function getTodayIST(): string {
  const istMs = Date.now() + 5.5 * 60 * 60 * 1000;
  return new Date(istMs).toISOString().slice(0, 10);
}

export default function QuickEmployeeAdvanceModal({
  isOpen,
  onClose,
  lockedEmployee,
  employees: providedEmployees,
  onSuccess,
}: QuickEmployeeAdvanceModalProps) {
  const [employees, setEmployees] = useState<AdvanceEmployeeOption[]>(providedEmployees || []);
  const [selectedCategory, setSelectedCategory] = useState<string>(
    lockedEmployee?.category || "OFFICE_STAFF"
  );
  const [employeeId, setEmployeeId] = useState<string>(lockedEmployee?.id || "");
  const [advanceDate, setAdvanceDate] = useState<string>(getTodayIST());
  const [amount, setAmount] = useState<string>("");
  const [paymentMode, setPaymentMode] = useState<string>("Office Cash");
  const [notes, setNotes] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string>("");
  const [history, setHistory] = useState<EmployeeAdvanceRow[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setError("");
    setAdvanceDate(getTodayIST());
    setAmount("");
    setNotes("");
    if (lockedEmployee) {
      setSelectedCategory(lockedEmployee.category || "OFFICE_STAFF");
      setEmployeeId(lockedEmployee.id);
    }
  }, [isOpen, lockedEmployee?.id]);

  const activeEmpId = lockedEmployee?.id || employeeId;

  const fetchAdvanceContext = async () => {
    if (!isOpen) return;
    setLoadingHistory(true);
    try {
      const url = activeEmpId
        ? `/api/advances?type=EMPLOYEE&employeeId=${encodeURIComponent(activeEmpId)}`
        : `/api/advances?type=EMPLOYEE`;
      const res = await fetch(url);
      const data = await res.json();
      if (data.success) {
        if (Array.isArray(data.employees) && (!providedEmployees || providedEmployees.length === 0)) {
          setEmployees(data.employees);
        }
        if (activeEmpId) {
          setHistory(data.advances || []);
        } else {
          setHistory([]);
        }
      }
    } catch {
      // ignore
    } finally {
      setLoadingHistory(false);
    }
  };

  useEffect(() => {
    fetchAdvanceContext();
  }, [isOpen, activeEmpId]);

  if (!isOpen) return null;

  const filteredEmployees = employees.filter(
    (e) => !selectedCategory || e.category === selectedCategory
  );

  const pendingSum = history
    .filter((h) => h.status === "PENDING_DEDUCTION")
    .reduce((s, h) => s + Number(h.amount || 0), 0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    const targetEmpId = lockedEmployee?.id || employeeId;
    const amtNum = Number(amount);
    if (!targetEmpId) {
      setError("Please select an employee or worker.");
      return;
    }
    if (!Number.isFinite(amtNum) || amtNum <= 0) {
      setError("Please enter a valid advance amount greater than ₹0.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/advances", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "RECORD_EMPLOYEE_ADVANCE",
          employeeId: targetEmpId,
          amount: amtNum,
          advanceDate,
          paymentMode,
          notes: notes.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setError(data.error || "Failed to record advance.");
        return;
      }
      setAmount("");
      setNotes("");
      await fetchAdvanceContext();
      onSuccess?.();
      if (!lockedEmployee) {
        onClose();
      }
    } catch {
      setError("Network error while recording advance.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (advId: string) => {
    if (!confirm("Delete this advance entry? Standard Payroll deduction will auto-recalculate.")) return;
    const res = await fetch(`/api/advances/${advId}`, { method: "DELETE" });
    if (res.ok) {
      await fetchAdvanceContext();
      onSuccess?.();
    }
  };

  return (
    <ViewportPortal onBackdropClick={onClose}>
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl max-w-xl w-full overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-800/50">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-xs">
              <Wallet className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {lockedEmployee
                  ? `Give Advance • ${lockedEmployee.name} (${lockedEmployee.employeeCode})`
                  : "Record Staff / Crew Advance"}
              </h3>
              <p className="text-[11px] text-slate-500">
                Auto-logs wallet outflow in Cash Book &amp; deducts from Standard Payroll
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200/70 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {error && (
            <div className="flex items-center gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {!lockedEmployee && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Category
                </label>
                <select
                  value={selectedCategory}
                  onChange={(e) => {
                    setSelectedCategory(e.target.value);
                    setEmployeeId("");
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  {CATEGORY_OPTIONS.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Employee / Worker
                </label>
                <select
                  value={employeeId}
                  onChange={(e) => setEmployeeId(e.target.value)}
                  required
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="">-- Select Employee --</option>
                  {filteredEmployees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.employeeCode} • {emp.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Exact Date
              </label>
              <input
                type="date"
                value={advanceDate}
                onChange={(e) => setAdvanceDate(e.target.value)}
                required
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Amount (₹)
              </label>
              <input
                type="number"
                min="1"
                step="1"
                placeholder="e.g. 5000"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                required
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Paid From
              </label>
              <select
                value={paymentMode}
                onChange={(e) => setPaymentMode(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                {WALLET_OPTIONS.map((w) => (
                  <option key={w} value={w}>
                    {w}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Reason / Note
            </label>
            <input
              type="text"
              placeholder="e.g. Medical emergency, bike repair, family advance..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
            >
              Close
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-bold shadow-sm cursor-pointer"
            >
              {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
              <span>{submitting ? "Saving & Syncing Payroll..." : "Record Advance & Sync Payroll"}</span>
            </button>
          </div>
        </form>

        {activeEmpId && (
          <div className="border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 px-5 py-3.5 max-h-56 overflow-y-auto">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Advance Ledger ({history.length})
              </span>
              <span className="text-xs font-bold text-rose-700 bg-rose-50 border border-rose-200 px-2 py-0.5 rounded-full">
                Pending Deduction: {formatINR(pendingSum)}
              </span>
            </div>

            {loadingHistory ? (
              <div className="text-xs text-slate-400 py-3">Loading advance history...</div>
            ) : history.length === 0 ? (
              <div className="text-xs text-slate-400 py-2">No advances recorded for this employee yet.</div>
            ) : (
              <div className="space-y-1.5">
                {history.map((adv) => (
                  <div
                    key={adv.id}
                    className="flex items-center justify-between gap-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 font-semibold text-slate-800">
                        <span className="inline-flex items-center gap-1 text-slate-600">
                          <Calendar className="w-3 h-3" />
                          {new Date(adv.advanceDate).toLocaleDateString("en-IN", {
                            day: "2-digit",
                            month: "short",
                            year: "numeric",
                          })}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 text-[10px] font-bold text-slate-600">
                          {adv.paymentMode}
                        </span>
                        {adv.status === "PENDING_DEDUCTION" ? (
                          <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-bold">
                            Pending Deduction
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                            <CheckCircle2 className="w-2.5 h-2.5" />
                            Deducted {adv.deductedPayrollMonth || ""}
                          </span>
                        )}
                      </div>
                      {adv.notes && <div className="text-[11px] text-slate-500 truncate mt-0.5">{adv.notes}</div>}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-bold text-slate-900 tabular-nums">{formatINR(adv.amount)}</span>
                      {adv.status === "PENDING_DEDUCTION" && (
                        <button
                          type="button"
                          onClick={() => handleDelete(adv.id)}
                          className="p-1 text-slate-400 hover:text-rose-600 rounded cursor-pointer"
                          title="Delete advance"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </ViewportPortal>
  );
}
