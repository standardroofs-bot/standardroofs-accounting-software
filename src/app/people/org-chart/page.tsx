"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Users,
  ShieldCheck,
  FileCheck2,
  Cake,
  GitFork,
  Search,
  ZoomIn,
  ZoomOut,
  Maximize2,
  ChevronDown,
  ChevronRight,
  UserPlus,
  Plus,
  X,
  GripVertical,
} from "lucide-react";
import { ViewportPortal } from "@/components/ui/ViewportPortal";
import BirthdayCelebrationBanner from "@/components/workforce/BirthdayCelebrationBanner";

interface OrgNode {
  id: string;
  employeeCode: string;
  name: string;
  role: string;
  category: string;
  reportingManagerId: string | null;
  secondaryManagerId?: string | null;
  maritalStatus: string;
  policySigned: boolean;
}

interface ContractorItem {
  id: string;
  code: string | null;
  name: string;
  specialty: string;
}

interface Analytics {
  totalEmployees: number;
  kycCompletedCount: number;
  kycCompletionPct: number;
  policySignedCount: number;
  todaysBirthdays?: Array<{ id: string; name: string; employeeCode: string; date: string; dateLabel?: string; daysUntil?: number }>;
  upcomingBirthdays: Array<{ id: string; name: string; employeeCode: string; date: string; dateLabel?: string; daysUntil?: number }>;
  upcomingAnniversaries: Array<{ id: string; name: string; employeeCode: string; date: string }>;
}

const DESIGNATION_OPTIONS = [
  "CEO",
  "CTO",
  "Senior Manager",
  "Manager",
  "Team Lead",
  "AI Engineer",
  "Supervisor",
  "Accountant",
  "HR Coordinator",
  "Site Supervisor",
  "Office Staff",
  "Welder",
  "Layer",
  "Fitter",
  "Site Helper",
];

function getTierHeaderGradient(node: OrgNode): string {
  if (node.category === "ORG_BRANCH") {
    return "from-slate-700 via-slate-800 to-slate-900";
  }
  const r = (node.role || "").toLowerCase();
  if (r === "ceo" || r.includes("chief executive") || node.employeeCode === "SR-CEO") {
    return "from-amber-500 via-amber-600 to-slate-900";
  }
  if (r === "cto" || r.includes("chief technology") || node.employeeCode === "SRE-014") {
    return "from-indigo-600 via-indigo-700 to-blue-800";
  }
  if (r.includes("senior manager")) {
    return "from-blue-600 to-indigo-700";
  }
  if (r.includes("manager")) {
    return "from-teal-600 to-emerald-700";
  }
  if (r.includes("lead") || r.includes("ai engineer") || node.employeeCode === "SRE-006") {
    return "from-emerald-600 to-teal-700";
  }
  if (r.includes("supervisor")) {
    return "from-violet-600 to-indigo-700";
  }
  return "from-slate-600 to-slate-700";
}

function getTierBadge(node: OrgNode): { label: string; cls: string } {
  if (node.category === "ORG_BRANCH") {
    return { label: "Branch", cls: "bg-slate-800 text-white border-slate-700" };
  }
  const r = (node.role || "").toLowerCase();
  if (r === "ceo" || r.includes("chief executive") || node.employeeCode === "SR-CEO") {
    return { label: "CEO", cls: "bg-purple-100 text-purple-800 border-purple-200" };
  }
  if (r === "cto" || r.includes("chief technology") || node.employeeCode === "SRE-014") {
    return { label: "CTO", cls: "bg-cyan-100 text-cyan-800 border-cyan-200" };
  }
  if (r.includes("senior manager")) {
    return { label: "Senior Manager", cls: "bg-indigo-100 text-indigo-800 border-indigo-200" };
  }
  if (r.includes("manager")) {
    return { label: "Manager", cls: "bg-blue-100 text-blue-800 border-blue-200" };
  }
  if (r.includes("lead") || r.includes("ai engineer") || node.employeeCode === "SRE-006") {
    return { label: "Team Lead / AI Eng", cls: "bg-teal-100 text-teal-800 border-teal-200" };
  }
  if (r.includes("supervisor")) {
    return { label: "Supervisor", cls: "bg-violet-100 text-violet-800 border-violet-200" };
  }
  if (node.category === "TAMIL_LABOUR") {
    return { label: "Tamil Labour", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" };
  }
  if (node.category === "HINDI_LABOUR") {
    return { label: "Hindi Crew", cls: "bg-amber-50 text-amber-700 border-amber-200" };
  }
  return { label: "Office Staff", cls: "bg-slate-100 text-slate-700 border-slate-200" };
}

function FieldCategoryBranch({
  title,
  badgeCls,
  items,
  isExpanded,
  onToggle,
}: {
  title: string;
  badgeCls: string;
  items: Array<{ id: string; code: string; name: string; sub: string }>;
  isExpanded: boolean;
  onToggle: () => void;
}) {
  if (items.length === 0) return null;
  return (
    <div className="flex flex-col items-center">
      <div className="w-60 rounded-xl bg-white border border-dashed border-slate-300 shadow-xs p-3 transition-all hover:shadow-md">
        <div className="flex items-center justify-between gap-2">
          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${badgeCls}`}>
            {title}
          </span>
          <button
            type="button"
            onClick={onToggle}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold cursor-pointer"
          >
            {isExpanded ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
            {items.length}
          </button>
        </div>
        {isExpanded && (
          <div className="mt-2.5 pt-2 border-t border-slate-100 max-h-52 overflow-y-auto space-y-1.5 animate-in fade-in duration-150">
            {items.map((it) => (
              <div key={it.id} className="px-2 py-1 rounded-lg bg-slate-50 border border-slate-100 text-[11px]">
                <div className="font-semibold text-slate-800 truncate">{it.name}</div>
                <div className="text-[10px] text-slate-500 font-mono truncate">
                  {it.code} • {it.sub}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function OrgTreeNode({
  node,
  childrenMap,
  allNodes,
  contractors,
  collapsed,
  toggleCollapse,
  searchQuery,
  onAssignManager,
  savingId,
  draggedId,
  setDraggedId,
  dropTargetId,
  setDropTargetId,
}: {
  node: OrgNode;
  childrenMap: Map<string, OrgNode[]>;
  allNodes: OrgNode[];
  contractors: ContractorItem[];
  collapsed: Set<string>;
  toggleCollapse: (id: string) => void;
  searchQuery: string;
  onAssignManager: (employeeId: string, managerId: string | null) => void;
  savingId: string | null;
  draggedId: string | null;
  setDraggedId: (id: string | null) => void;
  dropTargetId: string | null;
  setDropTargetId: (id: string | null) => void;
}) {
  const allReports = childrenMap.get(node.id) || [];
  const officeReports = allReports.filter((r) => r.category === "OFFICE_STAFF" || r.category === "ORG_BRANCH");
  const tamilReports = allReports.filter((r) => r.category === "TAMIL_LABOUR");
  const hindiReports = allReports.filter((r) => r.category === "HINDI_LABOUR");
  const isFieldManager = node.employeeCode === "SRE-005" || node.employeeCode === "SRE-009";
  const contractorItems = node.employeeCode === "SRE-005" ? contractors : [];
  const hasFieldGroups = tamilReports.length > 0 || hindiReports.length > 0 || contractorItems.length > 0;
  const branchTotal =
    officeReports.length +
    (tamilReports.length > 0 ? 1 : 0) +
    (hindiReports.length > 0 ? 1 : 0) +
    (contractorItems.length > 0 ? 1 : 0);

  const isCollapsed = collapsed.has(node.id);
  const q = searchQuery.trim().toLowerCase();
  const isMatch =
    q.length > 0 &&
    (node.name.toLowerCase().includes(q) ||
      node.employeeCode.toLowerCase().includes(q) ||
      node.role.toLowerCase().includes(q));

  const tier = getTierBadge(node);
  const secondaryManager =
    node.secondaryManagerId &&
    node.secondaryManagerId !== node.id &&
    node.secondaryManagerId !== node.reportingManagerId
      ? allNodes.find((x) => x.id === node.secondaryManagerId) || null
      : null;

  const isDropActive = dropTargetId === node.id && draggedId !== null && draggedId !== node.id;

  return (
    <div className="flex flex-col items-center">
      <div
        data-org-card="true"
        onMouseDown={(e) => e.stopPropagation()}
        draggable
        onDragStart={(e) => {
          setDraggedId(node.id);
          e.dataTransfer.setData("text/plain", node.id);
          e.dataTransfer.effectAllowed = "move";
        }}
        onDragEnd={() => {
          setDraggedId(null);
          setDropTargetId(null);
        }}
        onDragOver={(e) => {
          if (!draggedId || draggedId === node.id) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = "move";
          if (dropTargetId !== node.id) setDropTargetId(node.id);
        }}
        onDragLeave={() => {
          if (dropTargetId === node.id) setDropTargetId(null);
        }}
        onDrop={(e) => {
          e.preventDefault();
          const sourceId = draggedId || e.dataTransfer.getData("text/plain");
          setDropTargetId(null);
          setDraggedId(null);
          if (sourceId && sourceId !== node.id) {
            onAssignManager(sourceId, node.id);
          }
        }}
        className={`relative w-60 rounded-xl bg-white border shadow-sm pt-4 pb-3 px-3 overflow-hidden transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md cursor-grab active:cursor-grabbing ${
          isDropActive
            ? "border-emerald-500 ring-2 ring-emerald-400 bg-emerald-50/50 scale-[1.02]"
            : isMatch
            ? "border-blue-500 ring-2 ring-blue-200"
            : draggedId === node.id
            ? "opacity-55 border-dashed border-indigo-400"
            : "border-slate-200"
        }`}
      >
        <div className={`absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r ${getTierHeaderGradient(node)}`} />
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <GripVertical className="w-3.5 h-3.5 text-slate-300 shrink-0" />
            <div className="w-8 h-8 shrink-0 rounded-full bg-indigo-100 text-indigo-700 font-bold text-xs flex items-center justify-center">
              {node.name.slice(0, 2).toUpperCase()}
            </div>
            <div className="min-w-0">
              <div className="text-sm font-semibold text-slate-900 truncate" title={node.name}>
                {node.name}
              </div>
              <div className="text-[11px] font-mono text-slate-500">{node.employeeCode}</div>
            </div>
          </div>
          {allReports.length > 0 && (
            <button
              type="button"
              onClick={() => toggleCollapse(node.id)}
              className="shrink-0 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-medium cursor-pointer"
              title={isCollapsed ? "Expand reports" : "Collapse reports"}
            >
              {isCollapsed ? <ChevronRight className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
              {allReports.length}
            </button>
          )}
        </div>

        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${tier.cls}`}>
            {tier.label}
          </span>
          <span className="text-[11px] text-slate-600 truncate" title={node.role}>
            {node.role}
          </span>
        </div>

        {secondaryManager && (
          <div className="mt-1.5 px-2 py-0.5 rounded-md border border-dashed border-indigo-300 bg-indigo-50/70 text-[10px] font-semibold text-indigo-700 truncate">
            {node.employeeCode === "SRE-005"
              ? `Executive: CEO + CTO (${secondaryManager.name})`
              : `Also reports to: ${secondaryManager.name} (${secondaryManager.employeeCode})`}
          </div>
        )}

        <div className="mt-2 pt-2 border-t border-slate-100">
          <select
            aria-label={`Reporting manager for ${node.name}`}
            value={node.reportingManagerId || ""}
            disabled={savingId === node.id}
            onChange={(e) => onAssignManager(node.id, e.target.value || null)}
            className="w-full text-[11px] bg-slate-50 border border-slate-200 rounded-md px-2 py-1 text-slate-700 focus:outline-none focus:ring-1 focus:ring-blue-500"
          >
            <option value="">Top-level (No Manager)</option>
            {allNodes
              .filter((m) => m.id !== node.id)
              .map((m) => (
                <option key={m.id} value={m.id}>
                  Reports to: {m.name} ({m.employeeCode})
                </option>
              ))}
          </select>
        </div>
      </div>

      {(branchTotal > 0 || (isFieldManager && hasFieldGroups)) && !isCollapsed && (
        <div className="flex flex-col items-center animate-in fade-in duration-150">
          <div className="w-px h-5 bg-slate-300" />
          <div className="relative flex items-start gap-5 pt-4">
            {branchTotal > 1 && (
              <div className="absolute top-0 left-1/4 right-1/4 h-px bg-slate-300" />
            )}
            {officeReports.map((child) => (
              <div key={child.id} className="relative flex flex-col items-center">
                <div className="w-px h-4 bg-slate-300 -mt-4" />
                <OrgTreeNode
                  node={child}
                  childrenMap={childrenMap}
                  allNodes={allNodes}
                  contractors={contractors}
                  collapsed={collapsed}
                  toggleCollapse={toggleCollapse}
                  searchQuery={searchQuery}
                  onAssignManager={onAssignManager}
                  savingId={savingId}
                  draggedId={draggedId}
                  setDraggedId={setDraggedId}
                  dropTargetId={dropTargetId}
                  setDropTargetId={setDropTargetId}
                />
              </div>
            ))}
            {tamilReports.length > 0 && (
              <div className="relative flex flex-col items-center">
                <div className="w-px h-4 bg-slate-300 -mt-4" />
                <FieldCategoryBranch
                  title="Tamil Labour"
                  badgeCls="bg-emerald-50 text-emerald-700 border-emerald-200"
                  items={tamilReports.map((w) => ({ id: w.id, code: w.employeeCode, name: w.name, sub: w.role }))}
                  isExpanded={collapsed.has(`branch-tamil-${node.id}`)}
                  onToggle={() => toggleCollapse(`branch-tamil-${node.id}`)}
                />
              </div>
            )}
            {hindiReports.length > 0 && (
              <div className="relative flex flex-col items-center">
                <div className="w-px h-4 bg-slate-300 -mt-4" />
                <FieldCategoryBranch
                  title="Hindi Crew"
                  badgeCls="bg-amber-50 text-amber-700 border-amber-200"
                  items={hindiReports.map((w) => ({ id: w.id, code: w.employeeCode, name: w.name, sub: w.role }))}
                  isExpanded={collapsed.has(`branch-hindi-${node.id}`)}
                  onToggle={() => toggleCollapse(`branch-hindi-${node.id}`)}
                />
              </div>
            )}
            {contractorItems.length > 0 && (
              <div className="relative flex flex-col items-center">
                <div className="w-px h-4 bg-slate-300 -mt-4" />
                <FieldCategoryBranch
                  title="Contractors"
                  badgeCls="bg-violet-50 text-violet-700 border-violet-200"
                  items={contractorItems.map((c) => ({ id: c.id, code: c.code || "CON", name: c.name, sub: c.specialty }))}
                  isExpanded={collapsed.has(`branch-con-${node.id}`)}
                  onToggle={() => toggleCollapse(`branch-con-${node.id}`)}
                />
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function OrgChartPage() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [nodes, setNodes] = useState<OrgNode[]>([]);
  const [contractors, setContractors] = useState<ContractorItem[]>([]);
  const [applyingPreset, setApplyingPreset] = useState(false);
  const [analytics, setAnalytics] = useState<Analytics | null>(null);
  const [companyUnit, setCompanyUnit] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [zoom, setZoom] = useState(1);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dropTargetId, setDropTargetId] = useState<string | null>(null);

  const [addOpen, setAddOpen] = useState(false);
  const [addingPerson, setAddingPerson] = useState(false);
  const [branchOpen, setBranchOpen] = useState(false);
  const [addingBranch, setAddingBranch] = useState(false);
  const [branchForm, setBranchForm] = useState({
    name: "",
    branchType: "Department Branch",
    reportingManagerId: "",
  });
  const [toast, setToast] = useState("");
  const [panState, setPanState] = useState<{ active: boolean; startX: number; startY: number; scrollL: number; scrollT: number } | null>(null);
  const [addForm, setAddForm] = useState({
    name: "",
    designation: "Office Staff",
    customDesignation: "",
    category: "OFFICE_STAFF",
    reportingManagerId: "",
    secondaryManagerId: "",
    dob: "",
  });

  const canvasRef = useRef<HTMLDivElement>(null);
  const treeInnerRef = useRef<HTMLDivElement>(null);

  const loadData = () => {
    setLoading(true);
    fetch("/api/labour/org-chart", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (!d.success) throw new Error(d.error || "Failed to load");
        setNodes(d.nodes || []);
        setContractors(d.contractors || []);
        setAnalytics(d.analytics || null);
        setCompanyUnit(d.companyUnit || "");
      })
      .catch((e) => setError(e?.message || "Failed to load org chart"))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadData();
  }, []);

  const centerCanvas = () => {
    const outer = canvasRef.current;
    const inner = treeInnerRef.current;
    if (!outer || !inner) return;
    const scaledW = inner.scrollWidth * zoom;
    outer.scrollTo({ left: Math.max(0, (scaledW - outer.clientWidth) / 2), behavior: "smooth" });
  };

  const fitToScreen = () => {
    const outer = canvasRef.current;
    const inner = treeInnerRef.current;
    if (!outer || !inner) {
      setZoom(1);
      return;
    }
    const availableW = Math.max(300, outer.clientWidth - 48);
    const naturalW = inner.scrollWidth || availableW;
    const nextZoom = Math.min(1, Math.max(0.5, Number((availableW / naturalW).toFixed(2))));
    setZoom(nextZoom);
    setTimeout(() => {
      const scaledW = inner.scrollWidth * nextZoom;
      outer.scrollTo({ left: Math.max(0, (scaledW - outer.clientWidth) / 2), behavior: "smooth" });
    }, 60);
  };

  useEffect(() => {
    if (!loading && nodes.length > 0) {
      const t = setTimeout(() => {
        fitToScreen();
      }, 150);
      return () => clearTimeout(t);
    }
  }, [loading, nodes.length]);

  const handleApplyStandardRoofsHierarchy = async () => {
    setApplyingPreset(true);
    setError("");
    try {
      const res = await fetch("/api/labour/org-chart", { method: "POST" });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || "Failed to apply hierarchy");
      loadData();
    } catch (e: any) {
      setError(e?.message || "Failed to apply hierarchy");
    } finally {
      setApplyingPreset(false);
    }
  };

  const handleAssignManager = async (employeeId: string, reportingManagerId: string | null) => {
    setSavingId(employeeId);
    setError("");
    try {
      const res = await fetch("/api/labour/org-chart", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ employeeId, reportingManagerId }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to update reporting manager");
      }
      setNodes((prev) =>
        prev.map((n) => (n.id === employeeId ? { ...n, reportingManagerId } : n))
      );
      const emp = nodes.find((n) => n.id === employeeId);
      const mgr = nodes.find((n) => n.id === reportingManagerId);
      setToast(mgr ? `Updated: ${emp?.name || "Employee"} now reports to ${mgr.name}` : `Updated: ${emp?.name || "Employee"} set to top-level`);
      setTimeout(() => setToast(""), 3500);
    } catch (e: any) {
      setError(e?.message || "Failed to update reporting manager");
    } finally {
      setSavingId(null);
    }
  };

  const handleAddBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!branchForm.name.trim()) return;
    setAddingBranch(true);
    setError("");
    try {
      const res = await fetch("/api/labour/org-chart", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: branchForm.name.trim(),
          branchType: branchForm.branchType,
          reportingManagerId: branchForm.reportingManagerId || null,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || "Failed to add branch");
      setBranchOpen(false);
      setBranchForm({ name: "", branchType: "Department Branch", reportingManagerId: "" });
      loadData();
    } catch (err: any) {
      setError(err?.message || "Failed to add branch");
    } finally {
      setAddingBranch(false);
    }
  };

  const handleAddPerson = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addForm.name.trim()) return;
    setAddingPerson(true);
    setError("");
    try {
      const finalRole =
        addForm.designation === "__CUSTOM__" && addForm.customDesignation.trim()
          ? addForm.customDesignation.trim()
          : addForm.designation;
      const res = await fetch("/api/labour", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: addForm.name.trim(),
          designation: finalRole,
          role: finalRole,
          category: addForm.category,
          reportingManagerId: addForm.reportingManagerId || null,
          secondaryManagerId: addForm.secondaryManagerId || null,
          dob: addForm.dob || null,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to add person");
      }
      setAddOpen(false);
      setAddForm({
        name: "",
        designation: "Office Staff",
        customDesignation: "",
        category: "OFFICE_STAFF",
        reportingManagerId: "",
        secondaryManagerId: "",
        dob: "",
      });
      setToast(`Added ${addForm.name.trim()} to Org Chart`);
      setTimeout(() => setToast(""), 3500);
      loadData();
    } catch (err: any) {
      setError(err?.message || "Failed to add person");
    } finally {
      setAddingPerson(false);
    }
  };

  const toggleCollapse = (id: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const { roots, childrenMap, unassigned } = useMemo(() => {
    const nodeIds = new Set(nodes.map((n) => n.id));
    const cMap = new Map<string, OrgNode[]>();
    const topLevel: OrgNode[] = [];

    for (const n of nodes) {
      if (!n.reportingManagerId || !nodeIds.has(n.reportingManagerId)) {
        topLevel.push(n);
      } else {
        const list = cMap.get(n.reportingManagerId) || [];
        list.push(n);
        cMap.set(n.reportingManagerId, list);
      }
    }

    const treeRoots: OrgNode[] = [];
    const unassignedWorkers: OrgNode[] = [];
    for (const r of topLevel) {
      const hasReports = (cMap.get(r.id) || []).length > 0;
      const isLeadership = /ceo|cto|managing director|director|manager|head/i.test(r.role);
      if (hasReports || isLeadership) {
        treeRoots.push(r);
      } else {
        unassignedWorkers.push(r);
      }
    }
    return { roots: treeRoots, childrenMap: cMap, unassigned: unassignedWorkers };
  }, [nodes]);

  const filteredUnassigned = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return unassigned;
    return unassigned.filter(
      (u) =>
        u.name.toLowerCase().includes(q) ||
        u.employeeCode.toLowerCase().includes(q) ||
        u.role.toLowerCase().includes(q)
    );
  }, [unassigned, searchQuery]);

  return (
    <div className="min-h-screen bg-slate-50 p-4 md:p-6 space-y-5">
      <BirthdayCelebrationBanner
        todaysBirthdays={analytics?.todaysBirthdays || []}
        upcomingBirthdays={analytics?.upcomingBirthdays || []}
      />
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold shadow-xl animate-in fade-in">
          {toast}
        </div>
      )}
      <div className="sticky top-14 z-20 flex flex-wrap items-center justify-between gap-3 bg-white/95 backdrop-blur-md border border-slate-200 rounded-xl p-4 shadow-sm">
        <div className="flex items-center gap-3">
          <Link
            href="/people"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 text-sm font-medium"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to People
          </Link>
          <div>
            <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
              <GitFork className="w-5 h-5 text-blue-600" />
              Organization Chart &amp; HR Analytics
            </h1>
            <p className="text-xs text-slate-500">
              Drag &amp; drop cards onto a manager to reassign • CEO &amp; CTO → Senior Manager → Manager → Team{" "}
              {companyUnit ? `• ${companyUnit}` : ""}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-2.5 top-2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search name, code, role..."
              className="pl-8 pr-3 py-1.5 text-sm border border-slate-200 rounded-lg bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div className="inline-flex items-center border border-slate-200 rounded-lg bg-white overflow-hidden">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.1).toFixed(2))))}
              className="p-1.5 hover:bg-slate-100 text-slate-700 cursor-pointer"
              title="Zoom out"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <span className="px-2 text-xs font-mono text-slate-600">{Math.round(zoom * 100)}%</span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(1.5, Number((z + 0.1).toFixed(2))))}
              className="p-1.5 hover:bg-slate-100 text-slate-700 cursor-pointer"
              title="Zoom in"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={fitToScreen}
              className="px-2 py-1.5 hover:bg-slate-100 text-slate-700 border-l border-slate-200 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
              title="Fit tree to screen"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              <span>Fit</span>
            </button>
            <button
              type="button"
              onClick={centerCanvas}
              className="px-2 py-1.5 hover:bg-slate-100 text-slate-700 border-l border-slate-200 text-xs font-semibold cursor-pointer"
              title="Center tree"
            >
              Center
            </button>
          </div>
          <button
            type="button"
            onClick={() => setBranchOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold shadow-xs cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Branch</span>
          </button>
          <button
            type="button"
            onClick={() => setAddOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Person / Role</span>
          </button>
          {companyUnit === "STANDARD_ROOFS" && (
            <button
              type="button"
              disabled={applyingPreset}
              onClick={handleApplyStandardRoofsHierarchy}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs disabled:opacity-50 cursor-pointer"
            >
              <GitFork className="w-3.5 h-3.5" />
              <span>{applyingPreset ? "Applying..." : "Apply Standard Roofs Hierarchy"}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setDrawerOpen((o) => !o)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 hover:bg-amber-100 text-xs font-bold cursor-pointer"
          >
            <UserPlus className="w-3.5 h-3.5" />
            Unassigned ({unassigned.length})
          </button>
        </div>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg text-sm">
          {error}
        </div>
      )}

      {analytics && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
            <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
              <span>Number of Employees</span>
              <Users className="w-4 h-4 text-blue-600" />
            </div>
            <div className="mt-2 text-2xl font-bold text-slate-900">{analytics.totalEmployees}</div>
            <div className="mt-1 text-xs text-slate-500">Active roster in {companyUnit || "company"}</div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
            <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
              <span>KYC Completion Ratio</span>
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="mt-2 text-2xl font-bold text-emerald-700">{analytics.kycCompletionPct}%</div>
            <div className="mt-1 text-xs text-slate-500">
              {analytics.kycCompletedCount} of {analytics.totalEmployees} complete
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
            <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
              <span>Policy Document Signed</span>
              <FileCheck2 className="w-4 h-4 text-indigo-600" />
            </div>
            <div className="mt-2 text-2xl font-bold text-indigo-700">{analytics.policySignedCount}</div>
            <div className="mt-1 text-xs text-slate-500">
              {analytics.totalEmployees > 0
                ? `${Math.round((analytics.policySignedCount / analytics.totalEmployees) * 100)}% signed`
                : "0% signed"}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
            <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
              <span>Birthdays &amp; Anniversaries (30d)</span>
              <Cake className="w-4 h-4 text-pink-600" />
            </div>
            <div className="mt-2 text-2xl font-bold text-slate-900">
              {analytics.upcomingBirthdays.length + analytics.upcomingAnniversaries.length}
            </div>
            <div className="mt-1 text-xs text-slate-500 truncate">
              {analytics.upcomingBirthdays.length > 0
                ? analytics.upcomingBirthdays
                    .slice(0, 2)
                    .map((b) => `${b.name} (${b.dateLabel || b.date} • ${b.daysUntil === 0 ? "Today" : `${b.daysUntil}d`})`)
                    .join(", ")
                : `${analytics.upcomingAnniversaries.length} anniversaries`}
            </div>
          </div>
        </div>
      )}

      {drawerOpen && (
        <div className="bg-white border border-amber-200 rounded-xl p-4 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">
              Unassigned Reporting Manager ({filteredUnassigned.length})
            </h2>
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              className="text-xs text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              Close
            </button>
          </div>
          {filteredUnassigned.length === 0 ? (
            <div className="text-xs text-slate-500">All workers are assigned in the reporting tree.</div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-72 overflow-y-auto pr-1">
              {filteredUnassigned.map((u) => (
                <div
                  key={u.id}
                  className="flex items-center justify-between gap-2 p-2.5 rounded-lg border border-slate-200 bg-slate-50"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 truncate">{u.name}</div>
                    <div className="text-[11px] font-mono text-slate-500">
                      {u.employeeCode} • {u.role}
                    </div>
                  </div>
                  <select
                    aria-label={`Assign manager for ${u.name}`}
                    value=""
                    disabled={savingId === u.id}
                    onChange={(e) => {
                      if (e.target.value) handleAssignManager(u.id, e.target.value);
                    }}
                    className="text-[11px] bg-white border border-slate-300 rounded px-2 py-1 text-slate-700 max-w-[140px]"
                  >
                    <option value="">Assign manager...</option>
                    {nodes
                      .filter((m) => m.id !== u.id)
                      .map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name} ({m.employeeCode})
                        </option>
                      ))}
                  </select>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Top-Down Interactive Tree Canvas */}
      <div
        ref={canvasRef}
        onMouseDown={(e) => {
          if ((e.target as HTMLElement).closest("[data-org-card], button, select, input, a")) return;
          const el = canvasRef.current;
          if (!el) return;
          setPanState({ active: true, startX: e.clientX, startY: e.clientY, scrollL: el.scrollLeft, scrollT: el.scrollTop });
        }}
        onMouseMove={(e) => {
          if (!panState?.active || !canvasRef.current) return;
          canvasRef.current.scrollLeft = panState.scrollL - (e.clientX - panState.startX);
          canvasRef.current.scrollTop = panState.scrollT - (e.clientY - panState.startY);
        }}
        onMouseUp={() => setPanState(null)}
        onMouseLeave={() => setPanState(null)}
        className={`bg-white border border-slate-200 rounded-xl p-6 shadow-sm overflow-auto min-h-[480px] ${panState?.active ? "cursor-grabbing select-none" : ""}`}
      >
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading organization chart...</div>
        ) : roots.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No top-level hierarchy found yet. Click <strong>Add Person / Role</strong> or open &ldquo;Unassigned&rdquo; above.
          </div>
        ) : (
          <div className="min-w-full flex justify-center">
            <div
              ref={treeInnerRef}
              className="inline-flex items-start gap-8 origin-top transition-transform duration-200"
              style={{ transform: `scale(${zoom})` }}
            >
            {roots.map((root) => (
              <OrgTreeNode
                key={root.id}
                node={root}
                childrenMap={childrenMap}
                allNodes={nodes}
                contractors={contractors}
                collapsed={collapsed}
                toggleCollapse={toggleCollapse}
                searchQuery={searchQuery}
                onAssignManager={handleAssignManager}
                savingId={savingId}
                draggedId={draggedId}
                setDraggedId={setDraggedId}
                dropTargetId={dropTargetId}
                setDropTargetId={setDropTargetId}
              />
            ))}
            </div>
          </div>
        )}
      </div>

      {/* Add Branch Modal */}
      {branchOpen && (
        <ViewportPortal onBackdropClick={() => setBranchOpen(false)}>
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full max-h-[90vh] overflow-y-auto p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">Add Department / Crew Branch</h3>
                <p className="text-[11px] text-slate-500">Attach a custom branch (e.g. Engineering, Site Operations) under any leader.</p>
              </div>
              <button
                type="button"
                onClick={() => setBranchOpen(false)}
                className="w-7 h-7 rounded-full border border-slate-200 flex items-center justify-center text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleAddBranch} className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Branch Name *</label>
                <input
                  type="text"
                  required
                  value={branchForm.name}
                  onChange={(e) => setBranchForm({ ...branchForm, name: e.target.value })}
                  placeholder="e.g. Engineering, Site Operations, Tamil Crew"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 font-semibold"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Branch Type</label>
                <select
                  value={branchForm.branchType}
                  onChange={(e) => setBranchForm({ ...branchForm, branchType: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white font-semibold"
                >
                  <option value="Department Branch">Department Branch</option>
                  <option value="Engineering">Engineering</option>
                  <option value="Site Operations">Site Operations</option>
                  <option value="Field Crew">Field Crew</option>
                  <option value="Contractor Group">Contractor Group</option>
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Parent Leader</label>
                <select
                  value={branchForm.reportingManagerId}
                  onChange={(e) => setBranchForm({ ...branchForm, reportingManagerId: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white"
                >
                  <option value="">Top-level (No Parent)</option>
                  {nodes.map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.name} ({n.employeeCode} • {n.role})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Date of Birth (Optional)</label>
                <input
                  type="date"
                  value={addForm.dob}
                  onChange={(e) => setAddForm({ ...addForm, dob: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-slate-50"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setBranchOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 text-slate-600 font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={addingBranch}
                  className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold disabled:opacity-50 cursor-pointer"
                >
                  {addingBranch ? "Adding..." : "Create Branch"}
                </button>
              </div>
            </form>
          </div>
        </ViewportPortal>
      )}

      {/* Add Person / Role Modal */}
      {addOpen && (
        <ViewportPortal onBackdropClick={() => setAddOpen(false)}>
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full max-h-[90vh] overflow-y-auto p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">Add Person / Role to Org Chart</h3>
                <p className="text-[11px] text-slate-500">Auto-assigns next SRE- / SRL- code and places them live in the tree.</p>
              </div>
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                className="w-7 h-7 rounded-full border border-slate-200 flex items-center justify-center text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAddPerson} className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Full Name *</label>
                <input
                  type="text"
                  required
                  value={addForm.name}
                  onChange={(e) => setAddForm({ ...addForm, name: e.target.value })}
                  placeholder="e.g. Ravi"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 font-semibold"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Role / Designation</label>
                  <select
                    value={addForm.designation}
                    onChange={(e) => setAddForm({ ...addForm, designation: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white font-semibold"
                  >
                    {DESIGNATION_OPTIONS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                    <option value="__CUSTOM__">Custom Role...</option>
                  </select>
                  {addForm.designation === "__CUSTOM__" && (
                    <input
                      type="text"
                      required
                      value={addForm.customDesignation}
                      onChange={(e) => setAddForm({ ...addForm, customDesignation: e.target.value })}
                      placeholder="Enter custom role"
                      className="mt-1.5 w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs"
                    />
                  )}
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Category</label>
                  <select
                    value={addForm.category}
                    onChange={(e) => setAddForm({ ...addForm, category: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white font-semibold"
                  >
                    <option value="OFFICE_STAFF">Office Staff (SRE-)</option>
                    <option value="TAMIL_LABOUR">Tamil Labour (SRL-)</option>
                    <option value="HINDI_LABOUR">Hindi Crew (SRL-)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Primary Reporting Manager</label>
                <select
                  value={addForm.reportingManagerId}
                  onChange={(e) => setAddForm({ ...addForm, reportingManagerId: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white"
                >
                  <option value="">Top-level (No Manager)</option>
                  {nodes.map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.name} ({n.employeeCode} • {n.role})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Secondary Reporting Manager (Optional)</label>
                <select
                  value={addForm.secondaryManagerId}
                  onChange={(e) => setAddForm({ ...addForm, secondaryManagerId: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white"
                >
                  <option value="">None</option>
                  {nodes
                    .filter((n) => n.id !== addForm.reportingManagerId)
                    .map((n) => (
                      <option key={n.id} value={n.id}>
                        {n.name} ({n.employeeCode} • {n.role})
                      </option>
                    ))}
                </select>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAddOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 text-slate-600 font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={addingPerson}
                  className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold disabled:opacity-50 cursor-pointer"
                >
                  {addingPerson ? "Adding..." : "Add to Org Chart"}
                </button>
              </div>
            </form>
          </div>
        </ViewportPortal>
      )}
    </div>
  );
}
