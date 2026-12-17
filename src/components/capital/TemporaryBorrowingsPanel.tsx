"use client";

import React, { useEffect, useState } from "react";
import { formatINR } from "@/lib/decimal";
import { Plus, ArrowDownLeft, ArrowUpRight, Users, Wallet } from "lucide-react";

export function TemporaryBorrowingsPanel() {
  const [lenders, setLenders] = useState<any[]>([]);
  const [borrowings, setBorrowings] = useState<any[]>([]);
  const [bankAccounts, setBankAccounts] = useState<any[]>([]);
  const [totals, setTotals] = useState({
    tempLoansPayable: "0.00",
    bankLoansPayable: "0.00",
    totalLoansPayable: "0.00",
    totalAdvancesRecoverable: "0.00",
  });
  const [loading, setLoading] = useState(true);

  const [showLenderModal, setShowLenderModal] = useState(false);
  const [lenderForm, setLenderForm] = useState({ name: "", lenderType: "FRIEND", phone: "", openingPayable: "0", notes: "" });

  const [showBorrowModal, setShowBorrowModal] = useState(false);
  const [borrowForm, setBorrowForm] = useState({ lenderId: "", principalAmount: "", interestRatePct: "0", paymentMode: "BANK", bankAccountId: "", referenceNumber: "", notes: "" });

  const [repayTarget, setRepayTarget] = useState<any>(null);
  const [repayForm, setRepayForm] = useState({ principalPaid: "", interestPaid: "0", paymentMode: "BANK", bankAccountId: "", referenceNumber: "", notes: "" });

  const loadData = async () => {
    setLoading(true);
    try {
      const [bRes, bankRes] = await Promise.all([fetch("/api/borrowings"), fetch("/api/bank-accounts")]);
      const bData = await bRes.json();
      const bankData = await bankRes.json();
      if (bData.success) {
        setLenders(bData.lenders || []);
        setBorrowings(bData.borrowings || []);
        if (bData.totals) setTotals(bData.totals);
        if (bData.lenders?.length > 0 && !borrowForm.lenderId) {
          setBorrowForm((p) => ({ ...p, lenderId: bData.lenders[0].id }));
        }
      }
      if (bankData.success) {
        setBankAccounts(bankData.bankAccounts || []);
        if (bankData.bankAccounts?.length > 0 && !borrowForm.bankAccountId) {
          setBorrowForm((p) => ({ ...p, bankAccountId: bankData.bankAccounts[0].id }));
        }
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  return (
    <div className="space-y-5">
      {/* Separate Dashboard Totals: Loans Payable vs Advances Recoverable */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200">
          <div className="text-[10px] font-bold uppercase text-rose-700">Temp Borrowings (Friends/Indiv.)</div>
          <div className="text-lg font-black font-mono text-rose-900 mt-1">{formatINR(totals.tempLoansPayable)}</div>
          <div className="text-[10px] text-rose-600 mt-0.5">Loan Liability (Not Income)</div>
        </div>
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-200">
          <div className="text-[10px] font-bold uppercase text-amber-700">Bank / NBFC Loans Payable</div>
          <div className="text-lg font-black font-mono text-amber-900 mt-1">{formatINR(totals.bankLoansPayable)}</div>
          <div className="text-[10px] text-amber-600 mt-0.5">Vehicle / Term / CC</div>
        </div>
        <div className="p-4 rounded-xl bg-slate-900 text-white border border-slate-800">
          <div className="text-[10px] font-bold uppercase text-slate-300">Total Loans Payable</div>
          <div className="text-lg font-black font-mono mt-1">{formatINR(totals.totalLoansPayable)}</div>
          <div className="text-[10px] text-slate-400 mt-0.5">Combined Principal Liability</div>
        </div>
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200">
          <div className="text-[10px] font-bold uppercase text-emerald-700">Advances / Loans Recoverable</div>
          <div className="text-lg font-black font-mono text-emerald-900 mt-1">{formatINR(totals.totalAdvancesRecoverable)}</div>
          <div className="text-[10px] text-emerald-600 mt-0.5">Staff &amp; Labour Advances (Asset)</div>
        </div>
      </div>

      {/* Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-bold text-sm text-slate-800 flex items-center gap-2">
          <Users className="w-4 h-4 text-blue-600" />
          Friends, Individuals &amp; Private Lenders ({lenders.length})
        </h3>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowLenderModal(true)}
            className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" /> Add Lender / Person
          </button>
          <button
            type="button"
            onClick={() => setShowBorrowModal(true)}
            className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1"
          >
            <ArrowDownLeft className="w-3.5 h-3.5" /> Record Borrowing
          </button>
        </div>
      </div>

      {/* Borrowings Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
              <tr>
                <th className="px-4 py-2.5">Borrowing #</th>
                <th className="px-4 py-2.5">Date</th>
                <th className="px-4 py-2.5">Lender / Person</th>
                <th className="px-4 py-2.5 text-right">Borrowed</th>
                <th className="px-4 py-2.5 text-right">Principal Repaid</th>
                <th className="px-4 py-2.5 text-right">Interest Paid</th>
                <th className="px-4 py-2.5 text-right">Outstanding Principal</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5 text-center">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr><td colSpan={9} className="px-4 py-8 text-center text-slate-400">Loading temporary borrowings...</td></tr>
              ) : borrowings.length === 0 ? (
                <tr><td colSpan={9} className="px-4 py-8 text-center text-slate-400">No temporary borrowings recorded yet.</td></tr>
              ) : (
                borrowings.map((b) => (
                  <tr key={b.id} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5 font-mono font-bold text-blue-700">{b.borrowingNumber}</td>
                    <td className="px-4 py-2.5">{new Date(b.date).toLocaleDateString("en-GB")}</td>
                    <td className="px-4 py-2.5 font-semibold">{b.lender?.name} <span className="text-[10px] text-slate-400">({b.lender?.lenderType})</span></td>
                    <td className="px-4 py-2.5 text-right font-mono">{formatINR(b.principalAmount)}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-emerald-700">{formatINR(b.principalRepaid)}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-amber-700">{formatINR(b.interestPaid)}</td>
                    <td className="px-4 py-2.5 text-right font-mono font-black text-rose-700">{formatINR(b.outstandingPrincipal)}</td>
                    <td className="px-4 py-2.5">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${b.status === "CLOSED" ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}>
                        {b.status}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-center">
                      {b.status !== "CLOSED" && (
                        <button
                          type="button"
                          onClick={() => {
                            setRepayTarget(b);
                            setRepayForm({ principalPaid: String(b.outstandingPrincipal), interestPaid: "0", paymentMode: "BANK", bankAccountId: bankAccounts[0]?.id || "", referenceNumber: "", notes: "" });
                          }}
                          className="px-2.5 py-1 rounded bg-emerald-600 text-white text-[11px] font-bold hover:bg-emerald-700 inline-flex items-center gap-1"
                        >
                          <ArrowUpRight className="w-3 h-3" /> Repay
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Lender Modal */}
      {showLenderModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="font-black text-base">Add Private Lender / Friend</h3>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const res = await fetch("/api/borrowings", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ action: "CREATE_LENDER", ...lenderForm }),
                });
                const j = await res.json();
                if (j.success) {
                  setShowLenderModal(false);
                  setLenderForm({ name: "", lenderType: "FRIEND", phone: "", openingPayable: "0", notes: "" });
                  loadData();
                } else alert(j.error);
              }}
              className="space-y-3 text-xs"
            >
              <input required placeholder="Person / Lender Name *" value={lenderForm.name} onChange={(e) => setLenderForm({ ...lenderForm, name: e.target.value })} className="w-full p-2 border rounded-lg" />
              <select value={lenderForm.lenderType} onChange={(e) => setLenderForm({ ...lenderForm, lenderType: e.target.value })} className="w-full p-2 border rounded-lg">
                <option value="FRIEND">Friend</option>
                <option value="INDIVIDUAL">Individual</option>
                <option value="DIRECTOR">Director / Partner</option>
                <option value="PRIVATE_FINANCE">Private Finance</option>
              </select>
              <div className="grid grid-cols-2 gap-2">
                <input placeholder="Phone" value={lenderForm.phone} onChange={(e) => setLenderForm({ ...lenderForm, phone: e.target.value })} className="w-full p-2 border rounded-lg" />
                <input type="number" step="0.01" placeholder="Opening Payable (₹)" value={lenderForm.openingPayable} onChange={(e) => setLenderForm({ ...lenderForm, openingPayable: e.target.value })} className="w-full p-2 border rounded-lg font-mono" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowLenderModal(false)} className="px-4 py-2 border rounded-lg">Cancel</button>
                <button type="submit" className="px-4 py-2 bg-blue-600 text-white font-bold rounded-lg">Save Lender</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Record Borrowing Modal */}
      {showBorrowModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="font-black text-base">Record Temporary Borrowing</h3>
            <p className="text-[11px] text-slate-500">Increases Cash/Bank &amp; Loan Liability (never counted as income).</p>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const res = await fetch("/api/borrowings", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ action: "CREATE_BORROWING", ...borrowForm }),
                });
                const j = await res.json();
                if (j.success) {
                  setShowBorrowModal(false);
                  loadData();
                } else alert(j.error);
              }}
              className="space-y-3 text-xs"
            >
              <select required value={borrowForm.lenderId} onChange={(e) => setBorrowForm({ ...borrowForm, lenderId: e.target.value })} className="w-full p-2 border rounded-lg">
                <option value="">Select Lender / Friend...</option>
                {lenders.map((l) => <option key={l.id} value={l.id}>{l.name} ({l.lenderType})</option>)}
              </select>
              <div className="grid grid-cols-2 gap-2">
                <input type="number" step="0.01" required placeholder="Principal Amount (₹) *" value={borrowForm.principalAmount} onChange={(e) => setBorrowForm({ ...borrowForm, principalAmount: e.target.value })} className="w-full p-2 border rounded-lg font-mono font-bold" />
                <select value={borrowForm.paymentMode} onChange={(e) => setBorrowForm({ ...borrowForm, paymentMode: e.target.value })} className="w-full p-2 border rounded-lg">
                  <option value="BANK">Company Bank</option>
                  <option value="CASH">Office Cash</option>
                  <option value="PERSONAL_UPI">Personal UPI</option>
                </select>
              </div>
              {borrowForm.paymentMode !== "CASH" && (
                <select value={borrowForm.bankAccountId} onChange={(e) => setBorrowForm({ ...borrowForm, bankAccountId: e.target.value })} className="w-full p-2 border rounded-lg">
                  {bankAccounts.map((b) => <option key={b.id} value={b.id}>{b.accountName}</option>)}
                </select>
              )}
              <input placeholder="UTR / Reference / Notes" value={borrowForm.notes} onChange={(e) => setBorrowForm({ ...borrowForm, notes: e.target.value })} className="w-full p-2 border rounded-lg" />
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowBorrowModal(false)} className="px-4 py-2 border rounded-lg">Cancel</button>
                <button type="submit" className="px-4 py-2 bg-blue-600 text-white font-bold rounded-lg">Post Borrowing</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Repay Borrowing Modal */}
      {repayTarget && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="font-black text-base">Repay {repayTarget.borrowingNumber} ({repayTarget.lender?.name})</h3>
            <p className="text-[11px] text-slate-500">Outstanding Principal: <strong>{formatINR(repayTarget.outstandingPrincipal)}</strong></p>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const res = await fetch("/api/borrowings", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ action: "REPAY_BORROWING", borrowingId: repayTarget.id, ...repayForm }),
                });
                const j = await res.json();
                if (j.success) {
                  setRepayTarget(null);
                  loadData();
                } else alert(j.error);
              }}
              className="space-y-3 text-xs"
            >
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-bold block mb-1">Principal Paid (₹)</label>
                  <input type="number" step="0.01" required value={repayForm.principalPaid} onChange={(e) => setRepayForm({ ...repayForm, principalPaid: e.target.value })} className="w-full p-2 border rounded-lg font-mono font-bold" />
                </div>
                <div>
                  <label className="font-bold block mb-1">Interest Paid (₹)</label>
                  <input type="number" step="0.01" value={repayForm.interestPaid} onChange={(e) => setRepayForm({ ...repayForm, interestPaid: e.target.value })} className="w-full p-2 border rounded-lg font-mono" />
                </div>
              </div>
              <select value={repayForm.paymentMode} onChange={(e) => setRepayForm({ ...repayForm, paymentMode: e.target.value })} className="w-full p-2 border rounded-lg">
                <option value="BANK">Bank / UPI</option>
                <option value="CASH">Office Cash</option>
              </select>
              <input placeholder="UTR / Reference" value={repayForm.referenceNumber} onChange={(e) => setRepayForm({ ...repayForm, referenceNumber: e.target.value })} className="w-full p-2 border rounded-lg" />
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setRepayTarget(null)} className="px-4 py-2 border rounded-lg">Cancel</button>
                <button type="submit" className="px-4 py-2 bg-emerald-600 text-white font-bold rounded-lg">Post Repayment</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
