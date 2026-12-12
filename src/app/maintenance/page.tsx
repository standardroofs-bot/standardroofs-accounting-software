"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Plus, Trash2, Wrench, X } from "lucide-react";
import { useCrossAccountRefresh } from "@/hooks/useCrossAccountRefresh";
import { formatINR } from "@/lib/decimal";

interface TicketItem {
  id: string;
  ticketNumber: string;
  title: string;
  ticketType: string;
  priority: string;
  status: string;
  machineName?: string | null;
  siteLocation?: string | null;
  assignedTo?: string | null;
  scheduledDate?: string | null;
  estimatedCost: number;
}

export default function MaintenancePage() {
  const [tickets, setTickets] = useState<TicketItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    title: "",
    ticketType: "PREVENTIVE",
    priority: "MEDIUM",
    machineName: "",
    siteLocation: "",
    assignedTo: "",
    scheduledDate: "",
    estimatedCost: "",
  });

  const loadTickets = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await fetch("/api/maintenance", { cache: "no-store" });
      const data = await res.json();
      if (data.success) setTickets(data.tickets || []);
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTickets();
  }, [loadTickets]);

  useCrossAccountRefresh(() => loadTickets(true), modalOpen);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/maintenance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...form, estimatedCost: Number(form.estimatedCost || 0) }),
    });
    const data = await res.json();
    if (data.success) {
      setModalOpen(false);
      setForm({
        title: "",
        ticketType: "PREVENTIVE",
        priority: "MEDIUM",
        machineName: "",
        siteLocation: "",
        assignedTo: "",
        scheduledDate: "",
        estimatedCost: "",
      });
      loadTickets(true);
    }
  };

  const handleStatus = async (id: string, status: string) => {
    await fetch("/api/maintenance", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status }),
    });
    loadTickets(true);
  };

  const handleDelete = async (id: string) => {
    await fetch(`/api/maintenance?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    loadTickets(true);
  };

  return (
    <div className="p-4 md:p-6 space-y-5 max-w-[1600px] mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl md:text-2xl font-black text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Wrench className="text-amber-600" size={22} />
            Equipment Maintenance &amp; Support Tickets
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Preventive machine servicing, breakdown repairs, and site warranty support tickets.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
        >
          <Plus size={15} /> Log Ticket
        </button>
      </div>

      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-xs text-slate-400">Loading maintenance tickets...</div>
        ) : tickets.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-400">No maintenance or support tickets logged yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-[10.5px] uppercase font-bold text-slate-500">
                <tr>
                  <th className="py-2.5 px-3">Ticket #</th>
                  <th className="py-2.5 px-3">Title</th>
                  <th className="py-2.5 px-3">Type</th>
                  <th className="py-2.5 px-3">Machine / Site</th>
                  <th className="py-2.5 px-3">Assigned</th>
                  <th className="py-2.5 px-3">Est. Cost</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {tickets.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-3 font-mono font-bold text-slate-700">{t.ticketNumber}</td>
                    <td className="py-2.5 px-3 font-bold text-slate-900">{t.title}</td>
                    <td className="py-2.5 px-3">
                      <span className="px-2 py-0.5 rounded-full bg-slate-100 text-[10px] font-bold">{t.ticketType}</span>
                    </td>
                    <td className="py-2.5 px-3 text-slate-600">{[t.machineName, t.siteLocation].filter(Boolean).join(" • ") || "—"}</td>
                    <td className="py-2.5 px-3 text-slate-600">{t.assignedTo || "—"}</td>
                    <td className="py-2.5 px-3 font-bold">{formatINR(t.estimatedCost)}</td>
                    <td className="py-2.5 px-3">
                      <select
                        value={t.status}
                        onChange={(e) => handleStatus(t.id, e.target.value)}
                        className="px-2 py-1 rounded-lg border border-slate-200 text-[11px] font-bold bg-white"
                      >
                        <option value="OPEN">Open</option>
                        <option value="IN_PROGRESS">In Progress</option>
                        <option value="RESOLVED">Resolved</option>
                        <option value="CLOSED">Closed</option>
                      </select>
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <button type="button" onClick={() => handleDelete(t.id)} className="text-slate-400 hover:text-rose-600 cursor-pointer">
                        <Trash2 size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form onSubmit={handleCreate} className="bg-white rounded-2xl border border-slate-200 w-full max-w-md p-5 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <h3 className="font-extrabold text-sm">Log Maintenance / Support Ticket</h3>
              <button type="button" onClick={() => setModalOpen(false)} className="text-slate-400 cursor-pointer">
                <X size={16} />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="col-span-2">
                <label className="font-bold text-slate-600">Title *</label>
                <input
                  required
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="e.g. Roll Former Machine Bearing Service"
                  className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
              <div>
                <label className="font-bold text-slate-600">Type</label>
                <select
                  value={form.ticketType}
                  onChange={(e) => setForm({ ...form, ticketType: e.target.value })}
                  className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                >
                  <option value="PREVENTIVE">Preventive</option>
                  <option value="CORRECTIVE">Corrective</option>
                  <option value="SUPPORT_TICKET">Support Ticket</option>
                </select>
              </div>
              <div>
                <label className="font-bold text-slate-600">Est. Cost (₹)</label>
                <input
                  type="number"
                  value={form.estimatedCost}
                  onChange={(e) => setForm({ ...form, estimatedCost: e.target.value })}
                  className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
              <div>
                <label className="font-bold text-slate-600">Machine / Equipment</label>
                <input
                  value={form.machineName}
                  onChange={(e) => setForm({ ...form, machineName: e.target.value })}
                  className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
              <div>
                <label className="font-bold text-slate-600">Site Location</label>
                <input
                  value={form.siteLocation}
                  onChange={(e) => setForm({ ...form, siteLocation: e.target.value })}
                  className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setModalOpen(false)} className="px-3 py-1.5 rounded-xl border text-xs font-bold">
                Cancel
              </button>
              <button type="submit" className="px-4 py-1.5 rounded-xl bg-amber-600 text-white text-xs font-bold cursor-pointer">
                Create Ticket
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
