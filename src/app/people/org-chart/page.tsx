"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Users, ShieldCheck, FileCheck2, Cake, GitFork } from "lucide-react";

interface OrgNode {
  id: string;
  employeeCode: string;
  name: string;
  role: string;
  category: string;
  reportingManagerId: string | null;
  maritalStatus: string;
  policySigned: boolean;
}

interface Analytics {
  totalEmployees: number;
  kycCompletedCount: number;
  kycCompletionPct: number;
  policySignedCount: number;
  upcomingBirthdays: Array<{ id: string; name: string; employeeCode: string; date: string }>;
  upcomingAnniversaries: Array<{ id: string; name: string; employeeCode: string; date: string }>;
}

function OrgTreeBranch({
  node,
  childrenMap,
  depth = 0,
}: {
  node: OrgNode;
  childrenMap: Map<string, OrgNode[]>;
  depth?: number;
}) {
  const reports = childrenMap.get(node.id) || [];
  return (
    <div className={depth > 0 ? "ml-6 pl-4 border-l-2 border-slate-200 mt-2" : "mt-3"}>
      <div className="inline-flex items-center gap-3 px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 shadow-sm">
        <div className="w-8 h-8 rounded-full bg-blue-100 text-blue-700 font-bold text-xs flex items-center justify-center">
          {node.name.slice(0, 2).toUpperCase()}
        </div>
        <div>
          <div className="text-sm font-semibold text-slate-900">
            {node.name}{" "}
            <span className="text-xs font-mono text-slate-500">({node.employeeCode})</span>
          </div>
          <div className="text-xs text-slate-500">{node.role}</div>
        </div>
        {reports.length > 0 && (
          <span className="ml-2 px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[11px] font-medium">
            {reports.length} report{reports.length === 1 ? "" : "s"}
          </span>
        )}
      </div>
      {reports.map((child) => (
        <OrgTreeBranch key={child.id} node={child} childrenMap={childrenMap} depth={depth + 1} />
      ))}
    </div>
  );
}

export default function OrgChartPage() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [nodes, setNodes] = useState<OrgNode[]>([]);
  const [analytics, setAnalytics] = useState<Analytics | null>(null);
  const [companyUnit, setCompanyUnit] = useState("");

  useEffect(() => {
    fetch("/api/labour/org-chart", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (!d.success) throw new Error(d.error || "Failed to load");
        setNodes(d.nodes || []);
        setAnalytics(d.analytics || null);
        setCompanyUnit(d.companyUnit || "");
      })
      .catch((e) => setError(e?.message || "Failed to load org chart"))
      .finally(() => setLoading(false));
  }, []);

  const nodeIds = new Set(nodes.map((n) => n.id));
  const childrenMap = new Map<string, OrgNode[]>();
  const roots: OrgNode[] = [];

  for (const n of nodes) {
    if (!n.reportingManagerId || !nodeIds.has(n.reportingManagerId)) {
      roots.push(n);
    } else {
      const list = childrenMap.get(n.reportingManagerId) || [];
      list.push(n);
      childrenMap.set(n.reportingManagerId, list);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 p-4 md:p-6 space-y-5">
      <div className="flex items-center justify-between bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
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
              Employee → Reporting Manager → Senior Manager → CEO {companyUnit ? `• ${companyUnit}` : ""}
            </p>
          </div>
        </div>
      </div>

      {analytics && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
            <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
              <span>Number of Employees</span>
              <Users className="w-4 h-4 text-blue-600" />
            </div>
            <div className="text-2xl font-bold text-slate-900 mt-1">{analytics.totalEmployees}</div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
            <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
              <span>KYC Completion Ratio</span>
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="text-2xl font-bold text-slate-900 mt-1">
              {analytics.kycCompletedCount}{" "}
              <span className="text-sm font-medium text-emerald-600">
                ({analytics.kycCompletionPct}%)
              </span>
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
            <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
              <span>Policy Document Signed</span>
              <FileCheck2 className="w-4 h-4 text-indigo-600" />
            </div>
            <div className="text-2xl font-bold text-slate-900 mt-1">{analytics.policySignedCount}</div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
            <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
              <span>Birthdays &amp; Anniversaries (30d)</span>
              <Cake className="w-4 h-4 text-amber-600" />
            </div>
            <div className="text-2xl font-bold text-slate-900 mt-1">
              {analytics.upcomingBirthdays.length + analytics.upcomingAnniversaries.length}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              {analytics.upcomingBirthdays.length} birthdays • {analytics.upcomingAnniversaries.length} anniversaries
            </div>
          </div>
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
        {loading ? (
          <div className="text-sm text-slate-500">Loading organization chart...</div>
        ) : error ? (
          <div className="text-sm text-red-600">{error}</div>
        ) : roots.length === 0 ? (
          <div className="text-sm text-slate-500">No active personnel found.</div>
        ) : (
          <div className="space-y-4">
            {roots.map((root) => (
              <OrgTreeBranch key={root.id} node={root} childrenMap={childrenMap} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
