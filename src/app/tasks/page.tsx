"use client";

import React, { useCallback, useEffect, useState } from "react";
import { CheckSquare, Clock, Plus, Trash2, User, X } from "lucide-react";
import { useCrossAccountRefresh } from "@/hooks/useCrossAccountRefresh";

interface TaskItem {
  id: string;
  projectId?: string | null;
  projectName?: string | null;
  title: string;
  description?: string | null;
  stage: string;
  priority: string;
  assigneeName?: string | null;
  dueDate?: string | null;
  hoursLogged: number;
}

const COLUMNS = [
  { key: "BACKLOG", label: "Backlog", accent: "border-t-slate-400" },
  { key: "IN_PROGRESS", label: "In Progress", accent: "border-t-blue-500" },
  { key: "REVIEW", label: "Site Review", accent: "border-t-amber-500" },
  { key: "DONE", label: "Completed", accent: "border-t-emerald-500" },
];

export default function TasksPage() {
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [projects, setProjects] = useState<Array<{ id: string; code: string; name: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    title: "",
    projectId: "",
    assigneeName: "",
    priority: "MEDIUM",
    dueDate: "",
    description: "",
  });

  const loadTasks = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await fetch("/api/tasks", { cache: "no-store" });
      const data = await res.json();
      if (data.success) {
        setTasks(data.tasks || []);
        setProjects(data.projects || []);
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTasks();
  }, [loadTasks]);

  useCrossAccountRefresh(() => loadTasks(true), modalOpen);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    const data = await res.json();
    if (data.success) {
      setModalOpen(false);
      setForm({ title: "", projectId: "", assigneeName: "", priority: "MEDIUM", dueDate: "", description: "" });
      loadTasks(true);
    }
  };

  const handleStage = async (id: string, stage: string) => {
    await fetch("/api/tasks", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, stage }),
    });
    loadTasks(true);
  };

  const handleDelete = async (id: string) => {
    await fetch(`/api/tasks?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    loadTasks(true);
  };

  return (
    <div className="p-4 md:p-6 space-y-5 max-w-[1600px] mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl md:text-2xl font-black text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <CheckSquare className="text-blue-600" size={22} />
            Project Tasks &amp; Site Execution Board
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Track fabrication, site erection, safety checks, and engineer assignments across all sites.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
        >
          <Plus size={15} /> Add Task
        </button>
      </div>

      {loading ? (
        <div className="p-8 text-center text-xs text-slate-400">Loading tasks...</div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {COLUMNS.map((col) => {
            const colTasks = tasks.filter((t) => t.stage === col.key);
            return (
              <div
                key={col.key}
                className={`bg-slate-50/80 dark:bg-slate-900/60 rounded-2xl border border-slate-200 border-t-4 ${col.accent} p-3 space-y-2.5 min-h-[320px]`}
              >
                <div className="flex items-center justify-between px-1">
                  <span className="text-xs font-black uppercase text-slate-700">{col.label}</span>
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-white border border-slate-200">
                    {colTasks.length}
                  </span>
                </div>
                {colTasks.map((t) => (
                  <div key={t.id} className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 p-3 space-y-2 shadow-2xs">
                    <div className="flex items-start justify-between gap-2">
                      <div className="text-xs font-extrabold text-slate-900">{t.title}</div>
                      <button
                        type="button"
                        onClick={() => handleDelete(t.id)}
                        className="text-slate-300 hover:text-rose-600 cursor-pointer"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                    {t.projectName && (
                      <div className="text-[10.5px] font-bold text-blue-600 bg-blue-50 px-2 py-0.5 rounded-md inline-block">
                        {t.projectName}
                      </div>
                    )}
                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                      <span className="flex items-center gap-1">
                        <User size={11} /> {t.assigneeName || "Unassigned"}
                      </span>
                      {t.dueDate && (
                        <span className="flex items-center gap-1">
                          <Clock size={11} /> {t.dueDate.slice(0, 10)}
                        </span>
                      )}
                    </div>
                    <select
                      value={t.stage}
                      onChange={(e) => handleStage(t.id, e.target.value)}
                      className="w-full px-2 py-1 rounded-lg border border-slate-200 text-[11px] font-bold bg-slate-50"
                    >
                      {COLUMNS.map((c) => (
                        <option key={c.key} value={c.key}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form onSubmit={handleCreate} className="bg-white rounded-2xl border border-slate-200 w-full max-w-md p-5 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <h3 className="font-extrabold text-sm">New Project Task</h3>
              <button type="button" onClick={() => setModalOpen(false)} className="text-slate-400 cursor-pointer">
                <X size={16} />
              </button>
            </div>
            <div className="space-y-2.5 text-xs">
              <div>
                <label className="font-bold text-slate-600">Task Title *</label>
                <input
                  required
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
              <div>
                <label className="font-bold text-slate-600">Site / Project</label>
                <select
                  value={form.projectId}
                  onChange={(e) => setForm({ ...form, projectId: e.target.value })}
                  className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                >
                  <option value="">General / No Specific Site</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.code} · {p.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-bold text-slate-600">Assignee</label>
                  <input
                    value={form.assigneeName}
                    onChange={(e) => setForm({ ...form, assigneeName: e.target.value })}
                    placeholder="Sivakumar / Thiyagu"
                    className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-600">Due Date</label>
                  <input
                    type="date"
                    value={form.dueDate}
                    onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
                    className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200"
                  />
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setModalOpen(false)} className="px-3 py-1.5 rounded-xl border text-xs font-bold">
                Cancel
              </button>
              <button type="submit" className="px-4 py-1.5 rounded-xl bg-blue-600 text-white text-xs font-bold cursor-pointer">
                Create Task
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
