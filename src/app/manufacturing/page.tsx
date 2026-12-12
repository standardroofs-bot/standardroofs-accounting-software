"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Factory, Layers, Plus, X } from "lucide-react";
import { useCrossAccountRefresh } from "@/hooks/useCrossAccountRefresh";
import { formatINR } from "@/lib/decimal";

interface BomLine {
  id: string;
  materialName: string;
  unit: string;
  quantity: number;
  unitCost: number;
}

interface BomItem {
  id: string;
  code: string;
  productName: string;
  unit: string;
  quantity: number;
  lines: BomLine[];
}

interface MoItem {
  id: string;
  orderNumber: string;
  projectName?: string | null;
  qtyToProduce: number;
  status: string;
  bom: { code: string; productName: string; unit: string };
}

export default function ManufacturingPage() {
  const [boms, setBoms] = useState<BomItem[]>([]);
  const [orders, setOrders] = useState<MoItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [bomModal, setBomModal] = useState(false);
  const [orderModal, setOrderModal] = useState(false);
  const [bomForm, setBomForm] = useState({
    productName: "",
    unit: "Sq.Ft",
    quantity: "100",
    materialName: "",
    materialQty: "1",
    materialUnit: "Nos",
    materialCost: "0",
  });
  const [orderForm, setOrderForm] = useState({ bomId: "", projectName: "", qtyToProduce: "100" });

  const loadData = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await fetch("/api/manufacturing", { cache: "no-store" });
      const data = await res.json();
      if (data.success) {
        setBoms(data.boms || []);
        setOrders(data.orders || []);
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useCrossAccountRefresh(() => loadData(true), Boolean(bomModal || orderModal));

  const handleCreateBom = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/manufacturing", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        productName: bomForm.productName,
        unit: bomForm.unit,
        quantity: Number(bomForm.quantity || 1),
        lines: bomForm.materialName.trim()
          ? [{
              materialName: bomForm.materialName,
              unit: bomForm.materialUnit,
              quantity: Number(bomForm.materialQty || 1),
              unitCost: Number(bomForm.materialCost || 0),
            }]
          : [],
      }),
    });
    const data = await res.json();
    if (data.success) {
      setBomModal(false);
      setBomForm({ productName: "", unit: "Sq.Ft", quantity: "100", materialName: "", materialQty: "1", materialUnit: "Nos", materialCost: "0" });
      loadData(true);
    }
  };

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/manufacturing", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "ORDER",
        bomId: orderForm.bomId,
        projectName: orderForm.projectName,
        qtyToProduce: Number(orderForm.qtyToProduce || 1),
      }),
    });
    const data = await res.json();
    if (data.success) {
      setOrderModal(false);
      setOrderForm({ bomId: "", projectName: "", qtyToProduce: "100" });
      loadData(true);
    }
  };

  const handleOrderStatus = async (id: string, status: string) => {
    await fetch("/api/manufacturing", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status }),
    });
    loadData(true);
  };

  return (
    <div className="p-4 md:p-6 space-y-5 max-w-[1600px] mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl md:text-2xl font-black text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Factory className="text-indigo-600" size={22} />
            Roofing Fabrication BOM &amp; Work Orders
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Define Bills of Materials for trusses, purlins &amp; sheets, and schedule fabrication work orders per site.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setBomModal(true)}
            className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-800 flex items-center gap-1.5 cursor-pointer"
          >
            <Layers size={14} /> New BOM
          </button>
          <button
            type="button"
            onClick={() => setOrderModal(true)}
            disabled={boms.length === 0}
            className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Plus size={15} /> New Work Order
          </button>
        </div>
      </div>

      {loading ? (
        <div className="p-8 text-center text-xs text-slate-400">Loading BOMs &amp; work orders...</div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
            <h2 className="text-sm font-extrabold text-slate-900">Bills of Materials ({boms.length})</h2>
            {boms.length === 0 ? (
              <p className="text-xs text-slate-400 py-4">No BOMs created yet.</p>
            ) : (
              <div className="space-y-2.5">
                {boms.map((b) => (
                  <div key={b.id} className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-extrabold text-slate-900">
                        <span className="font-mono text-indigo-600 mr-1.5">{b.code}</span>
                        {b.productName}
                      </span>
                      <span className="text-[11px] font-bold text-slate-500">Base: {b.quantity} {b.unit}</span>
                    </div>
                    {b.lines.length > 0 && (
                      <div className="text-[11px] text-slate-600 space-y-0.5 pt-1 border-t border-slate-200/70">
                        {b.lines.map((l) => (
                          <div key={l.id} className="flex justify-between">
                            <span>• {l.materialName}</span>
                            <span className="font-mono">{l.quantity} {l.unit} ({formatINR(l.unitCost)})</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
            <h2 className="text-sm font-extrabold text-slate-900">Fabrication Work Orders ({orders.length})</h2>
            {orders.length === 0 ? (
              <p className="text-xs text-slate-400 py-4">No work orders scheduled yet.</p>
            ) : (
              <div className="space-y-2.5">
                {orders.map((o) => (
                  <div key={o.id} className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 flex items-center justify-between gap-2 text-xs">
                    <div>
                      <div className="font-extrabold text-slate-900">
                        <span className="font-mono text-indigo-600 mr-1.5">{o.orderNumber}</span>
                        {o.bom.productName}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Qty: {o.qtyToProduce} {o.bom.unit} {o.projectName ? `• Site: ${o.projectName}` : ""}
                      </div>
                    </div>
                    <select
                      value={o.status}
                      onChange={(e) => handleOrderStatus(o.id, e.target.value)}
                      className="px-2 py-1 rounded-lg border border-slate-200 text-[11px] font-bold bg-white"
                    >
                      <option value="PLANNED">Planned</option>
                      <option value="IN_PRODUCTION">In Production</option>
                      <option value="QUALITY_CHECK">Quality Check</option>
                      <option value="DONE">Done</option>
                      <option value="CANCELLED">Cancelled</option>
                    </select>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {bomModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form onSubmit={handleCreateBom} className="bg-white rounded-2xl border border-slate-200 w-full max-w-md p-5 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <h3 className="font-extrabold text-sm">Create Bill of Materials</h3>
              <button type="button" onClick={() => setBomModal(false)} className="text-slate-400 cursor-pointer"><X size={16} /></button>
            </div>
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="col-span-2">
                <label className="font-bold text-slate-600">Finished Assembly / Product *</label>
                <input required value={bomForm.productName} onChange={(e) => setBomForm({ ...bomForm, productName: e.target.value })} placeholder="e.g. Pre-Engineered Roof Truss" className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200" />
              </div>
              <div>
                <label className="font-bold text-slate-600">Base Qty</label>
                <input type="number" value={bomForm.quantity} onChange={(e) => setBomForm({ ...bomForm, quantity: e.target.value })} className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200" />
              </div>
              <div>
                <label className="font-bold text-slate-600">Unit</label>
                <input value={bomForm.unit} onChange={(e) => setBomForm({ ...bomForm, unit: e.target.value })} className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200" />
              </div>
              <div className="col-span-2 pt-1 border-t border-slate-100 font-bold text-slate-500">Primary Raw Material</div>
              <div className="col-span-2">
                <input value={bomForm.materialName} onChange={(e) => setBomForm({ ...bomForm, materialName: e.target.value })} placeholder="e.g. MS Hollow Pipe 50x50mm" className="w-full px-3 py-2 rounded-xl border border-slate-200" />
              </div>
              <div>
                <input type="number" value={bomForm.materialQty} onChange={(e) => setBomForm({ ...bomForm, materialQty: e.target.value })} placeholder="Qty" className="w-full px-3 py-2 rounded-xl border border-slate-200" />
              </div>
              <div>
                <input type="number" value={bomForm.materialCost} onChange={(e) => setBomForm({ ...bomForm, materialCost: e.target.value })} placeholder="Unit Cost ₹" className="w-full px-3 py-2 rounded-xl border border-slate-200" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setBomModal(false)} className="px-3 py-1.5 rounded-xl border text-xs font-bold">Cancel</button>
              <button type="submit" className="px-4 py-1.5 rounded-xl bg-indigo-600 text-white text-xs font-bold cursor-pointer">Save BOM</button>
            </div>
          </form>
        </div>
      )}

      {orderModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form onSubmit={handleCreateOrder} className="bg-white rounded-2xl border border-slate-200 w-full max-w-md p-5 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <h3 className="font-extrabold text-sm">Schedule Fabrication Work Order</h3>
              <button type="button" onClick={() => setOrderModal(false)} className="text-slate-400 cursor-pointer"><X size={16} /></button>
            </div>
            <div className="space-y-2.5 text-xs">
              <div>
                <label className="font-bold text-slate-600">Select BOM *</label>
                <select required value={orderForm.bomId} onChange={(e) => setOrderForm({ ...orderForm, bomId: e.target.value })} className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 bg-white">
                  <option value="">Choose a BOM...</option>
                  {boms.map((b) => (
                    <option key={b.id} value={b.id}>{b.code} · {b.productName}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="font-bold text-slate-600">Target Site / Project</label>
                <input value={orderForm.projectName} onChange={(e) => setOrderForm({ ...orderForm, projectName: e.target.value })} placeholder="e.g. SSM School" className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200" />
              </div>
              <div>
                <label className="font-bold text-slate-600">Quantity to Produce</label>
                <input type="number" value={orderForm.qtyToProduce} onChange={(e) => setOrderForm({ ...orderForm, qtyToProduce: e.target.value })} className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setOrderModal(false)} className="px-3 py-1.5 rounded-xl border text-xs font-bold">Cancel</button>
              <button type="submit" className="px-4 py-1.5 rounded-xl bg-indigo-600 text-white text-xs font-bold cursor-pointer">Create Order</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
