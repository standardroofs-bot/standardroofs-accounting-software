"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Briefcase,
  Building2,
  CheckCircle2,
  MapPin,
  Phone,
  Plus,
  Search,
  Sparkles,
  Trash2,
  TrendingUp,
  UserCheck,
  X,
} from "lucide-react";
import { useCrossAccountRefresh } from "@/hooks/useCrossAccountRefresh";
import { formatINR } from "@/lib/decimal";

interface CrmLead {
  id: string;
  title: string;
  contactName: string;
  phone?: string | null;
  email?: string | null;
  companyName?: string | null;
  siteLocation?: string | null;
  source: string;
  stage: string;
  priority: string;
  estimatedValue: number;
  assignedTo?: string | null;
  notes?: string | null;
  convertedProjId?: string | null;
  createdAt: string;
}

const STAGES = [
  { key: "NEW", label: "New Leads", badge: "bg-slate-100 text-slate-700 border-slate-200" },
  { key: "QUALIFIED", label: "Qualified", badge: "bg-blue-100 text-blue-700 border-blue-200" },
  { key: "SITE_VISIT", label: "Site Visit", badge: "bg-amber-100 text-amber-800 border-amber-200" },
  { key: "QUOTED", label: "Quoted", badge: "bg-indigo-100 text-indigo-700 border-indigo-200" },
  { key: "WON", label: "Won / Project", badge: "bg-emerald-100 text-emerald-800 border-emerald-200" },
  { key: "LOST", label: "Lost", badge: "bg-rose-100 text-rose-700 border-rose-200" },
];

export default function CrmPage() {
  const [leads, setLeads] = useState<CrmLead[]>([]);
  const [summary, setSummary] = useState({ total: 0, pipelineValue: 0, wonValue: 0, wonCount: 0 });
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [stageFilter, setStageFilter] = useState("ALL");
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [form, setForm] = useState({
    title: "",
    contactName: "",
    phone: "",
    email: "",
    companyName: "",
    siteLocation: "",
    source: "DIRECT",
    priority: "MEDIUM",
    estimatedValue: "",
    notes: "",
  });

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3200);
  };

  const loadLeads = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const params = new URLSearchParams();
      if (stageFilter !== "ALL") params.set("stage", stageFilter);
      if (search.trim()) params.set("search", search.trim());
      const res = await fetch(`/api/crm?${params.toString()}`, { cache: "no-store" });
      const data = await res.json();
      if (data.success) {
        setLeads(data.leads || []);
        if (data.summary) setSummary(data.summary);
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [stageFilter, search]);

  useEffect(() => {
    loadLeads();
  }, [loadLeads]);

  useCrossAccountRefresh(() => loadLeads(true), modalOpen);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/crm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          estimatedValue: Number(form.estimatedValue || 0),
        }),
      });
      const data = await res.json();
      if (data.success) {
        setModalOpen(false);
        setForm({
          title: "",
          contactName: "",
          phone: "",
          email: "",
          companyName: "",
          siteLocation: "",
          source: "DIRECT",
          priority: "MEDIUM",
          estimatedValue: "",
          notes: "",
        });
        showToast("Lead added to CRM pipeline");
        loadLeads(true);
      } else {
        showToast(data.error || "Failed to add lead");
      }
    } finally {
      setSaving(false);
    }
  };

  const handleStageChange = async (id: string, stage: string) => {
    const res = await fetch("/api/crm", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, stage }),
    });
    const data = await res.json();
    if (data.success) {
      showToast(`Moved to ${stage}`);
      loadLeads(true);
    }
  };

  const handleConvertToProject = async (lead: CrmLead) => {
    const res = await fetch("/api/crm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "convert_to_project", id: lead.id }),
    });
    const data = await res.json();
    if (data.success) {
      showToast(`Converted "${lead.title}" to active Site/Project`);
      loadLeads(true);
    } else {
      showToast(data.error || "Conversion failed");
    }
  };

  const handleDelete = async (id: string) => {
    const res = await fetch(`/api/crm?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    const data = await res.json();
    if (data.success) {
      showToast("Lead removed");
      loadLeads(true);
    }
  };

  return (
    <div className="p-4 md:p-6 space-y-5 max-w-[1600px] mx-auto">
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-bold shadow-xl">
          {toast}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl md:text-2xl font-black text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <TrendingUp className="text-blue-600" size={22} />
            Standard CRM &amp; Roofing Lead Pipeline
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Track inquiries, site visits, quotes, and convert won deals directly into Standard Sites.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/estimates"
            className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            Open Quotes
          </Link>
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
          >
            <Plus size={15} /> New Lead
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 p-4">
          <div className="text-[11px] font-bold uppercase text-slate-400">Total Leads</div>
          <div className="text-2xl font-black text-slate-900 dark:text-slate-100 mt-1">{summary.total}</div>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 p-4">
          <div className="text-[11px] font-bold uppercase text-slate-400">Active Pipeline</div>
          <div className="text-2xl font-black text-blue-600 mt-1">{formatINR(summary.pipelineValue)}</div>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 p-4">
          <div className="text-[11px] font-bold uppercase text-slate-400">Won Deals</div>
          <div className="text-2xl font-black text-emerald-600 mt-1">{summary.wonCount}</div>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 p-4">
          <div className="text-[11px] font-bold uppercase text-slate-400">Won Value</div>
          <div className="text-2xl font-black text-emerald-700 mt-1">{formatINR(summary.wonValue)}</div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-slate-900 p-3 rounded-2xl border border-slate-200">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setStageFilter("ALL")}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
              stageFilter === "ALL" ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600"
            }`}
          >
            All Stages
          </button>
          {STAGES.map((st) => (
            <button
              key={st.key}
              type="button"
              onClick={() => setStageFilter(st.key)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                stageFilter === st.key ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-600"
              }`}
            >
              {st.label}
            </button>
          ))}
        </div>
        <div className="relative">
          <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search lead, client, site..."
            className="pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 text-xs w-60 bg-slate-50"
          />
        </div>
      </div>

      {loading ? (
        <div className="p-8 text-center text-xs text-slate-400">Loading CRM pipeline...</div>
      ) : leads.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-2">
          <Sparkles className="mx-auto text-blue-500" size={28} />
          <div className="text-sm font-bold text-slate-700">No leads yet</div>
          <p className="text-xs text-slate-400">Click &ldquo;New Lead&rdquo; to start tracking roofing inquiries and site visits.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {leads.map((lead) => {
            const stMeta = STAGES.find((s) => s.key === lead.stage) || STAGES[0];
            return (
              <div
                key={lead.id}
                className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 p-4 space-y-3 shadow-2xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className={`inline-block text-[10px] font-black px-2 py-0.5 rounded-full border ${stMeta.badge}`}>
                      {stMeta.label}
                    </span>
                    <h3 className="font-extrabold text-sm text-slate-900 dark:text-slate-100 mt-1.5">
                      {lead.title}
                    </h3>
                  </div>
                  <div className="text-right">
                    <div className="text-sm font-black text-blue-600">{formatINR(lead.estimatedValue)}</div>
                    <div className="text-[10px] font-bold text-slate-400">{lead.priority}</div>
                  </div>
                </div>

                <div className="space-y-1 text-xs text-slate-600">
                  <div className="flex items-center gap-1.5">
                    <UserCheck size={13} className="text-slate-400" />
                    <span className="font-semibold">{lead.contactName}</span>
                    {lead.companyName && <span className="text-slate-400">• {lead.companyName}</span>}
                  </div>
                  {lead.phone && (
                    <div className="flex items-center gap-1.5">
                      <Phone size={13} className="text-slate-400" />
                      <span>{lead.phone}</span>
                    </div>
                  )}
                  {lead.siteLocation && (
                    <div className="flex items-center gap-1.5">
                      <MapPin size={13} className="text-slate-400" />
                      <span>{lead.siteLocation}</span>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                  <select
                    value={lead.stage}
                    onChange={(e) => handleStageChange(lead.id, e.target.value)}
                    className="px-2 py-1 rounded-lg border border-slate-200 text-[11px] font-bold bg-slate-50"
                  >
                    {STAGES.map((s) => (
                      <option key={s.key} value={s.key}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                  <div className="flex items-center gap-1.5">
                    {!lead.convertedProjId ? (
                      <button
                        type="button"
                        onClick={() => handleConvertToProject(lead)}
                        className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <Briefcase size={12} /> Convert to Site
                      </button>
                    ) : (
                      <Link
                        href="/projects"
                        className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-bold flex items-center gap-1"
                      >
                        <CheckCircle2 size={12} /> Active Site
                      </Link>
                    )}
                    <button
                      type="button"
                      onClick={() => handleDelete(lead.id)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                      title="Delete lead"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleCreate}
            className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 w-full max-w-lg p-5 space-y-3 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <h3 className="font-extrabold text-sm flex items-center gap-1.5">
                <Building2 size={16} className="text-blue-600" /> Add New CRM Lead
              </h3>
              <button type="button" onClick={() => setModalOpen(false)} className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer">
                <X size={16} />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="col-span-2">
                <label className="font-bold text-slate-600">Project / Lead Title *</label>
                <input
                  required
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="e.g. 18,000 Sq.Ft Industrial Shed Roofing"
                  className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
              <div>
                <label className="font-bold text-slate-600">Contact Name *</label>
                <input
                  required
                  value={form.contactName}
                  onChange={(e) => setForm({ ...form, contactName: e.target.value })}
                  className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
              <div>
                <label className="font-bold text-slate-600">Phone</label>
                <input
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
              <div>
                <label className="font-bold text-slate-600">Company / Client</label>
                <input
                  value={form.companyName}
                  onChange={(e) => setForm({ ...form, companyName: e.target.value })}
                  className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
              <div>
                <label className="font-bold text-slate-600">Site Location</label>
                <input
                  value={form.siteLocation}
                  onChange={(e) => setForm({ ...form, siteLocation: e.target.value })}
                  placeholder="Erode / Salem / Tiruppur"
                  className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
              <div>
                <label className="font-bold text-slate-600">Estimated Value (₹)</label>
                <input
                  type="number"
                  value={form.estimatedValue}
                  onChange={(e) => setForm({ ...form, estimatedValue: e.target.value })}
                  className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
              <div>
                <label className="font-bold text-slate-600">Priority</label>
                <select
                  value={form.priority}
                  onChange={(e) => setForm({ ...form, priority: e.target.value })}
                  className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                >
                  <option value="LOW">Low</option>
                  <option value="MEDIUM">Medium</option>
                  <option value="HIGH">High</option>
                  <option value="URGENT">Urgent</option>
                </select>
              </div>
              <div className="col-span-2">
                <label className="font-bold text-slate-600">Notes</label>
                <textarea
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setModalOpen(false)} className="px-3 py-1.5 rounded-xl border text-xs font-bold">
                Cancel
              </button>
              <button type="submit" disabled={saving} className="px-4 py-1.5 rounded-xl bg-blue-600 text-white text-xs font-bold cursor-pointer">
                {saving ? "Saving..." : "Create Lead"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
