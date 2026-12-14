"use client";

import React, { useState, useEffect, useMemo } from "react";
import { X, Search, Users2, RefreshCw, CheckCircle2, PauseCircle } from "lucide-react";

interface RosterWorker {
  id: string;
  name: string;
  employeeCode: string;
  category: string;
  designation?: string | null;
  role?: string | null;
  isActive?: boolean;
  employmentStatus?: string;
  isContractorRecord?: boolean;
}

interface RosterManagerDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  onUpdated?: () => void;
}

export function RosterManagerDrawer({ isOpen, onClose, onUpdated }: RosterManagerDrawerProps) {
  const [workers, setWorkers] = useState<RosterWorker[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [statusTab, setStatusTab] = useState<"all" | "active" | "inactive" | "relieved">("all");
  const [categoryTab, setCategoryTab] = useState<"ALL" | "OFFICE_STAFF" | "TAMIL_LABOUR" | "HINDI_LABOUR" | "CONTRACTOR_TEAM">("ALL");
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const normalizeRosterCategory = (
    w: RosterWorker
  ): "OFFICE_STAFF" | "TAMIL_LABOUR" | "HINDI_LABOUR" | "CONTRACTOR_TEAM" => {
    const code = String(w.employeeCode || "").toUpperCase();
    if (w.category === "OFFICE_STAFF" || code.startsWith("SR-") || code.startsWith("SRE-")) {
      return "OFFICE_STAFF";
    }
    if (
      w.isContractorRecord ||
      w.category === "CONTRACTOR" ||
      w.category === "CONTRACTOR_TEAM"
    ) {
      return "CONTRACTOR_TEAM";
    }
    if (w.category === "TAMIL_LABOUR") return "TAMIL_LABOUR";
    return "HINDI_LABOUR";
  };

  const loadRoster = async () => {
    try {
      setLoading(true);
      const today = new Date().toLocaleDateString("en-CA");
      const month = today.slice(0, 7);
      const res = await fetch(`/api/attendance?date=${today}&month=${month}&activeFilter=all`, {
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = await res.json();
      if (data?.success && Array.isArray(data.employees)) {
        const workforce = data.employees
          .filter(
            (e: RosterWorker) =>
              (e.category === "OFFICE_STAFF" ||
                e.category === "TAMIL_LABOUR" ||
                e.category === "HINDI_LABOUR" ||
                e.category === "CONTRACTOR" ||
                e.category === "CONTRACTOR_TEAM" ||
                /^SRE?-/i.test(String(e.employeeCode || ""))) &&
              !["SR-CEO", "SR-CTO"].includes(String(e.employeeCode || "").toUpperCase())
          )
          .map((e: RosterWorker) => ({
            ...e,
            category: normalizeRosterCategory(e),
          }));

        const normalizeContractorKey = (name: string) =>
          String(name || "")
            .toLowerCase()
            .replace(/\bteam\b/g, "")
            .replace(/[^a-z0-9]/g, "");

        const contractorMap = new Map<string, RosterWorker>();
        for (const w of workforce) {
          if (w.category === "CONTRACTOR_TEAM") {
            const key = normalizeContractorKey(w.name);
            if (key && !contractorMap.has(key)) contractorMap.set(key, w);
          }
        }
        const nonContractorWorkforce = workforce.filter((w: RosterWorker) => w.category !== "CONTRACTOR_TEAM");
        if (Array.isArray(data.contractors)) {
          for (const c of data.contractors) {
            const key = normalizeContractorKey(c.name || "");
            if (!key) continue;
            const row: RosterWorker = {
              id: c.id,
              name: c.name,
              employeeCode: c.code || "CONT",
              category: "CONTRACTOR_TEAM",
              designation: c.specialty || "Contractor Team",
              isActive: c.status === "ACTIVE" || c.active === true,
              employmentStatus: c.status || (c.active ? "ACTIVE" : "INACTIVE"),
              isContractorRecord: true,
            };
            const existing = contractorMap.get(key);
            if (
              !existing ||
              (row.name.toLowerCase().includes("team") && !existing.name.toLowerCase().includes("team"))
            ) {
              contractorMap.set(key, row);
            }
          }
        }

        setWorkers([...nonContractorWorkforce, ...Array.from(contractorMap.values())]);
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      loadRoster();
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || typeof document === "undefined") return;
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
    };
  }, [isOpen]);

  const handleSetStatus = async (worker: RosterWorker, nextStatus: "ACTIVE" | "INACTIVE" | "RELIEVED") => {
    try {
      setTogglingId(worker.id);
      const res = await fetch("/api/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "set_employment_status",
          employeeId: worker.id,
          employmentStatus: nextStatus,
          isContractorRecord: Boolean(worker.isContractorRecord),
        }),
      });
      const data = await res.json();
      if (data?.success) {
        setWorkers((prev) =>
          prev.map((w) =>
            w.id === worker.id
              ? { ...w, isActive: nextStatus === "ACTIVE", employmentStatus: nextStatus }
              : w
          )
        );
        onUpdated?.();
      } else {
        alert(data?.error || "Failed to update worker status.");
      }
    } catch {
      alert("Network error updating worker status.");
    } finally {
      setTogglingId(null);
    }
  };

  const getEffectiveEmpStatus = (w: RosterWorker): "ACTIVE" | "INACTIVE" | "RELIEVED" => {
    const st = String(w.employmentStatus || "").toUpperCase();
    if (st === "RELIEVED") return "RELIEVED";
    if (st === "INACTIVE" || w.isActive === false) return "INACTIVE";
    return "ACTIVE";
  };

  const counts = useMemo(() => {
    const active = workers.filter((w) => getEffectiveEmpStatus(w) === "ACTIVE").length;
    const inactive = workers.filter((w) => getEffectiveEmpStatus(w) === "INACTIVE").length;
    const relieved = workers.filter((w) => getEffectiveEmpStatus(w) === "RELIEVED").length;
    const office = workers.filter((w) => normalizeRosterCategory(w) === "OFFICE_STAFF").length;
    const tamil = workers.filter((w) => normalizeRosterCategory(w) === "TAMIL_LABOUR").length;
    const hindi = workers.filter((w) => normalizeRosterCategory(w) === "HINDI_LABOUR").length;
    const contractor = workers.filter((w) => normalizeRosterCategory(w) === "CONTRACTOR_TEAM").length;

    const categoryWorkers =
      categoryTab === "ALL" ? workers : workers.filter((w) => normalizeRosterCategory(w) === categoryTab);
    const catTotal = categoryWorkers.length;
    const catActive = categoryWorkers.filter((w) => getEffectiveEmpStatus(w) === "ACTIVE").length;
    const catInactive = categoryWorkers.filter((w) => getEffectiveEmpStatus(w) === "INACTIVE").length;
    const catRelieved = categoryWorkers.filter((w) => getEffectiveEmpStatus(w) === "RELIEVED").length;

    return {
      total: workers.length,
      active,
      inactive,
      relieved,
      office,
      tamil,
      hindi,
      contractor,
      catTotal,
      catActive,
      catInactive,
      catRelieved,
    };
  }, [workers, categoryTab]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return workers.filter((w) => {
      const empSt = getEffectiveEmpStatus(w);
      const effCat = normalizeRosterCategory(w);
      if (categoryTab !== "ALL" && effCat !== categoryTab) return false;
      if (statusTab === "active" && empSt !== "ACTIVE") return false;
      if (statusTab === "inactive" && empSt !== "INACTIVE") return false;
      if (statusTab === "relieved" && empSt !== "RELIEVED") return false;
      if (!q) return true;
      return (
        w.name.toLowerCase().includes(q) ||
        w.employeeCode.toLowerCase().includes(q) ||
        (w.designation || w.role || "").toLowerCase().includes(q)
      );
    });
  }, [workers, search, statusTab, categoryTab]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex justify-end">
      <div className="w-full max-w-lg bg-white dark:bg-slate-900 h-full shadow-2xl border-l border-slate-200 dark:border-slate-800 flex flex-col animate-in slide-in-from-right duration-200">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
              <Users2 size={18} />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-slate-100">
                Manage Active / Leave Roster
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Toggle Office Staff, Labours &amp; Contractors in 1 click ({counts.active} Active • {counts.inactive} On Leave{counts.relieved > 0 ? ` • ${counts.relieved} Relieved` : ""})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Search & Filter */}
        <div className="p-4 border-b border-slate-100 dark:border-slate-800 space-y-3 bg-slate-50/70 dark:bg-slate-900">
          <div className="relative">
            <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
            <input
              type="text"
              autoFocus
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Type name or SRE-/SRL- code (e.g. SRE-002, SRL-003)..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs focus:outline-hidden focus:border-blue-500"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1">
            {(
              [
                { key: "ALL", label: `All Teams (${counts.total})` },
                { key: "OFFICE_STAFF", label: `Office Staff (${counts.office})` },
                { key: "TAMIL_LABOUR", label: `Tamil Labour (${counts.tamil})` },
                { key: "HINDI_LABOUR", label: `Hindi Crew (${counts.hindi})` },
                { key: "CONTRACTOR_TEAM", label: `Contractors (${counts.contractor})` },
              ] as const
            ).map((cat) => (
              <button
                key={cat.key}
                type="button"
                onClick={() => setCategoryTab(cat.key)}
                className={`px-2.5 py-1 rounded-lg text-[10.5px] font-bold border transition cursor-pointer ${
                  categoryTab === cat.key
                    ? "bg-blue-600 text-white border-blue-600"
                    : "bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700"
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1 bg-slate-200/70 dark:bg-slate-800 p-0.5 rounded-lg">
              {(
                [
                  { key: "all", label: `All (${counts.catTotal})` },
                  { key: "active", label: `Active (${counts.catActive})` },
                  { key: "inactive", label: `On Leave (${counts.catInactive})` },
                  { key: "relieved", label: `Relieved (${counts.catRelieved})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setStatusTab(tab.key)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition cursor-pointer ${
                    statusTab === tab.key
                      ? "bg-white dark:bg-slate-900 text-blue-600 shadow-2xs"
                      : "text-slate-600 dark:text-slate-400"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={loadRoster}
              disabled={loading}
              className="text-[11px] font-bold text-slate-500 hover:text-blue-600 flex items-center gap-1 cursor-pointer"
            >
              <RefreshCw size={12} className={loading ? "animate-spin" : ""} />
              Refresh
            </button>
          </div>
        </div>

        {/* Worker List */}
        <div className="flex-1 overflow-y-auto overscroll-contain divide-y divide-slate-100 dark:divide-slate-800 px-4">
          {loading && workers.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-400">Loading labour roster...</div>
          ) : filtered.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-400">
              No labour records match &ldquo;{search}&rdquo;.
            </div>
          ) : (
            filtered.map((w) => {
              const isAct = w.isActive !== false;
              const isBusy = togglingId === w.id;
              return (
                <div
                  key={w.id}
                  className="py-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-[10.5px] font-mono font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                        {w.employeeCode}
                      </span>
                      <span className="font-bold text-xs text-slate-900 dark:text-slate-100 truncate">
                        {w.name}
                      </span>
                    </div>
                    <div className="text-[10.5px] text-slate-500 mt-0.5 flex items-center gap-2">
                      <span>
                        {normalizeRosterCategory(w) === "OFFICE_STAFF"
                          ? "Office Staff"
                          : normalizeRosterCategory(w) === "CONTRACTOR_TEAM"
                          ? "Contractor"
                          : normalizeRosterCategory(w) === "TAMIL_LABOUR"
                          ? "Tamil Labour"
                          : "Hindi Crew"}
                      </span>
                      {(w.designation || w.role) && <span>• {w.designation || w.role}</span>}
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {(
                      [
                        { key: "ACTIVE", label: "Active", cls: "bg-emerald-600 text-white border-emerald-700" },
                        { key: "INACTIVE", label: "On Leave", cls: "bg-amber-500 text-white border-amber-600" },
                        { key: "RELIEVED", label: "Relieved", cls: "bg-rose-600 text-white border-rose-700" },
                      ] as const
                    ).map((opt) => {
                      const currentEmpStatus =
                        w.employmentStatus || (isAct ? "ACTIVE" : "INACTIVE");
                      const selected = currentEmpStatus === opt.key;
                      return (
                        <button
                          key={opt.key}
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleSetStatus(w, opt.key)}
                          className={`px-2 py-1 rounded-lg text-[10.5px] font-bold border transition cursor-pointer disabled:opacity-50 ${
                            selected
                              ? opt.cls
                              : "bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100"
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
