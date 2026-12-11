"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Save, Users, FileText, ShieldCheck, CheckCircle2, AlertCircle, ExternalLink } from "lucide-react";

interface WorkerRecord {
  id: string;
  employeeCode: string;
  name: string;
  category: string;
  designation?: string | null;
  dob?: string | null;
  fatherName?: string | null;
  maritalStatus?: string | null;
  spouseName?: string | null;
  kidsCount?: number | null;
  kidsDetails?: string | null;
  policySigned?: boolean;
  policySignedAt?: string | null;
  primaryResponsibilities?: string | null;
  workTiming?: string | null;
  timingCalendarNotes?: string | null;
  bonusPolicyNote?: string | null;
}

export default function EmployeeHrMasterTab() {
  const [workers, setWorkers] = useState<WorkerRecord[]>([]);
  const [activeCategoryTab, setActiveCategoryTab] = useState<"OFFICE_STAFF" | "TAMIL_LABOUR" | "HINDI_LABOUR">("OFFICE_STAFF");
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [hrForm, setHrForm] = useState({
    name: "",
    employeeCode: "",
    dob: "",
    fatherName: "",
    maritalStatus: "Single" as "Single" | "Married",
    spouseName: "",
    kidsCount: 0,
    kidsDetails: "",
    policySigned: false,
    policySignedAt: "",
    primaryResponsibilities: "",
    workTiming: "09:00 AM – 06:30 PM",
    timingCalendarNotes: "",
    bonusPolicyNote: "",
  });

  const loadWorkers = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/labour?status=ALL", { cache: "no-store" });
      const data = await res.json();
      if (data.success && Array.isArray(data.labourers)) {
        setWorkers(data.labourers);
        if (!selectedId && data.labourers.length > 0) {
          selectWorker(data.labourers[0]);
        } else if (selectedId) {
          const found = data.labourers.find((w: WorkerRecord) => w.id === selectedId);
          if (found) selectWorker(found);
        }
      }
    } catch (err) {
      console.error("Failed to load workers for HR Master:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadWorkers();
  }, []);

  const selectWorker = (w: WorkerRecord) => {
    setSelectedId(w.id);
    const ms = w.maritalStatus === "Married" ? "Married" : "Single";
    setHrForm({
      name: w.name || "",
      employeeCode: w.employeeCode || "",
      dob: w.dob || "",
      fatherName: w.fatherName || "",
      maritalStatus: ms,
      spouseName: ms === "Single" ? "" : w.spouseName || "",
      kidsCount: ms === "Single" ? 0 : Number(w.kidsCount || 0),
      kidsDetails: ms === "Single" ? "" : w.kidsDetails || "",
      policySigned: Boolean(w.policySigned),
      policySignedAt: w.policySignedAt ? String(w.policySignedAt).split("T")[0] : "",
      primaryResponsibilities: w.primaryResponsibilities || "",
      workTiming: w.workTiming || "09:00 AM – 06:30 PM",
      timingCalendarNotes: w.timingCalendarNotes || "",
      bonusPolicyNote: w.bonusPolicyNote || "",
    });
    setMsg(null);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedId) return;
    setSaving(true);
    setMsg(null);
    try {
      const payload = {
        id: selectedId,
        name: hrForm.name,
        dob: hrForm.dob,
        fatherName: hrForm.fatherName,
        maritalStatus: hrForm.maritalStatus,
        spouseName: hrForm.maritalStatus === "Single" ? null : hrForm.spouseName,
        kidsCount: hrForm.maritalStatus === "Single" ? 0 : Number(hrForm.kidsCount) || 0,
        kidsDetails: hrForm.maritalStatus === "Single" ? null : hrForm.kidsDetails,
        policySigned: hrForm.policySigned,
        primaryResponsibilities: hrForm.primaryResponsibilities,
        workTiming: hrForm.workTiming,
        timingCalendarNotes: hrForm.timingCalendarNotes,
        bonusPolicyNote: hrForm.bonusPolicyNote,
      };
      const res = await fetch("/api/labour", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (data.success) {
        setMsg({ type: "ok", text: `Saved HR Master & Appointment Letter settings for ${hrForm.name}.` });
        await loadWorkers();
      } else {
        setMsg({ type: "err", text: data.error || "Failed to save HR Master settings." });
      }
    } catch (err: any) {
      setMsg({ type: "err", text: err?.message || "Failed to save." });
    } finally {
      setSaving(false);
    }
  };

  const officeWorkers = workers.filter((w) => w.category === "OFFICE_STAFF");
  const tamilWorkers = workers.filter((w) => w.category === "TAMIL_LABOUR");
  const hindiWorkers = workers.filter((w) => w.category === "HINDI_LABOUR");

  const tabWorkers =
    activeCategoryTab === "OFFICE_STAFF"
      ? officeWorkers
      : activeCategoryTab === "TAMIL_LABOUR"
      ? tamilWorkers
      : hindiWorkers;

  const filteredWorkers = tabWorkers.filter((w) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      w.name.toLowerCase().includes(q) ||
      (w.employeeCode || "").toLowerCase().includes(q) ||
      (w.designation || "").toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-2xs">
        <div>
          <h2 className="text-sm font-extrabold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Users className="w-4 h-4 text-indigo-600" />
            Employee &amp; HR Master Profile Settings
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Manage personal/family profile, policy signature status, and appointment letter terms (separated from Field Workforce operations).
          </p>
        </div>
        <Link
          href="/people/appointment-letter"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-xs font-bold transition"
        >
          <FileText className="w-3.5 h-3.5" />
          <span>Open Appointment Letter Generator</span>
          <ExternalLink className="w-3 h-3" />
        </Link>
      </div>

      {msg && (
        <div
          className={`p-3 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
            msg.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          {msg.type === "ok" ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
          <span>{msg.text}</span>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {[
          { key: "OFFICE_STAFF" as const, label: "Office Staff", count: officeWorkers.length },
          { key: "TAMIL_LABOUR" as const, label: "Tamil Labours", count: tamilWorkers.length },
          { key: "HINDI_LABOUR" as const, label: "Hindi Labours", count: hindiWorkers.length },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => {
              setActiveCategoryTab(tab.key);
              setSearch("");
              const firstInTab = workers.find((w) => w.category === tab.key);
              if (firstInTab) selectWorker(firstInTab);
            }}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition cursor-pointer flex items-center gap-2 ${
              activeCategoryTab === tab.key
                ? "bg-indigo-600 text-white border-indigo-600 shadow-xs"
                : "bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-50"
            }`}
          >
            <span>{tab.label}</span>
            <span
              className={`px-1.5 py-0.5 rounded-full text-[10px] font-black ${
                activeCategoryTab === tab.key ? "bg-white/20 text-white" : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
              }`}
            >
              {tab.count}
            </span>
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Employee Selector */}
        <div className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search employee name or SRE/SRL code..."
            className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs outline-none focus:ring-1 focus:ring-indigo-500"
          />
          <div className="max-h-[460px] overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
            {loading ? (
              <div className="py-8 text-center text-xs text-slate-400">Loading workforce...</div>
            ) : filteredWorkers.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">No matching employees.</div>
            ) : (
              filteredWorkers.map((w) => (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => selectWorker(w)}
                  className={`w-full text-left px-3 py-2.5 transition flex items-center justify-between gap-2 cursor-pointer ${
                    selectedId === w.id
                      ? "bg-indigo-50 dark:bg-indigo-950/40 text-indigo-900 dark:text-indigo-100"
                      : "hover:bg-slate-50 dark:hover:bg-slate-800/50"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="font-bold text-xs truncate">{w.name}</div>
                    <div className="text-[11px] text-slate-500 font-mono truncate">
                      {w.employeeCode} • {w.designation || w.category}
                    </div>
                  </div>
                  {w.policySigned && (
                    <span className="shrink-0 text-[10px] px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold">
                      Policy OK
                    </span>
                  )}
                </button>
              ))
            )}
          </div>
        </div>

        {/* Right: HR Master Form */}
        <form
          onSubmit={handleSave}
          className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5 text-xs"
        >
          {!selectedId ? (
            <div className="py-12 text-center text-slate-400">Select an employee from the left list.</div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Employee Number (Admin Locked)
                  </label>
                  <input
                    type="text"
                    readOnly
                    value={hrForm.employeeCode}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 font-mono font-bold text-slate-500 cursor-not-allowed"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Full Name</label>
                  <input
                    type="text"
                    required
                    value={hrForm.name}
                    onChange={(e) => setHrForm({ ...hrForm, name: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-semibold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Date of Birth</label>
                  <input
                    type="date"
                    value={hrForm.dob}
                    onChange={(e) => setHrForm({ ...hrForm, dob: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Father / Guardian Name</label>
                  <input
                    type="text"
                    value={hrForm.fatherName}
                    onChange={(e) => setHrForm({ ...hrForm, fatherName: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                  />
                </div>
              </div>

              {/* Marital Status + Conditional Spouse & Kids */}
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-extrabold text-slate-800 dark:text-slate-200">Personal &amp; Family Details</span>
                  <div className="flex items-center gap-2">
                    {(["Single", "Married"] as const).map((status) => (
                      <button
                        key={status}
                        type="button"
                        onClick={() =>
                          setHrForm((prev) => ({
                            ...prev,
                            maritalStatus: status,
                            ...(status === "Single"
                              ? { spouseName: "", kidsCount: 0, kidsDetails: "" }
                              : {}),
                          }))
                        }
                        className={`px-3 py-1 rounded-lg font-bold border transition cursor-pointer ${
                          hrForm.maritalStatus === status
                            ? "bg-indigo-600 text-white border-indigo-600"
                            : "bg-white dark:bg-slate-900 text-slate-600 border-slate-200 dark:border-slate-700"
                        }`}
                      >
                        {status}
                      </button>
                    ))}
                  </div>
                </div>

                {hrForm.maritalStatus === "Married" && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                    <div>
                      <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Spouse Name</label>
                      <input
                        type="text"
                        value={hrForm.spouseName}
                        onChange={(e) => setHrForm({ ...hrForm, spouseName: e.target.value })}
                        placeholder="Spouse full name"
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Kids Count</label>
                      <input
                        type="number"
                        min={0}
                        value={hrForm.kidsCount}
                        onChange={(e) => setHrForm({ ...hrForm, kidsCount: Number(e.target.value) || 0 })}
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Kids Details</label>
                      <input
                        type="text"
                        value={hrForm.kidsDetails}
                        onChange={(e) => setHrForm({ ...hrForm, kidsDetails: e.target.value })}
                        placeholder="Names / ages"
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Policy Signed */}
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <ShieldCheck className="w-5 h-5 text-emerald-600 shrink-0" />
                  <div>
                    <div className="font-bold text-slate-800 dark:text-slate-200">Company Policy Document Signed</div>
                    <div className="text-[11px] text-slate-500">
                      {hrForm.policySignedAt
                        ? `Signed on ${hrForm.policySignedAt}`
                        : "Track signed HR & Safety policy acknowledgement"}
                    </div>
                  </div>
                </div>
                <label className="inline-flex items-center gap-2 cursor-pointer font-bold">
                  <input
                    type="checkbox"
                    checked={hrForm.policySigned}
                    onChange={(e) => setHrForm({ ...hrForm, policySigned: e.target.checked })}
                    className="w-4 h-4 rounded accent-indigo-600"
                  />
                  <span>{hrForm.policySigned ? "Signed" : "Pending"}</span>
                </label>
              </div>

              {/* Appointment Letter Terms */}
              <div className="space-y-3">
                <h3 className="font-extrabold text-slate-800 dark:text-slate-200 uppercase text-[11px] tracking-wider">
                  Appointment Letter Terms
                </h3>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Primary Responsibilities
                  </label>
                  <textarea
                    rows={3}
                    value={hrForm.primaryResponsibilities}
                    onChange={(e) => setHrForm({ ...hrForm, primaryResponsibilities: e.target.value })}
                    placeholder="Key duties and operational deliverables..."
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Work Timing</label>
                    <input
                      type="text"
                      value={hrForm.workTiming}
                      onChange={(e) => setHrForm({ ...hrForm, workTiming: e.target.value })}
                      placeholder="e.g. 09:00 AM – 06:30 PM"
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Paid / Unpaid Leave Calendar
                    </label>
                    <input
                      type="text"
                      value={hrForm.timingCalendarNotes}
                      onChange={(e) => setHrForm({ ...hrForm, timingCalendarNotes: e.target.value })}
                      placeholder="e.g. 12 Paid Leaves / yr, Sundays off"
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                    />
                  </div>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Performance-Based Bonus Policy
                  </label>
                  <textarea
                    rows={2}
                    value={hrForm.bonusPolicyNote}
                    onChange={(e) => setHrForm({ ...hrForm, bonusPolicyNote: e.target.value })}
                    placeholder="Annual / milestone performance bonus terms..."
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                  />
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold flex items-center gap-2 shadow-xs disabled:opacity-50 cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  <span>{saving ? "Saving..." : "Save Employee HR Master"}</span>
                </button>
              </div>
            </>
          )}
        </form>
      </div>
    </div>
  );
}
