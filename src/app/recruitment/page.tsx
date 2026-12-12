"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Briefcase, CheckCircle2, Plus, UserPlus, Users, X } from "lucide-react";
import { useCrossAccountRefresh } from "@/hooks/useCrossAccountRefresh";

interface Applicant {
  id: string;
  name: string;
  phone?: string | null;
  email?: string | null;
  experience?: string | null;
  expectedPay?: number | null;
  stage: string;
  hiredEmpId?: string | null;
}

interface JobOpening {
  id: string;
  title: string;
  department: string;
  category: string;
  location: string;
  openings: number;
  salaryRange?: string | null;
  status: string;
  applicants: Applicant[];
}

const STAGES = ["APPLIED", "SCREENING", "INTERVIEW", "OFFERED", "HIRED", "REJECTED"];

export default function RecruitmentPage() {
  const [openings, setOpenings] = useState<JobOpening[]>([]);
  const [loading, setLoading] = useState(true);
  const [jobModalOpen, setJobModalOpen] = useState(false);
  const [appModalJobId, setAppModalJobId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [jobForm, setJobForm] = useState({
    title: "",
    department: "Site Operations",
    category: "OFFICE_STAFF",
    location: "Erode",
    openings: "1",
    salaryRange: "",
  });
  const [appForm, setAppForm] = useState({
    name: "",
    phone: "",
    email: "",
    experience: "",
    expectedPay: "",
  });

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3200);
  };

  const loadData = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await fetch("/api/recruitment", { cache: "no-store" });
      const data = await res.json();
      if (data.success) setOpenings(data.openings || []);
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useCrossAccountRefresh(() => loadData(true), Boolean(jobModalOpen || appModalJobId));

  const handleCreateJob = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/recruitment", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...jobForm, openings: Number(jobForm.openings || 1) }),
    });
    const data = await res.json();
    if (data.success) {
      setJobModalOpen(false);
      setJobForm({ title: "", department: "Site Operations", category: "OFFICE_STAFF", location: "Erode", openings: "1", salaryRange: "" });
      showToast("Job opening posted");
      loadData(true);
    }
  };

  const handleCreateApplicant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!appModalJobId) return;
    const res = await fetch("/api/recruitment", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "APPLICANT",
        jobOpeningId: appModalJobId,
        ...appForm,
        expectedPay: appForm.expectedPay ? Number(appForm.expectedPay) : undefined,
      }),
    });
    const data = await res.json();
    if (data.success) {
      setAppModalJobId(null);
      setAppForm({ name: "", phone: "", email: "", experience: "", expectedPay: "" });
      showToast("Applicant added");
      loadData(true);
    }
  };

  const handleStage = async (id: string, stage: string) => {
    await fetch("/api/recruitment", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "APPLICANT", id, stage }),
    });
    loadData(true);
  };

  const handleHire = async (applicant: Applicant) => {
    const res = await fetch("/api/recruitment", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "hire", applicantId: applicant.id }),
    });
    const data = await res.json();
    if (data.success) {
      showToast(`${applicant.name} hired into Standard People (${data.employee?.employeeCode || "New Code"})`);
      loadData(true);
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
            <Users className="text-emerald-600" size={22} />
            Recruitment &amp; Hiring (ATS)
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Post job openings, track interview stages, and hire candidates directly into Standard People (SRE-/SRL-).
          </p>
        </div>
        <button
          type="button"
          onClick={() => setJobModalOpen(true)}
          className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
        >
          <Plus size={15} /> Post Job Opening
        </button>
      </div>

      {loading ? (
        <div className="p-8 text-center text-xs text-slate-400">Loading recruitment pipeline...</div>
      ) : openings.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-xs text-slate-400">
          No job openings posted yet. Click &ldquo;Post Job Opening&rdquo; to begin hiring.
        </div>
      ) : (
        <div className="space-y-4">
          {openings.map((job) => (
            <div key={job.id} className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                <div>
                  <div className="flex items-center gap-2">
                    <Briefcase size={15} className="text-emerald-600" />
                    <h3 className="font-extrabold text-sm text-slate-900">{job.title}</h3>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                      {job.category}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    {job.department} • {job.location} • {job.openings} opening(s) {job.salaryRange ? `• ${job.salaryRange}` : ""}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setAppModalJobId(job.id)}
                  className="px-3 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <UserPlus size={13} /> Add Candidate
                </button>
              </div>

              {job.applicants.length === 0 ? (
                <div className="text-xs text-slate-400 py-2">No candidates yet for this role.</div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {job.applicants.map((a) => (
                    <div key={a.id} className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2 text-xs">
                      <div className="flex items-start justify-between">
                        <div>
                          <div className="font-extrabold text-slate-900">{a.name}</div>
                          <div className="text-[11px] text-slate-500">{[a.phone, a.experience].filter(Boolean).join(" • ") || "No contact"}</div>
                        </div>
                        {a.expectedPay && <span className="font-bold text-emerald-700">₹{a.expectedPay.toLocaleString("en-IN")}</span>}
                      </div>
                      <div className="flex items-center justify-between gap-2 pt-1">
                        <select
                          value={a.stage}
                          onChange={(e) => handleStage(a.id, e.target.value)}
                          className="px-2 py-1 rounded-lg border border-slate-200 text-[11px] font-bold bg-white"
                        >
                          {STAGES.map((s) => (
                            <option key={s} value={s}>{s}</option>
                          ))}
                        </select>
                        {!a.hiredEmpId ? (
                          <button
                            type="button"
                            onClick={() => handleHire(a)}
                            className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer"
                          >
                            Hire to People
                          </button>
                        ) : (
                          <span className="px-2 py-0.5 rounded-lg bg-emerald-100 text-emerald-800 text-[10.5px] font-bold flex items-center gap-1">
                            <CheckCircle2 size={11} /> Hired
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {jobModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form onSubmit={handleCreateJob} className="bg-white rounded-2xl border border-slate-200 w-full max-w-md p-5 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <h3 className="font-extrabold text-sm">Post Job Opening</h3>
              <button type="button" onClick={() => setJobModalOpen(false)} className="text-slate-400 cursor-pointer"><X size={16} /></button>
            </div>
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="col-span-2">
                <label className="font-bold text-slate-600">Role Title *</label>
                <input required value={jobForm.title} onChange={(e) => setJobForm({ ...jobForm, title: e.target.value })} placeholder="e.g. Site Welder / Site Supervisor" className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200" />
              </div>
              <div>
                <label className="font-bold text-slate-600">Category</label>
                <select value={jobForm.category} onChange={(e) => setJobForm({ ...jobForm, category: e.target.value })} className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 bg-white">
                  <option value="OFFICE_STAFF">Office Staff (SRE-)</option>
                  <option value="TAMIL_LABOUR">Tamil Labour (SRL-)</option>
                  <option value="HINDI_LABOUR">Hindi Labour (SRL-)</option>
                </select>
              </div>
              <div>
                <label className="font-bold text-slate-600">Openings</label>
                <input type="number" min={1} value={jobForm.openings} onChange={(e) => setJobForm({ ...jobForm, openings: e.target.value })} className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200" />
              </div>
              <div>
                <label className="font-bold text-slate-600">Department</label>
                <input value={jobForm.department} onChange={(e) => setJobForm({ ...jobForm, department: e.target.value })} className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200" />
              </div>
              <div>
                <label className="font-bold text-slate-600">Salary / Wage Range</label>
                <input value={jobForm.salaryRange} onChange={(e) => setJobForm({ ...jobForm, salaryRange: e.target.value })} placeholder="₹900/day or ₹25k/mo" className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setJobModalOpen(false)} className="px-3 py-1.5 rounded-xl border text-xs font-bold">Cancel</button>
              <button type="submit" className="px-4 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold cursor-pointer">Post Job</button>
            </div>
          </form>
        </div>
      )}

      {appModalJobId && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form onSubmit={handleCreateApplicant} className="bg-white rounded-2xl border border-slate-200 w-full max-w-md p-5 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <h3 className="font-extrabold text-sm">Add Candidate</h3>
              <button type="button" onClick={() => setAppModalJobId(null)} className="text-slate-400 cursor-pointer"><X size={16} /></button>
            </div>
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="col-span-2">
                <label className="font-bold text-slate-600">Candidate Name *</label>
                <input required value={appForm.name} onChange={(e) => setAppForm({ ...appForm, name: e.target.value })} className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200" />
              </div>
              <div>
                <label className="font-bold text-slate-600">Phone</label>
                <input value={appForm.phone} onChange={(e) => setAppForm({ ...appForm, phone: e.target.value })} className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200" />
              </div>
              <div>
                <label className="font-bold text-slate-600">Expected Pay (₹)</label>
                <input type="number" value={appForm.expectedPay} onChange={(e) => setAppForm({ ...appForm, expectedPay: e.target.value })} className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200" />
              </div>
              <div className="col-span-2">
                <label className="font-bold text-slate-600">Experience</label>
                <input value={appForm.experience} onChange={(e) => setAppForm({ ...appForm, experience: e.target.value })} placeholder="e.g. 4 yrs roofing & truss welding" className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setAppModalJobId(null)} className="px-3 py-1.5 rounded-xl border text-xs font-bold">Cancel</button>
              <button type="submit" className="px-4 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer">Save Candidate</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
