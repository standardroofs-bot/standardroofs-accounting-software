"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Wallet,
  Plus,
  Search,
  Trash2,
  Edit2,
  CheckCircle2,
  Clock,
  Users,
  Calendar,
  ArrowRight,
  Loader2,
  X,
} from "lucide-react";
import { formatINR } from "@/lib/decimal";
import { ViewportPortal } from "@/components/ui/ViewportPortal";
import QuickEmployeeAdvanceModal, {
  type AdvanceEmployeeOption,
  type EmployeeAdvanceRow,
} from "@/components/advances/QuickEmployeeAdvanceModal";

const CATEGORY_BADGES: Record<string, { label: string; cls: string }> = {
  OFFICE_STAFF: { label: "Office Staff", cls: "bg-indigo-50 text-indigo-700 border-indigo-200" },
  TAMIL_LABOUR: { label: "Tamil Labour", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  HINDI_LABOUR: { label: "Hindi Crew", cls: "bg-amber-50 text-amber-800 border-amber-200" },
  CONTRACTOR_TEAM: { label: "Contractor", cls: "bg-purple-50 text-purple-700 border-purple-200" },
};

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

export default function StaffAdvancesPanel() {
  const [advances, setAdvances] = useState<EmployeeAdvanceRow[]>([]);
  const [employees, setEmployees] = useState<AdvanceEmployeeOption[]>([]);
  const [summary, setSummary] = useState({
    totalThisMonth: 0,
    pendingRecovery: 0,
    recoveredInPayroll: 0,
    activeCrewWithAdvances: 0,
  });
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [showRecordModal, setShowRecordModal] = useState(false);

  const [editingRow, setEditingRow] = useState<EmployeeAdvanceRow | null>(null);
  const [editForm, setEditForm] = useState({
    amount: "",
    advanceDate: "",
    paymentMode: "Office Cash",
    notes: "",
    status: "PENDING_DEDUCTION",
  });
  const [savingEdit, setSavingEdit] = useState(false);

  const fetchAdvances = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/advances?type=EMPLOYEE", { cache: "no-store" });
      const data = await res.json();
      if (data.success) {
        setAdvances(data.advances || []);
        setEmployees(data.employees || []);
        if (data.summary) setSummary(data.summary);
      }
    } catch (err) {
      console.error("Failed loading staff advances:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAdvances();
  }, []);

  const openEditModal = (row: EmployeeAdvanceRow) => {
    setEditingRow(row);
    setEditForm({
      amount: String(row.amount),
      advanceDate: row.advanceDate.slice(0, 10),
      paymentMode: row.paymentMode || "Office Cash",
      notes: row.notes || "",
      status: row.status || "PENDING_DEDUCTION",
    });
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRow) return;
    setSavingEdit(true);
    try {
      const res = await fetch(`/api/advances/${editingRow.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amount: Number(editForm.amount),
          advanceDate: editForm.advanceDate,
          paymentMode: editForm.paymentMode,
          notes: editForm.notes,
          status: editForm.status,
        }),
      });
      if (res.ok) {
        setEditingRow(null);
        await fetchAdvances();
      }
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDelete = async (row: EmployeeAdvanceRow) => {
    if (!confirm(`Delete ₹${row.amount} advance for ${row.employee?.name || "employee"}? Standard Payroll will update immediately.`)) {
      return;
    }
    const res = await fetch(`/api/advances/${row.id}`, { method: "DELETE" });
    if (res.ok) {
      await fetchAdvances();
    }
  };

  const filtered = advances.filter((row) => {
    if (categoryFilter !== "ALL" && row.employee?.category !== categoryFilter) return false;
    if (statusFilter !== "ALL" && row.status !== statusFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const hit =
        (row.employee?.name || "").toLowerCase().includes(q) ||
        (row.employee?.employeeCode || "").toLowerCase().includes(q) ||
        (row.notes || "").toLowerCase().includes(q) ||
        (row.paymentMode || "").toLowerCase().includes(q);
      if (!hit) return false;
    }
    return true;
  });

  return (
    <div className="space-y-6">
      {/* Top Action Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white flex items-center justify-center shadow-sm">
            <Wallet className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-extrabold text-slate-900">Staff &amp; Crew Advances</h2>
              <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-bold">
                Payroll Auto-Sync
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Track mid-month cash &amp; UPI advances across Office Staff, Tamil Labours &amp; Hindi Crew — auto-deducted in Standard Payroll.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/payroll"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold"
          >
            <span>Open Payroll Register</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
          <button
            type="button"
            onClick={() => setShowRecordModal(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-sm cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Record Advance</span>
          </button>
        </div>
      </div>

      {/* 4 KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Advances Given This Month</span>
            <Calendar className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-2 tabular-nums">
            {formatINR(summary.totalThisMonth)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">Current IST month disbursements</div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-rose-200/80 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-semibold text-rose-700">
            <span>Pending Payroll Recovery</span>
            <Clock className="w-4 h-4 text-rose-600" />
          </div>
          <div className="text-2xl font-extrabold text-rose-700 mt-2 tabular-nums">
            {formatINR(summary.pendingRecovery)}
          </div>
          <div className="text-[11px] text-rose-600/80 mt-1">Auto-synced into open draft payrolls</div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-emerald-200/80 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-semibold text-emerald-700">
            <span>Recovered in Payroll</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-extrabold text-emerald-700 mt-2 tabular-nums">
            {formatINR(summary.recoveredInPayroll)}
          </div>
          <div className="text-[11px] text-emerald-600/80 mt-1">Deducted &amp; settled in paid runs</div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Active Crew with Advances</span>
            <Users className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-2 tabular-nums">
            {summary.activeCrewWithAdvances}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">Staff/workers awaiting recovery</div>
        </div>
      </div>

      {/* Filters Toolbar + Register Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search employee name, SR code, wallet, or note..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700"
            >
              <option value="ALL">All Categories</option>
              <option value="OFFICE_STAFF">Office Staff</option>
              <option value="TAMIL_LABOUR">Tamil Site Labours</option>
              <option value="HINDI_LABOUR">Hindi Helpers &amp; Crew</option>
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700"
            >
              <option value="ALL">All Statuses</option>
              <option value="PENDING_DEDUCTION">Pending Deduction</option>
              <option value="DEDUCTED">Deducted in Payroll</option>
              <option value="SETTLED">Settled</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <th className="py-3.5 px-5">Employee &amp; Code</th>
                <th className="py-3.5 px-4">Category</th>
                <th className="py-3.5 px-4">Date Given</th>
                <th className="py-3.5 px-4 text-right">Amount</th>
                <th className="py-3.5 px-4">Wallet / Mode</th>
                <th className="py-3.5 px-4">Note / Reason</th>
                <th className="py-3.5 px-4">Payroll Status</th>
                <th className="py-3.5 px-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-slate-400">
                    Loading Staff &amp; Crew Advance Register...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-slate-400">
                    No advances match the selected filter. Click <strong>+ Record Advance</strong> to issue one.
                  </td>
                </tr>
              ) : (
                filtered.map((row) => {
                  const cat = CATEGORY_BADGES[row.employee?.category || ""] || {
                    label: row.employee?.category || "Staff",
                    cls: "bg-slate-100 text-slate-700 border-slate-200",
                  };
                  return (
                    <tr key={row.id} className="hover:bg-slate-50/80 transition">
                      <td className="py-3.5 px-5">
                        <div className="font-bold text-slate-900">{row.employee?.name || "Employee"}</div>
                        <div className="text-[11px] font-mono text-slate-500">
                          {row.employee?.employeeCode}
                          {row.employee?.designation ? ` • ${row.employee.designation}` : ""}
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <span className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold ${cat.cls}`}>
                          {cat.label}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-slate-700 font-medium whitespace-nowrap">
                        {new Date(row.advanceDate).toLocaleDateString("en-IN", {
                          day: "2-digit",
                          month: "short",
                          year: "numeric",
                        })}
                      </td>
                      <td className="py-3.5 px-4 text-right font-extrabold text-slate-950 tabular-nums whitespace-nowrap">
                        {formatINR(row.amount)}
                      </td>
                      <td className="py-3.5 px-4">
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[11px] font-semibold">
                          {row.paymentMode}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-slate-600 max-w-[220px] truncate" title={row.notes || ""}>
                        {row.notes || "—"}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {row.status === "PENDING_DEDUCTION" ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[11px] font-bold">
                            <Clock className="w-3 h-3" />
                            Pending Deduction
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-bold">
                            <CheckCircle2 className="w-3 h-3" />
                            Deducted {row.deductedPayrollMonth || "in Payroll"}
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditModal(row)}
                            className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-600 cursor-pointer"
                            title="Edit advance"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(row)}
                            className="p-1.5 rounded-lg border border-rose-200 hover:bg-rose-50 text-rose-600 cursor-pointer"
                            title="Delete advance"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Record Advance Modal */}
      <QuickEmployeeAdvanceModal
        isOpen={showRecordModal}
        onClose={() => setShowRecordModal(false)}
        employees={employees}
        onSuccess={fetchAdvances}
      />

      {/* Edit Advance Modal */}
      {editingRow && (
        <ViewportPortal onBackdropClick={() => setEditingRow(null)}>
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div className="font-bold text-sm text-slate-900">
                Edit Advance • {editingRow.employee?.name}
              </div>
              <button type="button" onClick={() => setEditingRow(null)} className="text-slate-500 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveEdit} className="p-5 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Amount (₹)</label>
                  <input
                    type="number"
                    min="1"
                    value={editForm.amount}
                    onChange={(e) => setEditForm({ ...editForm, amount: e.target.value })}
                    required
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 font-bold text-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Date</label>
                  <input
                    type="date"
                    value={editForm.advanceDate}
                    onChange={(e) => setEditForm({ ...editForm, advanceDate: e.target.value })}
                    required
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 font-semibold text-slate-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Paid From</label>
                  <select
                    value={editForm.paymentMode}
                    onChange={(e) => setEditForm({ ...editForm, paymentMode: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-semibold"
                  >
                    {WALLET_OPTIONS.map((w) => (
                      <option key={w} value={w}>{w}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Status</label>
                  <select
                    value={editForm.status}
                    onChange={(e) => setEditForm({ ...editForm, status: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-semibold"
                  >
                    <option value="PENDING_DEDUCTION">Pending Deduction</option>
                    <option value="DEDUCTED">Deducted in Payroll</option>
                    <option value="SETTLED">Settled</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Note</label>
                <input
                  type="text"
                  value={editForm.notes}
                  onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingRow(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 font-semibold text-slate-600 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold cursor-pointer"
                >
                  {savingEdit && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Save &amp; Sync Payroll</span>
                </button>
              </div>
            </form>
          </div>
        </ViewportPortal>
      )}
    </div>
  );
}
