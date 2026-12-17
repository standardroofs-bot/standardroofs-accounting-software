"use client";

import React, { useEffect, useState } from "react";
import { formatINR } from "@/lib/decimal";
import { Plus, Ruler, Edit3 } from "lucide-react";

export function WorkOrdersPanel() {
  const [workOrders, setWorkOrders] = useState<any[]>([]);
  const [summaries, setSummaries] = useState<any[]>([]);
  const [contractors, setContractors] = useState<any[]>([]);
  const [projects, setProjects] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const [showWoModal, setShowWoModal] = useState(false);
  const [woForm, setWoForm] = useState({ contractorId: "", projectId: "", rateBasis: "SQFT", agreedQty: "1000", rate: "45", notes: "" });

  const [measureTarget, setMeasureTarget] = useState<any>(null);
  const [mForm, setMForm] = useState({
    completedQty: "",
    appliedRate: "",
    advanceRecovery: "0",
    materialDeduction: "0",
    penaltyDeduction: "0",
    otherDeduction: "0",
    tdsAmount: "0",
    remarks: "",
  });

  const loadData = async () => {
    setLoading(true);
    try {
      const [woRes, conRes, prjRes] = await Promise.all([
        fetch("/api/contractors/work-orders"),
        fetch("/api/contractors"),
        fetch("/api/projects"),
      ]);
      const woData = await woRes.json();
      const conData = await conRes.json();
      const prjData = await prjRes.json();
      if (woData.success) {
        setWorkOrders(woData.workOrders || []);
        setSummaries(woData.contractorSummaries || []);
      }
      if (conData.success && conData.contractors) {
        setContractors(conData.contractors);
        if (conData.contractors.length > 0 && !woForm.contractorId) {
          setWoForm((p) => ({ ...p, contractorId: conData.contractors[0].id }));
        }
      }
      if (prjData.success && prjData.projects) {
        setProjects(prjData.projects);
        if (prjData.projects.length > 0 && !woForm.projectId) {
          setWoForm((p) => ({ ...p, projectId: prjData.projects[0].id }));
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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-bold text-sm text-slate-900">Contractor Work Orders &amp; Measurements</h3>
          <p className="text-xs text-slate-500">Rate basis (sq.ft / kg / Lump Sum), DC material deductions, TDS &amp; Owner-gated post-save edits</p>
        </div>
        <button
          type="button"
          onClick={() => setShowWoModal(true)}
          className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5"
        >
          <Plus className="w-3.5 h-3.5" /> New Work Order
        </button>
      </div>

      {/* Contractor Summary */}
      {summaries.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          {summaries.map((s) => (
            <div key={s.contractorId} className="p-3.5 rounded-xl bg-white border border-slate-200 space-y-1">
              <div className="font-bold text-slate-900">{s.contractorName}</div>
              <div className="flex justify-between text-slate-500"><span>Agreed:</span><span className="font-mono font-bold text-slate-800">{formatINR(s.agreedValue)}</span></div>
              <div className="flex justify-between text-slate-500"><span>Completed Gross:</span><span className="font-mono">{formatINR(s.completedGross)}</span></div>
              <div className="flex justify-between text-slate-500"><span>Net Billed / Outst.:</span><span className="font-mono font-bold text-rose-700">{formatINR(s.netBilled)} / {formatINR(s.outstanding)}</span></div>
            </div>
          ))}
        </div>
      )}

      {/* Work Orders Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
        <table className="w-full text-xs text-left">
          <thead className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
            <tr>
              <th className="px-4 py-2.5">WO #</th>
              <th className="px-4 py-2.5">Contractor</th>
              <th className="px-4 py-2.5">Project</th>
              <th className="px-4 py-2.5">Basis &amp; Rate</th>
              <th className="px-4 py-2.5 text-right">Contract Value</th>
              <th className="px-4 py-2.5 text-center">Measurements</th>
              <th className="px-4 py-2.5 text-center">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr><td colSpan={7} className="px-4 py-8 text-center text-slate-400">Loading work orders...</td></tr>
            ) : workOrders.length === 0 ? (
              <tr><td colSpan={7} className="px-4 py-8 text-center text-slate-400">No contractor work orders yet.</td></tr>
            ) : (
              workOrders.map((wo) => (
                <tr key={wo.id} className="hover:bg-slate-50">
                  <td className="px-4 py-2.5 font-mono font-bold text-blue-700">{wo.workOrderNumber}</td>
                  <td className="px-4 py-2.5 font-semibold">{wo.contractor?.name}</td>
                  <td className="px-4 py-2.5">{wo.project?.code} - {wo.project?.name}</td>
                  <td className="px-4 py-2.5 font-mono">{wo.agreedQty} {wo.rateBasis} @ ₹{wo.rate}</td>
                  <td className="px-4 py-2.5 text-right font-mono font-bold">{formatINR(wo.contractValue)}</td>
                  <td className="px-4 py-2.5 text-center font-mono">{wo.measurements?.length || 0}</td>
                  <td className="px-4 py-2.5 text-center">
                    <div className="flex items-center justify-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setMeasureTarget(wo);
                          setMForm({ completedQty: "", appliedRate: String(wo.rate), advanceRecovery: "0", materialDeduction: "0", penaltyDeduction: "0", otherDeduction: "0", tdsAmount: "0", remarks: "" });
                        }}
                        className="px-2.5 py-1 rounded bg-emerald-600 text-white text-[11px] font-bold inline-flex items-center gap-1"
                      >
                        <Ruler className="w-3 h-3" /> Measure &amp; Bill
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          const newRate = prompt(`Request Owner-approved Rate change for ${wo.workOrderNumber} (current: ${wo.rate}):`, String(wo.rate));
                          if (!newRate) return;
                          const reason = prompt("Reason for rate/scope change:");
                          if (!reason) return;
                          const res = await fetch("/api/contractors/work-orders", {
                            method: "PATCH",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ entityType: "ContractorWorkOrder", id: wo.id, reason, proposedValues: { rate: Number(newRate) } }),
                          });
                          const j = await res.json();
                          alert(j.message || j.error);
                        }}
                        className="px-2 py-1 rounded border border-amber-300 text-amber-800 text-[11px] font-bold inline-flex items-center gap-1"
                        title="Request Owner Approval to Edit"
                      >
                        <Edit3 className="w-3 h-3" /> Revise
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Create Work Order Modal */}
      {showWoModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="font-black text-base">New Contractor Work Order</h3>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const res = await fetch("/api/contractors/work-orders", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ action: "CREATE_WORK_ORDER", ...woForm }),
                });
                const j = await res.json();
                if (j.success) {
                  setShowWoModal(false);
                  loadData();
                } else alert(j.error);
              }}
              className="space-y-3 text-xs"
            >
              <select required value={woForm.contractorId} onChange={(e) => setWoForm({ ...woForm, contractorId: e.target.value })} className="w-full p-2 border rounded-lg">
                <option value="">Select Contractor...</option>
                {contractors.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <select required value={woForm.projectId} onChange={(e) => setWoForm({ ...woForm, projectId: e.target.value })} className="w-full p-2 border rounded-lg">
                <option value="">Select Project...</option>
                {projects.map((p) => <option key={p.id} value={p.id}>{p.code} - {p.name}</option>)}
              </select>
              <div className="grid grid-cols-3 gap-2">
                <select value={woForm.rateBasis} onChange={(e) => setWoForm({ ...woForm, rateBasis: e.target.value })} className="p-2 border rounded-lg">
                  <option value="SQFT">sq.ft</option>
                  <option value="KG">kg</option>
                  <option value="LUMP_SUM">Lump Sum</option>
                </select>
                <input type="number" step="0.01" placeholder="Agreed Qty" value={woForm.agreedQty} onChange={(e) => setWoForm({ ...woForm, agreedQty: e.target.value })} className="p-2 border rounded-lg font-mono" />
                <input type="number" step="0.01" placeholder="Rate (₹)" value={woForm.rate} onChange={(e) => setWoForm({ ...woForm, rate: e.target.value })} className="p-2 border rounded-lg font-mono" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowWoModal(false)} className="px-4 py-2 border rounded-lg">Cancel</button>
                <button type="submit" className="px-4 py-2 bg-blue-600 text-white font-bold rounded-lg">Create Work Order</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Measurement & Billing Modal */}
      {measureTarget && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4">
            <h3 className="font-black text-base">Measurement &amp; Deductions — {measureTarget.workOrderNumber}</h3>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const res = await fetch("/api/contractors/work-orders", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ action: "RECORD_MEASUREMENT", workOrderId: measureTarget.id, ...mForm }),
                });
                const j = await res.json();
                if (j.success) {
                  setMeasureTarget(null);
                  loadData();
                } else alert(j.error);
              }}
              className="space-y-3 text-xs"
            >
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-bold block mb-1">Completed Qty ({measureTarget.rateBasis}) *</label>
                  <input type="number" step="0.01" required value={mForm.completedQty} onChange={(e) => setMForm({ ...mForm, completedQty: e.target.value })} className="w-full p-2 border rounded-lg font-mono font-bold" />
                </div>
                <div>
                  <label className="font-bold block mb-1">Applied Rate (₹)</label>
                  <input type="number" step="0.01" value={mForm.appliedRate} onChange={(e) => setMForm({ ...mForm, appliedRate: e.target.value })} className="w-full p-2 border rounded-lg font-mono" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-bold block mb-1">Advance Recovery (₹)</label>
                  <input type="number" step="0.01" value={mForm.advanceRecovery} onChange={(e) => setMForm({ ...mForm, advanceRecovery: e.target.value })} className="w-full p-2 border rounded-lg font-mono" />
                </div>
                <div>
                  <label className="font-bold block mb-1">Outward DC Material Ded. (₹)</label>
                  <input type="number" step="0.01" value={mForm.materialDeduction} onChange={(e) => setMForm({ ...mForm, materialDeduction: e.target.value })} className="w-full p-2 border rounded-lg font-mono" />
                </div>
                <div>
                  <label className="font-bold block mb-1">Penalty / Other Ded. (₹)</label>
                  <input type="number" step="0.01" value={mForm.penaltyDeduction} onChange={(e) => setMForm({ ...mForm, penaltyDeduction: e.target.value })} className="w-full p-2 border rounded-lg font-mono" />
                </div>
                <div>
                  <label className="font-bold block mb-1">TDS u/s 194C (₹)</label>
                  <input type="number" step="0.01" value={mForm.tdsAmount} onChange={(e) => setMForm({ ...mForm, tdsAmount: e.target.value })} className="w-full p-2 border rounded-lg font-mono" />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setMeasureTarget(null)} className="px-4 py-2 border rounded-lg">Cancel</button>
                <button type="submit" className="px-4 py-2 bg-emerald-600 text-white font-bold rounded-lg">Post Work Bill</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
