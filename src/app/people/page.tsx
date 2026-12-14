"use client";

import React, { useEffect, useState, useMemo } from "react";
import Link from "next/link";
import {
  Building2,
  HardHat,
  Users2,
  Truck,
  Plus,
  Search,
  Download,
  Printer,
  History,
  FileSpreadsheet,
  Edit2,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  RotateCcw,
  Clock,
  Phone,
  FileCheck,
  ShieldCheck,
  CreditCard,
  Building,
  GraduationCap,
  Sparkles,
  Upload,
  X,
  ExternalLink,
  Loader2,
  Settings,
  LayoutGrid,
  List,
  Camera,
  Eye,
  EyeOff,
  Copy,
  Check,
  FileText,
  MessageCircle,
  Wallet,
} from "lucide-react";
import { formatINR } from "@/lib/decimal";
import ModuleHeaderWithAnalytics from "@/components/common/ModuleHeaderWithAnalytics";
import ArchiveConfirmModal from "@/components/common/ArchiveConfirmModal";
import { RosterManagerDrawer } from "@/components/workforce/RosterManagerDrawer";
import BirthdayCelebrationBanner from "@/components/workforce/BirthdayCelebrationBanner";
import { AppraisalArchiveModal } from "@/components/payroll/AppraisalArchiveModal";
import AttendanceSettingsModal from "@/components/attendance/AttendanceSettingsModal";
import EmployeeMultiYearDossierModal from "@/components/attendance/EmployeeMultiYearDossierModal";
import WorkerKycProfileDrawer, { WorkerKycData } from "@/components/labour/WorkerKycProfileDrawer";
import { OfferLetterAndExitModal } from "@/components/labour/OfferLetterAndExitModal";
import LabourSmartImportModal from "@/components/labour/LabourSmartImportModal";
import QuickEmployeeAdvanceModal from "@/components/advances/QuickEmployeeAdvanceModal";
import { exportToExcel } from "@/lib/exportUtils";
import { ViewportPortal } from "@/components/ui/ViewportPortal";
import { useCrossAccountRefresh } from "@/hooks/useCrossAccountRefresh";
import { ReportPreviewModal, ReportPreviewConfig, printCleanA4Report } from "@/components/common/ReportPreviewModal";
import { SafeAvatar } from "@/components/ui/SafeAvatar";
import { InitialsAvatar } from "@/components/ui/ErpPrimitives";
import { isOwnerPerson } from "@/lib/workforceOrg";
import {
  toTitleCase,
  getTwoLetterInitials,
  getRichGradientAvatar,
  buildFileDownloadUrl,
  extractUploadedFileName,
} from "@/lib/uiFormatters";

type SegmentType = "SR_OFFICE" | "TAMIL" | "HINDI" | "CONTRACTOR";

const EDITORIAL_AVATARS = [
  "bg-indigo-50 text-indigo-700 border border-indigo-200/70",
  "bg-emerald-50 text-emerald-700 border border-emerald-200/70",
  "bg-amber-50 text-amber-700 border border-amber-200/70",
  "bg-sky-50 text-sky-700 border border-sky-200/70",
  "bg-violet-50 text-violet-700 border border-violet-200/70",
  "bg-rose-50 text-rose-700 border border-rose-200/70",
  "bg-teal-50 text-teal-700 border border-teal-200/70",
];

function getEditorialAvatarClass(name: string, idx: number) {
  let hash = idx;
  for (let i = 0; i < name.length; i++) {
    hash += name.charCodeAt(i);
  }
  return EDITORIAL_AVATARS[Math.abs(hash) % EDITORIAL_AVATARS.length];
}

function getWorkerDocSteps(w: any) {
  const bankAcct = w.bankAccountNo || w.bankAccountNumber || "";
  const bankIfsc = w.bankIfsc || w.ifscCode || "";
  const hasId = Boolean(w.aadhaarNumber || w.panNumber || w.drivingLicenseNumber);
  const hasBank = Boolean(bankAcct && bankIfsc);
  const hasSoftCopy = Boolean(
    w.aadhaarDocUrl ||
      w.panDocUrl ||
      w.drivingLicenseDocUrl ||
      w.bankPassbookDoc ||
      w.edu10thDoc ||
      w.edu12thDoc ||
      w.eduDegreeDoc ||
      w.experienceLetterDoc ||
      w.photoUrl
  );
  const completedSteps = [hasId, hasBank, hasSoftCopy].filter(Boolean).length;
  return { bankAcct, hasId, hasBank, hasSoftCopy, completedSteps };
}

function parseExperienceSummary(raw?: string | null): string {
  if (!raw) return "";
  const trimmed = raw.trim();
  if (!trimmed) return "";
  try {
    const parsed = JSON.parse(trimmed);
    if (Array.isArray(parsed)) {
      return parsed
        .map((e: any) =>
          [e?.company, e?.role && e.role !== "Prior Experience" ? e.role : "", e?.fromYear ? `${e.fromYear}${e.toYear ? `–${e.toYear}` : ""}` : ""]
            .filter(Boolean)
            .join(" • ")
        )
        .filter(Boolean)
        .join("; ");
    }
  } catch {}
  return trimmed;
}

function SeparateDocumentCard({
  title,
  subtitle,
  url,
  downloadName,
  uploading,
  onUpload,
  onRemove,
}: {
  title: string;
  subtitle?: string;
  url: string;
  downloadName: string;
  uploading: boolean;
  onUpload: (file: File) => void;
  onRemove: () => void;
}) {
  return (
    <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-2">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <FileText className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
          <span className="font-bold text-xs text-slate-800 dark:text-slate-200 truncate">{title}</span>
          {url ? (
            <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold shrink-0">
              Uploaded
            </span>
          ) : (
            <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 text-[10px] font-medium shrink-0">
              Not Uploaded
            </span>
          )}
        </div>
        {url ? (
          <div className="text-[10.5px] text-slate-500 font-mono truncate mt-0.5" title={extractUploadedFileName(url, title)}>
            {extractUploadedFileName(url, title)}
          </div>
        ) : subtitle ? (
          <div className="text-[10.5px] text-slate-400 mt-0.5">{subtitle}</div>
        ) : null}
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        {url && (
          <>
            <a
              href={url}
              target="_blank"
              rel="noreferrer"
              className="px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 text-[11px] font-bold transition inline-flex items-center gap-1"
            >
              <ExternalLink className="w-3 h-3" />
              <span>View</span>
            </a>
            <a
              href={buildFileDownloadUrl(url, downloadName)}
              download={downloadName}
              className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-[11px] font-bold transition inline-flex items-center gap-1"
            >
              <Download className="w-3 h-3" />
              <span>Download</span>
            </a>
          </>
        )}
        <label className="px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200/80 text-[11px] font-bold cursor-pointer inline-flex items-center gap-1 transition">
          <Upload className="w-3 h-3" />
          <span>{uploading ? "Uploading..." : url ? "Replace" : "Upload File (PDF/JPG/PNG)"}</span>
          <input
            type="file"
            accept=".pdf,.png,.jpg,.jpeg,.webp"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onUpload(f);
              e.target.value = "";
            }}
          />
        </label>
        {url && (
          <button
            type="button"
            onClick={onRemove}
            className="p-1.5 rounded-lg text-rose-500 hover:text-rose-700 hover:bg-rose-50 transition cursor-pointer"
            title="Remove file"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}

function KycProgressRing({ completed, total = 3 }: { completed: number; total?: number }) {
  const radius = 14;
  const circumference = 2 * Math.PI * radius;
  const progress = Math.max(0, Math.min(1, completed / total));
  const strokeDashoffset = circumference * (1 - progress);
  const strokeColor =
    completed === total ? "#10b981" : completed > 0 ? "#0284c7" : "#cbd5e1";

  return (
    <div className="relative w-9 h-9 flex items-center justify-center shrink-0">
      <svg className="w-9 h-9 -rotate-90" viewBox="0 0 36 36">
        <circle cx="18" cy="18" r={radius} fill="none" stroke="#e2e8f0" strokeWidth="3" />
        <circle
          cx="18"
          cy="18"
          r={radius}
          fill="none"
          stroke={strokeColor}
          strokeWidth="3"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={strokeDashoffset}
        />
      </svg>
      <span
        className={`absolute text-[9.5px] font-bold tabular-nums ${
          completed === total ? "text-emerald-700" : completed > 0 ? "text-sky-700" : "text-slate-500"
        }`}
      >
        {completed}/{total}
      </span>
    </div>
  );
}

export default function LabourWorkforceMasterPage() {
  const [activeSegment, setActiveSegment] = useState<SegmentType>("SR_OFFICE");
  const [statusFilter, setStatusFilter] = useState<"ACTIVE" | "ARCHIVED">("ACTIVE");
  const [viewMode, setViewMode] = useState<"table" | "cards" | "advances">("table");
  const [advanceSummaryMap, setAdvanceSummaryMap] = useState<
    Record<
      string,
      {
        totalGiven: number;
        totalDeducted: number;
        pendingBalance: number;
        carryForwardAmount: number;
        entryCount: number;
      }
    >
  >({});
  const [allAdvanceRows, setAllAdvanceRows] = useState<any[]>([]);
  const [togglingAdvanceId, setTogglingAdvanceId] = useState<string | null>(null);
  const [advSearch, setAdvSearch] = useState("");
  const [advFilter, setAdvFilter] = useState<"ALL" | "CARRY_FORWARD" | "SETTLED" | "HAS_HISTORY">("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  useEffect(() => {
    if (typeof window !== "undefined") {
      const q = new URLSearchParams(window.location.search).get("search");
      if (q) setSearchQuery(q);
    }
  }, []);
  const [loading, setLoading] = useState(true);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [showSalaries, setShowSalaries] = useState(false);
  const [copiedPhoneId, setCopiedPhoneId] = useState<string | null>(null);
  const [spotlightWorkerId, setSpotlightWorkerId] = useState<string | null>(null);
  const [showRosterDrawer, setShowRosterDrawer] = useState(false);
  const [appraisalWorker, setAppraisalWorker] = useState<{ id: string; name: string; employeeCode: string } | null>(null);
  const [advanceModalWorker, setAdvanceModalWorker] = useState<WorkerKycData | null>(null);
  const [quickFilter, setQuickFilter] = useState<"ALL" | "KYC_COMPLETE" | "MISSING_KYC" | "ACTIVE" | "INACTIVE" | "RELIEVED" | "ARCHIVED">("ALL");
  const [kycHealth, setKycHealth] = useState({
    srOffice: 0,
    tamil: 0,
    hindi: 0,
    contractor: 0,
  });
  const [kycSummary, setKycSummary] = useState<{
    full: number;
    partial: number;
    pending: number;
    verifiedCount?: number;
    totalCount?: number;
    percent?: number;
  }>({
    full: 0,
    partial: 0,
    pending: 0,
    verifiedCount: 0,
    totalCount: 0,
    percent: 0,
  });
  const [policyStats, setPolicyStats] = useState({ signed: 0, total: 0, percent: 0 });
  const [upcomingMilestones, setUpcomingMilestones] = useState<
    Array<{
      id: string;
      name: string;
      employeeCode: string;
      type: "Birthday" | "Work Anniversary";
      dateLabel: string;
      daysUntil: number;
      years?: number;
    }>
  >([]);
  const [showMilestonesPopover, setShowMilestonesPopover] = useState(false);
  const [offerExitModal, setOfferExitModal] = useState<{
    mode: "OFFER_LETTER" | "EXIT_FNF";
    worker: any;
  } | null>(null);

  useEffect(() => {
    fetch("/api/labour/org-chart", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.success && Array.isArray(d.nodes)) {
          setOrgManagers(d.nodes);
        }
      })
      .catch(() => {});
    fetch("/api/auth/me", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (d.success) {
          const role = String(d.user?.role || "").toUpperCase();
          const email = String(d.user?.email || "").trim().toLowerCase();
          const isInternalFull = [
            "superadmin@standardroofs.in",
            "accounts@standardroofs.in",
            "hr@standardroofs.in",
            "technical@standardroofs.in",
            "seniormanager@standardroofs.in",
            "manager@standardroofs.in",
          ].includes(email);
          if (role === "SUPER_ADMIN" || role === "MANAGING_DIRECTOR" || isInternalFull) {
            setIsSuperAdmin(true);
          }
        }
      })
      .catch(() => {});
  }, []);

  // Workforce records from DB
  const [workers, setWorkers] = useState<any[]>([]);
  const [orgManagers, setOrgManagers] = useState<Array<{ id: string; employeeCode: string; name: string; role: string }>>([]);
  const [assigningMgrId, setAssigningMgrId] = useState<string | null>(null);
  const [segmentCounts, setSegmentCounts] = useState({
    srOffice: 0,
    tamil: 0,
    hindi: 0,
    contractor: 0,
    total: 0,
  });

  // Modals state
  const [showSmartImportModal, setShowSmartImportModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showAddEditModal, setShowAddEditModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [docPreview, setDocPreview] = useState<{
    label: string;
    url: string;
    downloadName: string;
    docType?: string;
    workerId?: string;
    employeeCode?: string;
  } | null>(null);
  const [docPreviewStatus, setDocPreviewStatus] = useState<"loading" | "ok" | "missing">("loading");
  const [docReuploading, setDocReuploading] = useState(false);
  const [reportPreview, setReportPreview] = useState<ReportPreviewConfig | null>(null);

  useEffect(() => {
    if (!docPreview?.url) {
      setDocPreviewStatus("loading");
      return;
    }
    let cancelled = false;
    setDocPreviewStatus("loading");
    fetch(docPreview.url, { method: "GET", cache: "no-store" })
      .then((res) => {
        if (!cancelled) setDocPreviewStatus(res.ok ? "ok" : "missing");
      })
      .catch(() => {
        if (!cancelled) setDocPreviewStatus("missing");
      });
    return () => {
      cancelled = true;
    };
  }, [docPreview]);

  // Selected Worker state
  const [selectedWorkerForKyc, setSelectedWorkerForKyc] = useState<WorkerKycData | null>(null);
  const [selectedWorkerForDossier, setSelectedWorkerForDossier] = useState<any | null>(null);
  const [selectedWorkerForAction, setSelectedWorkerForAction] = useState<any | null>(null);

  // Form State for Add / Edit
  const [formData, setFormData] = useState({
    id: "",
    name: "",
    employeeCode: "",
    empCode: "",
    fatherName: "",
    dob: "",
    phone: "",
    address: "",
    photoUrl: "",
    category: "OFFICE_STAFF",
    companyUnit: "STANDARD_ROOFS",
    designation: "",
    monthlySalary: 15000,
    dailyWage: 850,
    payCycle: "MONTHLY",
    baseWage: 0,
    cashAdvanceBalance: 0,
    tradeSpecialty: "",
    contractorLeadName: "",
    defaultHeadcount: 1,
    dateOfJoining: new Date().toISOString().split("T")[0],
    aadhaarNumber: "",
    aadhaarDocUrl: "",
    panNumber: "",
    panDocUrl: "",
    drivingLicenseNumber: "",
    drivingLicenseDocUrl: "",
    bankPassbookDoc: "",
    edu10thDoc: "",
    edu12thDoc: "",
    eduDegreeDoc: "",
    experienceLetterDoc: "",
    bankAccountName: "",
    bankName: "",
    bankAccountNo: "",
    bankAccountNumber: "",
    bankIfsc: "",
    bankBranch: "",
    location: "Erode",
    state: "Tamil Nadu",
    defaultVehicleAllowance: 0,
    tenthDetails: "",
    twelfthDetails: "",
    graduationDetails: "",
    experienceJson: "",
    priorExperienceText: "",
    reportingManagerId: "",
    secondaryManagerId: "",
    employmentStatus: "ACTIVE",
  });

  const [modalKycTab, setModalKycTab] = useState<"profile" | "kyc" | "bank" | "education">("profile");
  const [uploadingField, setUploadingField] = useState<string | null>(null);

  useCrossAccountRefresh(
    () => fetchWorkers(true),
    Boolean(
      showAddEditModal ||
        showDeleteModal ||
        showSmartImportModal ||
        showSettingsModal ||
        showRosterDrawer ||
        selectedWorkerForKyc
    )
  );
  const fetchWorkers = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      let url = "/api/labour?";
      const params = new URLSearchParams();
      params.set("status", statusFilter);

      if (searchQuery.trim()) {
        params.set("search", searchQuery.trim());
      }

      if (activeSegment === "SR_OFFICE") {
        params.set("category", "OFFICE_STAFF");
      } else if (activeSegment === "TAMIL") {
        params.set("category", "TAMIL_LABOUR");
      } else if (activeSegment === "HINDI") {
        params.set("category", "HINDI_LABOUR");
      } else if (activeSegment === "CONTRACTOR") {
        params.set("category", "CONTRACTOR_TEAM");
      }

      const res = await fetch(`${url}${params.toString()}`, { cache: "no-store" });
      const data = await res.json();
      if (data.success) {
        const latestWorkers = data.labourers || [];
        setWorkers(latestWorkers);
        setSelectedWorkerForKyc((prev) =>
          prev ? latestWorkers.find((x: any) => x.id === prev.id) || prev : null
        );
        if (data.segmentCounts) {
          setSegmentCounts(data.segmentCounts);
        }
        if (data.kycHealth) {
          setKycHealth(data.kycHealth);
        }
        if (data.kycSummary) {
          setKycSummary(data.kycSummary);
        }
        if (data.policyStats) {
          setPolicyStats(data.policyStats);
        }
        if (Array.isArray(data.upcomingMilestones)) {
          setUpcomingMilestones(data.upcomingMilestones);
        }
      }
    } catch (err) {
      console.error("Failed to load workforce directory:", err);
    } finally {
      setLoading(false);
    }
  };

  const fetchAdvanceLedger = async () => {
    try {
      const res = await fetch("/api/advances?type=EMPLOYEE", { cache: "no-store" });
      const data = await res.json();
      if (data.success) {
        setAdvanceSummaryMap(data.perEmployeeSummary || {});
        setAllAdvanceRows(data.advances || []);
      }
    } catch (err) {
      console.error("Failed to load advance ledger:", err);
    }
  };

  const handleToggleCarryForward = async (adv: any) => {
    if (!adv?.id || adv.status === "DEDUCTED" || adv.status === "SETTLED") return;
    const nextStatus = adv.status === "CARRY_FORWARD" ? "PENDING_DEDUCTION" : "CARRY_FORWARD";
    setTogglingAdvanceId(adv.id);
    try {
      const res = await fetch(`/api/advances/${adv.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = await res.json();
      if (data.success) {
        await Promise.all([fetchAdvanceLedger(), fetchWorkers()]);
      }
    } catch (err) {
      console.error("Failed to toggle carry-forward:", err);
    } finally {
      setTogglingAdvanceId(null);
    }
  };

  useEffect(() => {
    fetchWorkers();
    fetchAdvanceLedger();
  }, [activeSegment, statusFilter, searchQuery]);

  const getEligibleManagers = (segmentOrCategory?: string | null, excludeId?: string | null) => {
    const pool = (orgManagers.length > 0 ? orgManagers : workers).map((m: any) => ({
      id: m.id,
      employeeCode: m.employeeCode || m.code || "",
      name: m.name || "",
      role: String(m.role || m.designation || ""),
    }));
    const seg = String(segmentOrCategory || activeSegment).toUpperCase();
    const isFieldSegment =
      seg === "TAMIL" ||
      seg === "HINDI" ||
      seg === "CONTRACTOR" ||
      seg === "TAMIL_LABOUR" ||
      seg === "HINDI_LABOUR" ||
      seg === "CONTRACTOR_TEAM";

    return pool.filter((m) => {
      if (excludeId && m.id === excludeId) return false;
      const code = m.employeeCode.toUpperCase();
      const roleLower = m.role.toLowerCase();
      if (isFieldSegment) {
        return (
          roleLower.includes("senior manager") ||
          roleLower === "manager" ||
          roleLower.includes("supervisor")
        );
      }
      if (code.startsWith("SRL-") || code.startsWith("CON")) return false;
      return (
        code === "SR-CEO" ||
        code === "SR-CTO" ||
        roleLower.includes("ceo") ||
        roleLower.includes("cto") ||
        roleLower.includes("senior manager") ||
        roleLower === "manager" ||
        roleLower.includes("team lead") ||
        roleLower.includes("supervisor") ||
        roleLower.includes("project lead")
      );
    });
  };

  const handleInlineAssignManager = async (
    employeeId: string,
    reportingManagerId: string | null,
    isSecondary = false
  ) => {
    if (!employeeId) return;
    setAssigningMgrId(employeeId);
    try {
      const payload = isSecondary
        ? { employeeId, secondaryManagerId: reportingManagerId }
        : { employeeId, reportingManagerId };
      const res = await fetch("/api/labour/org-chart", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        alert(data.error || "Failed to update reporting manager.");
      } else {
        await fetchWorkers();
      }
    } catch (err: any) {
      alert(err?.message || "Failed to update reporting manager.");
    } finally {
      setAssigningMgrId(null);
    }
  };

  // Handle open Add Modal
  const handleOpenAdd = () => {
    let cat = "OFFICE_STAFF";
    let unit = "STANDARD_ROOFS";
    let desig = "Staff";
    let mSal = 15000;
    let dWage = 850;

    if (activeSegment === "TAMIL") {
      cat = "TAMIL_LABOUR";
      desig = "Fitter / Layer";
      mSal = 0;
      dWage = 850;
    } else if (activeSegment === "HINDI") {
      cat = "HINDI_LABOUR";
      desig = "Site Helper";
      mSal = 0;
      dWage = 750;
    } else if (activeSegment === "CONTRACTOR") {
      cat = "CONTRACTOR_TEAM";
      desig = "Contractor Lead";
      mSal = 0;
      dWage = 1200;
    }

    const autoPrefix = cat === "OFFICE_STAFF" ? "SRE-" : cat === "TAMIL_LABOUR" || cat === "HINDI_LABOUR" ? "SRL-" : "";
    let autoCode = "";
    if (autoPrefix) {
      let maxNum = 0;
      for (const w of workers) {
        if (String(w.employeeCode || "").startsWith(autoPrefix)) {
          const m = String(w.employeeCode).match(/(\d+)$/);
          if (m) maxNum = Math.max(maxNum, parseInt(m[1], 10));
        }
      }
      autoCode = `${autoPrefix}${String(maxNum + 1).padStart(3, "0")}`;
    }

    setFormData({
      id: "",
      name: "",
      employeeCode: autoCode,
      empCode: autoCode,
      fatherName: "",
      dob: "",
      phone: "",
      address: "",
      photoUrl: "",
      category: cat,
      companyUnit: unit,
      designation: desig,
      monthlySalary: mSal,
      dailyWage: dWage,
      payCycle: cat === "OFFICE_STAFF" ? "MONTHLY" : "DAILY",
      baseWage: 0,
      cashAdvanceBalance: 0,
      tradeSpecialty: "",
      contractorLeadName: "",
      defaultHeadcount: 1,
      dateOfJoining: new Date().toISOString().split("T")[0],
      aadhaarNumber: "",
      aadhaarDocUrl: "",
      panNumber: "",
      panDocUrl: "",
      drivingLicenseNumber: "",
      drivingLicenseDocUrl: "",
      bankPassbookDoc: "",
      edu10thDoc: "",
      edu12thDoc: "",
      eduDegreeDoc: "",
      experienceLetterDoc: "",
      bankAccountName: "",
      bankName: "",
      bankAccountNo: "",
      bankAccountNumber: "",
      bankIfsc: "",
      bankBranch: "",
      location: "Erode",
      state: "Tamil Nadu",
      defaultVehicleAllowance: 0,
      tenthDetails: "",
      twelfthDetails: "",
      graduationDetails: "",
      experienceJson: "",
      priorExperienceText: "",
      reportingManagerId: "",
      secondaryManagerId: "",
      employmentStatus: "ACTIVE",
    });
    setSelectedWorkerForAction(null);
    setModalKycTab("profile");
    setShowAddEditModal(true);
  };

  // Handle open Edit Modal
  const handleOpenEdit = (w: any) => {
    setSelectedWorkerForAction(w);
    setFormData({
      id: w.id,
      name: w.name || "",
      employeeCode: w.employeeCode || w.code || "",
      empCode: w.empCode || "",
      fatherName: w.fatherName || "",
      dob: w.dob || "",
      phone: w.phone || "",
      address: w.address || "",
      photoUrl: w.photoUrl || "",
      category: w.category || (activeSegment === "CONTRACTOR" ? "CONTRACTOR_TEAM" : "OFFICE_STAFF"),
      companyUnit: w.companyUnit || "STANDARD_ROOFS",
      designation: w.designation || w.role || "",
      monthlySalary: w.monthlySalary !== null && w.monthlySalary !== undefined ? Number(w.monthlySalary) : 0,
      dailyWage: w.dailyWage !== null && w.dailyWage !== undefined ? Number(w.dailyWage) : w.dailyRate ? Number(w.dailyRate) : 0,
      payCycle:
        w.payCycle === "DAILY" || (Number(w.dailyWage || w.dailyRate || 0) > 0 && Number(w.monthlySalary || 0) === 0)
          ? "DAILY"
          : "MONTHLY",
      baseWage: w.baseWage ? Number(w.baseWage) : 0,
      cashAdvanceBalance: w.cashAdvanceBalance ? Number(w.cashAdvanceBalance) : 0,
      tradeSpecialty: w.tradeSpecialty || w.specialty || "",
      contractorLeadName: w.contractorLeadName || w.fatherName || "",
      defaultHeadcount: w.defaultHeadcount || 1,
      dateOfJoining: w.dateOfJoining ? w.dateOfJoining.split("T")[0] : "",
      aadhaarNumber: w.aadhaarNumber || "",
      aadhaarDocUrl: w.aadhaarDocUrl || "",
      panNumber: w.panNumber || "",
      panDocUrl: w.panDocUrl || "",
      drivingLicenseNumber: w.drivingLicenseNumber || "",
      drivingLicenseDocUrl: w.drivingLicenseDocUrl || "",
      bankPassbookDoc: w.bankPassbookDoc || "",
      edu10thDoc: w.edu10thDoc || "",
      edu12thDoc: w.edu12thDoc || "",
      eduDegreeDoc: w.eduDegreeDoc || "",
      experienceLetterDoc: w.experienceLetterDoc || "",
      bankAccountName: w.bankAccountName || w.name || "",
      bankName: w.bankName || "",
      bankAccountNo: w.bankAccountNo || w.bankAccountNumber || "",
      bankAccountNumber: w.bankAccountNumber || w.bankAccountNo || "",
      bankIfsc: w.bankIfsc || w.ifscCode || "",
      bankBranch: w.bankBranch || "",
      location: w.location || "Erode",
      state: w.state || "Tamil Nadu",
      defaultVehicleAllowance: w.defaultVehicleAllowance ? Number(w.defaultVehicleAllowance) : 0,
      tenthDetails: w.tenthDetails || "",
      twelfthDetails: w.twelfthDetails || "",
      graduationDetails: w.graduationDetails || "",
      experienceJson: w.experienceJson || "",
      priorExperienceText: parseExperienceSummary(w.experienceJson),
      reportingManagerId: w.reportingManagerId || "",
      secondaryManagerId: w.secondaryManagerId || "",
      employmentStatus: w.employmentStatus || "ACTIVE",
    });
    setModalKycTab("profile");
    setShowAddEditModal(true);
  };

  // Upload Document / Photo Handler
  const handleUploadFile = async (field: string, file: File) => {
    try {
      setUploadingField(field);
      const data = new FormData();
      data.append("file", file);
      data.append("documentType", field);
      if (formData.employeeCode || formData.empCode) {
        data.append("employeeCode", formData.employeeCode || formData.empCode);
      }
      if (formData.id) {
        data.append("employeeId", formData.id);
      }

      const res = await fetch("/api/upload/kyc", {
        method: "POST",
        body: data,
      });

      const json = await res.json();
      if (json.success && json.url) {
        setFormData((prev) => ({
          ...prev,
          [field]: json.url,
        }));
      } else {
        alert(json.error || "File upload failed.");
      }
    } catch (err: any) {
      alert("Failed to upload: " + err.message);
    } finally {
      setUploadingField(null);
    }
  };

  // Save Worker
  const handleSaveWorker = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const isEdit = Boolean(formData.id);
      const isContractor = activeSegment === "CONTRACTOR" || formData.category === "CONTRACTOR_TEAM";
      const method = isEdit ? "PUT" : "POST";

      let nextExperienceJson = formData.experienceJson;
      const trimmedExp = formData.priorExperienceText.trim();
      if (trimmedExp && trimmedExp !== parseExperienceSummary(formData.experienceJson)) {
        nextExperienceJson = JSON.stringify([
          { company: trimmedExp, role: "Prior Experience", fromYear: "", toYear: "" },
        ]);
      } else if (!trimmedExp) {
        nextExperienceJson = "";
      }

      const res = await fetch("/api/labour", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...formData,
          experienceJson: nextExperienceJson,
          isContractor,
        }),
      });

      const data = await res.json();
      if (data.success) {
        setShowAddEditModal(false);
        fetchWorkers();
      } else {
        alert(data.error || "Failed to save record.");
      }
    } catch (err: any) {
      alert("Error saving: " + err.message);
    }
  };

  // Soft Delete Worker to Recycle Bin
  const handleDeleteWorker = async () => {
    if (!selectedWorkerForAction) return;
    try {
      const isContractor = activeSegment === "CONTRACTOR" || selectedWorkerForAction.isContractor;
      const res = await fetch(
        `/api/labour?id=${selectedWorkerForAction.id}&isContractor=${isContractor ? "true" : "false"}`,
        { method: "DELETE" }
      );
      const data = await res.json();
      if (data.success) {
        setShowDeleteModal(false);
        setSelectedWorkerForAction(null);
        fetchWorkers();
      } else {
        alert(data.error || "Failed to delete record.");
      }
    } catch (err: any) {
      alert("Error deleting: " + err.message);
    }
  };

  // Export Table Data to Excel
  const handleExportExcel = () => {
    const exportRows = workers.map((w) => ({
      "Code / ID": w.employeeCode || w.code || "—",
      "Full Name": w.name,
      "Father / Lead": w.fatherName || w.contractorLeadName || "—",
      "Segment / Unit":
        w.category === "OFFICE_STAFF"
          ? "Standard Roofs Office"
          : w.category === "TAMIL_LABOUR"
          ? "Tamil Site Labour"
          : w.category === "HINDI_LABOUR"
          ? "Hindi Crew"
          : "Contractor Team",
      "Designation / Role": w.designation || w.role || w.tradeSpecialty || w.specialty || "—",
      "Monthly Salary (₹)": isSuperAdmin && showSalaries && w.monthlySalary ? Number(w.monthlySalary) : "••••••",
      "Daily Wage / Rate (₹)": isSuperAdmin && showSalaries && (w.dailyWage || w.dailyRate) ? Number(w.dailyWage || w.dailyRate) : "••••••",
      "Phone": w.phone || "—",
      "Address / Native": w.address || "—",
      "Aadhaar Number": w.aadhaarNumber || "—",
      "PAN Number": w.panNumber || "—",
      "Driving License": w.drivingLicenseNumber || "—",
      "Bank Name": w.bankName || "—",
      "Account Number": w.bankAccountNo || w.bankAccountNumber || "—",
      "IFSC Code": w.bankIfsc || w.ifscCode || "—",
      "Branch": w.bankBranch || "—",
      "10th Standard": w.tenthDetails || "—",
      "12th Standard": w.twelfthDetails || "—",
      "Graduation": w.graduationDetails || "—",
      "Status": w.status,
    }));

    setReportPreview({
      title: `Workforce Directory — ${activeSegment.replace(/_/g, " ")}`,
      subtitle: `Status Filter: ${statusFilter} • ${exportRows.length} Personnel`,
      filename: `SRBooks_Workforce_${activeSegment}_${statusFilter}`,
      sheetName: "Workforce",
      summaryKpis: [
        { label: "Segment", value: activeSegment.replace(/_/g, " ") },
        { label: "Total Records", value: exportRows.length },
      ],
      columns: Object.keys(exportRows[0] || {}),
      rows: exportRows,
    });
  };

  // Compute KYC Verification Badge
  const getKycBadge = (w: any) => {
    const hasAadhaar = Boolean(w.aadhaarNumber && w.aadhaarNumber.length >= 10);
    const hasBank = Boolean((w.bankAccountNo || w.bankAccountNumber) && (w.bankIfsc || w.ifscCode));
    const hasPan = Boolean(w.panNumber && w.panNumber.length >= 10);

    if (hasAadhaar && hasBank) {
      return { label: "Verified", color: "bg-emerald-50 text-emerald-700 border-emerald-200" };
    }
    if (hasAadhaar || hasBank || hasPan) {
      return { label: "Partial", color: "bg-blue-50 text-blue-700 border-blue-200" };
    }
    return { label: "Pending", color: "bg-amber-50 text-amber-700 border-amber-200" };
  };

  const todaysBirthdays = upcomingMilestones.filter((m) => m.type === "Birthday" && m.daysUntil === 0);
  const upcomingBirthdayList = upcomingMilestones.filter((m) => m.type === "Birthday");

  return (
    <div className="max-w-[1700px] mx-auto px-3 sm:px-6 py-2.5 space-y-3 select-none font-sans pb-16 text-slate-800 dark:text-slate-100">
      <BirthdayCelebrationBanner
        todaysBirthdays={todaysBirthdays}
        upcomingBirthdays={upcomingBirthdayList}
      />
      {/* 1. TOP MODULE HEADER WITH ANALYTICS & QUICK ACTIONS */}
      <ModuleHeaderWithAnalytics
        title="Standard People Directory (HR & KYC Hub)"
        subtitle="Single Master Source of Truth for Standard Roofs Office, Tamil Labours, Hindi Crew & Contractors"
        storageKey="sr_labour_show_analytics"
        totalCount={segmentCounts.total}
        activeCount={segmentCounts.total}
        archivedCount={0}
        primaryAction={{
          label: `+ Add to ${
            activeSegment === "SR_OFFICE"
              ? "SR Office"
              : activeSegment === "TAMIL"
              ? "Tamil Labour"
              : activeSegment === "HINDI"
              ? "Hindi Crew"
              : "Contractor"
          }`,
          onClick: handleOpenAdd,
        }}
        onImportExcel={() => setShowSmartImportModal(true)}
        onExportExcel={handleExportExcel}
        onPrintPDF={() => window.print()}
        analyticsMetrics={[
          {
            label: "Number of Employees",
            value: segmentCounts.total,
            trend: `Office ${segmentCounts.srOffice}`,
            isPositive: true,
            sub: `Tamil ${segmentCounts.tamil} • Hindi ${segmentCounts.hindi} • Contractors ${segmentCounts.contractor}`,
          },
          {
            label: "KYC Completion Ratio",
            value: `${kycSummary.percent ?? 0}%`,
            trend: `${kycSummary.verifiedCount ?? 0} / ${kycSummary.totalCount ?? segmentCounts.total}`,
            isPositive: (kycSummary.percent ?? 0) >= 50,
            sub: "Aadhaar, Bank & Soft Copy verified",
          },
          {
            label: "Policy Document Signed",
            value: `${policyStats.signed} / ${policyStats.total}`,
            trend: `${policyStats.percent}%`,
            isPositive: policyStats.percent >= 50,
            sub: "Active workforce policy signed",
          },
          {
            label: "Birthdays & Anniversaries",
            value: upcomingMilestones.length,
            trend: "Next 30 Days",
            isPositive: true,
            sub:
              upcomingMilestones.length > 0
                ? `Next: ${upcomingMilestones[0].name} (${upcomingMilestones[0].dateLabel})`
                : "No upcoming events in 30 days",
          },
        ]}
        customCharts={
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 pt-1">
            <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xs space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-slate-800 dark:text-slate-200">
                  Live Workforce & KYC Readiness
                </h3>
                <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
                  {segmentCounts.total} Total
                </span>
              </div>
              <div className="space-y-2.5 text-xs">
                {[
                  { label: "Office Staff", count: segmentCounts.srOffice, kyc: kycHealth.srOffice, color: "bg-indigo-600" },
                  { label: "Tamil Labour", count: segmentCounts.tamil, kyc: kycHealth.tamil, color: "bg-emerald-600" },
                  { label: "Hindi Crew", count: segmentCounts.hindi, kyc: kycHealth.hindi, color: "bg-amber-500" },
                  { label: "Contractor Teams", count: segmentCounts.contractor, kyc: kycHealth.contractor, color: "bg-violet-600" },
                ].map((row) => (
                  <div key={row.label} className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-semibold text-slate-700 dark:text-slate-300">{row.label}</span>
                      <span className="font-mono text-slate-500">
                        {row.count} active • {row.kyc}% KYC
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div className={`h-full rounded-full ${row.color}`} style={{ width: `${Math.min(100, row.kyc)}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xs flex flex-col justify-between">
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-xs font-bold text-slate-800 dark:text-slate-200">
                  Birthdays & Work Anniversaries (Next 30 Days)
                </h3>
                <button
                  type="button"
                  onClick={() => setShowMilestonesPopover((v) => !v)}
                  className="text-[10px] font-bold text-indigo-600 hover:underline cursor-pointer"
                >
                  {upcomingMilestones.length} upcoming
                </button>
              </div>
              {upcomingMilestones.length === 0 ? (
                <div className="py-6 text-center text-xs text-slate-400">
                  No birthdays or work anniversaries in the next 30 days.
                </div>
              ) : (
                <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                  {upcomingMilestones.map((m) => (
                    <div
                      key={m.id}
                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 text-xs"
                    >
                      <div className="min-w-0">
                        <span className="font-bold text-slate-800 dark:text-slate-200 truncate block">
                          {m.name}{" "}
                          <span className="font-mono text-[10px] text-slate-400">({m.employeeCode})</span>
                        </span>
                        <span className="text-[10px] text-slate-500">
                          {m.type}
                          {m.years ? ` • ${m.years} yr${m.years > 1 ? "s" : ""}` : ""}
                        </span>
                      </div>
                      <span className="shrink-0 px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-bold">
                        {m.dateLabel} • {m.daysUntil === 0 ? "Today!" : `in ${m.daysUntil}d`}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        }
        extraControls={
          <div className="flex items-center gap-2">
            <Link
              href="/people/reports"
              className="flex items-center gap-1.5 px-3 py-1.5 bg-white/10 hover:bg-white/20 text-white font-bold text-xs rounded-xl border border-white/20 transition"
              title="Open Consolidated Workforce Reports"
            >
              Reports
            </Link>
            <Link
              href="/people/org-chart"
              className="flex items-center gap-1.5 px-3 py-1.5 bg-white/10 hover:bg-white/20 text-white font-bold text-xs rounded-xl border border-white/20 transition"
              title="Open Organization Chart & HR Analytics"
            >
              Org Chart
            </Link>
            {isSuperAdmin && (
              <button
                type="button"
                onClick={() => setShowSalaries((v) => !v)}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-white/10 hover:bg-white/20 text-white font-bold text-xs rounded-xl border border-white/20 transition cursor-pointer"
                title="Toggle Salary Visibility (Super Admin Only)"
              >
                {showSalaries ? <EyeOff size={14} /> : <Eye size={14} />}
                <span>{showSalaries ? "Hide Salaries" : "Show Salaries"}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowRosterDrawer(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl shadow-xs transition cursor-pointer"
            >
              <Users2 size={14} />
              <span>Manage Active / Leave Roster</span>
            </button>
            <button
              type="button"
              onClick={() => setShowSmartImportModal(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs rounded-xl shadow-xs transition cursor-pointer"
            >
              <Sparkles size={14} />
              <span>Smart Import (.xlsx / .pdf)</span>
            </button>
            <Link
              href="/settings?tab=hr-master"
              className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-xs rounded-xl border border-slate-300 dark:border-slate-700 transition"
              title="Open Employee & HR Master Settings"
            >
              <Settings size={14} className="text-slate-600 dark:text-slate-400" />
              <span>Settings</span>
            </Link>
          </div>
        }
        charts={[
          {
            title: "Workforce KYC Documentation Health",
            description: "Bank details & statutory Aadhaar cards captured across directory",
            type: "donut",
            data: [
              { name: "Fully Documented", value: kycSummary.full, color: "#10b981" },
              { name: "Partial Records", value: kycSummary.partial, color: "#3b82f6" },
              { name: "Pending KYC", value: kycSummary.pending, color: "#f59e0b" },
            ],
          },
          {
            title: "Workforce Headcount Distribution",
            description: "Breakdown across functional teams",
            type: "bar",
            data: [
              { name: "SR Office", value: segmentCounts.srOffice, color: "#2563eb" },
              { name: "Tamil Labours", value: segmentCounts.tamil, color: "#10b981" },
              { name: "Hindi Crew", value: segmentCounts.hindi, color: "#f59e0b" },
              { name: "Contractors", value: segmentCounts.contractor, color: "#ec4899" },
            ],
          },
        ]}
      />

      {/* 2. TENANT-ISOLATED HRIS SEGMENT CARDS */}
      {(() => {
        const activeOffice = workers.length > 0 && activeSegment === "SR_OFFICE"
          ? workers.filter((w) => w.status !== "ARCHIVED" && w.active !== false && (w.employmentStatus || "ACTIVE") === "ACTIVE").length
          : segmentCounts.srOffice;
        const totalLaboursCount = segmentCounts.tamil + segmentCounts.hindi;
        const activeLaboursCount =
          ((segmentCounts as any).tamilActive ?? segmentCounts.tamil) +
          ((segmentCounts as any).hindiActive ?? segmentCounts.hindi);
        const tamilActiveVal = (segmentCounts as any).tamilActive ?? segmentCounts.tamil;
        const hindiActiveVal = (segmentCounts as any).hindiActive ?? segmentCounts.hindi;
        return (
          <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs">
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-bold text-slate-700 dark:text-slate-200">
                Office Staff: <strong className="text-blue-600">{activeOffice} Active</strong>
              </span>
              <span className="text-slate-300">|</span>
              <span className="font-bold text-slate-700 dark:text-slate-200">
                Total Labours: <strong className="text-slate-900 dark:text-slate-100">{totalLaboursCount}</strong>{" "}
                <span className="text-[11px] text-slate-500">({segmentCounts.tamil} Tamil + {segmentCounts.hindi} Hindi)</span>
              </span>
              <span className="text-slate-300">|</span>
              <span className="font-bold text-slate-700 dark:text-slate-200">
                Currently Active Labours: <strong className="text-emerald-600">{activeLaboursCount} Active</strong>{" "}
                <span className="text-[11px] text-slate-500">({tamilActiveVal} Tamil + {hindiActiveVal} Hindi)</span>
              </span>
              <span className="text-slate-300">|</span>
              <span className="font-bold text-slate-700 dark:text-slate-200">
                Contractor Teams: <strong className="text-cyan-600">{segmentCounts.contractor} Active</strong>
              </span>
            </div>
            <span className="text-[11px] font-semibold text-slate-500">
              Total Workforce: <strong className="text-slate-900 dark:text-slate-100">{segmentCounts.total}</strong>
            </span>
          </div>
        );
      })()}
      <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
        {/* Tab 1: Standard Roofs Office */}
        <button
          type="button"
          onClick={() => setActiveSegment("SR_OFFICE")}
          className={`rounded-2xl border text-left transition-all duration-200 relative overflow-hidden flex flex-col justify-between cursor-pointer group ${
            activeSegment === "SR_OFFICE"
              ? "bg-white dark:bg-slate-900 border-blue-500/80 ring-2 ring-blue-500/30 shadow-lg shadow-blue-500/10 scale-[1.01]"
              : "bg-white/95 dark:bg-slate-900 border-slate-200/90 dark:border-slate-800 hover:border-blue-300 hover:shadow-md"
          }`}
        >
          <div className="h-1.5 w-full bg-gradient-to-r from-blue-600 via-indigo-600 to-blue-500" />
          <div className="p-4 sm:p-5 flex flex-col justify-between flex-1">
            <div className="flex items-center justify-between">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center transition-transform group-hover:scale-105 ${
                  activeSegment === "SR_OFFICE"
                    ? "bg-gradient-to-br from-blue-600 to-indigo-600 text-white shadow-sm"
                    : "bg-blue-50 text-blue-600 border border-blue-200/60"
                }`}
              >
                <Building2 className="w-5 h-5" />
              </div>
              <div className="text-right">
                <span className="text-3xl font-black text-slate-900 dark:text-slate-100 font-mono tabular-nums">
                  {segmentCounts.srOffice}
                </span>
                <span className="flex items-center gap-1 text-[11px] text-emerald-600 font-bold justify-end mt-0.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  HQ Team
                </span>
              </div>
            </div>
            <div className="mt-3.5">
              <h4 className="text-[15px] font-bold text-slate-900 dark:text-slate-100 tracking-tight">Standard Roofs Office</h4>
              <p className="text-xs text-slate-500 font-medium mt-0.5">SR001 – SR010 • Core Operations</p>
              <div className="mt-2.5 pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
                <span className="text-slate-400 font-semibold">KYC Health</span>
                <span className="font-bold text-blue-600 tabular-nums">{kycHealth.srOffice}% Complete</span>
              </div>
            </div>
          </div>
        </button>

        {/* Tab 3: Tamil Site Labours */}
        <button
          type="button"
          onClick={() => setActiveSegment("TAMIL")}
          className={`rounded-2xl border text-left transition-all duration-200 relative overflow-hidden flex flex-col justify-between cursor-pointer group ${
            activeSegment === "TAMIL"
              ? "bg-white dark:bg-slate-900 border-emerald-500/80 ring-2 ring-emerald-500/30 shadow-lg shadow-emerald-500/10 scale-[1.01]"
              : "bg-white/95 dark:bg-slate-900 border-slate-200/90 dark:border-slate-800 hover:border-emerald-300 hover:shadow-md"
          }`}
        >
          <div className="h-1.5 w-full bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-500" />
          <div className="p-4 sm:p-5 flex flex-col justify-between flex-1">
            <div className="flex items-center justify-between">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center transition-transform group-hover:scale-105 ${
                  activeSegment === "TAMIL"
                    ? "bg-gradient-to-br from-emerald-600 to-teal-600 text-white shadow-sm"
                    : "bg-emerald-50 text-emerald-600 border border-emerald-200/60"
                }`}
              >
                <HardHat className="w-5 h-5" />
              </div>
              <div className="text-right">
                <span className="text-3xl font-black text-slate-900 dark:text-slate-100 font-mono tabular-nums">
                  {segmentCounts.tamil}
                </span>
                <span className="flex items-center gap-1 text-[11px] text-emerald-600 font-bold justify-end mt-0.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  On Site
                </span>
              </div>
            </div>
            <div className="mt-3.5">
              <h4 className="text-[15px] font-bold text-slate-900 dark:text-slate-100 tracking-tight">Tamil Site Labours</h4>
              <p className="text-xs text-slate-500 font-medium mt-0.5">71 Masons, Fitters & Layers</p>
              <div className="mt-2.5 pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
                <span className="text-slate-400 font-semibold">KYC Health</span>
                <span className="font-bold text-emerald-600 tabular-nums">{kycHealth.tamil}% Complete</span>
              </div>
            </div>
          </div>
        </button>

        {/* Tab 4: Hindi Helpers & Crew */}
        <button
          type="button"
          onClick={() => setActiveSegment("HINDI")}
          className={`rounded-2xl border text-left transition-all duration-200 relative overflow-hidden flex flex-col justify-between cursor-pointer group ${
            activeSegment === "HINDI"
              ? "bg-white dark:bg-slate-900 border-amber-500/80 ring-2 ring-amber-500/30 shadow-lg shadow-amber-500/10 scale-[1.01]"
              : "bg-white/95 dark:bg-slate-900 border-slate-200/90 dark:border-slate-800 hover:border-amber-300 hover:shadow-md"
          }`}
        >
          <div className="h-1.5 w-full bg-gradient-to-r from-amber-500 via-orange-500 to-amber-600" />
          <div className="p-4 sm:p-5 flex flex-col justify-between flex-1">
            <div className="flex items-center justify-between">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center transition-transform group-hover:scale-105 ${
                  activeSegment === "HINDI"
                    ? "bg-gradient-to-br from-amber-500 to-orange-500 text-white shadow-sm"
                    : "bg-amber-50 text-amber-600 border border-amber-200/60"
                }`}
              >
                <Users2 className="w-5 h-5" />
              </div>
              <div className="text-right">
                <span className="text-3xl font-black text-slate-900 dark:text-slate-100 font-mono tabular-nums">
                  {segmentCounts.hindi}
                </span>
                <span className="flex items-center gap-1 text-[11px] text-amber-600 font-bold justify-end mt-0.5">
                  <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
                  Migrant Crew
                </span>
              </div>
            </div>
            <div className="mt-3.5">
              <h4 className="text-[15px] font-bold text-slate-900 dark:text-slate-100 tracking-tight">Hindi Helpers & Crew</h4>
              <p className="text-xs text-slate-500 font-medium mt-0.5">5 Dedicated Site Helpers</p>
              <div className="mt-2.5 pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
                <span className="text-slate-400 font-semibold">KYC Health</span>
                <span className="font-bold text-amber-600 tabular-nums">{kycHealth.hindi}% Complete</span>
              </div>
            </div>
          </div>
        </button>

        {/* Tab 5: Contractor Teams */}
        <button
          type="button"
          onClick={() => setActiveSegment("CONTRACTOR")}
          className={`rounded-2xl border text-left transition-all duration-200 relative overflow-hidden flex flex-col justify-between cursor-pointer col-span-2 sm:col-span-1 group ${
            activeSegment === "CONTRACTOR"
              ? "bg-white dark:bg-slate-900 border-cyan-500/80 ring-2 ring-cyan-500/30 shadow-lg shadow-cyan-500/10 scale-[1.01]"
              : "bg-white/95 dark:bg-slate-900 border-slate-200/90 dark:border-slate-800 hover:border-cyan-300 hover:shadow-md"
          }`}
        >
          <div className="h-1.5 w-full bg-gradient-to-r from-cyan-600 via-blue-600 to-indigo-600" />
          <div className="p-4 sm:p-5 flex flex-col justify-between flex-1">
            <div className="flex items-center justify-between">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center transition-transform group-hover:scale-105 ${
                  activeSegment === "CONTRACTOR"
                    ? "bg-gradient-to-br from-cyan-600 to-blue-600 text-white shadow-sm"
                    : "bg-cyan-50 text-cyan-600 border border-cyan-200/60"
                }`}
              >
                <Truck className="w-5 h-5" />
              </div>
              <div className="text-right">
                <span className="text-3xl font-black text-slate-900 dark:text-slate-100 font-mono tabular-nums">
                  {segmentCounts.contractor}
                </span>
                <span className="flex items-center gap-1 text-[11px] text-cyan-600 font-bold justify-end mt-0.5">
                  <span className="w-2 h-2 rounded-full bg-cyan-500 animate-pulse" />
                  Agencies
                </span>
              </div>
            </div>
            <div className="mt-3.5">
              <h4 className="text-[15px] font-bold text-slate-900 dark:text-slate-100 tracking-tight">Contractor Teams</h4>
              <p className="text-xs text-slate-500 font-medium mt-0.5">6 Specialized Agencies</p>
              <div className="mt-2.5 pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
                <span className="text-slate-400 font-semibold">KYC Health</span>
                <span className="font-bold text-cyan-600 tabular-nums">{kycHealth.contractor}% Complete</span>
              </div>
            </div>
          </div>
        </button>
      </div>

      {/* 3. EXECUTIVE HRIS TOOLBAR, QUICK FILTERS & SEARCH */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-3 shadow-xs space-y-2.5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 flex-1">
            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
              <input
                type="text"
                placeholder="Search by name, ID, phone, Aadhaar, or role..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs focus:outline-none focus:border-indigo-500 font-medium"
              />
            </div>

            {/* Quick-Filter Pill Strip */}
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl text-[11.5px] font-semibold">
              {[
                { key: "ALL", label: "All" },
                { key: "KYC_COMPLETE", label: "KYC Complete" },
                { key: "MISSING_KYC", label: "Missing KYC/Bank" },
                { key: "ACTIVE", label: "Active" },
                { key: "INACTIVE", label: "On Leave" },
                { key: "RELIEVED", label: "Relieved" },
                { key: "ARCHIVED", label: "Archived" },
              ].map((pill) => (
                <button
                  key={pill.key}
                  type="button"
                  onClick={() => {
                    setQuickFilter(pill.key as typeof quickFilter);
                    if (pill.key === "ARCHIVED") {
                      setStatusFilter("ARCHIVED");
                    } else if (statusFilter === "ARCHIVED") {
                      setStatusFilter("ACTIVE");
                    }
                  }}
                  className={`px-2.5 py-1 rounded-lg transition cursor-pointer whitespace-nowrap ${
                    quickFilter === pill.key
                      ? "bg-white dark:bg-slate-900 text-indigo-700 shadow-2xs font-bold"
                      : "text-slate-600 hover:text-slate-900 dark:text-slate-300"
                  }`}
                >
                  {pill.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Primary + Add Employee CTA */}
            <button
              type="button"
              onClick={handleOpenAdd}
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-xs transition cursor-pointer"
            >
              <Plus size={14} />
              <span>Add Employee</span>
            </button>

            {/* View Switcher: Table vs Cards vs Advance Ledger */}
            <div className="flex items-center p-1 bg-slate-100 dark:bg-slate-800 rounded-xl text-xs font-bold border border-slate-200/80 dark:border-slate-700">
              <button
                type="button"
                onClick={() => setViewMode("table")}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg transition cursor-pointer ${
                  viewMode === "table"
                    ? "bg-white dark:bg-slate-900 text-indigo-600 shadow-xs font-black"
                    : "text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                }`}
                title="Modern SaaS Table View"
              >
                <List size={13} />
                <span>Table</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode("cards")}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg transition cursor-pointer ${
                  viewMode === "cards"
                    ? "bg-white dark:bg-slate-900 text-indigo-600 shadow-xs font-black"
                    : "text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                }`}
                title="Rich Interactive Cards View"
              >
                <LayoutGrid size={13} />
                <span>Cards</span>
              </button>
              {activeSegment !== "CONTRACTOR" && (
                <button
                  type="button"
                  onClick={() => setViewMode("advances")}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg transition cursor-pointer ${
                    viewMode === "advances"
                      ? "bg-white dark:bg-slate-900 text-amber-600 shadow-xs font-black"
                      : "text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                  }`}
                  title="Advance Management & Carry-Forward Ledger"
                >
                  <Wallet size={13} />
                  <span>Advance Ledger</span>
                </button>
              )}
            </div>

            {/* Active / Archived Toggle */}
            <div className="flex items-center p-1 bg-slate-100 dark:bg-slate-800 rounded-xl text-xs font-bold">
              <button
                type="button"
                onClick={() => setStatusFilter("ACTIVE")}
                className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                  statusFilter === "ACTIVE"
                    ? "bg-white dark:bg-slate-900 text-indigo-600 shadow-xs"
                    : "text-slate-500"
                }`}
              >
                Active ({workers.length})
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter("ARCHIVED")}
                className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                  statusFilter === "ARCHIVED"
                    ? "bg-white dark:bg-slate-900 text-rose-600 shadow-xs"
                    : "text-slate-500"
                }`}
              >
                Archived
              </button>
            </div>

            {isSuperAdmin && (
              <button
                type="button"
                onClick={() => setShowSalaries((v) => !v)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-bold text-xs border transition cursor-pointer shadow-xs ${
                  showSalaries
                    ? "bg-emerald-50 text-emerald-700 border-emerald-300 hover:bg-emerald-100"
                    : "bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100"
                }`}
                title="Toggle Salary Visibility (Super Admin Only)"
              >
                {showSalaries ? <EyeOff size={13} /> : <Eye size={13} />}
                <span>{showSalaries ? "Hide Salaries" : "Show Salaries"}</span>
              </button>
            )}

            <Link
              href="/attendance"
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-bold text-xs hover:bg-blue-100 transition shadow-xs"
            >
              <Clock size={13} />
              <span>Attendance &rarr;</span>
            </Link>
          </div>
        </div>
      </div>

      {/* 4. SPLIT-PANE MASTER-DETAIL WORKFORCE DIRECTORY */}
      {(() => {
        const displayedWorkers = workers.filter((w) => {
          const { completedSteps } = getWorkerDocSteps(w);
          const empSt = w.employmentStatus || (w.isActive === false ? "INACTIVE" : "ACTIVE");
          if (quickFilter === "ARCHIVED") return w.status === "ARCHIVED";
          if (quickFilter === "RELIEVED") return empSt === "RELIEVED";
          if (quickFilter === "INACTIVE") return empSt === "INACTIVE" && w.status !== "ARCHIVED";
          if (quickFilter === "KYC_COMPLETE") return completedSteps === 3 && empSt !== "RELIEVED";
          if (quickFilter === "MISSING_KYC") return completedSteps < 3 && empSt !== "RELIEVED";
          if (quickFilter === "ACTIVE") return w.status !== "ARCHIVED" && w.active !== false && empSt === "ACTIVE";
          return empSt !== "RELIEVED";
        });

        const spotlightWorker =
          displayedWorkers.find((w) => w.id === spotlightWorkerId) || displayedWorkers[0] || null;
        const spotlightIdx = spotlightWorker
          ? displayedWorkers.findIndex((w) => w.id === spotlightWorker.id)
          : 0;

        return viewMode === "advances" && activeSegment !== "CONTRACTOR" ? (() => {
          const getAdvSum = (w: any) =>
            advanceSummaryMap[w.id] || {
              totalGiven: 0,
              totalDeducted: 0,
              pendingBalance: Number(w.cashAdvanceBalance || 0),
              carryForwardAmount: 0,
              entryCount: 0,
            };

          const searchFiltered = displayedWorkers.filter((w) => {
            if (!advSearch.trim()) return true;
            const q = advSearch.toLowerCase();
            const workerAdvs = allAdvanceRows.filter((a) => a.employeeId === w.id);
            const matchesAdv = workerAdvs.some(
              (a) =>
                String(a.notes || "").toLowerCase().includes(q) ||
                String(a.advanceDate || "").slice(0, 10).includes(q) ||
                String(a.paymentMode || "").toLowerCase().includes(q)
            );
            return (
              w.name.toLowerCase().includes(q) ||
              (w.employeeCode || "").toLowerCase().includes(q) ||
              (w.designation || w.role || "").toLowerCase().includes(q) ||
              matchesAdv
            );
          });

          const countAll = searchFiltered.length;
          const countCarry = searchFiltered.filter((w) => getAdvSum(w).pendingBalance > 0).length;
          const countSettled = searchFiltered.filter((w) => getAdvSum(w).pendingBalance <= 0).length;
          const countHasHistory = searchFiltered.filter((w) => getAdvSum(w).entryCount > 0).length;

          const advRows = searchFiltered.filter((w) => {
            const s = getAdvSum(w);
            if (advFilter === "CARRY_FORWARD") return s.pendingBalance > 0;
            if (advFilter === "SETTLED") return s.pendingBalance <= 0;
            if (advFilter === "HAS_HISTORY") return s.entryCount > 0;
            return true;
          });

          const sumGiven = advRows.reduce((acc, w) => acc + getAdvSum(w).totalGiven, 0);
          const sumDeducted = advRows.reduce((acc, w) => acc + getAdvSum(w).totalDeducted, 0);
          const sumPending = advRows.reduce((acc, w) => acc + getAdvSum(w).pendingBalance, 0);

          return (
          <div className="bg-white/95 dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 overflow-hidden shadow-[0_4px_20px_-4px_rgba(15,23,42,0.06)]">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-amber-50/50 dark:bg-amber-950/20 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                    <Wallet className="w-4 h-4 text-amber-600" />
                    Advance Management &amp; Carry-Forward Ledger
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Cumulative advances given, payroll deductions, pending balances &amp; carry-forward status across{" "}
                    {activeSegment === "SR_OFFICE"
                      ? "Standard Roofs Office"
                      : activeSegment === "TAMIL"
                      ? "Tamil Site Labours"
                      : "Hindi Helpers & Crew"}
                  </p>
                </div>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
                  <input
                    type="text"
                    value={advSearch}
                    onChange={(e) => setAdvSearch(e.target.value)}
                    placeholder="Search worker, code, note, date..."
                    className="pl-8 pr-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs w-60 focus:outline-none focus:ring-1 focus:ring-amber-500"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { key: "ALL", label: "All", count: countAll },
                      { key: "CARRY_FORWARD", label: "Carry Forward / Pending Balance", count: countCarry },
                      { key: "SETTLED", label: "Settled (₹0)", count: countSettled },
                      { key: "HAS_HISTORY", label: "Has Advance History", count: countHasHistory },
                    ] as const
                  ).map((pill) => (
                    <button
                      key={pill.key}
                      type="button"
                      onClick={() => setAdvFilter(pill.key)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border transition cursor-pointer ${
                        advFilter === pill.key
                          ? "bg-amber-600 text-white border-amber-700 shadow-2xs"
                          : "bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-amber-50"
                      }`}
                    >
                      <span>{pill.label}</span>
                      <span
                        className={`px-1.5 py-0.2 rounded-full text-[10px] font-extrabold ${
                          advFilter === pill.key
                            ? "bg-white/20 text-white"
                            : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                        }`}
                      >
                        {pill.count}
                      </span>
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-3 text-[11px] bg-white dark:bg-slate-900 px-3 py-1.5 rounded-xl border border-amber-200/80 dark:border-amber-800/50">
                  <div>
                    <span className="text-slate-500 font-semibold">Total Given: </span>
                    <span className="font-extrabold text-slate-900 dark:text-slate-100">{formatINR(sumGiven)}</span>
                  </div>
                  <span className="text-slate-300">|</span>
                  <div>
                    <span className="text-slate-500 font-semibold">Deducted: </span>
                    <span className="font-extrabold text-emerald-700">{formatINR(sumDeducted)}</span>
                  </div>
                  <span className="text-slate-300">|</span>
                  <div>
                    <span className="text-slate-500 font-semibold">Pending Carry-Forward: </span>
                    <span className="font-extrabold text-rose-600">{formatINR(sumPending)}</span>
                  </div>
                </div>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px] text-left text-xs border-collapse">
                <thead className="bg-slate-50/90 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 font-bold uppercase text-[11px] tracking-wider border-b border-slate-200 dark:border-slate-700">
                  <tr>
                    <th className="py-3 px-4">Employee / Worker</th>
                    <th className="py-3 px-3 text-right">Total Given (₹)</th>
                    <th className="py-3 px-3 text-right">Deducted in Payroll (₹)</th>
                    <th className="py-3 px-3 text-right">Pending Balance (₹)</th>
                    <th className="py-3 px-3">Carry-Forward Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {advRows.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-slate-400">
                        No workers match the current Advance Ledger search/filter.
                      </td>
                    </tr>
                  ) : (
                    advRows.map((w) => {
                      const advSum = getAdvSum(w);
                      return (
                        <tr key={w.id} className="hover:bg-slate-50/90 dark:hover:bg-slate-800/60">
                          <td className="py-3 px-4">
                            <div className="font-bold text-slate-900 dark:text-slate-100">{toTitleCase(w.name)}</div>
                            <div className="text-[11px] text-slate-500 font-mono">
                              {w.employeeCode || "—"} • {toTitleCase(w.designation || w.role || "Staff")}
                            </div>
                          </td>
                          <td className="py-3 px-3 text-right font-bold tabular-nums text-slate-900 dark:text-slate-100">
                            {formatINR(advSum.totalGiven)}
                            <span className="block text-[10px] font-normal text-slate-400">
                              {advSum.entryCount} {advSum.entryCount === 1 ? "entry" : "entries"}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-right font-bold tabular-nums text-emerald-700">
                            {formatINR(advSum.totalDeducted)}
                          </td>
                          <td className="py-3 px-3 text-right font-extrabold tabular-nums text-rose-600">
                            {formatINR(advSum.pendingBalance)}
                          </td>
                          <td className="py-3 px-3">
                            {advSum.pendingBalance > 0 ? (
                              <span
                                className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-extrabold border ${
                                  advSum.carryForwardAmount > 0
                                    ? "bg-rose-100 text-rose-800 border-rose-200"
                                    : "bg-amber-100 text-amber-800 border-amber-200"
                                }`}
                              >
                                {advSum.carryForwardAmount > 0
                                  ? `Carried Forward: ${formatINR(advSum.carryForwardAmount)}`
                                  : `Pending: ${formatINR(advSum.pendingBalance)}`}
                              </span>
                            ) : (
                              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-emerald-100 text-emerald-800 border border-emerald-200">
                                Settled ₹0
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setAdvanceModalWorker(w)}
                                className="px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-[11px] font-bold cursor-pointer transition"
                              >
                                + Give Advance
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setSpotlightWorkerId(w.id);
                                  setViewMode("table");
                                }}
                                className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-indigo-50 text-slate-700 hover:text-indigo-700 text-[11px] font-bold cursor-pointer transition"
                              >
                                Date Log
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
          );
        })() : viewMode === "table" ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* LEFT PANE (8 cols): Clean 4-Column Executive Directory */}
            <div className="lg:col-span-8 min-w-0 bg-white/95 dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 overflow-hidden shadow-[0_4px_20px_-4px_rgba(15,23,42,0.06)]">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-left text-xs border-collapse">
                  <thead className="bg-slate-50/90 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 font-bold uppercase text-[11px] tracking-wider border-b border-slate-200 dark:border-slate-700">
                    <tr>
                      <th className="py-3 px-3.5">Employee</th>
                      <th className="py-3 px-3">Reporting Manager</th>
                      <th className="py-3 px-3">Contact</th>
                      <th className="py-3 px-3">Attendance</th>
                      <th className="py-3 px-3.5 text-right">Salary</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {loading ? (
                      <tr>
                        <td colSpan={5} className="py-12 text-center text-slate-400">
                          <Loader2 className="w-6 h-6 animate-spin mx-auto text-indigo-600 mb-2" />
                          Loading workforce directory...
                        </td>
                      </tr>
                    ) : displayedWorkers.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-12 text-center text-slate-400">
                          No workforce profiles found matching current filters.
                        </td>
                      </tr>
                    ) : (
                      displayedWorkers.map((w, idx) => {
                        const isContractor = activeSegment === "CONTRACTOR" || w.category === "CONTRACTOR_TEAM";
                        const initials = getTwoLetterInitials(w.name);
                        const avatarGrad = getRichGradientAvatar(w.name, idx);
                        const displayName = toTitleCase(w.name);

                        const rawRole = isContractor
                          ? w.tradeSpecialty || w.specialty || "Roofing & Fabrication"
                          : w.designation || w.role || "Staff";
                        const roleLabel = toTitleCase(rawRole);

                        const isActiveWorker = w.status !== "ARCHIVED" && w.active !== false;
                        const isSelected = spotlightWorker?.id === w.id;
                        const isSalaryVisible = isSuperAdmin && showSalaries && !w.salaryMasked;
                        const hasMonthly = Boolean(Number(w.monthlySalary || 0) > 0);
                        const hasDaily = Boolean(Number(w.dailyWage || w.dailyRate || 0) > 0);
                        const isMonthlyCycle =
                          w.category === "OFFICE" ||
                          w.category === "OFFICE_STAFF" ||
                          w.payCycle === "MONTHLY";

                        const attRate = w.attendanceRate || { markedDays: 0, totalDays: 24, percent: 0 };
                        const phoneDigits = String(w.phone || "").replace(/\D/g, "");
                        const waNumber = phoneDigits.length === 10 ? `91${phoneDigits}` : phoneDigits;

                        return (
                          <tr
                            key={w.id}
                            onClick={() => setSpotlightWorkerId(w.id)}
                            className={`cursor-pointer transition-colors group ${
                              isSelected
                                ? "bg-indigo-50/70 dark:bg-indigo-950/30"
                                : "hover:bg-slate-50/90 dark:hover:bg-slate-800/70"
                            }`}
                          >
                            {/* 1. EMPLOYEE */}
                            <td className="py-3.5 px-5 align-middle">
                              <div className="flex items-center gap-3.5">
                                <div className="relative shrink-0 transition-transform group-hover:scale-105">
                                  <SafeAvatar
                                    src={w.photoUrl}
                                    alt={displayName}
                                    initials={initials}
                                    imgClassName="w-10 h-10 rounded-full object-cover ring-2 ring-white shadow-sm"
                                    fallbackClassName={`w-10 h-10 rounded-full ${avatarGrad} flex items-center justify-center font-bold text-xs tracking-wide`}
                                  />
                                  <span
                                    className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-white dark:border-slate-900 ${
                                      isActiveWorker ? "bg-emerald-500" : "bg-slate-400"
                                    }`}
                                  />
                                </div>

                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5 font-semibold text-[14px] text-slate-900 dark:text-slate-100 group-hover:text-indigo-700 transition truncate">
                                    <span className="truncate">{displayName}</span>
                                    {isOwnerPerson(w) && (
                                      <span className="shrink-0 px-1.5 py-0.5 rounded-md bg-amber-100 text-amber-800 border border-amber-300 text-[9.5px] font-extrabold uppercase tracking-wider">
                                        Owner
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[11.5px] text-slate-500 font-medium truncate max-w-[220px] mt-0.5">
                                    <span className="font-mono text-slate-600">{w.employeeCode || w.code || "—"}</span>
                                    {" • "}
                                    {roleLabel}
                                  </div>
                                </div>
                              </div>
                            </td>

                            {/* 1b. REPORTING MANAGER */}
                            <td className="py-3.5 px-3 align-middle" onClick={(e) => e.stopPropagation()}>
                              {(() => {
                                const targetEmpId = isContractor ? w.linkedEmployeeId : w.id;
                                return (
                                  <div className="space-y-1 max-w-[195px]">
                                    <div className="text-[10px] font-semibold text-slate-500 truncate">
                                      {w.reportingManager
                                        ? `Reporting to: ${w.reportingManager.name} (${w.reportingManager.employeeCode})`
                                        : "Reporting to: Top-level"}
                                    </div>
                                    {targetEmpId && (
                                      <select
                                        aria-label={`Reporting manager for ${displayName}`}
                                        value={w.reportingManagerId || ""}
                                        disabled={assigningMgrId === targetEmpId}
                                        onChange={(e) => handleInlineAssignManager(targetEmpId, e.target.value || null)}
                                        className="w-full text-[11px] font-semibold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                                      >
                                        <option value="">Top-level (No Manager)</option>
                                        {getEligibleManagers(w.category || activeSegment, targetEmpId).map((m) => (
                                            <option key={m.id} value={m.id}>
                                              {m.name} ({m.employeeCode})
                                            </option>
                                          ))}
                                      </select>
                                    )}
                                    {w.secondaryManager && (
                                      <div className="text-[10px] font-medium text-indigo-700 bg-indigo-50 border border-indigo-200 rounded px-1.5 py-0.5 truncate">
                                        Also reports to: {w.secondaryManager.name} ({w.secondaryManager.employeeCode})
                                      </div>
                                    )}
                                  </div>
                                );
                              })()}
                            </td>

                            {/* 2. CONTACT */}
                            <td className="py-3.5 px-4 align-middle">
                              {w.phone ? (
                                <div className="flex items-center gap-1.5">
                                  <span className="font-mono text-xs font-semibold text-slate-800 dark:text-slate-200">
                                    {w.phone}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      navigator.clipboard?.writeText(String(w.phone));
                                      setCopiedPhoneId(w.id);
                                      setTimeout(
                                        () => setCopiedPhoneId((prev) => (prev === w.id ? null : prev)),
                                        1500
                                      );
                                    }}
                                    className="p-1 rounded-md text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 transition cursor-pointer"
                                    title="Copy phone number"
                                  >
                                    {copiedPhoneId === w.id ? (
                                      <Check className="w-3 h-3 text-emerald-600" />
                                    ) : (
                                      <Copy className="w-3 h-3" />
                                    )}
                                  </button>
                                  <a
                                    href={`https://wa.me/${waNumber}`}
                                    target="_blank"
                                    rel="noreferrer"
                                    onClick={(e) => e.stopPropagation()}
                                    className="p-1 rounded-md text-emerald-600 hover:bg-emerald-50 transition"
                                    title="WhatsApp"
                                  >
                                    <MessageCircle className="w-3.5 h-3.5" />
                                  </a>
                                </div>
                              ) : (
                                <span className="text-[11.5px] font-medium text-slate-400">Not added</span>
                              )}
                            </td>

                            {/* 3. ATTENDANCE */}
                            <td className="py-3.5 px-4 align-middle tabular-nums">
                              <span
                                className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold border whitespace-nowrap ${
                                  attRate.percent >= 85
                                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                    : attRate.percent > 0
                                    ? "bg-amber-50 text-amber-800 border-amber-200"
                                    : "bg-slate-100 text-slate-500 border-slate-200"
                                }`}
                              >
                                {attRate.markedDays}/{attRate.totalDays}d • {attRate.percent}%
                              </span>
                            </td>

                            {/* 4. SALARY */}
                            <td className="py-3.5 px-5 text-right align-middle tabular-nums">
                              {!isSalaryVisible ? (
                                <div className="inline-flex flex-col items-end gap-1">
                                  <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-slate-100 text-slate-600 border border-slate-200 font-bold text-xs tracking-widest">
                                    <span>••••••</span>
                                    {isSuperAdmin && (
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setShowSalaries(true);
                                        }}
                                        className="text-slate-500 hover:text-indigo-600 transition cursor-pointer"
                                        title="Reveal Salaries (Super Admin)"
                                      >
                                        <Eye className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                  </div>
                                  <span
                                    className={`text-[10.5px] px-2 py-0.5 rounded font-medium ${
                                      isMonthlyCycle
                                        ? "text-indigo-600 bg-indigo-50"
                                        : "text-slate-600 bg-slate-100"
                                    }`}
                                  >
                                    {isMonthlyCycle ? "Monthly" : "15-Day"}
                                  </span>
                                </div>
                              ) : hasMonthly ? (
                                <div className="inline-flex flex-col items-end gap-1">
                                  <span className="font-bold text-[13px] text-slate-900 whitespace-nowrap">
                                    {formatINR(Number(w.monthlySalary))}/mo
                                  </span>
                                  <span className="text-[10.5px] text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded font-medium">
                                    Monthly
                                  </span>
                                </div>
                              ) : hasDaily ? (
                                <div className="inline-flex flex-col items-end gap-1">
                                  <span className="font-bold text-[13px] text-slate-900 whitespace-nowrap">
                                    ₹{Number(w.dailyWage || w.dailyRate).toLocaleString("en-IN")}/d
                                  </span>
                                  <span className="text-[10.5px] text-slate-600 bg-slate-100 px-2 py-0.5 rounded font-medium">
                                    {isMonthlyCycle ? "Monthly" : "15-Day"}
                                  </span>
                                </div>
                              ) : (
                                <span className="text-slate-400">—</span>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* RIGHT PANE (4 cols): Live Selected Employee 360° Spotlight Card */}
            <div className="lg:col-span-4 min-w-0 lg:sticky lg:top-24 self-start max-h-[calc(100vh-7rem)] overflow-y-auto overscroll-contain">
              {spotlightWorker ? (() => {
                const sw = spotlightWorker;
                const { bankAcct, hasId, hasBank, hasSoftCopy, completedSteps } = getWorkerDocSteps(sw);
                const swName = toTitleCase(sw.name);
                const swInitials = getTwoLetterInitials(sw.name);
                const swGrad = getRichGradientAvatar(sw.name, Math.max(0, spotlightIdx));
                const isContractor = activeSegment === "CONTRACTOR" || sw.category === "CONTRACTOR_TEAM";
                const swRole = toTitleCase(
                  isContractor
                    ? sw.tradeSpecialty || sw.specialty || "Roofing Contractor"
                    : sw.designation || sw.role || "Staff"
                );
                const attRate = sw.attendanceRate || { markedDays: 0, totalDays: 24, percent: 0 };
                const phoneDigits = String(sw.phone || "").replace(/\D/g, "");
                const waNumber = phoneDigits.length === 10 ? `91${phoneDigits}` : phoneDigits;

                return (
                  <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 overflow-hidden shadow-[0_10px_30px_-10px_rgba(15,23,42,0.12)]">
                    {/* Sleek dark-slate gradient header */}
                    <div className="bg-gradient-to-br from-slate-900 via-slate-800 to-indigo-950 text-white p-5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3.5 min-w-0">
                          <div className="relative shrink-0">
                            <SafeAvatar
                              src={sw.photoUrl}
                              alt={swName}
                              initials={swInitials}
                              imgClassName="w-14 h-14 rounded-full object-cover ring-2 ring-white/25 shadow-md shrink-0"
                              fallbackClassName={`w-14 h-14 rounded-full ${swGrad} flex items-center justify-center font-extrabold text-base ring-2 ring-white/25 shrink-0`}
                            />
                            <label
                              className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-white text-blue-700 border border-slate-200 shadow flex items-center justify-center cursor-pointer hover:bg-blue-50 transition"
                              title="Upload / Replace Profile Photo"
                            >
                              <Camera className="w-3 h-3" />
                              <input
                                type="file"
                                accept=".png,.jpg,.jpeg,.webp"
                                className="hidden"
                                onChange={async (e) => {
                                  const f = e.target.files?.[0];
                                  e.target.value = "";
                                  if (!f) return;
                                  try {
                                    const fd = new FormData();
                                    fd.append("file", f);
                                    fd.append("documentType", "photo");
                                    fd.append("employeeId", sw.id);
                                    if (sw.employeeCode || sw.code) {
                                      fd.append("employeeCode", sw.employeeCode || sw.code);
                                    }
                                    const res = await fetch("/api/upload/kyc", { method: "POST", body: fd });
                                    const json = await res.json();
                                    if (json.success) {
                                      fetchWorkers();
                                    } else {
                                      alert(json.error || "Failed to upload photo.");
                                    }
                                  } catch {
                                    alert("Failed to upload photo.");
                                  }
                                }}
                              />
                            </label>
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <h3 className="text-base font-bold text-white truncate">{swName}</h3>
                              <span className="font-mono text-[10.5px] font-bold px-2 py-0.5 rounded-md bg-white/15 text-indigo-100 border border-white/15">
                                {sw.employeeCode || sw.code || "—"}
                              </span>
                            </div>
                            <p className="text-xs text-slate-300 font-medium mt-0.5 truncate">{swRole}</p>
                            <p className="text-[11px] text-slate-400 mt-0.5">
                              {sw.location || sw.address || "Erode HQ"}{sw.dob ? ` • DOB: ${sw.dob}` : ""}
                            </p>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            setSelectedWorkerForAction(sw);
                            setShowDeleteModal(true);
                          }}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-300 hover:bg-white/10 transition cursor-pointer shrink-0"
                          title="Archive Profile"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>

                      {/* Quick Call & WhatsApp strip */}
                      <div className="mt-4 pt-3.5 border-t border-white/10 flex items-center justify-between gap-2">
                        <span className="font-mono text-xs text-slate-200 font-semibold">
                          {sw.phone || "No phone recorded"}
                        </span>
                        {sw.phone && (
                          <div className="flex items-center gap-1.5">
                            <a
                              href={`tel:${sw.phone}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white text-[11px] font-semibold transition"
                            >
                              <Phone className="w-3 h-3" />
                              <span>Call</span>
                            </a>
                            <a
                              href={`https://wa.me/${waNumber}`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 text-[11px] font-semibold border border-emerald-400/25 transition"
                            >
                              <MessageCircle className="w-3 h-3" />
                              <span>WhatsApp</span>
                            </a>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Card Body */}
                    <div className="p-5 space-y-5">
                      {(() => {
                        const targetEmpId = isContractor ? sw.linkedEmployeeId : sw.id;
                        return (
                          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2">
                            <div className="text-[10.5px] font-bold uppercase tracking-wider text-slate-500">
                              Reporting Structure
                            </div>
                            <div className="space-y-1 text-xs">
                              <div className="px-2.5 py-1 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-semibold text-slate-800 dark:text-slate-200">
                                {sw.reportingManager
                                  ? `Reporting to: ${sw.reportingManager.name} (${sw.reportingManager.employeeCode})`
                                  : "Reporting to: Top-level (No Manager)"}
                              </div>
                              {sw.secondaryManager && (
                                <div className="px-2.5 py-1 rounded-md bg-indigo-50 border border-indigo-200 font-semibold text-indigo-700">
                                  Also reports to: {sw.secondaryManager.name} ({sw.secondaryManager.employeeCode})
                                </div>
                              )}
                            </div>
                            {targetEmpId && (
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                                <select
                                  value={sw.reportingManagerId || ""}
                                  disabled={assigningMgrId === targetEmpId}
                                  onChange={(e) => handleInlineAssignManager(targetEmpId, e.target.value || null, false)}
                                  className="text-[11px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 font-semibold"
                                >
                                  <option value="">Primary: Top-level</option>
                                  {getEligibleManagers(sw.category || activeSegment, targetEmpId).map((m) => (
                                      <option key={m.id} value={m.id}>
                                        Primary: {m.name} ({m.employeeCode})
                                      </option>
                                    ))}
                                </select>
                                <select
                                  value={sw.secondaryManagerId || ""}
                                  disabled={assigningMgrId === targetEmpId}
                                  onChange={(e) => handleInlineAssignManager(targetEmpId, e.target.value || null, true)}
                                  className="text-[11px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 font-semibold"
                                >
                                  <option value="">Secondary: None</option>
                                  {getEligibleManagers(sw.category || activeSegment, targetEmpId)
                                    .filter((m) => m.id !== sw.reportingManagerId)
                                    .map((m) => (
                                      <option key={m.id} value={m.id}>
                                        Also: {m.name} ({m.employeeCode})
                                      </option>
                                    ))}
                                </select>
                              </div>
                            )}
                          </div>
                        );
                      })()}

                      {/* Contractor Contract & Payment Summary */}
                      {(sw.category === "CONTRACTOR_TEAM" || sw.category === "CONTRACTOR" || activeSegment === "CONTRACTOR") && (
                        <div className="p-3 rounded-xl border border-indigo-200 dark:border-indigo-900/60 bg-indigo-50/50 dark:bg-indigo-950/20 grid grid-cols-3 gap-2 text-center">
                          <div>
                            <div className="text-[9.5px] font-bold uppercase text-slate-500">Total Site Value</div>
                            <div className="text-xs font-extrabold text-slate-900 dark:text-slate-100 mt-0.5 tabular-nums">
                              {formatINR(Number(sw.baseWage || 0))}
                            </div>
                          </div>
                          <div>
                            <div className="text-[9.5px] font-bold uppercase text-emerald-700">Given So Far</div>
                            <div className="text-xs font-extrabold text-emerald-700 dark:text-emerald-400 mt-0.5 tabular-nums">
                              {formatINR(Number(sw.cashAdvanceBalance || 0))}
                            </div>
                          </div>
                          <div>
                            <div className="text-[9.5px] font-bold uppercase text-rose-700">Balance</div>
                            <div className="text-xs font-extrabold text-rose-700 dark:text-rose-400 mt-0.5 tabular-nums">
                              {formatINR(Math.max(0, Number(sw.baseWage || 0) - Number(sw.cashAdvanceBalance || 0)))}
                            </div>
                          </div>
                        </div>
                      )}

                      {/* 3-Item KYC & Bank Status Checklist */}
                      <div>
                        <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2.5">
                          <span>KYC &amp; Bank Readiness</span>
                          <span className={completedSteps === 3 ? "text-emerald-600" : "text-indigo-600"}>
                            {completedSteps}/3 Verified
                          </span>
                        </div>
                        <div className="space-y-2">
                          {[
                            {
                              label: "Aadhaar Card",
                              docType: "aadhaar",
                              fileExists: sw.aadhaarDocUrl ? sw.kycFileStatus?.aadhaar !== false : false,
                              ok: Boolean(sw.aadhaarDocUrl ? sw.kycFileStatus?.aadhaar !== false : sw.aadhaarNumber),
                              url: sw.aadhaarDocUrl || "",
                              dlName: `${sw.employeeCode || sw.name}_Aadhaar`,
                              detail: sw.aadhaarNumber
                                ? `•••• ${String(sw.aadhaarNumber).slice(-4)}`
                                : sw.panNumber
                                ? `PAN: ${sw.panNumber}`
                                : "Pending",
                            },
                            {
                              label: "PAN Card",
                              docType: "pan",
                              fileExists: sw.panDocUrl ? sw.kycFileStatus?.pan !== false : false,
                              ok: Boolean(sw.panDocUrl ? sw.kycFileStatus?.pan !== false : sw.panNumber),
                              url: sw.panDocUrl || "",
                              dlName: `${sw.employeeCode || sw.name}_PAN`,
                              detail: sw.panNumber ? `PAN: ••••${String(sw.panNumber).slice(-4)}` : "Pending",
                            },
                            {
                              label: "Driving License",
                              docType: "driving_license",
                              fileExists: sw.drivingLicenseDocUrl ? sw.kycFileStatus?.drivingLicense !== false : false,
                              ok: Boolean(sw.drivingLicenseDocUrl ? sw.kycFileStatus?.drivingLicense !== false : sw.drivingLicenseNumber),
                              url: sw.drivingLicenseDocUrl || "",
                              dlName: `${sw.employeeCode || sw.name}_DL`,
                              detail: sw.drivingLicenseNumber ? `DL: ••••${String(sw.drivingLicenseNumber).slice(-4)}` : "Pending",
                            },
                            {
                              label: "Bank Proof",
                              docType: "bankPassbookDoc",
                              fileExists: sw.bankPassbookDoc ? sw.kycFileStatus?.bankPassbook !== false : false,
                              ok: Boolean(sw.bankPassbookDoc ? sw.kycFileStatus?.bankPassbook !== false : bankAcct),
                              url: sw.bankPassbookDoc || "",
                              dlName: `${sw.employeeCode || sw.name}_BankProof`,
                              detail: hasBank ? `${sw.bankName || "Bank"} ••${bankAcct.slice(-4)}` : "Pending",
                            },
                            {
                              label: "Signed Soft Copy",
                              fileExists: hasSoftCopy,
                              ok: hasSoftCopy,
                              url: sw.signedOfferDoc || sw.signedPolicyDoc || "",
                              dlName: `${sw.employeeCode || sw.name}_SignedCopy`,
                              detail: hasSoftCopy ? "Uploaded" : "Pending",
                            },
                          ].map((item) => (
                            <div
                              key={item.label}
                              className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 text-xs"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                {item.url && (item as any).fileExists === false ? (
                                  <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
                                ) : item.ok ? (
                                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                                ) : (
                                  <span className="w-4 h-4 rounded-full border-2 border-slate-300 inline-block shrink-0" />
                                )}
                                <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">{item.label}</span>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                {item.url && (item as any).fileExists === false && (item as any).docType ? (
                                  <label className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 hover:bg-amber-200 font-bold text-[10.5px] cursor-pointer flex items-center gap-1">
                                    <span>File Missing • Re-upload</span>
                                    <input
                                      type="file"
                                      accept=".png,.jpg,.jpeg,.webp,.pdf"
                                      className="hidden"
                                      onChange={async (e) => {
                                        const f = e.target.files?.[0];
                                        if (!f) return;
                                        const fd = new FormData();
                                        fd.append("file", f);
                                        fd.append("documentType", (item as any).docType);
                                        fd.append("employeeId", sw.id);
                                        if (sw.employeeCode) fd.append("employeeCode", sw.employeeCode);
                                        const res = await fetch("/api/upload/kyc", { method: "POST", body: fd });
                                        const json = await res.json();
                                        if (json?.success) {
                                          fetchWorkers();
                                        }
                                        e.target.value = "";
                                      }}
                                    />
                                  </label>
                                ) : item.url ? (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setDocPreview({
                                          label: `${sw.name} — ${item.label}`,
                                          url: item.url,
                                          downloadName: item.dlName,
                                          docType: (item as any).docType,
                                          workerId: sw.id,
                                          employeeCode: sw.employeeCode,
                                        })
                                      }
                                      className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 hover:bg-blue-100 font-bold text-[10.5px] cursor-pointer"
                                    >
                                      View
                                    </button>
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        try {
                                          const dlUrl = `${item.url}${item.url.includes("?") ? "&" : "?"}download=1&filename=${encodeURIComponent(item.dlName)}`;
                                          const res = await fetch(dlUrl, { method: "GET", cache: "no-store" });
                                          if (!res.ok) {
                                            setDocPreview({
                                              label: `${sw.name} — ${item.label}`,
                                              url: item.url,
                                              downloadName: item.dlName,
                                              docType: (item as any).docType,
                                              workerId: sw.id,
                                              employeeCode: sw.employeeCode,
                                            });
                                            return;
                                          }
                                          const blob = await res.blob();
                                          const blobUrl = URL.createObjectURL(blob);
                                          const extMatch = item.url.split("?")[0]?.match(/\.([a-zA-Z0-9]+)$/);
                                          const ext = extMatch ? `.${extMatch[1].toLowerCase()}` : "";
                                          const a = document.createElement("a");
                                          a.href = blobUrl;
                                          a.download = ext && !item.dlName.toLowerCase().endsWith(ext) ? `${item.dlName}${ext}` : item.dlName;
                                          document.body.appendChild(a);
                                          a.click();
                                          a.remove();
                                          setTimeout(() => URL.revokeObjectURL(blobUrl), 15000);
                                        } catch {
                                          setDocPreview({
                                            label: `${sw.name} — ${item.label}`,
                                            url: item.url,
                                            downloadName: item.dlName,
                                            docType: (item as any).docType,
                                            workerId: sw.id,
                                            employeeCode: sw.employeeCode,
                                          });
                                        }
                                      }}
                                      className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 hover:bg-emerald-100 font-bold text-[10.5px] cursor-pointer"
                                    >
                                      Download
                                    </button>
                                  </>
                                ) : (
                                  <span
                                    className={`text-[11px] font-medium ${
                                      item.ok ? "text-emerald-700 font-semibold" : "text-slate-400"
                                    }`}
                                  >
                                    {item.detail}
                                  </span>
                                )}
                              </div>
                            </div>
                          ))}
                          <button
                            type="button"
                            onClick={() =>
                              printCleanA4Report({
                                title: `Employee Profile & KYC Sheet — ${sw.name}`,
                                subtitle: `${sw.employeeCode || sw.code || ""} • ${sw.designation || sw.role || ""}`,
                                filename: `${sw.employeeCode || sw.name}_Profile_KYC`,
                                columns: ["Field", "Value"],
                                rows: [
                                  { Field: "Employee Code", Value: sw.employeeCode || sw.code || "—" },
                                  { Field: "Full Name", Value: sw.name },
                                  { Field: "Designation / Role", Value: sw.designation || sw.role || "—" },
                                  { Field: "Phone", Value: sw.phone || "—" },
                                  { Field: "Aadhaar Status", Value: sw.aadhaarNumber ? `Verified (••••${String(sw.aadhaarNumber).slice(-4)})` : "Pending" },
                                  { Field: "PAN Status", Value: sw.panNumber ? `Verified (••••${String(sw.panNumber).slice(-4)})` : "Pending" },
                                  { Field: "Bank Account", Value: hasBank ? `${sw.bankName || "Bank"} (••••${bankAcct.slice(-4)})` : "Pending" },
                                  { Field: "Signed Soft Copy", Value: hasSoftCopy ? "Uploaded" : "Pending" },
                                  { Field: "Employment Status", Value: sw.employmentStatus || "ACTIVE" },
                                ],
                              })
                            }
                            className="w-full mt-1 py-2 px-3 rounded-xl border border-indigo-200 bg-indigo-50/70 hover:bg-indigo-100 text-indigo-700 text-[11px] font-bold cursor-pointer"
                          >
                            Download Complete Employee Profile &amp; KYC Sheet (A4)
                          </button>
                        </div>
                      </div>

                      {/* Employment Status: hidden for Owners (CEO / CTO), shown for employees */}
                      {!isContractor && (
                        isOwnerPerson(sw) ? (
                          <div className="p-3 rounded-xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 flex items-center justify-between gap-2">
                            <div>
                              <div className="text-xs font-bold text-amber-900 dark:text-amber-200">
                                Co-Owner / Executive Partner
                              </div>
                              <div className="text-[11px] text-amber-700 dark:text-amber-300">
                                Owner profile (not an employee)
                              </div>
                            </div>
                            <span className="px-2 py-0.5 rounded-full bg-amber-500 text-white text-[10px] font-extrabold uppercase tracking-wider">
                              Owner
                            </span>
                          </div>
                        ) : (
                        <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
                              Employment Status
                            </div>
                            <span className="text-[10px] font-bold text-slate-500">
                              {sw.employmentStatus === "RELIEVED"
                                ? `Relieved${sw.relievedDate ? ` (${String(sw.relievedDate).slice(0, 10)})` : ""}`
                                : sw.employmentStatus === "INACTIVE" || sw.isActive === false
                                ? "On Leave (Inactive)"
                                : "Active"}
                            </span>
                          </div>
                          <div className="grid grid-cols-3 gap-1.5">
                            {(
                              [
                                { key: "ACTIVE", label: "Active", activeCls: "bg-emerald-600 text-white border-emerald-700" },
                                { key: "INACTIVE", label: "On Leave", activeCls: "bg-amber-500 text-white border-amber-600" },
                                { key: "RELIEVED", label: "Relieved", activeCls: "bg-rose-600 text-white border-rose-700" },
                              ] as const
                            ).map((opt) => {
                              const curStatus =
                                sw.employmentStatus || (sw.isActive === false ? "INACTIVE" : "ACTIVE");
                              const isSel = curStatus === opt.key;
                              return (
                                <button
                                  key={opt.key}
                                  type="button"
                                  onClick={async () => {
                                    let rReason: string | undefined;
                                    if (opt.key === "RELIEVED" && curStatus !== "RELIEVED") {
                                      const reason = window.prompt(
                                        `Mark ${sw.name} (${sw.employeeCode}) as Relieved? Optional relieving note:`,
                                        "Resigned / Relieved"
                                      );
                                      if (reason === null) return;
                                      rReason = reason;
                                    }
                                    await fetch("/api/labour", {
                                      method: "PATCH",
                                      headers: { "Content-Type": "application/json" },
                                      body: JSON.stringify({
                                        id: sw.id,
                                        action: "set_employment_status",
                                        employmentStatus: opt.key,
                                        relievedDate: opt.key === "RELIEVED" ? new Date().toISOString().slice(0, 10) : undefined,
                                        relievedReason: rReason,
                                      }),
                                    });
                                    fetchWorkers();
                                  }}
                                  className={`py-1.5 px-2 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                                    isSel
                                      ? opt.activeCls
                                      : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100"
                                  }`}
                                >
                                  {opt.label}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                        )
                      )}

                      {/* Current Month Attendance Summary */}
                      <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
                        <div className="flex items-center justify-between text-xs mb-2">
                          <span className="font-bold text-slate-700 dark:text-slate-200">
                            Current Month Attendance
                          </span>
                          <span
                            className={`font-bold tabular-nums ${
                              attRate.percent >= 85
                                ? "text-emerald-700"
                                : attRate.percent > 0
                                ? "text-amber-700"
                                : "text-slate-500"
                            }`}
                          >
                            {attRate.markedDays}/{attRate.totalDays} days • {attRate.percent}%
                          </span>
                        </div>
                        <div className="w-full h-2 rounded-full bg-slate-200/80 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all ${
                              attRate.percent >= 85
                                ? "bg-emerald-500"
                                : attRate.percent > 0
                                ? "bg-amber-500"
                                : "bg-slate-300"
                            }`}
                            style={{ width: `${attRate.percent}%` }}
                          />
                        </div>
                      </div>

                      {/* Advance Management & Carry-Forward Tracker */}
                      {!isContractor && (() => {
                        const advSum = advanceSummaryMap[sw.id] || {
                          totalGiven: 0,
                          totalDeducted: 0,
                          pendingBalance: Number(sw.cashAdvanceBalance || 0),
                          carryForwardAmount: 0,
                          entryCount: 0,
                        };
                        const swAdvances = allAdvanceRows.filter((a) => a.employeeId === sw.id);
                        return (
                          <div className="p-3.5 rounded-xl bg-amber-50/60 dark:bg-amber-950/20 border border-amber-200/80 dark:border-amber-800/50 space-y-2.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-extrabold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                                <Wallet className="w-3.5 h-3.5 text-amber-600" />
                                Advance Ledger
                              </span>
                              {advSum.pendingBalance > 0 ? (
                                <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300 text-[10px] font-extrabold">
                                  {advSum.carryForwardAmount > 0
                                    ? `Carried Forward: ${formatINR(advSum.carryForwardAmount)}`
                                    : `Pending: ${formatINR(advSum.pendingBalance)}`}
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200 text-[10px] font-extrabold">
                                  Settled ₹0
                                </span>
                              )}
                            </div>

                            <div className="grid grid-cols-3 gap-1.5 text-center">
                              <div className="p-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-700">
                                <div className="text-[9.5px] font-semibold text-slate-500">Given</div>
                                <div className="text-xs font-extrabold text-slate-900 dark:text-slate-100">
                                  {formatINR(advSum.totalGiven)}
                                </div>
                              </div>
                              <div className="p-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-700">
                                <div className="text-[9.5px] font-semibold text-slate-500">Deducted</div>
                                <div className="text-xs font-extrabold text-emerald-700">
                                  {formatINR(advSum.totalDeducted)}
                                </div>
                              </div>
                              <div className="p-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-700">
                                <div className="text-[9.5px] font-semibold text-slate-500">Pending</div>
                                <div className="text-xs font-extrabold text-rose-600">
                                  {formatINR(advSum.pendingBalance)}
                                </div>
                              </div>
                            </div>

                            {swAdvances.length > 0 && (
                              <div className="space-y-1.5 max-h-40 overflow-y-auto pr-0.5">
                                {swAdvances.map((adv: any) => {
                                  const isDeducted = adv.status === "DEDUCTED" || adv.status === "SETTLED";
                                  const isCf = adv.status === "CARRY_FORWARD";
                                  return (
                                    <div
                                      key={adv.id}
                                      className="p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700 text-[10.5px] flex items-center justify-between gap-2"
                                    >
                                      <div className="min-w-0">
                                        <div className="flex items-center gap-1.5 font-bold text-slate-800 dark:text-slate-100">
                                          <span>{formatINR(Number(adv.amount || 0))}</span>
                                          <span className="text-slate-400 font-normal">•</span>
                                          <span className="text-slate-500 font-mono">
                                            {String(adv.advanceDate || "").slice(0, 10)}
                                          </span>
                                        </div>
                                        <div className="text-[10px] text-slate-500 truncate">
                                          {adv.paymentMode || "Office Cash"}
                                          {adv.notes ? ` · ${adv.notes}` : ""}
                                          {adv.deductedPayrollMonth ? ` · Deducted ${adv.deductedPayrollMonth}` : ""}
                                        </div>
                                      </div>
                                      {isDeducted ? (
                                        <span className="shrink-0 px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[9.5px] font-bold">
                                          Deducted
                                        </span>
                                      ) : (
                                        <button
                                          type="button"
                                          disabled={togglingAdvanceId === adv.id}
                                          onClick={() => handleToggleCarryForward(adv)}
                                          className={`shrink-0 px-2 py-0.5 rounded-md text-[9.5px] font-extrabold border transition cursor-pointer ${
                                            isCf
                                              ? "bg-rose-100 text-rose-800 border-rose-300 hover:bg-rose-200"
                                              : "bg-amber-50 text-amber-800 border-amber-300 hover:bg-amber-100"
                                          }`}
                                          title="Toggle Carry Forward to next payroll cycle"
                                        >
                                          {togglingAdvanceId === adv.id
                                            ? "..."
                                            : isCf
                                            ? "Carried Fwd ✓"
                                            : "Carry Forward"}
                                        </button>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })()}

                      {/* 3 Instant Action Buttons */}
                      <div className="space-y-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setSelectedWorkerForKyc(sw)}
                          className="w-full py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs transition cursor-pointer flex items-center justify-center gap-2"
                        >
                          <ShieldCheck className="w-4 h-4" />
                          <span>Manage KYC &amp; Bank</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setAppraisalWorker({
                              id: sw.id,
                              name: sw.name,
                              employeeCode: sw.employeeCode || sw.code || "",
                            })
                          }
                          className="w-full py-2 px-4 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-bold transition cursor-pointer flex items-center justify-center gap-2"
                        >
                          <History className="w-4 h-4" />
                          <span>All-Time Attendance &amp; Salary Archive</span>
                        </button>
                        <div className="grid grid-cols-3 gap-2">
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(sw)}
                            className="py-2 px-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold transition cursor-pointer flex items-center justify-center gap-1"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setAdvanceModalWorker(sw)}
                            className="py-2 px-2.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-bold transition cursor-pointer flex items-center justify-center gap-1"
                          >
                            <span>+ Advance</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setOfferExitModal({ mode: "OFFER_LETTER", worker: sw })}
                            className="py-2 px-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold transition cursor-pointer flex items-center justify-center gap-1"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            <span>Letter</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })() : (
                <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-400">
                  Select an employee to view their 360° Spotlight Card.
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="bg-white/95 dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 overflow-hidden shadow-[0_4px_20px_-4px_rgba(15,23,42,0.06)]">
            <div className="p-4 sm:p-5">
              {loading ? (
                <div className="py-16 text-center text-slate-400">
                  <Loader2 className="w-7 h-7 animate-spin mx-auto text-blue-600 mb-2" />
                  Loading workforce directory cards...
                </div>
              ) : displayedWorkers.length === 0 ? (
                <div className="py-16 text-center text-slate-400">
                  No workforce profiles found matching current filters.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                  {displayedWorkers.map((w, idx) => {
                    const isContractor = activeSegment === "CONTRACTOR" || w.category === "CONTRACTOR_TEAM";
                    const initials = getTwoLetterInitials(w.name);
                    const avatarTone = getRichGradientAvatar(w.name, idx);
                    const displayName = toTitleCase(w.name);

                  const bankAcct = w.bankAccountNo || w.bankAccountNumber || "";
                  const bankIfsc = w.bankIfsc || w.ifscCode || "";
                  const hasId = Boolean(w.aadhaarNumber || w.panNumber || w.drivingLicenseNumber);
                  const hasBank = Boolean(bankAcct && bankIfsc);
                  const hasSoftCopy = Boolean(
                    w.aadhaarDocUrl || w.panDocUrl || w.drivingLicenseDocUrl || w.photoUrl
                  );
                  const completedSteps = [hasId, hasBank, hasSoftCopy].filter(Boolean).length;
                  const kycPercent = Math.round((completedSteps / 3) * 100);
                  const isActiveWorker = w.status !== "ARCHIVED" && w.active !== false;
                  const isSalaryVisible = isSuperAdmin && showSalaries && !w.salaryMasked;
                  const phoneDigits = String(w.phone || "").replace(/\D/g, "");
                  const waNumber = phoneDigits.length === 10 ? `91${phoneDigits}` : phoneDigits;

                  return (
                    <div
                      key={w.id}
                      className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-2xl p-4 shadow-sm hover:shadow-lg hover:-translate-y-0.5 transition-all duration-200 flex flex-col justify-between group relative overflow-hidden"
                    >
                      {/* Top status bar */}
                      <div
                        className={`absolute top-0 left-0 right-0 h-1 ${
                          completedSteps === 3
                            ? "bg-gradient-to-r from-emerald-500 to-teal-500"
                            : "bg-gradient-to-r from-indigo-500 via-blue-500 to-cyan-500"
                        }`}
                      />

                      <div>
                        {/* Header: Avatar, Name, Code & Quick Contact */}
                        <div className="flex items-start justify-between gap-3 pt-1">
                          <div className="flex items-center gap-3 min-w-0">
                            <button
                              type="button"
                              onClick={() => setSelectedWorkerForKyc(w)}
                              className="relative shrink-0 cursor-pointer"
                              title="Open KYC Vault"
                            >
                              <SafeAvatar
                                src={w.photoUrl}
                                alt={displayName}
                                initials={initials}
                                imgClassName="w-10 h-10 rounded-full object-cover ring-2 ring-white shadow-sm"
                                fallbackClassName={`w-10 h-10 rounded-full ${avatarTone} flex items-center justify-center font-bold text-xs tracking-wide`}
                              />
                              <span
                                className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-white ${
                                  isActiveWorker ? "bg-emerald-500" : "bg-slate-400"
                                }`}
                              />
                            </button>

                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setSelectedWorkerForKyc(w)}
                                  className="font-semibold text-slate-900 dark:text-slate-100 hover:text-indigo-600 transition text-left cursor-pointer text-[14.5px] truncate block max-w-[140px]"
                                >
                                  {displayName}
                                </button>
                                {isOwnerPerson(w) && (
                                  <span className="shrink-0 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300 text-[9px] font-extrabold uppercase">
                                    Owner
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-1.5 mt-0.5">
                                <span className="font-mono font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 text-[10.5px]">
                                  {w.employeeCode || w.code || "—"}
                                </span>
                                <span className="text-[11px] text-slate-500 truncate max-w-[120px]">
                                  {toTitleCase(
                                    isContractor
                                      ? w.tradeSpecialty || w.specialty || "Contractor"
                                      : w.designation || w.role || "Staff"
                                  )}
                                </span>
                              </div>
                              <div className="mt-1 text-[10.5px] font-semibold text-indigo-700 truncate max-w-[200px]">
                                {w.reportingManager
                                  ? `Reporting to: ${w.reportingManager.name} (${w.reportingManager.employeeCode})`
                                  : "Reporting to: Top-level"}
                              </div>
                              {w.secondaryManager && (
                                <div className="text-[10px] text-slate-500 truncate max-w-[200px]">
                                  Also reports to: {w.secondaryManager.name}
                                </div>
                              )}
                            </div>
                          </div>

                          {/* Quick Call & WhatsApp */}
                          <div className="flex items-center gap-1 shrink-0">
                            {w.phone && (
                              <>
                                <a
                                  href={`tel:${w.phone}`}
                                  className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 transition"
                                  title={`Call ${w.phone}`}
                                >
                                  <Phone className="w-3.5 h-3.5" />
                                </a>
                                <a
                                  href={`https://wa.me/${waNumber}`}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="w-7 h-7 rounded-lg flex items-center justify-center text-emerald-600 hover:bg-emerald-50 transition"
                                  title="WhatsApp"
                                >
                                  <MessageCircle className="w-3.5 h-3.5" />
                                </a>
                              </>
                            )}
                          </div>
                        </div>

                        {/* Compensation & Bank */}
                        <div className="mt-3.5 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                          <div className="text-xs text-slate-600 truncate">
                            {bankAcct
                              ? `${w.bankName || "Bank"} ••${bankAcct.slice(-4)}`
                              : "No Bank on File"}
                          </div>
                          <div>
                            {!isSalaryVisible ? (
                              <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 border border-slate-200 font-bold text-[11px] tracking-widest">
                                ••••••
                              </span>
                            ) : w.monthlySalary && Number(w.monthlySalary) > 0 ? (
                              <span className="bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold px-2.5 py-0.5 rounded-lg text-xs tabular-nums">
                                {formatINR(Number(w.monthlySalary))} / mo
                              </span>
                            ) : w.dailyWage || w.dailyRate ? (
                              <span className="bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold px-2.5 py-0.5 rounded-lg text-xs tabular-nums">
                                ₹{Number(w.dailyWage || w.dailyRate).toLocaleString("en-IN")} / day
                              </span>
                            ) : (
                              <span className="text-slate-400 text-xs">—</span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* KYC Readiness Meter & 1-click Footer */}
                      <div className="mt-3.5 pt-3 border-t border-slate-100 dark:border-slate-800">
                        <div className="flex items-center justify-between text-[11px] mb-1.5">
                          <span className="text-slate-500 font-semibold">KYC Readiness ({completedSteps}/3)</span>
                          <span
                            className={`font-bold ${
                              completedSteps === 3 ? "text-emerald-600" : "text-amber-600"
                            }`}
                          >
                            {kycPercent}%
                          </span>
                        </div>
                        <div className="grid grid-cols-3 gap-1 mb-3">
                          {[
                            { label: "ID", ok: hasId },
                            { label: "Bank", ok: hasBank },
                            { label: "Soft Copy", ok: hasSoftCopy },
                          ].map((s) => (
                            <div key={s.label} className="flex flex-col gap-0.5">
                              <div className={`h-1.5 rounded-full ${s.ok ? "bg-emerald-500" : "bg-slate-200"}`} />
                              <span className={`text-[9.5px] font-medium ${s.ok ? "text-emerald-700" : "text-slate-400"}`}>
                                {s.label}
                              </span>
                            </div>
                          ))}
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                          <button
                            type="button"
                            onClick={() => setSelectedWorkerForKyc(w)}
                            className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-indigo-50 text-slate-700 hover:text-indigo-700 text-[11.5px] font-semibold transition cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>Dossier (.zip)</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(w)}
                            className="inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-[11.5px] font-semibold transition cursor-pointer"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                            <span>Edit</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            </div>
          </div>
        );
      })()}

      {/* 5. WORKER KYC PROFILE DRAWER */}
      <WorkerKycProfileDrawer
        isOpen={Boolean(selectedWorkerForKyc)}
        onClose={() => setSelectedWorkerForKyc(null)}
        worker={selectedWorkerForKyc}
        salaryVisible={isSuperAdmin && showSalaries}
        onEdit={(w) => {
          setSelectedWorkerForKyc(null);
          handleOpenEdit(w);
        }}
        onRefresh={fetchWorkers}
        onOpenOfferLetter={(w) => setOfferExitModal({ mode: "OFFER_LETTER", worker: w })}
        onOpenExitFnf={(w) => setOfferExitModal({ mode: "EXIT_FNF", worker: w })}
        onGiveAdvance={(w) => setAdvanceModalWorker(w)}
      />

      <QuickEmployeeAdvanceModal
        isOpen={Boolean(advanceModalWorker)}
        onClose={() => setAdvanceModalWorker(null)}
        lockedEmployee={
          advanceModalWorker
            ? {
                id: advanceModalWorker.id,
                name: advanceModalWorker.name,
                employeeCode: advanceModalWorker.employeeCode,
                category: advanceModalWorker.category,
                designation: advanceModalWorker.designation,
              }
            : null
        }
        onSuccess={() => {
          fetchWorkers();
          fetchAdvanceLedger();
        }}
      />

      {offerExitModal && (
        <OfferLetterAndExitModal
          mode={offerExitModal.mode}
          worker={offerExitModal.worker}
          salaryVisible={isSuperAdmin && showSalaries}
          onClose={() => setOfferExitModal(null)}
          onSuccess={() => fetchWorkers()}
        />
      )}

      {/* 6. LIFETIME ATTENDANCE DOSSIER MODAL */}
      <EmployeeMultiYearDossierModal
        isOpen={Boolean(selectedWorkerForDossier)}
        onClose={() => setSelectedWorkerForDossier(null)}
        employee={selectedWorkerForDossier}
        isContractorTeam={activeSegment === "CONTRACTOR"}
      />

      {/* 7. SMART IMPORT MODAL */}
      <LabourSmartImportModal
        isOpen={showSmartImportModal}
        onClose={() => setShowSmartImportModal(false)}
        defaultCategory={
          activeSegment === "TAMIL"
            ? "TAMIL_LABOUR"
            : activeSegment === "HINDI"
            ? "HINDI_LABOUR"
            : activeSegment === "CONTRACTOR"
            ? "CONTRACTOR_TEAM"
            : "OFFICE_STAFF"
        }
        onImportComplete={fetchWorkers}
      />

      {/* 8. ATTENDANCE & WORKFORCE SETTINGS MODAL */}
      <AttendanceSettingsModal
        isOpen={showSettingsModal}
        onClose={() => setShowSettingsModal(false)}
        onRefreshData={fetchWorkers}
      />

      {/* 9. ADD / EDIT WORKER MODAL WITH FULL KYC & UPLOADS */}
      {showAddEditModal && (
        <ViewportPortal onBackdropClick={() => setShowAddEditModal(false)}>
          <div
            className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/90 dark:border-slate-800 shadow-2xl max-w-3xl w-full flex flex-col max-h-[90vh] overflow-hidden relative"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50/90 dark:bg-slate-850">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-blue-600 text-white flex items-center justify-center shadow-md">
                  <Edit2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-slate-800 dark:text-slate-100 flex items-center gap-2">
                    {formData.id ? `Edit Profile: ${formData.name}` : `New Workforce Registration`}
                    {formData.employeeCode && (
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                        {formData.employeeCode}
                      </span>
                    )}
                  </h3>
                  <p className="text-xs text-slate-500">
                    Enterprise statutory KYC, banking credentials, identity documents and compensation
                  </p>
                </div>
              </div>

              {/* Standard Circular X Close Button */}
              <button
                type="button"
                onClick={() => setShowAddEditModal(false)}
                className="w-8 h-8 rounded-full border border-slate-200 bg-white hover:bg-slate-100 text-slate-500 hover:text-slate-800 flex items-center justify-center transition-colors shadow-sm focus:outline-none cursor-pointer"
                title="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Structured Multi-Step KYC Tabs */}
            <div className="flex items-center px-6 pt-3 pb-2 border-b border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-850/50 gap-2 overflow-x-auto text-xs font-bold">
              <button
                type="button"
                onClick={() => setModalKycTab("profile")}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl transition cursor-pointer shrink-0 ${
                  modalKycTab === "profile"
                    ? "bg-blue-600 text-white shadow-xs"
                    : "text-slate-600 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-slate-800"
                }`}
              >
                <span>👤 Profile & Role</span>
              </button>
              <button
                type="button"
                onClick={() => setModalKycTab("kyc")}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl transition cursor-pointer shrink-0 ${
                  modalKycTab === "kyc"
                    ? "bg-blue-600 text-white shadow-xs"
                    : "text-slate-600 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-slate-800"
                }`}
              >
                <ShieldCheck size={14} />
                <span>KYC & Documents</span>
                {(formData.aadhaarDocUrl || formData.panDocUrl || formData.drivingLicenseDocUrl) && (
                  <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
                )}
              </button>
              <button
                type="button"
                onClick={() => setModalKycTab("bank")}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl transition cursor-pointer shrink-0 ${
                  modalKycTab === "bank"
                    ? "bg-blue-600 text-white shadow-xs"
                    : "text-slate-600 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-slate-800"
                }`}
              >
                <Building size={14} />
                <span>Bank Details</span>
                {formData.bankAccountNumber && (
                  <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
                )}
              </button>
              <button
                type="button"
                onClick={() => setModalKycTab("education")}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl transition cursor-pointer shrink-0 ${
                  modalKycTab === "education"
                    ? "bg-blue-600 text-white shadow-xs"
                    : "text-slate-600 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-slate-800"
                }`}
              >
                <GraduationCap size={14} />
                <span>Education & Experience</span>
              </button>
            </div>

            {/* Modal Form Body */}
            <form onSubmit={handleSaveWorker} className="flex-1 overflow-y-auto p-6 space-y-5 text-xs">
              {/* TAB 1: PROFILE & ROLE */}
              {modalKycTab === "profile" && (
                <div className="space-y-5 animate-in fade-in duration-150">
                  {/* Photo & Basic Details */}
                  <div className="flex flex-col sm:flex-row gap-5 items-start">
                    {/* Photo Upload Box */}
                    <div className="flex flex-col items-center gap-2">
                      <div className="w-24 h-24 rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 overflow-hidden bg-slate-50 dark:bg-slate-800 flex items-center justify-center relative group">
                        <SafeAvatar
                          src={formData.photoUrl}
                          alt="Profile"
                          initials={
                            <div className="text-center p-2">
                              <Upload className="w-5 h-5 text-slate-400 mx-auto mb-1" />
                              <span className="text-[10px] text-slate-400 font-semibold block">Photo</span>
                            </div>
                          }
                          imgClassName="w-full h-full object-cover"
                          fallbackClassName="w-full h-full flex items-center justify-center"
                        />
                        {uploadingField === "photoUrl" && (
                          <div className="absolute inset-0 bg-black/40 flex items-center justify-center">
                            <Loader2 className="w-5 h-5 text-white animate-spin" />
                          </div>
                        )}
                      </div>
                      <label className="cursor-pointer text-[11px] font-bold text-blue-600 hover:text-blue-700">
                        Upload Photo
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) handleUploadFile("photoUrl", file);
                          }}
                        />
                      </label>
                    </div>

                    {/* Name, Code, Father */}
                    <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-3 w-full">
                      <div>
                        <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                          Full Name *
                        </label>
                        <input
                          type="text"
                          required
                          placeholder="e.g. Senthil Kumar"
                          value={formData.name}
                          onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-bold outline-none focus:border-blue-500"
                        />
                      </div>

                      <div>
                        <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                          Employee / Contractor ID
                        </label>
                        <input
                          type="text"
                          placeholder="e.g. SR011, TL-072, CON-007"
                          value={formData.employeeCode || formData.empCode}
                          onChange={(e) =>
                            setFormData({ ...formData, employeeCode: e.target.value, empCode: e.target.value })
                          }
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono outline-none focus:border-blue-500"
                        />
                      </div>

                      <div>
                        <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                          Father / Team Lead Name
                        </label>
                        <input
                          type="text"
                          placeholder="e.g. Murugesan"
                          value={formData.fatherName || formData.contractorLeadName}
                          onChange={(e) =>
                            setFormData({
                              ...formData,
                              fatherName: e.target.value,
                              contractorLeadName: e.target.value,
                            })
                          }
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 outline-none focus:border-blue-500"
                        />
                      </div>

                      <div>
                        <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                          Date of Birth
                        </label>
                        <input
                          type="date"
                          value={formData.dob}
                          onChange={(e) => setFormData({ ...formData, dob: e.target.value })}
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 outline-none focus:border-blue-500"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Segment, Role & Compensation */}
                  <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 space-y-3">
                    <h4 className="font-bold text-slate-700 dark:text-slate-300 uppercase text-[10.5px] tracking-wider">
                      Workforce Category & Remuneration
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Category</label>
                        <select
                          value={formData.category}
                          onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold outline-none focus:border-blue-500"
                        >
                          <option value="OFFICE_STAFF">Office Staff</option>
                          <option value="TAMIL_LABOUR">Tamil Site Labour</option>
                          <option value="HINDI_LABOUR">Hindi Migrant Crew</option>
                          <option value="CONTRACTOR_TEAM">Contractor Team</option>
                        </select>
                      </div>

                      <div>
                        <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Company Unit</label>
                        <select
                          value={formData.companyUnit}
                          onChange={(e) => setFormData({ ...formData, companyUnit: e.target.value })}
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold outline-none focus:border-blue-500"
                        >
                          <option value="STANDARD_ROOFS">Standard Roofs</option>
                        </select>
                      </div>

                      <div>
                        <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                          Designation / Trade Specialty
                        </label>
                        <select
                          value={formData.designation || formData.tradeSpecialty || ""}
                          onChange={(e) =>
                            setFormData({
                              ...formData,
                              designation: e.target.value,
                              tradeSpecialty: e.target.value,
                            })
                          }
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 outline-none focus:border-blue-500"
                        >
                          <option value="">Select Designation...</option>
                          {["CEO", "Senior Manager", "Manager", "Team Lead", "AI Engineer", "Accountant", "HR Coordinator", "Site Supervisor", "Welder", "Layer", "Fitter", "Site Helper", "Driver", "Contractor Team"].map((d) => (
                            <option key={d} value={d}>{d}</option>
                          ))}
                          {formData.designation && !["CEO", "Senior Manager", "Manager", "Team Lead", "AI Engineer", "Accountant", "HR Coordinator", "Site Supervisor", "Welder", "Layer", "Fitter", "Site Helper", "Driver", "Contractor Team"].includes(formData.designation) && (
                            <option value={formData.designation}>{formData.designation}</option>
                          )}
                        </select>
                      </div>

                      <div>
                        <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                          Reporting Manager
                        </label>
                        <select
                          value={formData.reportingManagerId}
                          onChange={(e) => setFormData({ ...formData, reportingManagerId: e.target.value })}
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 outline-none focus:border-blue-500"
                        >
                          <option value="">No Manager / Top Level</option>
                          {getEligibleManagers(formData.category || activeSegment, formData.id).map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.name} ({m.employeeCode})
                              </option>
                            ))}
                        </select>
                      </div>

                      <div>
                        <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                          Secondary Reporting Manager
                        </label>
                        <select
                          value={formData.secondaryManagerId}
                          onChange={(e) => setFormData({ ...formData, secondaryManagerId: e.target.value })}
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 outline-none focus:border-blue-500"
                        >
                          <option value="">None</option>
                          {getEligibleManagers(formData.category || activeSegment, formData.id)
                            .filter((m) => m.id !== formData.reportingManagerId)
                            .map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.name} ({m.employeeCode})
                              </option>
                            ))}
                        </select>
                      </div>

                      {!isOwnerPerson({
                        employeeCode: formData.employeeCode,
                        designation: formData.designation,
                      }) && (
                        <div>
                          <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                            Employment Status
                          </label>
                          <select
                            value={formData.employmentStatus}
                            onChange={(e) => setFormData({ ...formData, employmentStatus: e.target.value })}
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold outline-none focus:border-blue-500"
                          >
                            <option value="ACTIVE">ACTIVE</option>
                            <option value="INACTIVE">INACTIVE (On Leave)</option>
                            <option value="RELIEVED">RELIEVED</option>
                          </select>
                        </div>
                      )}

                      {formData.category === "OFFICE_STAFF" ? (
                        <div className="space-y-3 sm:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                              Pay Basis / Salary Type
                            </label>
                            <select
                              value={formData.payCycle || "MONTHLY"}
                              onChange={(e) => {
                                const nextCycle = e.target.value;
                                setFormData({
                                  ...formData,
                                  payCycle: nextCycle,
                                  monthlySalary: nextCycle === "DAILY" ? 0 : formData.monthlySalary || 15000,
                                  dailyWage: nextCycle === "DAILY" ? formData.dailyWage || 1000 : formData.dailyWage,
                                });
                              }}
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold outline-none focus:border-blue-500"
                            >
                              <option value="MONTHLY">Fixed Monthly Salary</option>
                              <option value="DAILY">Per Day Wage (₹ / day)</option>
                            </select>
                          </div>
                          {formData.payCycle === "DAILY" ? (
                            <div>
                              <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                                Daily Wage / Rate (₹)
                              </label>
                              <input
                                type="number"
                                value={formData.dailyWage}
                                onChange={(e) =>
                                  setFormData({
                                    ...formData,
                                    dailyWage: Number(e.target.value) || 0,
                                    monthlySalary: 0,
                                  })
                                }
                                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold outline-none focus:border-blue-500"
                              />
                            </div>
                          ) : (
                            <div>
                              <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                                Fixed Monthly Salary (₹)
                              </label>
                              <input
                                type="number"
                                value={formData.monthlySalary}
                                onChange={(e) =>
                                  setFormData({
                                    ...formData,
                                    monthlySalary: Number(e.target.value) || 0,
                                  })
                                }
                                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold outline-none focus:border-blue-500"
                              />
                            </div>
                          )}
                        </div>
                      ) : formData.category === "CONTRACTOR_TEAM" || formData.category === "CONTRACTOR" ? (
                        <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 rounded-xl border border-indigo-200 dark:border-indigo-900/60 bg-indigo-50/40 dark:bg-indigo-950/20">
                          <div>
                            <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                              Total Site Value (₹)
                            </label>
                            <input
                              type="number"
                              value={formData.baseWage}
                              onChange={(e) =>
                                setFormData({ ...formData, baseWage: Number(e.target.value) || 0 })
                              }
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold outline-none focus:border-blue-500"
                            />
                          </div>
                          <div>
                            <label className="block font-bold text-emerald-700 dark:text-emerald-400 mb-1">
                              Amount Given So Far (₹)
                            </label>
                            <input
                              type="number"
                              value={formData.cashAdvanceBalance}
                              onChange={(e) =>
                                setFormData({ ...formData, cashAdvanceBalance: Number(e.target.value) || 0 })
                              }
                              className="w-full px-3 py-2 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-white dark:bg-slate-900 font-bold text-emerald-700 outline-none focus:border-emerald-500"
                            />
                          </div>
                          <div>
                            <label className="block font-bold text-rose-700 dark:text-rose-400 mb-1">
                              Balance Remaining (₹)
                            </label>
                            <div className="w-full px-3 py-2 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50/60 dark:bg-rose-950/30 font-extrabold text-rose-700 dark:text-rose-300 tabular-nums">
                              {formatINR(Math.max(0, Number(formData.baseWage || 0) - Number(formData.cashAdvanceBalance || 0)))}
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div>
                          <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                            Daily Wage / Rate (₹)
                          </label>
                          <input
                            type="number"
                            value={formData.dailyWage}
                            onChange={(e) =>
                              setFormData({ ...formData, dailyWage: Number(e.target.value) || 0 })
                            }
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold outline-none focus:border-blue-500"
                          />
                        </div>
                      )}

                      <div>
                        <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Phone Number</label>
                        <input
                          type="text"
                          placeholder="e.g. 9876543210"
                          value={formData.phone}
                          onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono outline-none focus:border-blue-500"
                        />
                      </div>

                      <div>
                        <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Date of Joining</label>
                        <input
                          type="date"
                          value={formData.dateOfJoining}
                          onChange={(e) => setFormData({ ...formData, dateOfJoining: e.target.value })}
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 outline-none focus:border-blue-500"
                        />
                      </div>

                      <div>
                        <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Location / Branch</label>
                        <input
                          type="text"
                          placeholder="e.g. Erode"
                          value={formData.location}
                          onChange={(e) => setFormData({ ...formData, location: e.target.value })}
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 outline-none focus:border-blue-500"
                        />
                      </div>

                      <div>
                        <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">State</label>
                        <input
                          type="text"
                          placeholder="e.g. Tamil Nadu"
                          value={formData.state}
                          onChange={(e) => setFormData({ ...formData, state: e.target.value })}
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 outline-none focus:border-blue-500"
                        />
                      </div>

                      <div>
                        <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                          Default Vehicle Allowance (₹)
                        </label>
                        <input
                          type="number"
                          placeholder="0"
                          value={formData.defaultVehicleAllowance}
                          onChange={(e) =>
                            setFormData({ ...formData, defaultVehicleAllowance: Number(e.target.value) || 0 })
                          }
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold outline-none focus:border-blue-500"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Full Address */}
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Full Residential Address</label>
                    <textarea
                      rows={2}
                      placeholder="Street, Village / Town, District, State, PIN"
                      value={formData.address}
                      onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 outline-none focus:border-blue-500"
                    />
                  </div>
                </div>
              )}

              {/* TAB 2: KYC & STATUTORY DOCUMENTS */}
              {modalKycTab === "kyc" && (
                <div className="space-y-4 animate-in fade-in duration-150">
                  <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 space-y-3">
                    <h4 className="font-bold text-blue-700 dark:text-blue-400 uppercase text-[10.5px] tracking-wider">
                      Statutory Identity & KYC Documents
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Aadhaar (12 Digits)</label>
                        <div className="flex gap-1.5">
                          <input
                            type="text"
                            maxLength={14}
                            placeholder="1234 5678 9012"
                            value={formData.aadhaarNumber}
                            onChange={(e) => setFormData({ ...formData, aadhaarNumber: e.target.value })}
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono outline-none focus:border-blue-500"
                          />
                          <label className="px-2.5 py-2 rounded-xl border border-blue-200 bg-blue-50 text-blue-700 font-bold hover:bg-blue-100 cursor-pointer flex items-center justify-center shrink-0" title="Upload Aadhaar">
                            <Upload className="w-3.5 h-3.5" />
                            <input
                              type="file"
                              accept=".pdf,.png,.jpg,.jpeg"
                              className="hidden"
                              onChange={(e) => {
                                const f = e.target.files?.[0];
                                if (f) handleUploadFile("aadhaarDocUrl", f);
                              }}
                            />
                          </label>
                        </div>
                        {formData.aadhaarDocUrl && (
                          <div className="mt-1.5 flex items-center gap-2">
                            <span className="text-[10px] text-emerald-600 font-semibold">✓ Uploaded</span>
                            <button
                              type="button"
                              onClick={() =>
                                setDocPreview({
                                  label: "Aadhaar Card",
                                  url: formData.aadhaarDocUrl,
                                  downloadName: `${formData.employeeCode || formData.empCode || "EMP"}_Aadhaar`,
                                })
                              }
                              className="text-[10px] font-bold text-blue-600 hover:underline cursor-pointer"
                            >
                              View
                            </button>
                            <a
                              href={buildFileDownloadUrl(formData.aadhaarDocUrl, `${formData.employeeCode || formData.empCode || "EMP"}_Aadhaar`)}
                              download
                              className="text-[10px] font-bold text-emerald-700 hover:underline"
                            >
                              Download
                            </a>
                          </div>
                        )}
                      </div>

                      <div>
                        <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">PAN Card</label>
                        <div className="flex gap-1.5">
                          <input
                            type="text"
                            maxLength={10}
                            placeholder="ABCDE1234F"
                            value={formData.panNumber}
                            onChange={(e) => setFormData({ ...formData, panNumber: e.target.value.toUpperCase() })}
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono uppercase outline-none focus:border-blue-500"
                          />
                          <label className="px-2.5 py-2 rounded-xl border border-blue-200 bg-blue-50 text-blue-700 font-bold hover:bg-blue-100 cursor-pointer flex items-center justify-center shrink-0" title="Upload PAN">
                            <Upload className="w-3.5 h-3.5" />
                            <input
                              type="file"
                              accept=".pdf,.png,.jpg,.jpeg"
                              className="hidden"
                              onChange={(e) => {
                                const f = e.target.files?.[0];
                                if (f) handleUploadFile("panDocUrl", f);
                              }}
                            />
                          </label>
                        </div>
                        {formData.panDocUrl && (
                          <div className="mt-1.5 flex items-center gap-2">
                            <span className="text-[10px] text-emerald-600 font-semibold">✓ Uploaded</span>
                            <button
                              type="button"
                              onClick={() =>
                                setDocPreview({
                                  label: "PAN Card",
                                  url: formData.panDocUrl,
                                  downloadName: `${formData.employeeCode || formData.empCode || "EMP"}_PAN`,
                                })
                              }
                              className="text-[10px] font-bold text-blue-600 hover:underline cursor-pointer"
                            >
                              View
                            </button>
                            <a
                              href={buildFileDownloadUrl(formData.panDocUrl, `${formData.employeeCode || formData.empCode || "EMP"}_PAN`)}
                              download
                              className="text-[10px] font-bold text-emerald-700 hover:underline"
                            >
                              Download
                            </a>
                          </div>
                        )}
                      </div>

                      <div>
                        <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Driving License</label>
                        <div className="flex gap-1.5">
                          <input
                            type="text"
                            placeholder="TN3320150001234"
                            value={formData.drivingLicenseNumber}
                            onChange={(e) => setFormData({ ...formData, drivingLicenseNumber: e.target.value })}
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono outline-none focus:border-blue-500"
                          />
                          <label className="px-2.5 py-2 rounded-xl border border-blue-200 bg-blue-50 text-blue-700 font-bold hover:bg-blue-100 cursor-pointer flex items-center justify-center shrink-0" title="Upload Driving License">
                            <Upload className="w-3.5 h-3.5" />
                            <input
                              type="file"
                              accept=".pdf,.png,.jpg,.jpeg"
                              className="hidden"
                              onChange={(e) => {
                                const f = e.target.files?.[0];
                                if (f) handleUploadFile("drivingLicenseDocUrl", f);
                              }}
                            />
                          </label>
                        </div>
                        {formData.drivingLicenseDocUrl && (
                          <div className="mt-1.5 flex items-center gap-2">
                            <span className="text-[10px] text-emerald-600 font-semibold">✓ Uploaded</span>
                            <button
                              type="button"
                              onClick={() =>
                                setDocPreview({
                                  label: "Driving License",
                                  url: formData.drivingLicenseDocUrl,
                                  downloadName: `${formData.employeeCode || formData.empCode || "EMP"}_Driving_License`,
                                })
                              }
                              className="text-[10px] font-bold text-blue-600 hover:underline cursor-pointer"
                            >
                              View
                            </button>
                            <a
                              href={buildFileDownloadUrl(formData.drivingLicenseDocUrl, `${formData.employeeCode || formData.empCode || "EMP"}_Driving_License`)}
                              download
                              className="text-[10px] font-bold text-emerald-700 hover:underline"
                            >
                              Download
                            </a>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 3: BANK REMITTANCE */}
              {modalKycTab === "bank" && (() => {
                const filePrefix = `${formData.employeeCode || formData.empCode || "EMP"}_${(formData.name || "Employee").replace(/\s+/g, "_")}`;
                return (
                <div className="space-y-4 animate-in fade-in duration-150">
                  <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 space-y-3">
                    <h4 className="font-bold text-emerald-700 dark:text-emerald-400 uppercase text-[10.5px] tracking-wider">
                      Direct Bank Remittance Credentials
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                      <div>
                        <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Bank Name</label>
                        <input
                          type="text"
                          placeholder="e.g. State Bank of India"
                          value={formData.bankName}
                          onChange={(e) => setFormData({ ...formData, bankName: e.target.value })}
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 outline-none focus:border-blue-500"
                        />
                      </div>

                      <div>
                        <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Account Number</label>
                        <input
                          type="text"
                          placeholder="e.g. 39281048192"
                          value={formData.bankAccountNo || formData.bankAccountNumber}
                          onChange={(e) =>
                            setFormData({
                              ...formData,
                              bankAccountNo: e.target.value,
                              bankAccountNumber: e.target.value,
                            })
                          }
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono outline-none focus:border-blue-500"
                        />
                      </div>

                      <div>
                        <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">IFSC Code</label>
                        <input
                          type="text"
                          placeholder="e.g. SBIN0001234"
                          value={formData.bankIfsc}
                          onChange={(e) => setFormData({ ...formData, bankIfsc: e.target.value.toUpperCase() })}
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono uppercase outline-none focus:border-blue-500"
                        />
                      </div>

                      <div>
                        <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Branch Name</label>
                        <input
                          type="text"
                          placeholder="e.g. Erode Main"
                          value={formData.bankBranch}
                          onChange={(e) => setFormData({ ...formData, bankBranch: e.target.value })}
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 outline-none focus:border-blue-500"
                        />
                      </div>
                    </div>

                    <div className="pt-2 border-t border-slate-200/80 dark:border-slate-700 space-y-2">
                      <div className="text-[10.5px] font-bold uppercase tracking-wider text-slate-500">
                        Bank Proof Document
                      </div>
                      <SeparateDocumentCard
                        title="Bank Passbook Front Page / Cancelled Cheque"
                        subtitle="Upload clear scan or photo (PDF / JPG / PNG)"
                        url={formData.bankPassbookDoc}
                        downloadName={`${filePrefix}_Bank_Passbook`}
                        uploading={uploadingField === "bankPassbookDoc"}
                        onUpload={(f) => handleUploadFile("bankPassbookDoc", f)}
                        onRemove={() => setFormData((prev) => ({ ...prev, bankPassbookDoc: "" }))}
                      />
                    </div>
                  </div>
                </div>
                );
              })()}

              {/* TAB 4: EDUCATION & EXPERIENCE */}
              {modalKycTab === "education" && (() => {
                const filePrefix = `${formData.employeeCode || formData.empCode || "EMP"}_${(formData.name || "Employee").replace(/\s+/g, "_")}`;
                return (
                <div className="space-y-4 animate-in fade-in duration-150">
                  <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 space-y-3">
                    <h4 className="font-bold text-purple-700 dark:text-purple-400 uppercase text-[10.5px] tracking-wider">
                      Education &amp; Prior Experience (Text + Separate Certificate Files)
                    </h4>
                    <div className="grid grid-cols-1 gap-3">
                      {[
                        {
                          label: "10th Standard",
                          placeholder: "School, Year, Percentage",
                          textValue: formData.tenthDetails,
                          onTextChange: (val: string) => setFormData({ ...formData, tenthDetails: val }),
                          docTitle: "10th Marksheet",
                          docField: "edu10thDoc" as const,
                          docUrl: formData.edu10thDoc,
                          downloadName: `${filePrefix}_10th_Marksheet`,
                        },
                        {
                          label: "12th Standard",
                          placeholder: "School, Year, Percentage",
                          textValue: formData.twelfthDetails,
                          onTextChange: (val: string) => setFormData({ ...formData, twelfthDetails: val }),
                          docTitle: "12th Marksheet",
                          docField: "edu12thDoc" as const,
                          docUrl: formData.edu12thDoc,
                          downloadName: `${filePrefix}_12th_Marksheet`,
                        },
                        {
                          label: "Degree / Diploma",
                          placeholder: "College, Degree, Year",
                          textValue: formData.graduationDetails,
                          onTextChange: (val: string) => setFormData({ ...formData, graduationDetails: val }),
                          docTitle: "Degree / Diploma Certificate",
                          docField: "eduDegreeDoc" as const,
                          docUrl: formData.eduDegreeDoc,
                          downloadName: `${filePrefix}_Degree_Certificate`,
                        },
                        {
                          label: "Prior Experience (Optional)",
                          placeholder: "Previous Company & Years (e.g. ABC Infra • 2 yrs)",
                          textValue: formData.priorExperienceText,
                          onTextChange: (val: string) => setFormData({ ...formData, priorExperienceText: val }),
                          docTitle: "Experience / Relieving Letter",
                          docField: "experienceLetterDoc" as const,
                          docUrl: formData.experienceLetterDoc,
                          downloadName: `${filePrefix}_Experience_Letter`,
                        },
                      ].map((row) => (
                        <div
                          key={row.docField}
                          className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-900/70 space-y-2.5"
                        >
                          <div>
                            <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                              {row.label}
                            </label>
                            <input
                              type="text"
                              placeholder={row.placeholder}
                              value={row.textValue}
                              onChange={(e) => row.onTextChange(e.target.value)}
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 outline-none focus:border-blue-500"
                            />
                          </div>
                          <SeparateDocumentCard
                            title={row.docTitle}
                            subtitle="Separate certificate file (PDF / JPG / PNG)"
                            url={row.docUrl}
                            downloadName={row.downloadName}
                            uploading={uploadingField === row.docField}
                            onUpload={(f) => handleUploadFile(row.docField, f)}
                            onRemove={() => setFormData((prev) => ({ ...prev, [row.docField]: "" }))}
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
                );
              })()}

              {/* Form Buttons */}
              <div className="flex items-center justify-between gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-2">
                  {modalKycTab !== "profile" && (
                    <button
                      type="button"
                      onClick={() => {
                        if (modalKycTab === "education") setModalKycTab("bank");
                        else if (modalKycTab === "bank") setModalKycTab("kyc");
                        else if (modalKycTab === "kyc") setModalKycTab("profile");
                      }}
                      className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 font-semibold transition"
                    >
                      ← Previous
                    </button>
                  )}
                  {modalKycTab !== "education" && (
                    <button
                      type="button"
                      onClick={() => {
                        if (modalKycTab === "profile") setModalKycTab("kyc");
                        else if (modalKycTab === "kyc") setModalKycTab("bank");
                        else if (modalKycTab === "bank") setModalKycTab("education");
                      }}
                      className="px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold transition"
                    >
                      Next Step →
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAddEditModal(false)}
                    className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 font-semibold hover:bg-slate-50 transition shadow-xs"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold transition shadow-md shadow-blue-500/20"
                  >
                    Save Profile & KYC
                  </button>
                </div>
              </div>
            </form>
          </div>
        </ViewportPortal>
      )}

      {/* 10. ARCHIVE / SOFT-DELETE CONFIRM MODAL */}
      {showDeleteModal && selectedWorkerForAction && (
        <ArchiveConfirmModal
          isOpen={showDeleteModal}
          onClose={() => {
            setShowDeleteModal(false);
            setSelectedWorkerForAction(null);
          }}
          onConfirm={handleDeleteWorker}
          title={`Archive ${selectedWorkerForAction.name} (${selectedWorkerForAction.employeeCode || selectedWorkerForAction.code})`}
          message={`Are you sure you want to move this record to the Recycle Bin? All attendance logs and historical wage entries will remain preserved.`}
          isRestore={false}
        />
      )}
      {/* 11. SEARCHABLE ACTIVE / ON-LEAVE ROSTER MANAGER DRAWER */}
      <RosterManagerDrawer
        isOpen={showRosterDrawer}
        onClose={() => setShowRosterDrawer(false)}
        onUpdated={fetchWorkers}
      />

      {/* 12. ALL-TIME ATTENDANCE & SALARY ARCHIVE (APPRAISAL VIEW) */}
      <AppraisalArchiveModal
        isOpen={!!appraisalWorker}
        onClose={() => setAppraisalWorker(null)}
        initialEmployee={appraisalWorker}
      />

      {/* 13. IN-APP KYC & DOCUMENT VIEWER MODAL */}
      {docPreview && (
        <ViewportPortal onBackdropClick={() => setDocPreview(null)}>
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3 border-b border-slate-200 dark:border-slate-800">
              <h3 className="font-extrabold text-sm text-slate-900 dark:text-slate-100 truncate">
                {docPreview.label}
              </h3>
              <div className="flex items-center gap-2">
                {docPreviewStatus === "ok" && (
                  <a
                    href={`${docPreview.url}${docPreview.url.includes("?") ? "&" : "?"}download=1&filename=${encodeURIComponent(docPreview.downloadName)}`}
                    className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                  >
                    Download File
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => setDocPreview(null)}
                  className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-auto p-4 bg-slate-100 dark:bg-slate-950 flex items-center justify-center min-h-[420px]">
              {docPreviewStatus === "loading" ? (
                <div className="text-sm font-semibold text-slate-500">Loading document preview...</div>
              ) : docPreviewStatus === "missing" ? (
                <div className="max-w-md text-center bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800 rounded-2xl p-6 shadow-sm space-y-3">
                  <p className="text-sm font-bold text-amber-700 dark:text-amber-400">
                    Document file not found on server storage
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    This file was previously uploaded inside temporary standalone storage before a deployment rebuild. Re-upload it once below — all new uploads are saved permanently outside <code className="px-1 py-0.5 rounded bg-slate-100 dark:bg-slate-800">.next/standalone</code>.
                  </p>
                  {docPreview.docType && docPreview.workerId && (
                    <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer shadow-xs">
                      <Upload size={14} />
                      <span>{docReuploading ? "Uploading..." : "Re-upload / Replace Document"}</span>
                      <input
                        type="file"
                        accept=".png,.jpg,.jpeg,.webp,.pdf"
                        className="hidden"
                        disabled={docReuploading}
                        onChange={async (e) => {
                          const f = e.target.files?.[0];
                          if (!f || !docPreview.docType || !docPreview.workerId) return;
                          try {
                            setDocReuploading(true);
                            const fd = new FormData();
                            fd.append("file", f);
                            fd.append("documentType", docPreview.docType);
                            fd.append("employeeId", docPreview.workerId);
                            if (docPreview.employeeCode) fd.append("employeeCode", docPreview.employeeCode);
                            const res = await fetch("/api/upload/kyc", { method: "POST", body: fd });
                            const json = await res.json();
                            if (json?.success && json?.url) {
                              setDocPreview((prev) => (prev ? { ...prev, url: json.url } : null));
                              setDocPreviewStatus("ok");
                              fetchWorkers();
                            }
                          } finally {
                            setDocReuploading(false);
                            e.target.value = "";
                          }
                        }}
                      />
                    </label>
                  )}
                </div>
              ) : docPreview.url.toLowerCase().includes(".pdf") ? (
                <iframe
                  src={docPreview.url}
                  title={docPreview.label}
                  className="w-full h-[70vh] rounded-xl border border-slate-200 bg-white"
                />
              ) : (
                <img
                  src={docPreview.url}
                  alt={docPreview.label}
                  className="max-w-full max-h-[70vh] object-contain rounded-xl shadow"
                />
              )}
            </div>
          </div>
        </ViewportPortal>
      )}

      {/* 14. REPORT PREVIEW & REVIEW MODAL */}
      <ReportPreviewModal config={reportPreview} onClose={() => setReportPreview(null)} />
    </div>
  );
}
