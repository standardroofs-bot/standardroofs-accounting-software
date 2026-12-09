"use client";

import React, { useEffect, useMemo, useState } from "react";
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
} from "lucide-react";

interface OrgNode {
  id: string;
  employeeCode: string;
  name: string;
  role: string;
  category: string;
  reportingManagerId: string | null;
  reportingManagerCode?: string | null;
  maritalStatus: string;
  policySigned: boolean;
}

interface ContractorItem {
  id: string;
  code: string | null;
  name: string;
  specialty: string;
}

function getTierBadge(node: OrgNode): { label: string; cls: string } {
  const r = (node.role || "").toLowerCase();
  if (r.includes("ceo") || node.employeeCode === "SR-CEO") {
    return { label: "CEO", cls: "bg-purple-100 text-purple-800 border-purple-200" };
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
  if (node.category === "TAMIL_LABOUR") {
    return { label: "Tamil Labour", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" };
  }
  if (node.category === "HINDI_LABOUR") {
    return { label: "Hindi Crew", cls: "bg-amber-50 text-amber-700 border-amber-200" };
  }
  return { label: "Office Staff", cls: "bg-slate-100 text-slate-700 border-slate-200" };
}

interface Analytics {
  totalEmployees: number;
  kycCompletedCount: number;
  kycCompletionPct: number;
  policySignedCount: number;
  upcomingBirthdays: Array<{ id: string; name: string; employeeCode: string; date: string }>;
  upcomingAnniversaries: Array<{ id: string; name: string; employeeCode: string; date: string }>;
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
      <div className="w-60 rounded-xl bg-white border border-dashed border-slate-300 shadow-xs p-3">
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
          <div className="mt-2.5 pt-2 border-t border-slate-100 max-h-52 overflow-y-auto space-y-1.5">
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
}) {
  const allReports = childrenMap.get(node.id) || [];
  const officeReports = allReports.filter((r) => r.category === "OFFICE_STAFF");
  const tamilReports = allReports.filter((r) => r.category === "TAMIL_LABOUR");
  const hindiReports = allReports.filter((r) => r.category === "HINDI_LABOUR");
  const isFieldManager = node.employeeCode === "SRE-005" || node.employeeCode === "SRE-009";
  const contractorItems = node.employeeCode === "SRE-005" ? contractors : [];
  const hasFieldGroups = tamilReports.length > 0 || hindiReports.length > 0 || contractorItems.length > 0;
  const totalBranchCount = officeReports.length + (hasFieldGroups ? 1 : 0);
  const tier = getTierBadge(node);
  const isCollapsed = collapsed.has(node.id);
  const q = searchQuery.trim().toLowerCase();
  const isMatch =
    q.length > 0 &&
    (node.name.toLowerCase().includes(q) ||
      node.employeeCode.toLowerCase().includes(q) ||
      node.role.toLowerCase().includes(q));

  return (
    <div className="flex flex-col items-center">
      <div
        className={`relative w-64 rounded-xl bg-white border shadow-sm p-3 transition-all ${
          isMatch ? "border-blue-500 ring-2 ring-blue-200" : "border-slate-200"
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 shrink-0 rounded-full bg-blue-100 text-blue-700 font-bold text-xs flex items-center justify-center">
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

        {node.reportingManagerCode && (
          <div className="mt-1.5 px-2 py-0.5 rounded-md border border-dashed border-indigo-300 bg-indigo-50/60 text-[10px] font-semibold text-indigo-700 truncate">
            Dotted-line: {allNodes.find((x) => x.employeeCode === node.reportingManagerCode)?.name || node.reportingManagerCode} ({node.reportingManagerCode})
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

      {(totalBranchCount > 0 || (isFieldManager && contractorItems.length > 0)) && !isCollapsed && (
        <div className="flex flex-col items-center">
          <div className="w-px h-5 bg-slate-300" />
          <div className="relative flex items-start gap-5 pt-4">
            {totalBranchCount > 1 && (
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
    } catch (e: any) {
      setError(e?.message || "Failed to update reporting manager");
    } finally {
      setSavingId(null);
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

    // Separate true tree roots (have reports or are CEO/MD/Manager) from unassigned leaf workers
    const treeRoots: OrgNode[] = [];
    const unassignedWorkers: OrgNode[] = [];
    for (const r of topLevel) {
      const hasReports = (cMap.get(r.id) || []).length > 0;
      const isLeadership = /ceo|managing director|director|manager|head/i.test(r.role);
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
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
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
              CEO → Senior Manager → Reporting Manager → Employee {companyUnit ? `• ${companyUnit}` : ""}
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
              className="p-1.5 hover:bg-slate-100 text-slate-700"
              title="Zoom out"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <span className="px-2 text-xs font-mono text-slate-600">{Math.round(zoom * 100)}%</span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(1.5, Number((z + 0.1).toFixed(2))))}
              className="p-1.5 hover:bg-slate-100 text-slate-700"
              title="Zoom in"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setZoom(1)}
              className="p-1.5 hover:bg-slate-100 text-slate-700 border-l border-slate-200"
              title="Reset zoom"
            >
              <Maximize2 className="w-4 h-4" />
            </button>
          </div>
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
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 hover:bg-amber-100 text-sm font-medium"
          >
            <UserPlus className="w-4 h-4" />
            Unassigned ({unassigned.length})
          </button>
        </div>
      </div>

      {analytics && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500 uppercase">
              <span>Total Employees</span>
              <Users className="w-4 h-4 text-blue-600" />
            </div>
            <div className="mt-2 text-2xl font-bold text-slate-900">{analytics.totalEmployees}</div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500 uppercase">
              <span>KYC Completion</span>
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="mt-2 text-2xl font-bold text-slate-900">
              {analytics.kycCompletedCount} / {analytics.totalEmployees}{" "}
              <span className="text-sm font-medium text-emerald-600">({analytics.kycCompletionPct}%)</span>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500 uppercase">
              <span>Policy Signed</span>
              <FileCheck2 className="w-4 h-4 text-indigo-600" />
            </div>
            <div className="mt-2 text-2xl font-bold text-slate-900">{analytics.policySignedCount}</div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500 uppercase">
              <span>Birthdays &amp; Anniversaries (30d)</span>
              <Cake className="w-4 h-4 text-amber-600" />
            </div>
            <div className="mt-2 text-2xl font-bold text-slate-900">
              {analytics.upcomingBirthdays.length + analytics.upcomingAnniversaries.length}
            </div>
            <div className="text-xs text-slate-500 mt-0.5">
              {analytics.upcomingBirthdays.length} birthdays • {analytics.upcomingAnniversaries.length} anniversaries
            </div>
          </div>
        </div>
      )}

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-xl text-sm">
          {error}
        </div>
      )}

      {drawerOpen && (
        <div className="bg-white border border-amber-200 rounded-xl p-4 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">
              Unassigned Manager ({filteredUnassigned.length})
            </h2>
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              className="text-xs text-slate-500 hover:text-slate-800"
            >
              Close
            </button>
          </div>
          {filteredUnassigned.length === 0 ? (
            <p className="text-xs text-slate-500">All workers have a reporting manager assigned.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 max-h-80 overflow-y-auto pr-1">
              {filteredUnassigned.map((u) => (
                <div key={u.id} className="p-2.5 rounded-lg border border-slate-200 bg-slate-50 space-y-1.5">
                  <div className="text-xs font-semibold text-slate-900 truncate">
                    {u.name} <span className="font-mono text-slate-500">({u.employeeCode})</span>
                  </div>
                  <div className="text-[11px] text-slate-500 truncate">{u.role}</div>
                  <select
                    aria-label={`Assign manager for ${u.name}`}
                    value=""
                    disabled={savingId === u.id}
                    onChange={(e) => handleAssignManager(u.id, e.target.value || null)}
                    className="w-full text-[11px] bg-white border border-slate-200 rounded px-2 py-1 text-slate-700"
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

      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm overflow-x-auto min-h-[420px]">
        {loading ? (
          <div className="text-sm text-slate-500">Loading organization chart...</div>
        ) : roots.length === 0 ? (
          <div className="text-sm text-slate-500">
            No top-level hierarchy found yet. Open &ldquo;Unassigned&rdquo; above to assign reporting managers.
          </div>
        ) : (
          <div
            className="inline-flex items-start gap-10 origin-top-left transition-transform"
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
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
