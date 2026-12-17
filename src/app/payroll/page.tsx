"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import Link from "next/link";
import {
  Coins,
  Users,
  RefreshCw,
  Upload,
  FileSpreadsheet,
  CheckCircle2,
  Printer,
  X,
  Search,
  Building2,
  Calendar,
  AlertCircle,
  Unlock,
  Plus,
  Trash2,
  Wallet,
  CalendarPlus,
  Pencil,
  Receipt,
  History,
  Eye,
  EyeOff,
} from "lucide-react";
import { exportToExcel } from "@/lib/exportUtils";
import { BrandedPayslip, BrandedPayslipItem } from "@/components/payroll/BrandedPayslip";
import EmployeeSalaryHistoryModal from "@/components/payroll/EmployeeSalaryHistoryModal";
import { HistoricalExcelImportModal } from "@/components/payroll/HistoricalExcelImportModal";
import { AppraisalArchiveModal } from "@/components/payroll/AppraisalArchiveModal";
import { SiteSpendReportModal } from "@/components/attendance/SiteSpendReportModal";
import { ReportPreviewModal, ReportPreviewConfig } from "@/components/common/ReportPreviewModal";
import { ModuleHeroBanner } from "@/components/ui/ModuleHeroBanner";
import { TactileKpiCard, InitialsAvatar } from "@/components/ui/ErpPrimitives";
import { ViewportPortal } from "@/components/ui/ViewportPortal";
import { useCrossAccountRefresh } from "@/hooks/useCrossAccountRefresh";
import { toTitleCase, getTwoLetterInitials, getRichGradientAvatar } from "@/lib/uiFormatters";

interface PayrollItem extends BrandedPayslipItem {
  payrollRunId: string;
  employeeId: string;
  isCleared: boolean;
  actualMarkedDays?: number;
  remainingWorkingDays?: number;
  earnedTillDate?: number;
  isDailyRate?: boolean;
  payCycle?: string;
  advanceBreakdown?: Array<{
    id: string;
    amount: number;
    advanceDate: string;
    paymentMode: string;
    notes: string | null;
    status: string;
    deductedPayrollMonth?: string | null;
  }>;
  performanceReview?: {
    overallRating: number;
    recommendedIncentive: number;
    attendanceScore: number;
    siteExecutionScore: number;
    punctualityScore: number;
    safetyDisciplineScore: number;
    reviewerNotes?: string | null;
  } | null;
  attendanceSummary?: {
    presentCount: number;
    halfDayCount: number;
    paidLeaveCount: number;
    absentCount: number;
    otHours: number;
    payableDays: number;
    markedPayableSoFar?: number;
    remainingScheduledDays?: number;
    projectedPayableDays?: number;
    scheduledWorkingDays?: number;
    dailyAdvanceSum: number;
    totalRecords: number;
  };
}

interface PayrollRun {
  id: string;
  cycleType: "MONTHLY_OFFICE" | "BI_MONTHLY_TAMIL" | "BI_MONTHLY_HINDI";
  month: string;
  halfPeriod: "FULL" | "FIRST_HALF" | "SECOND_HALF";
  companyFilter: string;
  status: "DRAFT" | "APPROVED" | "PAID";
  totalGross: number;
  totalDeductions: number;
  totalNet: number;
  paidCash: number;
  paidBank: number;
  approvedBy: string | null;
  approvedAt: string | null;
  items: PayrollItem[];
}

interface AvailableRunSummary {
  id: string;
  month: string;
  halfPeriod: string;
  status: string;
  totalNet: number;
  _count: { items: number };
}

function getCurrentISTMonth(): string {
  const istNow = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
  const y = istNow.getUTCFullYear();
  const m = String(istNow.getUTCMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

function buildPayrollMonthsList(): string[] {
  const istNow = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
  const curY = istNow.getUTCFullYear();
  const curM = istNow.getUTCMonth(); // 0-indexed
  const list: string[] = [];
  // Past 18 months through +60 months (5 full years ahead)
  for (let offset = 60; offset >= -18; offset--) {
    const d = new Date(Date.UTC(curY, curM + offset, 1));
    const ym = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    list.push(ym);
  }
  return list;
}

const MONTHS_LIST = buildPayrollMonthsList();
const MONTHS_BY_YEAR = MONTHS_LIST.reduce<Record<string, string[]>>((acc, ym) => {
  const yr = ym.slice(0, 4);
  if (!acc[yr]) acc[yr] = [];
  acc[yr].push(ym);
  return acc;
}, {});

function formatINR(val: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(Math.round(val || 0));
}

function formatMonthLabel(ym: string): string {
  const [y, m] = ym.split("-");
  const names = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${names[Number(m) - 1] || m} ${y}`;
}

export default function StandardPayrollPage() {
  const [cycleType, setCycleType] = useState<"MONTHLY_OFFICE" | "BI_MONTHLY_TAMIL" | "BI_MONTHLY_HINDI">("MONTHLY_OFFICE");
  const [month, setMonth] = useState(() => getCurrentISTMonth());
  const [halfPeriod, setHalfPeriod] = useState<"FULL" | "FIRST_HALF" | "SECOND_HALF">("FULL");
  const [companyFilter, setCompanyFilter] = useState<"ALL" | "STANDARD_ROOFS" | "INVI_CREATION">("ALL");
  const [activeCompany, setActiveCompany] = useState<{ id: string; code: string; name: string } | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [viewTab, setViewTab] = useState<"register" | "summary">("register");
  const [summaryReportTab, setSummaryReportTab] = useState<"BOTH" | "OFFICE" | "LABOUR">("BOTH");
  const [combinedSummary, setCombinedSummary] = useState<{
    officeSoFar: number;
    officeProjected: number;
    officePaid: number;
    labourSoFar: number;
    labourProjected: number;
    labourPaid: number;
    totalSoFar: number;
    totalProjected: number;
    totalPaid: number;
    remainingToArrange: number;
  } | null>(null);
  const [officeReportItems, setOfficeReportItems] = useState<any[]>([]);
  const [labourReportItems, setLabourReportItems] = useState<any[]>([]);

  const [run, setRun] = useState<PayrollRun | null>(null);
  const [availableRuns, setAvailableRuns] = useState<AvailableRunSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [pullingAdv, setPullingAdv] = useState(false);
  const [approving, setApproving] = useState(false);
  const [importing, setImporting] = useState(false);
  const [toast, setToast] = useState<{ msg: string; type: "success" | "error" } | null>(null);

  // Modals & Drawers
  const [payslipItem, setPayslipItem] = useState<PayrollItem | null>(null);
  const [historyTarget, setHistoryTarget] = useState<{
    employeeId?: string | null;
    employeeCode?: string | null;
    employeeName: string;
  } | null>(null);
  const [markPaidItem, setMarkPaidItem] = useState<PayrollItem | null>(null);
  const [markingPaid, setMarkingPaid] = useState(false);
  const [settleChannel, setSettleChannel] = useState<"ICICI" | "RBL" | "Office Gpay" | "Ravi Gpay" | "Prabha Gpay" | "Office Cash">("ICICI");
  const [markPaidForm, setMarkPaidForm] = useState({
    paidCash: 0,
    paidBankOrGpay: 0,
    paidGpay: 0,
    bankWallet: "ICICI" as "ICICI" | "RBL",
    gpayWallet: "Office Gpay",
    paymentRef: "",
    paidDate: new Date().toISOString().slice(0, 10),
    paymentReason: "",
    syncToCashBook: true,
  });
  const [drawerItem, setDrawerItem] = useState<PayrollItem | null>(null);
  const [advBreakdownItem, setAdvBreakdownItem] = useState<PayrollItem | null>(null);
  const [kpiItem, setKpiItem] = useState<PayrollItem | null>(null);
  const [kpiForm, setKpiForm] = useState({
    attendanceScore: 24,
    siteExecutionScore: 24,
    punctualityScore: 23,
    safetyDisciplineScore: 24,
    recommendedIncentive: 500,
    reviewerNotes: "",
  });
  const [canRevealSalaries, setCanRevealSalaries] = useState(false);
  const [showSalaries, setShowSalaries] = useState(false);

  useEffect(() => {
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
          if (
            role === "SUPER_ADMIN" ||
            role === "MANAGING_DIRECTOR" ||
            role === "ADMIN" ||
            role === "HR_MANAGER" ||
            isInternalFull
          ) {
            setCanRevealSalaries(true);
            setShowSalaries(true);
          }
        }
      })
      .catch(() => {});
  }, []);

  const isSalaryVisible = canRevealSalaries && showSalaries;
  const maskMoney = (val: number) => (isSalaryVisible ? formatINR(val) : "₹••••••");

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [registerMode, setRegisterMode] = useState<"projected" | "accrued">("accrued");
  const [showAddModal, setShowAddModal] = useState(false);
  const [showNewCycleModal, setShowNewCycleModal] = useState(false);
  const [newCycleForm, setNewCycleForm] = useState({
    month: getCurrentISTMonth(),
    cycleType: "MONTHLY_OFFICE" as "MONTHLY_OFFICE" | "BI_MONTHLY_TAMIL" | "BI_MONTHLY_HINDI",
    halfPeriod: "FULL" as "FULL" | "FIRST_HALF" | "SECOND_HALF",
    workingDays: 26,
  });

  const [addForm, setAddForm] = useState({
    employeeName: "",
    employeeCode: "",
    company: "STANDARD_ROOFS",
    totalWorkingDays: 26,
    daysPresent: 26,
    baseRate: 15000,
    otAndIncentive: 0,
    advanceDeduction: 0,
    paymentChannel: "CASH",
    notes: "",
  });
  const [addingRow, setAddingRow] = useState(false);
  const [confirmAction, setConfirmAction] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    danger?: boolean;
    onConfirm: () => Promise<void>;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [showHistoricalImportModal, setShowHistoricalImportModal] = useState(false);
  const [showAppraisalArchiveModal, setShowAppraisalArchiveModal] = useState(false);
  const [showSiteSpendModal, setShowSiteSpendModal] = useState(false);
  const [reportPreview, setReportPreview] = useState<ReportPreviewConfig | null>(null);

  const showToast = (msg: string, type: "success" | "error" = "success") => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3500);
  };

  const loadPayroll = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const effectiveHalf = cycleType === "MONTHLY_OFFICE" ? "FULL" : halfPeriod === "FULL" ? "FIRST_HALF" : halfPeriod;
      const params = new URLSearchParams({
        cycleType,
        month,
        halfPeriod: effectiveHalf,
        companyFilter,
      });
      const res = await fetch(`/api/payroll?${params.toString()}`, { cache: "no-store" });
      const data = await res.json();
      if (data.success) {
        if (data.activeCompany) {
          setActiveCompany(data.activeCompany);
          if (data.activeCompany.id === "invi-creation" && cycleType !== "MONTHLY_OFFICE") {
            setCycleType("MONTHLY_OFFICE");
          }
        }
        setRun(data.run);
        setAvailableRuns(data.availableRuns || []);
        setCombinedSummary(data.combinedSummary || null);
        setOfficeReportItems(data.officeReportItems || []);
        setLabourReportItems(data.labourReportItems || []);
        if (!silent) setSelectedIds([]);
      }
    } catch {
      if (!silent) showToast("Failed to load payroll data", "error");
    } finally {
      if (!silent) setLoading(false);
    }
  }, [cycleType, month, halfPeriod, companyFilter]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    const qMonth = sp.get("month");
    const qTab = sp.get("tab");
    if (qMonth && /^\d{4}-\d{2}$/.test(qMonth)) {
      setMonth(qMonth);
    }
    if (qTab === "tamil") {
      setCycleType("BI_MONTHLY_TAMIL");
      setHalfPeriod("FIRST_HALF");
    } else if (qTab === "hindi") {
      setCycleType("BI_MONTHLY_HINDI");
      setHalfPeriod("FIRST_HALF");
    } else if (qTab === "office") {
      setCycleType("MONTHLY_OFFICE");
      setHalfPeriod("FULL");
    }
  }, []);

  useEffect(() => {
    loadPayroll();
  }, [loadPayroll]);

  useCrossAccountRefresh(
    () => loadPayroll(true),
    Boolean(
      showAddModal ||
        showNewCycleModal ||
        showHistoricalImportModal ||
        showAppraisalArchiveModal ||
        showSiteSpendModal ||
        payslipItem ||
        confirmAction
    )
  );

  useEffect(() => {
    if (typeof document === "undefined") return;
    document.body.style.overflow = payslipItem ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [payslipItem]);

  const handleTabChange = (nextCycle: "MONTHLY_OFFICE" | "BI_MONTHLY_TAMIL" | "BI_MONTHLY_HINDI") => {
    setCycleType(nextCycle);
    if (nextCycle === "MONTHLY_OFFICE") {
      setHalfPeriod("FULL");
      setMonth("2026-10");
      setAddForm((f) => ({ ...f, totalWorkingDays: 26, daysPresent: 26, baseRate: 15000 }));
    } else if (nextCycle === "BI_MONTHLY_TAMIL") {
      setHalfPeriod("FIRST_HALF");
      setMonth("2026-11");
      setAddForm((f) => ({ ...f, totalWorkingDays: 15, daysPresent: 15, baseRate: 900 }));
    } else {
      setHalfPeriod("SECOND_HALF");
      setMonth("2026-09");
      setAddForm((f) => ({ ...f, totalWorkingDays: 15, daysPresent: 15, baseRate: 700 }));
    }
  };

  const handleSyncFromAttendance = async (overrideParams?: {
    cycleType: "MONTHLY_OFFICE" | "BI_MONTHLY_TAMIL" | "BI_MONTHLY_HINDI";
    month: string;
    halfPeriod: "FULL" | "FIRST_HALF" | "SECOND_HALF";
    workingDays?: number;
  }) => {
    setSyncing(true);
    try {
      const targetCycle = overrideParams?.cycleType || cycleType;
      const targetMonth = overrideParams?.month || month;
      const targetHalf =
        overrideParams?.halfPeriod ||
        (targetCycle === "MONTHLY_OFFICE" ? "FULL" : halfPeriod === "FULL" ? "FIRST_HALF" : halfPeriod);

      const res = await fetch("/api/payroll/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cycleType: targetCycle,
          month: targetMonth,
          halfPeriod: targetHalf,
          workingDays: overrideParams?.workingDays,
          defaultFullDaysIfNoAttendance: true,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setCycleType(targetCycle);
        setMonth(targetMonth);
        setHalfPeriod(targetHalf);
        setRun(data.run);
        setShowNewCycleModal(false);
        showToast(`Synced live attendance for ${data.syncedEmployees} personnel`);
      } else {
        showToast(data.error || "Sync failed", "error");
      }
    } catch {
      showToast("Network error while syncing attendance", "error");
    } finally {
      setSyncing(false);
    }
  };

  const handlePullAdvances = async () => {
    if (!run) return;
    setPullingAdv(true);
    try {
      const res = await fetch("/api/payroll/sync-advances", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ payrollRunId: run.id }),
      });
      const data = await res.json();
      if (data.success) {
        setRun(data.run);
        showToast(`Scanned ${data.cashBookAdvancesScanned} CashBook advances • Updated ${data.matchedCount} workers`);
      } else {
        showToast(data.error || "Failed to pull advances", "error");
      }
    } catch {
      showToast("Error scanning Cash Book advances", "error");
    } finally {
      setPullingAdv(false);
    }
  };

  const handleImportExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImporting(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/payroll/import", { method: "POST", body: formData });
      const data = await res.json();
      if (data.success) {
        showToast(`Imported ${data.runsImported} runs (${data.itemsImported} rows) from Excel`);
        loadPayroll();
      } else {
        showToast(data.error || "Import failed", "error");
      }
    } catch {
      showToast("Error uploading Excel file", "error");
    } finally {
      setImporting(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleApproveRun = async () => {
    if (!run) return;
    setApproving(true);
    try {
      const res = await fetch("/api/payroll/approve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ payrollRunId: run.id }),
      });
      const data = await res.json();
      if (data.success) {
        setRun(data.run);
        showToast(
          data.postedVoucher
            ? `Payroll marked PAID & posted to Ledger (${data.postedVoucher})`
            : "Payroll Run approved & marked PAID"
        );
      } else {
        showToast(data.error || "Approval failed", "error");
      }
    } catch {
      showToast("Error approving payroll run", "error");
    } finally {
      setApproving(false);
    }
  };

  const handleReopenCycle = () => {
    if (!run) return;
    setConfirmAction({
      title: "Unlock & Reopen Paid Cycle?",
      message: `Unlock ${formatMonthLabel(run.month)} (${run.halfPeriod}) back to DRAFT status so HR can edit attendance days, allowances, or payouts?`,
      confirmLabel: "Unlock Cycle",
      onConfirm: async () => {
        const res = await fetch("/api/payroll/reopen", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ payrollRunId: run.id }),
        });
        const data = await res.json();
        if (data.success) {
          setRun(data.run);
          showToast("Payroll cycle unlocked to DRAFT");
        } else {
          showToast(data.error || "Failed to unlock cycle", "error");
        }
        setConfirmAction(null);
      },
    });
  };

  const handleDeleteDraftCycle = () => {
    if (!run || run.status === "PAID") return;
    setConfirmAction({
      title: "Delete Draft Payroll Cycle?",
      message: `Permanently delete ${formatMonthLabel(run.month)} (${run.halfPeriod}) and all ${run.items.length} rows inside it?`,
      confirmLabel: "Delete Cycle",
      danger: true,
      onConfirm: async () => {
        const res = await fetch(`/api/payroll/${run.id}`, { method: "DELETE" });
        const data = await res.json();
        if (data.success) {
          setRun(null);
          showToast("Draft payroll cycle deleted");
          loadPayroll();
        } else {
          showToast(data.error || "Failed to delete cycle", "error");
        }
        setConfirmAction(null);
      },
    });
  };

  const handleAddRow = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addForm.employeeName.trim()) return;
    setAddingRow(true);
    try {
      const effectiveHalf = cycleType === "MONTHLY_OFFICE" ? "FULL" : halfPeriod === "FULL" ? "FIRST_HALF" : halfPeriod;
      const res = await fetch("/api/payroll/items", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cycleType, month, halfPeriod: effectiveHalf, ...addForm }),
      });
      const data = await res.json();
      if (data.success) {
        setShowAddModal(false);
        setAddForm((f) => ({ ...f, employeeName: "", employeeCode: "", notes: "" }));
        showToast(`Added ${data.item.employeeName} to cycle`);
        loadPayroll();
      } else {
        showToast(data.error || "Failed to add employee", "error");
      }
    } catch {
      showToast("Error adding payroll row", "error");
    } finally {
      setAddingRow(false);
    }
  };

  const handleDeleteRow = (item: PayrollItem) => {
    setConfirmAction({
      title: `Remove ${item.employeeName}?`,
      message: `Delete ${item.employeeName} (${formatINR(item.netSalary)}) from this cycle?`,
      confirmLabel: "Delete Row",
      danger: true,
      onConfirm: async () => {
        const res = await fetch(`/api/payroll/items/${item.id}`, { method: "DELETE" });
        const data = await res.json();
        if (data.success && run) {
          setRun({
            ...run,
            ...data.run,
            items: run.items.filter((it) => it.id !== item.id),
          });
          setSelectedIds((prev) => prev.filter((x) => x !== item.id));
          if (drawerItem?.id === item.id) setDrawerItem(null);
          showToast(`Removed ${item.employeeName}`);
        } else {
          showToast(data.error || "Failed to delete row", "error");
        }
        setConfirmAction(null);
      },
    });
  };

  const handleBulkAction = async (action: "MARK_CLEARED" | "SET_CHANNEL" | "DELETE_SELECTED", paymentChannel?: string) => {
    if (!run || selectedIds.length === 0) return;
    const runBulk = async () => {
      const res = await fetch("/api/payroll/items/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ payrollRunId: run.id, itemIds: selectedIds, action, paymentChannel }),
      });
      const data = await res.json();
      if (data.success) {
        setRun(data.run);
        setSelectedIds([]);
        showToast(`Bulk update applied to ${selectedIds.length} rows`);
      } else {
        showToast(data.error || "Bulk update failed", "error");
      }
    };

    if (action === "DELETE_SELECTED") {
      setConfirmAction({
        title: `Delete ${selectedIds.length} Selected Rows?`,
        message: "Selected payroll rows will be permanently removed and totals recalculated.",
        confirmLabel: "Delete Selected",
        danger: true,
        onConfirm: async () => {
          await runBulk();
          setConfirmAction(null);
        },
      });
    } else {
      await runBulk();
    }
  };

  const applyUpdatedItemState = (updatedItem: PayrollItem, updatedRun?: Partial<PayrollRun> | null) => {
    setRun((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        ...(updatedRun || {}),
        items: prev.items.map((it) =>
          it.id === updatedItem.id
            ? {
                ...updatedItem,
                attendanceSummary: it.attendanceSummary,
                performanceReview: it.performanceReview,
              }
            : it
        ),
      };
    });
    setDrawerItem((prev) =>
      prev?.id === updatedItem.id
        ? { ...updatedItem, attendanceSummary: prev.attendanceSummary, performanceReview: prev.performanceReview }
        : prev
    );
    setPayslipItem((prev) =>
      prev?.id === updatedItem.id
        ? { ...updatedItem, attendanceSummary: prev.attendanceSummary, performanceReview: prev.performanceReview }
        : prev
    );
  };

  const handleInlinePatch = async (itemId: string, patch: Partial<PayrollItem>) => {
    try {
      const res = await fetch(`/api/payroll/items/${itemId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const data = await res.json();
      if (data.success && data.item) {
        applyUpdatedItemState(data.item, data.run);
        showToast(`Updated ${data.item.employeeName}`);
      } else {
        showToast(data.error || "Update failed", "error");
      }
    } catch {
      showToast("Failed to save inline edit", "error");
    }
  };

  const handleExportCombinedReports = () => {
    const combinedRows: Array<Record<string, any>> = [
      ...officeReportItems.map((it) => ({
        Group: "Office Staff",
        Code: it.employeeCode,
        Name: it.employeeName,
        Designation: it.designation,
        "Days Worked": it.daysPresent,
        "OT Hours": it.otHours,
        "Base Rate": it.baseRate,
        "Earned Gross": it.earnedGross,
        "Advance Deducted": it.advanceDeducted,
        "Net Payable": it.netSalary,
        "Paid Amount": it.paidAmount,
        "Balance Due": it.balanceDue,
      })),
      ...labourReportItems.map((it) => ({
        Group: it.category === "TAMIL_LABOUR" ? "Tamil Labour" : "Hindi Crew",
        Code: it.employeeCode,
        Name: it.employeeName,
        Designation: it.designation,
        "Days Worked": it.daysPresent,
        "OT Hours": it.otHours,
        "Base Rate": it.baseRate,
        "Earned Gross": it.grossSalary,
        "Advance Deducted": it.advanceDeducted,
        "Net Payable": it.netSalary,
        "Paid Amount": it.paidAmount,
        "Balance Due": it.balanceDue,
      })),
    ];
    if (combinedRows.length === 0) return;
    setReportPreview({
      title: `Monthly Salary Summary — ${formatMonthLabel(month)}`,
      subtitle: `Office Staff (${officeReportItems.length}) + Labours/Crew (${labourReportItems.length})`,
      filename: `SR_Salary_Summary_${month}`,
      sheetName: "SalarySummary",
      columns: Object.keys(combinedRows[0]),
      rows: combinedRows,
    });
  };

  const handleExportExcel = () => {
    if (viewTab === "summary" && (officeReportItems.length > 0 || labourReportItems.length > 0)) {
      handleExportCombinedReports();
      return;
    }
    if (!run || visibleItems.length === 0) return;
    const rows = visibleItems.map((it) => {
      const otLastInc =
        it.otAndIncentive +
        (it.performanceIncentive || 0) +
        it.nightDutyAmount +
        (it.vehicleAllowance || 0) +
        it.lastMonthBalance;
      const bankTotal = (it.paidBankOrGpay || 0) + (it.paidGpay || 0);
      return {
        Name: it.employeeName,
        "Total Working Days": it.totalWorkingDays,
        "Number of Days Present": it.daysPresent,
        "Salary per Month": it.baseRate,
        "Gross Salary": it.grossSalary,
        "Expenses Amount Balance": it.expenseBalanceDeduction || 0,
        Advance: it.advanceDeduction || 0,
        "OT Amount + Last Month Balance + Incentive": otLastInc,
        "Net Salary": it.netSalary,
        Cash: it.paidCash || 0,
        "ICICI / Bank": bankTotal,
        Balance: it.carryForwardBalance || 0,
        Notes: it.notes || "",
      };
    });
    rows.push({
      Name: "Total Salary",
      "Total Working Days": visibleItems.reduce((s, it) => s + it.totalWorkingDays, 0),
      "Number of Days Present": visibleItems.reduce((s, it) => s + it.daysPresent, 0),
      "Salary per Month": visibleItems.reduce((s, it) => s + it.baseRate, 0),
      "Gross Salary": visibleItems.reduce((s, it) => s + it.grossSalary, 0),
      "Expenses Amount Balance": visibleItems.reduce((s, it) => s + (it.expenseBalanceDeduction || 0), 0),
      Advance: visibleItems.reduce((s, it) => s + (it.advanceDeduction || 0), 0),
      "OT Amount + Last Month Balance + Incentive": visibleItems.reduce(
        (s, it) => s + it.otAndIncentive + (it.performanceIncentive || 0) + it.nightDutyAmount + (it.vehicleAllowance || 0) + it.lastMonthBalance,
        0
      ),
      "Net Salary": visibleItems.reduce((s, it) => s + it.netSalary, 0),
      Cash: visibleItems.reduce((s, it) => s + (it.paidCash || 0), 0),
      "ICICI / Bank": visibleItems.reduce((s, it) => s + (it.paidBankOrGpay || 0) + (it.paidGpay || 0), 0),
      Balance: visibleItems.reduce((s, it) => s + (it.carryForwardBalance || 0), 0),
      Notes: `Salary details for the Month of ${formatMonthLabel(month)}`,
    });
    setReportPreview({
      title: `Salary Register — ${formatMonthLabel(month)} (${cycleType.replace(/_/g, " ")})`,
      subtitle: `${visibleItems.length} personnel • Status: ${run.status}`,
      filename: `SR_Salary_Details_${formatMonthLabel(month).replace(/\s+/g, "_")}_${cycleType}`,
      sheetName: "Salary Summary",
      columns: Object.keys(rows[0] || {}),
      rows,
    });
  };

  const visibleItems = (run?.items || []).filter((it) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      it.employeeName.toLowerCase().includes(q) ||
      it.employeeCode.toLowerCase().includes(q) ||
      (it.designation || "").toLowerCase().includes(q) ||
      (it.notes || "").toLowerCase().includes(q)
    );
  });

  const displayGross = visibleItems.reduce((s, it) => s + it.grossSalary, 0);
  const displayEarnedTillDate = visibleItems.reduce(
    (s, it) => s + (typeof it.earnedTillDate === "number" ? it.earnedTillDate : it.grossSalary),
    0
  );
  const displayEarnedNetToday = visibleItems.reduce((s, it) => {
    const grossToday = typeof it.earnedTillDate === "number" ? it.earnedTillDate : it.grossSalary;
    const adj =
      it.otAndIncentive +
      (it.performanceIncentive || 0) +
      it.nightDutyAmount +
      (it.vehicleAllowance || 0) -
      (it.advanceDeduction + it.expenseBalanceDeduction);
    return s + Math.round(grossToday + adj);
  }, 0);
  const activeModeGross = registerMode === "accrued" && cycleType === "MONTHLY_OFFICE" ? displayEarnedTillDate : displayGross;
  const activeModeNet = registerMode === "accrued" && cycleType === "MONTHLY_OFFICE" ? displayEarnedNetToday : displayNetForCalc(visibleItems);
  function displayNetForCalc(items: PayrollItem[]) {
    return items.reduce((s, it) => s + it.netSalary, 0);
  }
  const displayDeductions = visibleItems.reduce((s, it) => s + it.advanceDeduction + it.expenseBalanceDeduction, 0);
  const displayNet = visibleItems.reduce((s, it) => s + it.netSalary, 0);
  const displayCash = visibleItems.reduce((s, it) => s + (it.paidCash || 0), 0);
  const displayBank = visibleItems.reduce((s, it) => s + (it.paidBankOrGpay || 0) + (it.paidGpay || 0), 0);
  const displayCarryForward = visibleItems.reduce((s, it) => s + (it.carryForwardBalance || 0), 0);

  const allSelected = visibleItems.length > 0 && visibleItems.every((it) => selectedIds.includes(it.id));

  return (
    <div className="max-w-[1600px] mx-auto px-2 sm:px-4 lg:px-6 py-2 space-y-5 font-sans pb-16 text-slate-900">
      <input ref={fileInputRef} type="file" accept=".xlsx,.xls" onChange={handleImportExcel} className="hidden" />

      {/* 1. EXECUTIVE HERO COMMAND BANNER */}
      <ModuleHeroBanner
        icon={<Coins size={22} />}
        title="Standard Payroll & Official Payslips"
        subtitle="Past, Current & Future Payroll Cycles • Live Attendance Sync • Cash Book Advance Pull • Batch Branded Payslips"
        statusBadge={
          run
            ? {
                label: run.status,
                tone: run.status === "PAID" ? "emerald" : "amber",
              }
            : { label: "READY", tone: "indigo" }
        }
        primaryActions={
          <>
            <button
              type="button"
              onClick={() => setShowNewCycleModal(true)}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white border border-white/15 text-xs font-semibold transition cursor-pointer"
            >
              <CalendarPlus size={14} className="text-indigo-200" />
              <span>+ New Cycle</span>
            </button>

            <button
              type="button"
              onClick={() => handleSyncFromAttendance()}
              disabled={syncing}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white border border-white/15 text-xs font-semibold transition cursor-pointer disabled:opacity-50"
            >
              <RefreshCw size={14} className={syncing ? "animate-spin text-indigo-200" : "text-indigo-200"} />
              <span>{syncing ? "Syncing..." : month === "2026-11" ? "Sync Nov Attendance Now" : "Sync Attendance Now"}</span>
            </button>

            {run?.status === "PAID" ? (
              <button
                type="button"
                onClick={handleReopenCycle}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-semibold shadow-lg transition cursor-pointer"
              >
                <Unlock size={14} />
                <span>Unlock &amp; Edit</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleApproveRun}
                disabled={!run || approving}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#4F46E5] hover:bg-[#4338CA] text-white text-xs font-semibold shadow-lg shadow-indigo-950/50 transition cursor-pointer disabled:opacity-50"
              >
                <CheckCircle2 size={14} />
                <span>{approving ? "Posting..." : "Approve & Post"}</span>
              </button>
            )}
          </>
        }
        moreActions={[
          {
            label: "+ Add Worker",
            icon: <Plus size={14} className="text-[#4F46E5]" />,
            onClick: () => setShowAddModal(true),
          },
          {
            label: pullingAdv ? "Pulling Advances..." : "Pull Advances",
            icon: <Wallet size={14} className="text-amber-600" />,
            onClick: handlePullAdvances,
            disabled: !run || pullingAdv,
          },
          ...(run
            ? [
                ...((run.status === "APPROVED" || run.status === "PAID") && !(run as any).journalEntryId
                  ? [
                      {
                        label: "Sync to Accounts Journal",
                        icon: <CheckCircle2 size={14} className="text-emerald-600" />,
                        onClick: async () => {
                          const res = await fetch("/api/payroll/post-journal", {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ payrollRunId: run.id }),
                          });
                          const j = await res.json();
                          if (j.success) {
                            alert(`Synced to Accounts Journal (${j.journalEntry?.entryNumber})`);
                            loadPayroll();
                          } else {
                            alert(j.error || "Journal sync failed");
                          }
                        },
                      },
                    ]
                  : []),
                {
                  label: "All Payslips (Batch)",
                  icon: <Printer size={14} className="text-[#4F46E5]" />,
                  href: `/payroll/payslips?runId=${run.id}&cycleType=${run.cycleType}&month=${run.month}&halfPeriod=${run.halfPeriod}`,
                },
              ]
            : []),
          {
            label: "Appraisal & History Archive",
            icon: <History size={14} className="text-indigo-600" />,
            onClick: () => setShowAppraisalArchiveModal(true),
          },
          {
            label: "Site Spend Report",
            icon: <Building2 size={14} className="text-blue-600" />,
            onClick: () => setShowSiteSpendModal(true),
          },
          {
            label: "Import Historical Excel",
            icon: <FileSpreadsheet size={14} className="text-emerald-600" />,
            onClick: () => setShowHistoricalImportModal(true),
          },
          {
            label: importing ? "Importing..." : "Import Excel",
            icon: <Upload size={14} className="text-slate-600" />,
            onClick: () => fileInputRef.current?.click(),
            disabled: importing,
          },
          {
            label: "Export Excel (.xlsx)",
            icon: <FileSpreadsheet size={14} className="text-emerald-600" />,
            onClick: handleExportExcel,
            disabled: !run || visibleItems.length === 0,
          },
          ...(run && run.status !== "PAID"
            ? [
                {
                  label: "Delete Draft Cycle",
                  icon: <Trash2 size={14} className="text-rose-600" />,
                  onClick: handleDeleteDraftCycle,
                },
              ]
            : []),
        ]}
      />

      {/* SUBTLE POSTED-TO-ACCOUNTS BANNER WHEN PAID */}
      {run?.status === "PAID" && (
        <div className="bg-emerald-50/80 border border-emerald-200 rounded-xl px-4 py-2.5 flex items-center justify-between gap-2 text-xs text-emerald-900">
          <div className="flex items-center gap-2 font-medium">
            <CheckCircle2 size={15} className="text-[#059669] shrink-0" />
            <span>
              <strong>Cycle posted to accounts</strong> — any edits will automatically update the linked Cash Book entry.
            </span>
          </div>
          <span className="text-[11px] font-semibold text-[#059669]">All fields editable</span>
        </div>
      )}

      {/* 1.5 MD & HR COMBINED CASH-PREPARATION BANNER (OFFICE TEAM + LABOURS SO FAR TILL TODAY) */}
      {combinedSummary && (
        <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white rounded-2xl p-4 shadow-md border border-indigo-800/60">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
              <h2 className="text-xs sm:text-sm font-extrabold tracking-wide uppercase text-indigo-100">
                MD &amp; HR Payroll Cash Readiness (So Far Till Today) — {formatMonthLabel(month)}
              </h2>
            </div>
            <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-white/10 text-indigo-100 border border-white/15">
              {activeCompany?.name || "Standard Roofs"} • Live Attendance Accrual
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="p-3 rounded-xl bg-white/10 border border-white/10">
              <div className="text-[11px] font-bold text-indigo-200 uppercase">Office Team So-Far Salary</div>
              <div className="text-xl font-black mt-0.5 tabular-nums text-white">
                {maskMoney(combinedSummary.officeSoFar)}
              </div>
              <div className="text-[11px] text-indigo-200/90 mt-0.5 tabular-nums">
                Full Month Projected: <strong className="text-white">{maskMoney(combinedSummary.officeProjected)}</strong>
                {" • "}Paid: {maskMoney(combinedSummary.officePaid)}
              </div>
            </div>

            <div className="p-3 rounded-xl bg-white/10 border border-white/10">
              <div className="text-[11px] font-bold text-amber-200 uppercase">Labours &amp; Crew So-Far Wages</div>
              <div className="text-xl font-black mt-0.5 tabular-nums text-white">
                {maskMoney(combinedSummary.labourSoFar)}
              </div>
              <div className="text-[11px] text-amber-100/90 mt-0.5 tabular-nums">
                Full Month Projected: <strong className="text-white">{maskMoney(combinedSummary.labourProjected)}</strong>
                {" • "}Paid: {maskMoney(combinedSummary.labourPaid)}
              </div>
            </div>

            <div className="p-3 rounded-xl bg-emerald-500/20 border border-emerald-400/40">
              <div className="text-[11px] font-bold text-emerald-200 uppercase">
                Total Money to Prepare (Office + Labours)
              </div>
              <div className="text-xl font-black mt-0.5 tabular-nums text-emerald-300">
                {maskMoney(combinedSummary.totalSoFar)}
              </div>
              <div className="text-[11px] text-emerald-100 mt-0.5 tabular-nums">
                Projected Month: <strong>{maskMoney(combinedSummary.totalProjected)}</strong>
                {" • "}Remaining to Arrange: <strong className="text-amber-300">{maskMoney(combinedSummary.remainingToArrange)}</strong>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 2. 3 ELEVATED SEGMENTED TABS + PERIOD & COMPANY CONTROLS */}
      <div className="bg-white border border-slate-200/90 rounded-2xl shadow-[0_2px_10px_rgba(15,23,42,0.04)] p-3.5 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 p-1.5 bg-slate-200/75 rounded-xl border border-slate-200">
          <button
            type="button"
            onClick={() => handleTabChange("MONTHLY_OFFICE")}
            className={`px-3.5 py-1.5 rounded-lg text-xs transition cursor-pointer ${
              cycleType === "MONTHLY_OFFICE"
                ? "bg-white text-indigo-700 font-semibold shadow-sm"
                : "text-slate-600 hover:text-slate-900 font-medium"
            }`}
          >
            Office Staff (Monthly · Paid 1st–2nd)
          </button>
          {activeCompany?.id !== "invi-creation" && (
          <>
          <button
            type="button"
            onClick={() => handleTabChange("BI_MONTHLY_TAMIL")}
            className={`px-3.5 py-1.5 rounded-lg text-xs transition cursor-pointer ${
              cycleType === "BI_MONTHLY_TAMIL"
                ? "bg-white text-indigo-700 font-semibold shadow-sm"
                : "text-slate-600 hover:text-slate-900 font-medium"
            }`}
          >
            Tamil Labours (15-Day Cycle: 1–15 &amp; 16–30)
          </button>
          <button
            type="button"
            onClick={() => handleTabChange("BI_MONTHLY_HINDI")}
            className={`px-3.5 py-1.5 rounded-lg text-xs transition cursor-pointer ${
              cycleType === "BI_MONTHLY_HINDI"
                ? "bg-white text-indigo-700 font-semibold shadow-sm"
                : "text-slate-600 hover:text-slate-900 font-medium"
            }`}
          >
            Hindi Crew (15-Day Cycle: 1–15 &amp; 16–30)
          </button>
          <Link
            href="/contractors"
            className="px-3 py-1.5 rounded-lg text-xs font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 transition flex items-center gap-1"
            title="Sub-contractors are billed per finished site or milestone"
          >
            <span>Sub-Contractors (Site-by-Site Milestone Billing) &rarr;</span>
          </Link>
          </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs">
            <Calendar size={13} className="text-indigo-600" />
            <select
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className="bg-transparent font-semibold text-slate-800 focus:outline-none cursor-pointer"
            >
              {Object.keys(MONTHS_BY_YEAR)
                .sort((a, b) => Number(b) - Number(a))
                .map((yr) => (
                  <optgroup key={yr} label={`Year ${yr}`}>
                    {MONTHS_BY_YEAR[yr].map((m) => (
                      <option key={m} value={m}>
                        {formatMonthLabel(m)}
                      </option>
                    ))}
                  </optgroup>
                ))}
            </select>
          </div>

          {cycleType !== "MONTHLY_OFFICE" && (
            <div className="flex items-center p-0.5 rounded-lg bg-slate-100 border border-slate-200 text-xs">
              <button
                type="button"
                onClick={() => setHalfPeriod("FIRST_HALF")}
                className={`px-2.5 py-1 rounded-md font-semibold transition cursor-pointer ${
                  halfPeriod === "FIRST_HALF" ? "bg-white text-indigo-700 shadow-2xs" : "text-slate-600 hover:text-slate-900"
                }`}
              >
                1st – 15th
              </button>
              <button
                type="button"
                onClick={() => setHalfPeriod("SECOND_HALF")}
                className={`px-2.5 py-1 rounded-md font-semibold transition cursor-pointer ${
                  halfPeriod === "SECOND_HALF" ? "bg-white text-indigo-700 shadow-2xs" : "text-slate-600 hover:text-slate-900"
                }`}
              >
                16th – 30th
              </button>
            </div>
          )}

          <div
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold ${
              activeCompany?.id === "invi-creation"
                ? "bg-purple-50 border-purple-200 text-purple-800"
                : "bg-slate-50 border-slate-200 text-slate-800"
            }`}
            title="Switch organization from the top header switcher"
          >
            <Building2 size={13} className={activeCompany?.id === "invi-creation" ? "text-purple-600" : "text-indigo-600"} />
            <span>{activeCompany?.name || "Standard Roofs"}</span>
          </div>

          <div className="relative">
            <Search size={14} className="absolute left-2.5 top-2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search name, role, notes..."
              className="pl-8 pr-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs w-44 focus:outline-none focus:ring-1 focus:ring-indigo-600"
            />
          </div>
        </div>
      </div>

      {/* 3. 4 TACTILE EXECUTIVE KPI CARDS */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <TactileKpiCard
          label={registerMode === "accrued" && cycleType === "MONTHLY_OFFICE" ? "So Far Gross (Live)" : "Total Gross Payroll"}
          value={maskMoney(activeModeGross)}
          subtext={
            isSalaryVisible
              ? `So Far: ${formatINR(displayEarnedTillDate)} • Full Month: ${formatINR(displayGross)}`
              : "Earned base wages before deductions"
          }
          accent="indigo"
          icon={<Users size={16} />}
          badge={
            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200/80">
              {visibleItems.length} Staff
            </span>
          }
          progressPercent={visibleItems.length > 0 ? 100 : 10}
        />

        <TactileKpiCard
          label="Total Deductions"
          value={maskMoney(displayDeductions)}
          subtext="Mid-cycle cash advances & expense balances"
          accent="rose"
          icon={<Wallet size={16} />}
          progressPercent={displayGross > 0 ? Math.min(100, (displayDeductions / displayGross) * 100) : 8}
        />

        <TactileKpiCard
          label={registerMode === "accrued" && cycleType === "MONTHLY_OFFICE" ? "So Far Net Pay (Live)" : "Net Payable (Projected)"}
          value={maskMoney(activeModeNet)}
          subtext={
            isSalaryVisible
              ? `So Far Pay: ${formatINR(displayEarnedNetToday)} • Projected: ${formatINR(displayNet)}`
              : `${formatMonthLabel(month)} • Includes OT, Vehicle & Prev Bal`
          }
          accent="emerald"
          icon={<Coins size={16} />}
          progressPercent={displayNet > 0 ? Math.min(100, ((displayCash + displayBank) / displayNet) * 100) : 0}
        />

        <TactileKpiCard
          label="Disbursed (Cash + Bank)"
          value={maskMoney(displayCash + displayBank)}
          subtext={
            isSalaryVisible
              ? `Cash ${formatINR(displayCash)} • Bank ${formatINR(displayBank)} • Bal ${formatINR(displayCarryForward)}`
              : "Cash ₹•••••• • Bank ₹•••••• • Bal ₹••••••"
          }
          accent="amber"
          icon={<CheckCircle2 size={16} />}
          progressPercent={displayNet > 0 ? Math.min(100, ((displayCash + displayBank) / displayNet) * 100) : 0}
        />
      </div>

      {/* BULK ACTION BAR */}
      {selectedIds.length > 0 && (
        <div className="bg-indigo-50 border border-indigo-200 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-bold text-indigo-900">{selectedIds.length} row(s) selected</span>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => handleBulkAction("MARK_CLEARED")} className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer">
              Mark Cleared
            </button>
            <button type="button" onClick={() => handleBulkAction("SET_CHANNEL", "CASH")} className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 font-semibold cursor-pointer">
              Set Cash
            </button>
            <button type="button" onClick={() => handleBulkAction("SET_CHANNEL", "ICICI")} className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 font-semibold cursor-pointer">
              Set ICICI
            </button>
            <button type="button" onClick={() => handleBulkAction("SET_CHANNEL", "OFFICE_GPAY")} className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 font-semibold cursor-pointer">
              Set Office GPay
            </button>
            <button type="button" onClick={() => handleBulkAction("DELETE_SELECTED")} className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold cursor-pointer">
              Delete Selected
            </button>
          </div>
        </div>
      )}

      {/* 4. INLINE-EDITABLE PAYROLL LEDGER TABLE */}
      <div className="bg-white border border-slate-200/90 rounded-xl shadow-[0_1px_2px_rgba(16,24,40,0.04),0_4px_12px_-2px_rgba(16,24,40,0.04)] overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-2 bg-slate-50/60">
          <div className="flex items-center gap-2">
            <Users size={16} className="text-indigo-600" />
            <h2 className="text-sm font-bold text-slate-900">
              Payroll Register — {formatMonthLabel(month)} (
              {cycleType === "MONTHLY_OFFICE"
                ? "Full Month"
                : halfPeriod === "FIRST_HALF"
                ? "1st to 15th"
                : "16th to End"}
              )
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {viewTab === "register" && cycleType === "MONTHLY_OFFICE" && (
              <div className="flex items-center p-0.5 rounded-lg bg-indigo-50/90 border border-indigo-200/80 text-xs">
                <button
                  type="button"
                  onClick={() => setRegisterMode("projected")}
                  className={`px-2.5 py-1 rounded-md font-semibold transition cursor-pointer ${
                    registerMode === "projected"
                      ? "bg-white text-indigo-700 shadow-2xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Payday Projected (Full Month)
                </button>
                <button
                  type="button"
                  onClick={() => setRegisterMode("accrued")}
                  className={`px-2.5 py-1 rounded-md font-semibold transition cursor-pointer ${
                    registerMode === "accrued"
                      ? "bg-white text-indigo-700 shadow-2xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Earned Till Today (Live Accrual)
                </button>
              </div>
            )}
            <div className="flex items-center p-0.5 rounded-lg bg-slate-200/75 border border-slate-200 text-xs">
              <button
                type="button"
                onClick={() => setViewTab("register")}
                className={`px-2.5 py-1 rounded-md font-semibold transition cursor-pointer ${
                  viewTab === "register" ? "bg-white text-indigo-700 shadow-2xs" : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Payroll Register
              </button>
              <button
                type="button"
                onClick={() => setViewTab("summary")}
                className={`px-2.5 py-1 rounded-md font-semibold transition cursor-pointer ${
                  viewTab === "summary" ? "bg-white text-indigo-700 shadow-2xs" : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Monthly Summary Sheet
              </button>
            </div>
            {canRevealSalaries && (
              <button
                type="button"
                onClick={() => setShowSalaries((prev) => !prev)}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs font-semibold cursor-pointer transition ${
                  showSalaries
                    ? "bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100"
                    : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                }`}
                title="Only Super Admin & MD can reveal salaries"
              >
                {showSalaries ? <EyeOff size={13} /> : <Eye size={13} />}
                <span>{showSalaries ? "Hide Salaries" : "Show Salaries"}</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleExportExcel}
              disabled={!run || visibleItems.length === 0}
              className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              <FileSpreadsheet size={13} />
              <span>Export Excel (.xlsx)</span>
            </button>
          </div>
        </div>

        {loading ? (
          <div className="p-12 text-center text-sm text-slate-500">Loading payroll register...</div>
        ) : visibleItems.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <AlertCircle size={32} className="mx-auto text-slate-400" />
            <div className="text-sm font-bold text-slate-700">
              No payroll run recorded for {formatMonthLabel(month)} ({halfPeriod})
            </div>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Click <strong>+ New Cycle</strong> or <strong>Sync Attendance</strong> to auto-generate this cycle with all active workers and prior carry-forward balances.
            </p>
            {availableRuns.length > 0 && (
              <div className="flex flex-wrap justify-center gap-1.5 pt-2">
                {availableRuns.slice(0, 8).map((ar) => (
                  <button
                    key={ar.id}
                    type="button"
                    onClick={() => {
                      setMonth(ar.month);
                      setHalfPeriod(ar.halfPeriod as any);
                    }}
                    className="px-2.5 py-1 rounded-md bg-slate-100 hover:bg-indigo-50 text-slate-700 hover:text-indigo-700 border border-slate-200 text-xs font-semibold transition cursor-pointer"
                  >
                    {formatMonthLabel(ar.month)} {ar.halfPeriod !== "FULL" ? `(${ar.halfPeriod === "FIRST_HALF" ? "1-15" : "16-30"})` : ""}
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : viewTab === "summary" ? (
          <div className="space-y-6 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 border border-slate-200 rounded-xl p-3">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  Per-Month Separate Salary Report — {formatMonthLabel(month)}
                </h3>
                <p className="text-[11px] text-slate-500">
                  Separate Office Team &amp; Labours/Crew monthly sheets with category subtotals and combined grand total
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center p-0.5 rounded-lg bg-slate-200/80 border border-slate-200 text-xs">
                  {(
                    [
                      { key: "BOTH", label: "Both Reports" },
                      { key: "OFFICE", label: "Office Team" },
                      { key: "LABOUR", label: "Labours & Crew" },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.key}
                      type="button"
                      onClick={() => setSummaryReportTab(t.key)}
                      className={`px-2.5 py-1 rounded-md font-semibold transition cursor-pointer ${
                        summaryReportTab === t.key ? "bg-white text-indigo-700 shadow-2xs" : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-xs font-semibold cursor-pointer"
                >
                  <Printer size={13} />
                  <span>Print / PDF</span>
                </button>
              </div>
            </div>

            {/* 1. OFFICE TEAM MONTHLY SALARY REPORT */}
            {(summaryReportTab === "BOTH" || summaryReportTab === "OFFICE") && (
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-4 py-2.5 bg-indigo-950 text-white text-xs font-extrabold tracking-wide uppercase flex items-center justify-between">
                  <span>1. Office Team Monthly Salary Report ({month})</span>
                  <span>{officeReportItems.length} Staff</span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead className="bg-slate-100 border-b border-slate-200 text-[10.5px] uppercase tracking-wider text-slate-700 font-extrabold">
                      <tr>
                        <th className="py-2.5 px-3">Code</th>
                        <th className="py-2.5 px-3">Name</th>
                        <th className="py-2.5 px-3">Designation</th>
                        <th className="py-2.5 px-2 text-right">Work Days</th>
                        <th className="py-2.5 px-2 text-right">Present/Paid</th>
                        <th className="py-2.5 px-2 text-right">OT Hrs</th>
                        <th className="py-2.5 px-2 text-right">Base Salary</th>
                        <th className="py-2.5 px-2 text-right">Earned Gross</th>
                        <th className="py-2.5 px-2 text-right">Adv Ded</th>
                        <th className="py-2.5 px-2 text-right text-indigo-700">Net Payable</th>
                        <th className="py-2.5 px-2 text-right">Paid</th>
                        <th className="py-2.5 px-2 text-right">Balance Due</th>
                        <th className="py-2.5 px-3">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {officeReportItems.map((it) => (
                        <tr key={it.id} className="hover:bg-slate-50/80">
                          <td className="py-2 px-3 font-mono text-slate-600">{it.employeeCode}</td>
                          <td className="py-2 px-3 font-bold text-slate-900">{it.employeeName}</td>
                          <td className="py-2 px-3 text-slate-600">{it.designation}</td>
                          <td className="py-2 px-2 text-right tabular-nums">{it.totalWorkingDays}</td>
                          <td className="py-2 px-2 text-right tabular-nums font-semibold">{it.daysPresent}</td>
                          <td className="py-2 px-2 text-right tabular-nums">{it.otHours}h</td>
                          <td className="py-2 px-2 text-right tabular-nums">{maskMoney(it.baseRate)}</td>
                          <td className="py-2 px-2 text-right tabular-nums font-semibold">{maskMoney(it.earnedGross)}</td>
                          <td className="py-2 px-2 text-right tabular-nums text-rose-700">{maskMoney(it.advanceDeducted)}</td>
                          <td className="py-2 px-2 text-right tabular-nums font-extrabold text-indigo-700">{maskMoney(it.netSalary)}</td>
                          <td className="py-2 px-2 text-right tabular-nums text-emerald-700">{maskMoney(it.paidAmount)}</td>
                          <td className="py-2 px-2 text-right tabular-nums font-bold">{maskMoney(it.balanceDue)}</td>
                          <td className="py-2 px-3">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${it.paymentStatus === "PAID" ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}>
                              {it.paymentStatus}
                            </span>
                          </td>
                        </tr>
                      ))}
                      <tr className="bg-indigo-50/80 border-t-2 border-indigo-200 font-extrabold text-slate-900">
                        <td colSpan={6} className="py-2.5 px-3">Office Team Subtotal</td>
                        <td className="py-2.5 px-2 text-right tabular-nums">{maskMoney(officeReportItems.reduce((s, i) => s + Number(i.baseRate || 0), 0))}</td>
                        <td className="py-2.5 px-2 text-right tabular-nums">{maskMoney(officeReportItems.reduce((s, i) => s + Number(i.earnedGross || 0), 0))}</td>
                        <td className="py-2.5 px-2 text-right tabular-nums text-rose-700">{maskMoney(officeReportItems.reduce((s, i) => s + Number(i.advanceDeducted || 0), 0))}</td>
                        <td className="py-2.5 px-2 text-right tabular-nums text-indigo-700">{maskMoney(officeReportItems.reduce((s, i) => s + Number(i.netSalary || 0), 0))}</td>
                        <td className="py-2.5 px-2 text-right tabular-nums text-emerald-700">{maskMoney(officeReportItems.reduce((s, i) => s + Number(i.paidAmount || 0), 0))}</td>
                        <td className="py-2.5 px-2 text-right tabular-nums">{maskMoney(officeReportItems.reduce((s, i) => s + Number(i.balanceDue || 0), 0))}</td>
                        <td />
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* 2. LABOURS & CREW MONTHLY SALARY REPORT */}
            {(summaryReportTab === "BOTH" || summaryReportTab === "LABOUR") && (() => {
              const tamilRows = labourReportItems.filter((i) => i.category === "TAMIL_LABOUR");
              const hindiRows = labourReportItems.filter((i) => i.category !== "TAMIL_LABOUR");
              const tamilNet = tamilRows.reduce((s, i) => s + Number(i.netSalary || 0), 0);
              const hindiNet = hindiRows.reduce((s, i) => s + Number(i.netSalary || 0), 0);
              const officeNet = officeReportItems.reduce((s, i) => s + Number(i.netSalary || 0), 0);
              return (
                <div className="border border-slate-200 rounded-xl overflow-hidden">
                  <div className="px-4 py-2.5 bg-amber-900 text-white text-xs font-extrabold tracking-wide uppercase flex items-center justify-between">
                    <span>2. Labours &amp; Crew Monthly Salary Report ({month} — Tamil Labours &amp; Hindi Crew)</span>
                    <span>{labourReportItems.length} Workers</span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left border-collapse">
                      <thead className="bg-slate-100 border-b border-slate-200 text-[10.5px] uppercase tracking-wider text-slate-700 font-extrabold">
                        <tr>
                          <th className="py-2.5 px-3">Code</th>
                          <th className="py-2.5 px-3">Name</th>
                          <th className="py-2.5 px-3">Category / Trade</th>
                          <th className="py-2.5 px-3">Site</th>
                          <th className="py-2.5 px-2 text-right">Days Worked</th>
                          <th className="py-2.5 px-2 text-right">OT Hrs</th>
                          <th className="py-2.5 px-2 text-right">Daily Rate</th>
                          <th className="py-2.5 px-2 text-right">Earned Wages</th>
                          <th className="py-2.5 px-2 text-right">Adv Ded</th>
                          <th className="py-2.5 px-2 text-right text-amber-800">Net Payable</th>
                          <th className="py-2.5 px-2 text-right">Paid</th>
                          <th className="py-2.5 px-2 text-right">Balance Due</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {labourReportItems.map((it) => (
                          <tr key={it.id} className="hover:bg-slate-50/80">
                            <td className="py-2 px-3 font-mono text-slate-600">{it.employeeCode}</td>
                            <td className="py-2 px-3 font-bold text-slate-900">{it.employeeName}</td>
                            <td className="py-2 px-3 text-slate-600">
                              {it.category === "TAMIL_LABOUR" ? "Tamil Labour" : "Hindi Crew"} • {it.designation}
                            </td>
                            <td className="py-2 px-3 text-slate-600">{it.site}</td>
                            <td className="py-2 px-2 text-right tabular-nums font-semibold">{it.daysPresent}</td>
                            <td className="py-2 px-2 text-right tabular-nums">{it.otHours}h</td>
                            <td className="py-2 px-2 text-right tabular-nums">{maskMoney(it.baseRate)}</td>
                            <td className="py-2 px-2 text-right tabular-nums font-semibold">{maskMoney(it.grossSalary)}</td>
                            <td className="py-2 px-2 text-right tabular-nums text-rose-700">{maskMoney(it.advanceDeducted)}</td>
                            <td className="py-2 px-2 text-right tabular-nums font-extrabold text-amber-800">{maskMoney(it.netSalary)}</td>
                            <td className="py-2 px-2 text-right tabular-nums text-emerald-700">{maskMoney(it.paidAmount)}</td>
                            <td className="py-2 px-2 text-right tabular-nums font-bold">{maskMoney(it.balanceDue)}</td>
                          </tr>
                        ))}
                        <tr className="bg-amber-50/70 border-t border-amber-200 font-bold text-slate-800">
                          <td colSpan={7} className="py-2 px-3">Tamil Labours Subtotal ({tamilRows.length})</td>
                          <td className="py-2 px-2 text-right tabular-nums">{maskMoney(tamilRows.reduce((s, i) => s + Number(i.grossSalary || 0), 0))}</td>
                          <td className="py-2 px-2 text-right tabular-nums text-rose-700">{maskMoney(tamilRows.reduce((s, i) => s + Number(i.advanceDeducted || 0), 0))}</td>
                          <td className="py-2 px-2 text-right tabular-nums text-amber-800">{maskMoney(tamilNet)}</td>
                          <td className="py-2 px-2 text-right tabular-nums text-emerald-700">{maskMoney(tamilRows.reduce((s, i) => s + Number(i.paidAmount || 0), 0))}</td>
                          <td className="py-2 px-2 text-right tabular-nums">{maskMoney(tamilRows.reduce((s, i) => s + Number(i.balanceDue || 0), 0))}</td>
                        </tr>
                        <tr className="bg-amber-50/70 border-t border-amber-200 font-bold text-slate-800">
                          <td colSpan={7} className="py-2 px-3">Hindi Crew Subtotal ({hindiRows.length})</td>
                          <td className="py-2 px-2 text-right tabular-nums">{maskMoney(hindiRows.reduce((s, i) => s + Number(i.grossSalary || 0), 0))}</td>
                          <td className="py-2 px-2 text-right tabular-nums text-rose-700">{maskMoney(hindiRows.reduce((s, i) => s + Number(i.advanceDeducted || 0), 0))}</td>
                          <td className="py-2 px-2 text-right tabular-nums text-amber-800">{maskMoney(hindiNet)}</td>
                          <td className="py-2 px-2 text-right tabular-nums text-emerald-700">{maskMoney(hindiRows.reduce((s, i) => s + Number(i.paidAmount || 0), 0))}</td>
                          <td className="py-2 px-2 text-right tabular-nums">{maskMoney(hindiRows.reduce((s, i) => s + Number(i.balanceDue || 0), 0))}</td>
                        </tr>
                        <tr className="bg-slate-900 text-white font-extrabold">
                          <td colSpan={9} className="py-2.5 px-3">Combined Grand Total (Office Team + Labours &amp; Crew)</td>
                          <td className="py-2.5 px-2 text-right tabular-nums text-emerald-300">{maskMoney(officeNet + tamilNet + hindiNet)}</td>
                          <td className="py-2.5 px-2 text-right tabular-nums">{maskMoney(officeReportItems.reduce((s, i) => s + Number(i.paidAmount || 0), 0) + labourReportItems.reduce((s, i) => s + Number(i.paidAmount || 0), 0))}</td>
                          <td className="py-2.5 px-2 text-right tabular-nums text-amber-300">{maskMoney(officeReportItems.reduce((s, i) => s + Number(i.balanceDue || 0), 0) + labourReportItems.reduce((s, i) => s + Number(i.balanceDue || 0), 0))}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            })()}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="bg-slate-50/90 border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-600 font-bold">
                <tr>
                  <th className="py-3.5 px-4 w-8">
                    <input
                      type="checkbox"
                      checked={allSelected}
                      onChange={() => setSelectedIds(allSelected ? [] : visibleItems.map((it) => it.id))}
                      className="rounded border-slate-300 text-[#4F46E5] focus:ring-[#4F46E5] cursor-pointer"
                    />
                  </th>
                  <th className="py-4 px-5 min-w-[230px] whitespace-nowrap">Employee</th>
                  <th className="py-4 px-5 min-w-[145px] whitespace-nowrap">Salary &amp; Days</th>
                  <th className="py-4 px-5 min-w-[165px] whitespace-nowrap">
                    {registerMode === "accrued" && cycleType === "MONTHLY_OFFICE"
                      ? "Earned Till Today"
                      : "Earned Gross"}
                  </th>
                  <th className="py-4 px-5 min-w-[175px] whitespace-nowrap">Adjustments</th>
                  <th className="py-4 px-5 min-w-[330px] text-right text-[#4F46E5] bg-slate-50/75 whitespace-nowrap">
                    Net Payable &amp; Action
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleItems.map((item, idx) => (
                  <PayrollTableRow
                    key={item.id}
                    item={item}
                    rowIndex={idx}
                    registerMode={registerMode}
                    salaryVisible={isSalaryVisible}
                    selected={selectedIds.includes(item.id)}
                    onToggleSelect={() =>
                      setSelectedIds((prev) =>
                        prev.includes(item.id) ? prev.filter((x) => x !== item.id) : [...prev, item.id]
                      )
                    }
                    onOpenDrawer={() => setDrawerItem(item)}
                    onOpenAdvanceBreakdown={() => setAdvBreakdownItem(item)}
                    onOpenKpi={() => {
                      setKpiForm({
                        attendanceScore: item.performanceReview?.attendanceScore ?? 24,
                        siteExecutionScore: item.performanceReview?.siteExecutionScore ?? 24,
                        punctualityScore: item.performanceReview?.punctualityScore ?? 23,
                        safetyDisciplineScore: item.performanceReview?.safetyDisciplineScore ?? 24,
                        recommendedIncentive: item.performanceReview?.recommendedIncentive ?? 500,
                        reviewerNotes: item.performanceReview?.reviewerNotes ?? "",
                      });
                      setKpiItem(item);
                    }}
                    onPatch={handleInlinePatch}
                    onDelete={() => handleDeleteRow(item)}
                    onPrint={() => setPayslipItem(item)}
                    onSalaryHistory={() =>
                      setHistoryTarget({
                        employeeId: item.employeeId,
                        employeeCode: item.employeeCode,
                        employeeName: item.employeeName,
                      })
                    }
                    onMarkPaid={() => {
                      const alreadyPaid = (item.paidCash || 0) + (item.paidBankOrGpay || 0) + (item.paidGpay || 0);
                      const rawGpay = (item.gpayWallet || "").trim();
                      const normGpay =
                        rawGpay.toLowerCase() === "ravi gpay"
                          ? "Ravi Gpay"
                          : rawGpay.toLowerCase() === "prabha gpay"
                          ? "Prabha Gpay"
                          : rawGpay.toLowerCase() === "periyasamy gpay"
                          ? "Periyasamy Gpay"
                          : "Office Gpay";
                      const defaultSettle =
                        item.paymentChannel === "RBL"
                          ? "RBL"
                          : item.paymentChannel === "OFFICE_GPAY"
                          ? (normGpay === "Ravi Gpay" || normGpay === "Prabha Gpay" ? normGpay : "Office Gpay")
                          : item.paymentChannel === "CASH"
                          ? "Office Cash"
                          : "ICICI";
                      setSettleChannel(defaultSettle);
                      setMarkPaidForm({
                        paidCash: item.paidCash || 0,
                        paidBankOrGpay: alreadyPaid > 0 ? (item.paidBankOrGpay || 0) : item.netSalary,
                        paidGpay: item.paidGpay || 0,
                        bankWallet: item.paymentChannel === "RBL" ? "RBL" : "ICICI",
                        gpayWallet: normGpay,
                        paymentRef: item.paymentRef || "",
                        paidDate: item.paidDate ? String(item.paidDate).slice(0, 10) : new Date().toISOString().slice(0, 10),
                        paymentReason: item.paymentReason || "",
                        syncToCashBook: true,
                      });
                      setMarkPaidItem(item);
                    }}
                  />
                ))}
              </tbody>
              <tfoot className="sticky bottom-0 z-10 bg-slate-50/95 backdrop-blur border-t-2 border-slate-200 text-xs tabular-nums">
                <tr>
                  <td colSpan={3} className="py-3.5 px-4 font-bold text-slate-700">
                    Active Register Totals ({visibleItems.length}{" "}
                    {visibleItems.length === 1 ? "person" : "people"})
                  </td>
                  <td className="py-3.5 px-4 font-extrabold text-slate-900 whitespace-nowrap">
                    {maskMoney(
                      registerMode === "accrued" && cycleType === "MONTHLY_OFFICE"
                        ? displayEarnedTillDate
                        : displayGross
                    )}
                    <span className="block text-[10px] font-medium text-slate-500">
                      Total {registerMode === "accrued" && cycleType === "MONTHLY_OFFICE" ? "Accrued" : "Earned Gross"}
                    </span>
                  </td>
                  <td className="py-3.5 px-4 whitespace-nowrap">
                    <div className="flex flex-wrap items-center gap-1.5 font-bold">
                      <span className="text-emerald-700">
                        +
                        {maskMoney(
                          visibleItems.reduce(
                            (s, it) =>
                              s +
                              it.otAndIncentive +
                              (it.performanceIncentive || 0) +
                              it.nightDutyAmount +
                              (it.vehicleAllowance || 0) +
                              it.lastMonthBalance,
                            0
                          )
                        )}{" "}
                        Adj
                      </span>
                      <span className="text-slate-300">|</span>
                      <span className="text-rose-700">−{maskMoney(displayDeductions)} Adv</span>
                    </div>
                  </td>
                  <td className="py-3.5 px-5 text-right bg-slate-100/90 whitespace-nowrap">
                    <div className="flex items-center justify-end gap-4">
                      <span className="text-[11px] font-semibold text-slate-600">
                        Paid {maskMoney(displayCash + displayBank)} • Bal C/F{" "}
                        <strong className="text-amber-700">{maskMoney(displayCarryForward)}</strong>
                      </span>
                      <div>
                        <div className="text-[15px] font-extrabold text-slate-950">
                          {maskMoney(
                            registerMode === "accrued" && cycleType === "MONTHLY_OFFICE"
                              ? visibleItems.reduce((s, it) => {
                                  const marked = it.actualMarkedDays ?? it.attendanceSummary?.markedPayableSoFar ?? it.daysPresent;
                                  const earned =
                                    typeof it.earnedTillDate === "number"
                                      ? it.earnedTillDate
                                      : it.category === "OFFICE" && it.totalWorkingDays > 0 && marked < it.totalWorkingDays
                                      ? Math.round((it.baseRate / it.totalWorkingDays) * marked)
                                      : it.grossSalary;
                                  const ded = (it.advanceDeduction || 0) + (it.expenseBalanceDeduction || 0);
                                  return (
                                    s +
                                    Math.round(
                                      earned +
                                        it.otAndIncentive +
                                        (it.performanceIncentive || 0) +
                                        it.nightDutyAmount +
                                        (it.vehicleAllowance || 0) +
                                        it.lastMonthBalance -
                                        ded
                                    )
                                  );
                                }, 0)
                              : displayNet
                          )}
                        </div>
                        <div className="text-[10px] font-semibold text-indigo-700">Total Net Payable</div>
                      </div>
                    </div>
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>

      {/* CREATE / OPEN ANY MONTH CYCLE MODAL */}
      {showNewCycleModal && (
        <ViewportPortal onBackdropClick={() => setShowNewCycleModal(false)}>
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div className="font-bold text-sm text-slate-900">Create / Open Any Month Cycle</div>
              <button type="button" onClick={() => setShowNewCycleModal(false)} className="text-slate-500 cursor-pointer">
                <X size={16} />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Month (Past, Current or Future)</label>
                <input
                  type="month"
                  value={newCycleForm.month}
                  onChange={(e) => setNewCycleForm({ ...newCycleForm, month: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 font-semibold"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Payroll Cycle Type</label>
                <select
                  value={newCycleForm.cycleType}
                  onChange={(e) => {
                    const next = e.target.value as any;
                    setNewCycleForm({
                      ...newCycleForm,
                      cycleType: next,
                      halfPeriod: next === "MONTHLY_OFFICE" ? "FULL" : "FIRST_HALF",
                      workingDays: next === "MONTHLY_OFFICE" ? 26 : 15,
                    });
                  }}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white font-semibold"
                >
                  <option value="MONTHLY_OFFICE">Office Staff (Monthly Salary)</option>
                  <option value="BI_MONTHLY_TAMIL">Tamil Labours (1–15 & 16–30 Wages)</option>
                  <option value="BI_MONTHLY_HINDI">Hindi Crew (1–15 & 16–30 Wages)</option>
                </select>
              </div>
              {newCycleForm.cycleType !== "MONTHLY_OFFICE" && (
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Half Period</label>
                  <select
                    value={newCycleForm.halfPeriod}
                    onChange={(e) => setNewCycleForm({ ...newCycleForm, halfPeriod: e.target.value as any })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white font-semibold"
                  >
                    <option value="FIRST_HALF">1st – 15th</option>
                    <option value="SECOND_HALF">16th – End of Month</option>
                  </select>
                </div>
              )}
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Scheduled Working Days</label>
                <input
                  type="number"
                  value={newCycleForm.workingDays}
                  onChange={(e) => setNewCycleForm({ ...newCycleForm, workingDays: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 font-semibold"
                />
              </div>
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button type="button" onClick={() => setShowNewCycleModal(false)} className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold cursor-pointer">
                Cancel
              </button>
              <button
                type="button"
                disabled={syncing}
                onClick={() => handleSyncFromAttendance(newCycleForm)}
                className="px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {syncing ? "Generating..." : "Generate / Open Cycle"}
              </button>
            </div>
          </div>
        </ViewportPortal>
      )}

      {/* INTERACTIVE SLIDE-OVER PAYROLL & ATTENDANCE DRAWER */}
      {drawerItem && (
        <PayrollDetailDrawer
          item={drawerItem}
          onClose={() => setDrawerItem(null)}
          onSave={async (patch) => {
            await handleInlinePatch(drawerItem.id, patch);
          }}
          onViewPayslip={() => {
            setPayslipItem(drawerItem);
            setDrawerItem(null);
          }}
          onOpenKpi={() => {
            const target = drawerItem;
            setDrawerItem(null);
            setKpiForm({
              attendanceScore: target.performanceReview?.attendanceScore ?? 24,
              siteExecutionScore: target.performanceReview?.siteExecutionScore ?? 24,
              punctualityScore: target.performanceReview?.punctualityScore ?? 23,
              safetyDisciplineScore: target.performanceReview?.safetyDisciplineScore ?? 24,
              recommendedIncentive: target.performanceReview?.recommendedIncentive ?? 500,
              reviewerNotes: target.performanceReview?.reviewerNotes ?? "",
            });
            setKpiItem(target);
          }}
          onDelete={() => handleDeleteRow(drawerItem)}
        />
      )}

      {/* ADD EMPLOYEE / LABOUR MODAL */}
      {showAddModal && (
        <ViewportPortal onBackdropClick={() => setShowAddModal(false)}>
          <form onSubmit={handleAddRow} className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div className="font-bold text-sm text-slate-900">Add Employee / Ad-hoc Worker</div>
              <button type="button" onClick={() => setShowAddModal(false)} className="text-slate-500 cursor-pointer">
                <X size={16} />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Full Name *</label>
                <input
                  required
                  type="text"
                  value={addForm.employeeName}
                  onChange={(e) => setAddForm({ ...addForm, employeeName: e.target.value })}
                  placeholder="e.g. Suresh P / New Welder"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Code (optional)</label>
                  <input
                    type="text"
                    value={addForm.employeeCode}
                    onChange={(e) => setAddForm({ ...addForm, employeeCode: e.target.value })}
                    placeholder="e.g. SR025"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Company</label>
                  <select
                    value={addForm.company}
                    onChange={(e) => setAddForm({ ...addForm, company: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white"
                  >
                    <option value="STANDARD_ROOFS">Standard Roofs</option>
                    <option value="INVI_CREATION">Invi Creation</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Working Days</label>
                  <input type="number" value={addForm.totalWorkingDays} onChange={(e) => setAddForm({ ...addForm, totalWorkingDays: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-200" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Days Present</label>
                  <input type="number" step="0.5" value={addForm.daysPresent} onChange={(e) => setAddForm({ ...addForm, daysPresent: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-200" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Rate (₹)</label>
                  <input type="number" value={addForm.baseRate} onChange={(e) => setAddForm({ ...addForm, baseRate: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-200" />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">OT / Inc (₹)</label>
                  <input type="number" value={addForm.otAndIncentive} onChange={(e) => setAddForm({ ...addForm, otAndIncentive: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-200" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Advance (₹)</label>
                  <input type="number" value={addForm.advanceDeduction} onChange={(e) => setAddForm({ ...addForm, advanceDeduction: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-200" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Channel</label>
                  <select value={addForm.paymentChannel} onChange={(e) => setAddForm({ ...addForm, paymentChannel: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white">
                    <option value="CASH">Cash</option>
                    <option value="ICICI">ICICI</option>
                    <option value="OFFICE_GPAY">GPay</option>
                    <option value="AGENT_ACCOUNT">Agent</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Notes</label>
                <input type="text" value={addForm.notes} onChange={(e) => setAddForm({ ...addForm, notes: e.target.value })} placeholder="Optional remarks..." className="w-full px-3 py-2 rounded-lg border border-slate-200" />
              </div>
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button type="button" onClick={() => setShowAddModal(false)} className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold cursor-pointer">
                Cancel
              </button>
              <button type="submit" disabled={addingRow} className="px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50">
                {addingRow ? "Adding..." : "Add to Payroll"}
              </button>
            </div>
          </form>
        </ViewportPortal>
      )}

      {/* CONFIRMATION DIALOG */}
      {confirmAction && (
        <ViewportPortal onBackdropClick={() => setConfirmAction(null)}>
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-sm w-full p-5 space-y-3">
            <div className="text-sm font-extrabold text-slate-900">{confirmAction.title}</div>
            <p className="text-xs text-slate-600 leading-relaxed">{confirmAction.message}</p>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setConfirmAction(null)} className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold cursor-pointer">
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmAction.onConfirm}
                className={`px-3.5 py-1.5 rounded-lg text-white text-xs font-semibold cursor-pointer ${
                  confirmAction.danger ? "bg-rose-600 hover:bg-rose-700" : "bg-indigo-600 hover:bg-indigo-700"
                }`}
              >
                {confirmAction.confirmLabel}
              </button>
            </div>
          </div>
        </ViewportPortal>
      )}

      {/* OFFICIAL BRANDED PAYSLIP MODAL */}
      {payslipItem && run && (
        <ViewportPortal printScope onBackdropClick={() => setPayslipItem(null)}>
          <div
            className="w-full max-w-3xl max-h-[90vh] bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden print:max-h-none print:shadow-none print:border-0"
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="shrink-0 bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between print:hidden">
              <div>
                <div className="text-sm font-bold text-slate-900">
                  Official Payslip — {payslipItem.employeeName}
                </div>
                <div className="text-[11px] text-slate-500 font-mono">
                  {payslipItem.employeeCode} • {formatMonthLabel(run.month)}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    document.body.classList.add("sr-printing");
                    setTimeout(() => {
                      window.print();
                      setTimeout(() => document.body.classList.remove("sr-printing"), 300);
                    }, 50);
                  }}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#4F46E5] hover:bg-[#4338CA] text-white text-xs font-semibold cursor-pointer shadow-xs"
                >
                  <Printer size={14} />
                  <span>Print / Save PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPayslipItem(null)}
                  className="p-2 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
                  aria-label="Close Payslip"
                >
                  <X size={16} />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-6 print:overflow-visible print:p-0">
              <BrandedPayslip
                item={payslipItem}
                month={run.month}
                halfPeriod={run.halfPeriod}
                status={run.status}
                registerMode={registerMode}
              />
            </div>
          </div>
        </ViewportPortal>
      )}

      {/* PERFORMANCE KPI SCORING MODAL */}
      {kpiItem && run && (
        <ViewportPortal onBackdropClick={() => setKpiItem(null)}>
          <div
            className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div>
                <div className="text-sm font-bold text-slate-900">Performance KPI &amp; Incentive</div>
                <div className="text-[11px] text-slate-600 font-mono">
                  {kpiItem.employeeName} ({kpiItem.employeeCode}) • {formatMonthLabel(run.month)}
                </div>
              </div>
              <button type="button" onClick={() => setKpiItem(null)} className="text-slate-500 cursor-pointer">
                <X size={16} />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Attendance (0-25)</label>
                  <input type="number" min={0} max={25} value={kpiForm.attendanceScore} onChange={(e) => setKpiForm({ ...kpiForm, attendanceScore: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-200 font-bold" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Site Execution (0-25)</label>
                  <input type="number" min={0} max={25} value={kpiForm.siteExecutionScore} onChange={(e) => setKpiForm({ ...kpiForm, siteExecutionScore: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-200 font-bold" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Punctuality (0-25)</label>
                  <input type="number" min={0} max={25} value={kpiForm.punctualityScore} onChange={(e) => setKpiForm({ ...kpiForm, punctualityScore: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-200 font-bold" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Safety &amp; Discipline (0-25)</label>
                  <input type="number" min={0} max={25} value={kpiForm.safetyDisciplineScore} onChange={(e) => setKpiForm({ ...kpiForm, safetyDisciplineScore: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-200 font-bold" />
                </div>
              </div>
              <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-3 flex items-center justify-between">
                <span className="font-bold text-indigo-800">Overall KPI Rating</span>
                <span className="text-lg font-extrabold text-indigo-700 tabular-nums">
                  {kpiForm.attendanceScore + kpiForm.siteExecutionScore + kpiForm.punctualityScore + kpiForm.safetyDisciplineScore}/100
                </span>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Recommended Incentive (₹)</label>
                <input type="number" value={kpiForm.recommendedIncentive} onChange={(e) => setKpiForm({ ...kpiForm, recommendedIncentive: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-200 font-bold text-emerald-700" />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Reviewer Notes</label>
                <input type="text" value={kpiForm.reviewerNotes} onChange={(e) => setKpiForm({ ...kpiForm, reviewerNotes: e.target.value })} placeholder="Top site execution, zero late arrivals..." className="w-full px-3 py-2 rounded-lg border border-slate-200" />
              </div>
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button type="button" onClick={() => setKpiItem(null)} className="px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold cursor-pointer">
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const res = await fetch("/api/performance", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      employeeId: kpiItem.employeeId,
                      month: run.month,
                      ...kpiForm,
                      applyToPayroll: true,
                    }),
                  });
                  const data = await res.json();
                  if (data.success) {
                    setKpiItem(null);
                    showToast(data.message);
                    loadPayroll();
                  } else {
                    showToast(data.error || "Failed to save KPI", "error");
                  }
                }}
                className="px-4 py-2 rounded-lg bg-[#4F46E5] hover:bg-[#4338CA] text-white text-xs font-semibold cursor-pointer"
              >
                Apply Performance Incentive to Payroll
              </button>
            </div>
          </div>
        </ViewportPortal>
      )}

      {/* 1-CLICK RECORD SALARY PAYMENT & PROOF MODAL */}
      {markPaidItem && (() => {
        const currentPaid = (markPaidItem.paidCash || 0) + (markPaidItem.paidBankOrGpay || 0) + (markPaidItem.paidGpay || 0);
        const balanceDue = Math.max(0, Math.round(markPaidItem.netSalary - currentPaid));
        const isAlreadyPaid = currentPaid >= markPaidItem.netSalary && (markPaidItem.netSalary > 0 || currentPaid > 0);
        const settleTargetAmount = balanceDue > 0 ? balanceDue : Math.max(0, Math.round(markPaidItem.netSalary));

        const submitMarkPaid = async (payload: typeof markPaidForm) => {
          setMarkingPaid(true);
          try {
            const res = await fetch(`/api/payroll/items/${markPaidItem.id}/mark-paid`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(payload),
            });
            const data = await res.json();
            if (data.success && data.item) {
              applyUpdatedItemState(data.item, data.run);
              showToast(
                payload.syncToCashBook
                  ? `Payment & CashBook proof saved for ${markPaidItem.employeeName}`
                  : `Payment proof saved for ${markPaidItem.employeeName}`
              );
              setMarkPaidItem(null);
              await loadPayroll(true);
            } else {
              showToast(data.error || "Failed to record payment", "error");
            }
          } catch {
            showToast("Network error while saving payment proof", "error");
          } finally {
            setMarkingPaid(false);
          }
        };

        const handleOneClickSettle = async () => {
          const addAmt = balanceDue > 0 ? balanceDue : Math.max(0, Math.round(markPaidItem.netSalary));
          const baseCash = balanceDue > 0 ? (markPaidItem.paidCash || 0) : 0;
          const baseBank = balanceDue > 0 ? (markPaidItem.paidBankOrGpay || 0) : 0;
          const baseGpay = balanceDue > 0 ? (markPaidItem.paidGpay || 0) : 0;

          const isCash = settleChannel === "Office Cash";
          const isBank = settleChannel === "ICICI" || settleChannel === "RBL";
          const isGpay = !isCash && !isBank;

          const nextPayload = {
            ...markPaidForm,
            paidCash: isCash ? baseCash + addAmt : baseCash,
            paidBankOrGpay: isBank ? baseBank + addAmt : baseBank,
            paidGpay: isGpay ? baseGpay + addAmt : baseGpay,
            bankWallet: (settleChannel === "RBL" ? "RBL" : "ICICI") as "ICICI" | "RBL",
            gpayWallet: isGpay ? settleChannel : markPaidForm.gpayWallet,
          };
          setMarkPaidForm(nextPayload);
          await submitMarkPaid(nextPayload);
        };

        return (
        <ViewportPortal onBackdropClick={() => setMarkPaidItem(null)}>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await submitMarkPaid(markPaidForm);
            }}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div>
                <div className="text-sm font-extrabold text-slate-900">
                  {isAlreadyPaid ? "Paid · Payment Proof & Split" : "Record Salary Payment"}
                </div>
                <div className="text-[11px] text-slate-500">
                  {markPaidItem.employeeName} • Net Payable {formatINR(markPaidItem.netSalary)}
                  {balanceDue > 0 ? ` • Balance Due ${formatINR(balanceDue)}` : " • Paid in Full"}
                </div>
              </div>
              <button type="button" onClick={() => setMarkPaidItem(null)} className="text-slate-500 cursor-pointer">
                <X size={16} />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              {/* 1-CLICK FULL SETTLEMENT BAR */}
              <div className="rounded-xl bg-emerald-50/90 border border-emerald-200 p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-800">
                    1-Click Instant Settlement
                  </span>
                  <span className="text-[11px] font-bold text-emerald-700 tabular-nums">
                    {balanceDue > 0 ? `${formatINR(balanceDue)} Due` : "Settled"}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={settleChannel}
                    onChange={(e) => setSettleChannel(e.target.value as any)}
                    className="flex-1 px-2.5 py-2 rounded-lg border border-emerald-300 bg-white font-semibold text-slate-800 text-xs"
                  >
                    <option value="ICICI">ICICI Bank</option>
                    <option value="RBL">RBL Bank</option>
                    <option value="Office Gpay">Office GPay</option>
                    <option value="Ravi Gpay">Ravi GPay</option>
                    <option value="Prabha Gpay">Prabha GPay</option>
                    <option value="Office Cash">Office Cash</option>
                  </select>
                  <button
                    type="button"
                    disabled={markingPaid || settleTargetAmount <= 0}
                    onClick={handleOneClickSettle}
                    className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs shadow-xs cursor-pointer disabled:opacity-50 whitespace-nowrap"
                  >
                    {markingPaid ? "Posting..." : `Settle Full ${formatINR(settleTargetAmount)} Now`}
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mr-1">Or Custom Split:</span>
                <button
                  type="button"
                  onClick={() =>
                    setMarkPaidForm({ ...markPaidForm, paidCash: 0, paidBankOrGpay: markPaidItem.netSalary, paidGpay: 0 })
                  }
                  className="px-2 py-1 rounded-md bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200 text-[10px] font-bold cursor-pointer"
                >
                  Full {markPaidForm.bankWallet}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setMarkPaidForm({ ...markPaidForm, paidCash: 0, paidBankOrGpay: 0, paidGpay: markPaidItem.netSalary })
                  }
                  className="px-2 py-1 rounded-md bg-violet-50 hover:bg-violet-100 text-violet-700 border border-violet-200 text-[10px] font-bold cursor-pointer"
                >
                  Full GPay
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setMarkPaidForm({ ...markPaidForm, paidCash: markPaidItem.netSalary, paidBankOrGpay: 0, paidGpay: 0 })
                  }
                  className="px-2 py-1 rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-[10px] font-bold cursor-pointer"
                >
                  Full Cash
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Cash (₹)</label>
                  <input
                    type="number"
                    value={markPaidForm.paidCash}
                    onChange={(e) => setMarkPaidForm({ ...markPaidForm, paidCash: Number(e.target.value) || 0 })}
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-200 font-semibold tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Bank ({markPaidForm.bankWallet}) (₹)</label>
                  <input
                    type="number"
                    value={markPaidForm.paidBankOrGpay}
                    onChange={(e) => setMarkPaidForm({ ...markPaidForm, paidBankOrGpay: Number(e.target.value) || 0 })}
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-200 font-semibold tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-violet-700 mb-1">GPay / UPI (₹)</label>
                  <input
                    type="number"
                    value={markPaidForm.paidGpay}
                    onChange={(e) => setMarkPaidForm({ ...markPaidForm, paidGpay: Number(e.target.value) || 0 })}
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-200 font-semibold tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Bank Account</label>
                  <select
                    value={markPaidForm.bankWallet}
                    onChange={(e) => setMarkPaidForm({ ...markPaidForm, bankWallet: e.target.value as "ICICI" | "RBL" })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white font-semibold text-slate-800"
                  >
                    <option value="ICICI">ICICI Current Acct</option>
                    <option value="RBL">RBL Bank Acct</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-violet-700 mb-1">GPay / UPI Wallet</label>
                  <select
                    value={markPaidForm.gpayWallet}
                    onChange={(e) => setMarkPaidForm({ ...markPaidForm, gpayWallet: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white font-semibold text-slate-800"
                  >
                    <option value="Office Gpay">Office Gpay</option>
                    <option value="Ravi Gpay">Ravi Gpay</option>
                    <option value="Prabha Gpay">Prabha Gpay</option>
                    <option value="Periyasamy Gpay">Periyasamy Gpay</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">UTR / Bank Ref No.</label>
                  <input
                    type="text"
                    placeholder="e.g. ICICI2611249981"
                    value={markPaidForm.paymentRef}
                    onChange={(e) => setMarkPaidForm({ ...markPaidForm, paymentRef: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Paid Date</label>
                  <input
                    type="date"
                    value={markPaidForm.paidDate}
                    onChange={(e) => setMarkPaidForm({ ...markPaidForm, paidDate: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 font-semibold"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Payment Note / Proof Remark</label>
                <input
                  type="text"
                  placeholder="e.g. NEFT cleared from ICICI Current Acct"
                  value={markPaidForm.paymentReason}
                  onChange={(e) => setMarkPaidForm({ ...markPaidForm, paymentReason: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200"
                />
              </div>
              <label className="flex items-center gap-2 text-[11px] font-semibold text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={markPaidForm.syncToCashBook}
                  onChange={(e) => setMarkPaidForm({ ...markPaidForm, syncToCashBook: e.target.checked })}
                  className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                />
                <span>Sync disbursement legs to 8-Wallet Cash Book &amp; Bank Statement</span>
              </label>
              <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2.5 flex items-center justify-between">
                <span className="font-semibold text-slate-700">Total Disbursed (Split)</span>
                <span className="text-sm font-black text-emerald-700 tabular-nums">
                  {formatINR((markPaidForm.paidCash || 0) + (markPaidForm.paidBankOrGpay || 0) + (markPaidForm.paidGpay || 0))}
                </span>
              </div>
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button type="button" onClick={() => setMarkPaidItem(null)} className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold cursor-pointer">
                Cancel
              </button>
              <button
                type="submit"
                disabled={markingPaid}
                className="px-4 py-1.5 rounded-lg bg-[#4F46E5] hover:bg-[#4338CA] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {markingPaid ? "Posting..." : "Save Custom Split & Proof"}
              </button>
            </div>
          </form>
        </ViewportPortal>
        );
      })()}

      {toast && (
        <div className={`fixed bottom-6 right-6 z-50 px-4 py-2.5 rounded-xl shadow-xl text-xs font-bold text-white flex items-center gap-2 ${toast.type === "error" ? "bg-rose-600" : "bg-indigo-600"}`}>
          <CheckCircle2 size={15} />
          <span>{toast.msg}</span>
        </div>
      )}

      {historyTarget && (
        <EmployeeSalaryHistoryModal
          isOpen={true}
          onClose={() => setHistoryTarget(null)}
          employeeId={historyTarget.employeeId}
          employeeCode={historyTarget.employeeCode}
          employeeName={historyTarget.employeeName}
        />
      )}

      <HistoricalExcelImportModal
        isOpen={showHistoricalImportModal}
        onClose={() => setShowHistoricalImportModal(false)}
        defaultTab="salary"
        onImported={() => loadPayroll(true)}
      />

      <AppraisalArchiveModal
        isOpen={showAppraisalArchiveModal}
        onClose={() => setShowAppraisalArchiveModal(false)}
      />

      <SiteSpendReportModal
        isOpen={showSiteSpendModal}
        onClose={() => setShowSiteSpendModal(false)}
      />

      <ReportPreviewModal config={reportPreview} onClose={() => setReportPreview(null)} />

      {/* ITEMIZED ADVANCE DEDUCTION BREAKDOWN MODAL */}
      {advBreakdownItem && (
        <ViewportPortal onBackdropClick={() => setAdvBreakdownItem(null)}>
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-rose-50/70">
              <div>
                <div className="font-bold text-sm text-slate-900">
                  Advance Breakdown • {toTitleCase(advBreakdownItem.employeeName)}
                </div>
                <div className="text-[11px] text-slate-500">
                  {advBreakdownItem.employeeCode} • Total Payroll Deduction:{" "}
                  <strong className="text-rose-700">{formatINR(advBreakdownItem.advanceDeduction || 0)}</strong>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAdvBreakdownItem(null)}
                className="text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs max-h-80 overflow-y-auto">
              {advBreakdownItem.advanceBreakdown && advBreakdownItem.advanceBreakdown.length > 0 ? (
                <div className="space-y-2">
                  {advBreakdownItem.advanceBreakdown.map((adv) => (
                    <div
                      key={adv.id}
                      className="flex items-center justify-between gap-3 p-3 rounded-xl border border-slate-200 bg-slate-50/60"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-slate-800">
                          {new Date(adv.advanceDate).toLocaleDateString("en-IN", {
                            day: "2-digit",
                            month: "short",
                            year: "numeric",
                          })}{" "}
                          <span className="ml-1 px-1.5 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-semibold text-slate-600">
                            {adv.paymentMode}
                          </span>
                        </div>
                        {adv.notes && <div className="text-[11px] text-slate-500 mt-0.5 truncate">{adv.notes}</div>}
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-extrabold text-rose-700 tabular-nums">{formatINR(adv.amount)}</div>
                        <div className="text-[10px] font-semibold text-slate-500">
                          {adv.status === "PENDING_DEDUCTION" ? "Pending" : `Deducted ${adv.deductedPayrollMonth || ""}`}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-slate-600 text-center">
                  No itemized Staff Advance entries linked yet (deduction may be from daily site petty advances or manual payroll edit).
                </div>
              )}
              {(advBreakdownItem.expenseBalanceDeduction || 0) > 0 && (
                <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 font-semibold">
                  <span>Expense Balance Deduction</span>
                  <span>{formatINR(advBreakdownItem.expenseBalanceDeduction)}</span>
                </div>
              )}
            </div>
            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
              <Link
                href="/advances"
                className="text-xs font-bold text-indigo-600 hover:text-indigo-700"
              >
                Manage in Staff Advances →
              </Link>
              <button
                type="button"
                onClick={() => {
                  const target = advBreakdownItem;
                  setAdvBreakdownItem(null);
                  setDrawerItem(target);
                }}
                className="px-3.5 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-bold cursor-pointer"
              >
                Edit in Drawer
              </button>
            </div>
          </div>
        </ViewportPortal>
      )}
    </div>
  );
}

function PayrollDetailDrawer({
  item,
  onClose,
  onSave,
  onViewPayslip,
  onOpenKpi,
  onDelete,
}: {
  item: PayrollItem;
  onClose: () => void;
  onSave: (patch: Partial<PayrollItem>) => Promise<void>;
  onViewPayslip: () => void;
  onOpenKpi: () => void;
  onDelete: () => void;
}) {
  const [saving, setSaving] = useState(false);
  const rawDrawerGpay = (item.gpayWallet || "").trim();
  const normalizedDrawerGpay =
    rawDrawerGpay.toLowerCase() === "ravi gpay"
      ? "Ravi Gpay"
      : rawDrawerGpay.toLowerCase() === "prabha gpay"
      ? "Prabha Gpay"
      : rawDrawerGpay.toLowerCase() === "periyasamy gpay"
      ? "Periyasamy Gpay"
      : "Office Gpay";
  const [form, setForm] = useState({
    totalWorkingDays: item.totalWorkingDays,
    daysPresent: item.daysPresent,
    baseRate: item.baseRate,
    otAndIncentive: item.otAndIncentive,
    nightDutyAmount: item.nightDutyAmount,
    vehicleAllowance: item.vehicleAllowance || 0,
    lastMonthBalance: item.lastMonthBalance,
    advanceDeduction: item.advanceDeduction,
    expenseBalanceDeduction: item.expenseBalanceDeduction,
    paidCash: item.paidCash,
    paidBankOrGpay: item.paidBankOrGpay,
    paidGpay: item.paidGpay || 0,
    gpayWallet: normalizedDrawerGpay,
    paymentChannel: item.paymentChannel,
    paymentStatus: item.paymentStatus || "UNPAID",
    paymentRef: item.paymentRef || "",
    paidDate: item.paidDate ? String(item.paidDate).slice(0, 10) : "",
    paymentReason: item.paymentReason || "",
    notes: item.notes || "",
  });

  const leaveDays = Math.max(0, Math.round((form.totalWorkingDays - form.daysPresent) * 100) / 100);
  const gross =
    item.category === "OFFICE"
      ? form.totalWorkingDays <= 0 || form.daysPresent >= form.totalWorkingDays || Math.abs(form.daysPresent - form.totalWorkingDays) < 0.001
        ? Math.round(form.baseRate)
        : Math.round((form.baseRate / form.totalWorkingDays) * form.daysPresent)
      : Math.round(form.baseRate * form.daysPresent);
  const net = Math.round(
    gross +
      form.otAndIncentive +
      form.nightDutyAmount +
      form.vehicleAllowance +
      form.lastMonthBalance -
      form.advanceDeduction -
      form.expenseBalanceDeduction
  );
  const balance = Math.round((net - (form.paidCash + form.paidBankOrGpay + form.paidGpay)) * 100) / 100;

  return (
    <ViewportPortal variant="drawer" onBackdropClick={onClose}>
      <div
        className="bg-white w-full max-w-md h-full shadow-2xl border-l border-slate-200 flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="shrink-0 px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div>
            <div className="text-sm font-bold text-slate-900">{item.employeeName}</div>
            <div className="text-[11px] text-slate-600 font-mono">
              {item.employeeCode} • {item.designation || item.category}
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-200 cursor-pointer">
            <X size={16} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
          {/* Attendance Summary */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2">
            <div className="grid grid-cols-3 gap-2 text-center">
              <div>
                <div className="text-[10px] text-slate-600 font-bold uppercase">Working</div>
                <div className="text-sm font-extrabold text-slate-900 tabular-nums">{form.totalWorkingDays} Days</div>
              </div>
              <div>
                <div className="text-[10px] text-slate-600 font-bold uppercase">Present</div>
                <div className="text-sm font-extrabold text-[#059669] tabular-nums">{form.daysPresent} Days</div>
              </div>
              <div>
                <div className="text-[10px] text-slate-600 font-bold uppercase">Leave</div>
                <div className="text-sm font-extrabold text-[#E11D48] tabular-nums">{leaveDays} Days</div>
              </div>
            </div>
            {item.attendanceSummary && item.attendanceSummary.totalRecords > 0 && (
              <div className="pt-2 border-t border-slate-200/80 text-center text-[11px] font-semibold text-[#4F46E5]">
                Synced from Attendance: {item.attendanceSummary.presentCount}P · {item.attendanceSummary.paidLeaveCount}PL · {item.attendanceSummary.halfDayCount}H
                {item.attendanceSummary.otHours > 0 ? ` · ${item.attendanceSummary.otHours}h OT` : ""}
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Working Days</label>
              <input type="number" value={form.totalWorkingDays} onChange={(e) => setForm({ ...form, totalWorkingDays: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-200 text-slate-900 font-semibold tabular-nums focus:outline-none focus:border-[#4F46E5]" />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Days Present</label>
              <input type="number" step="0.5" value={form.daysPresent} onChange={(e) => setForm({ ...form, daysPresent: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-200 text-slate-900 font-semibold tabular-nums focus:outline-none focus:border-[#4F46E5]" />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Base Rate (₹)</label>
              <input type="number" value={form.baseRate} onChange={(e) => setForm({ ...form, baseRate: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-200 text-slate-900 font-semibold tabular-nums focus:outline-none focus:border-[#4F46E5]" />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">OT / Incentive (₹)</label>
              <input type="number" value={form.otAndIncentive} onChange={(e) => setForm({ ...form, otAndIncentive: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-200 text-slate-900 font-semibold tabular-nums focus:outline-none focus:border-[#4F46E5]" />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Vehicle Allowance (₹)</label>
              <input type="number" value={form.vehicleAllowance} onChange={(e) => setForm({ ...form, vehicleAllowance: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-200 text-slate-900 font-semibold tabular-nums focus:outline-none focus:border-[#4F46E5]" />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Prev Month Balance (₹){" "}
                <span className="text-[10px] font-normal text-slate-500">(+Unpaid / −Overpaid)</span>
              </label>
              <input type="number" value={form.lastMonthBalance} onChange={(e) => setForm({ ...form, lastMonthBalance: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-200 text-slate-900 font-semibold tabular-nums focus:outline-none focus:border-[#4F46E5]" />
            </div>
            <div>
              <label className="block font-semibold text-[#E11D48] mb-1">Advance Ded (₹)</label>
              <input type="number" value={form.advanceDeduction} onChange={(e) => setForm({ ...form, advanceDeduction: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-200 text-slate-900 font-semibold tabular-nums focus:outline-none focus:border-[#4F46E5]" />
            </div>
            <div>
              <label className="block font-semibold text-[#E11D48] mb-1">Expense Bal Ded (₹)</label>
              <input type="number" value={form.expenseBalanceDeduction} onChange={(e) => setForm({ ...form, expenseBalanceDeduction: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-200 text-slate-900 font-semibold tabular-nums focus:outline-none focus:border-[#4F46E5]" />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Paid Cash (₹)</label>
              <input type="number" value={form.paidCash} onChange={(e) => setForm({ ...form, paidCash: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-200 text-slate-900 font-semibold tabular-nums focus:outline-none focus:border-[#4F46E5]" />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Paid Bank / Acct (₹)</label>
              <input type="number" value={form.paidBankOrGpay} onChange={(e) => setForm({ ...form, paidBankOrGpay: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-200 text-slate-900 font-semibold tabular-nums focus:outline-none focus:border-[#4F46E5]" />
            </div>
            <div>
              <label className="block font-semibold text-violet-700 mb-1">Paid GPay / UPI (₹)</label>
              <input type="number" value={form.paidGpay} onChange={(e) => setForm({ ...form, paidGpay: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-200 text-slate-900 font-semibold tabular-nums focus:outline-none focus:border-[#4F46E5]" />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">GPay Wallet</label>
              <select value={form.gpayWallet} onChange={(e) => setForm({ ...form, gpayWallet: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-slate-900 font-semibold focus:outline-none focus:border-[#4F46E5]">
                <option value="Office Gpay">Office Gpay</option>
                <option value="Ravi Gpay">Ravi Gpay</option>
                <option value="Prabha Gpay">Prabha Gpay</option>
                <option value="Periyasamy Gpay">Periyasamy Gpay</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Primary Channel</label>
              <select value={form.paymentChannel} onChange={(e) => setForm({ ...form, paymentChannel: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-slate-900 font-semibold focus:outline-none focus:border-[#4F46E5]">
                <option value="CASH">Cash</option>
                <option value="ICICI">ICICI</option>
                <option value="RBL">RBL</option>
                <option value="OFFICE_GPAY">Office Gpay</option>
                <option value="AGENT_ACCOUNT">Agent Account</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Payment Status</label>
              <select value={form.paymentStatus} onChange={(e) => setForm({ ...form, paymentStatus: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-slate-900 font-semibold focus:outline-none focus:border-[#4F46E5]">
                <option value="PAID">Paid in Full</option>
                <option value="PARTIAL">Partially Paid</option>
                <option value="HOLD">On Hold</option>
                <option value="UNPAID">Unpaid</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">UTR / Bank Ref No.</label>
              <input type="text" placeholder="e.g. ICICI2611249981" value={form.paymentRef} onChange={(e) => setForm({ ...form, paymentRef: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 font-mono text-slate-900 focus:outline-none focus:border-[#4F46E5]" />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Paid Date</label>
              <input type="date" value={form.paidDate} onChange={(e) => setForm({ ...form, paidDate: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 text-slate-900 font-semibold focus:outline-none focus:border-[#4F46E5]" />
            </div>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">Payment / Hold Reason</label>
            <input type="text" placeholder="e.g. Settled via ICICI + Cash, Balance held pending tool return..." value={form.paymentReason} onChange={(e) => setForm({ ...form, paymentReason: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 text-slate-900 focus:outline-none focus:border-[#4F46E5]" />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">Notes</label>
            <input type="text" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 text-slate-900 focus:outline-none focus:border-[#4F46E5]" />
          </div>

          {item.advanceBreakdown && item.advanceBreakdown.length > 0 && (
            <div className="rounded-xl border border-rose-200 bg-rose-50/60 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-rose-800">
                  Itemized Advances ({item.advanceBreakdown.length})
                </span>
                <Link href="/advances" className="text-[11px] font-bold text-indigo-700 hover:underline">
                  Manage Advances →
                </Link>
              </div>
              <div className="space-y-1 max-h-32 overflow-y-auto">
                {item.advanceBreakdown.map((adv) => (
                  <div
                    key={adv.id}
                    className="flex items-center justify-between bg-white/90 rounded-lg px-2.5 py-1.5 text-[11px] border border-rose-100"
                  >
                    <span className="text-slate-700 font-medium truncate pr-2">
                      {new Date(adv.advanceDate).toLocaleDateString("en-IN", { day: "2-digit", month: "short" })} •{" "}
                      {adv.paymentMode}
                      {adv.notes ? ` (${adv.notes})` : ""}
                    </span>
                    <span className="font-bold text-rose-700 tabular-nums shrink-0">{formatINR(adv.amount)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Live 4-Step Formula Breakdown */}
          <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-3.5 space-y-2">
            <div className="grid grid-cols-2 gap-1.5 text-[11px] font-semibold">
              <div className="bg-white/80 rounded-lg px-2 py-1 text-slate-700">1. Earned: {formatINR(gross)}</div>
              <div className="bg-white/80 rounded-lg px-2 py-1 text-emerald-700">
                2. +OT/Veh/Prev: {formatINR(form.otAndIncentive + form.nightDutyAmount + form.vehicleAllowance)} / {form.lastMonthBalance >= 0 ? `+${formatINR(form.lastMonthBalance)}` : `−${formatINR(Math.abs(form.lastMonthBalance))}`}
              </div>
              <div className="bg-white/80 rounded-lg px-2 py-1 text-rose-700">3. -Deductions: {formatINR(form.advanceDeduction + form.expenseBalanceDeduction)}</div>
              <div className="bg-slate-900 rounded-lg px-2 py-1 text-white font-bold">4. =Net: {formatINR(net)}</div>
            </div>
            <div className="flex items-center justify-between pt-1 border-t border-indigo-200/70">
              <div>
                <div className="text-[10px] font-bold uppercase text-[#4F46E5]">Live Net Salary</div>
                <div className="text-xl font-extrabold text-slate-900 tabular-nums">{formatINR(net)}</div>
              </div>
              <div className="text-right">
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                    balance > 0
                      ? "bg-amber-100 text-[#D97706]"
                      : balance < 0
                      ? "bg-rose-100 text-[#E11D48]"
                      : "bg-emerald-100 text-[#059669]"
                  }`}
                >
                  {balance > 0 ? "Pending Balance" : balance < 0 ? "Advance to Recover" : "Cleared"}
                </span>
                <div className="text-sm font-extrabold text-slate-900 mt-1 tabular-nums">{formatINR(balance)}</div>
              </div>
            </div>
          </div>
        </div>

        <div className="sticky bottom-0 bg-white border-t border-slate-200 p-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onViewPayslip}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white hover:bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              <Printer size={13} className="text-[#4F46E5]" />
              <span>Official Payslip</span>
            </button>
            <button
              type="button"
              onClick={onOpenKpi}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-xs font-semibold text-indigo-700 cursor-pointer"
              title="Score Performance KPI & Apply Incentive"
            >
              <span>
                {item.performanceReview?.overallRating ?? item.performanceScore
                  ? `KPI (${item.performanceReview?.overallRating ?? item.performanceScore}/100)`
                  : "+ KPI Score"}
              </span>
            </button>
            <button
              type="button"
              onClick={onDelete}
              className="flex items-center gap-1 px-2.5 py-2 rounded-lg bg-white hover:bg-rose-50 text-[#E11D48] border border-rose-300 text-xs font-semibold cursor-pointer"
              title="Delete Row"
            >
              <Trash2 size={13} />
              <span>Delete</span>
            </button>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={async () => {
              setSaving(true);
              try {
                await onSave(form);
                onClose();
              } finally {
                setSaving(false);
              }
            }}
            className="px-4 py-2 rounded-lg bg-[#4F46E5] hover:bg-[#4338CA] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            {saving ? "Saving..." : "Save Changes"}
          </button>
        </div>
      </div>
    </ViewportPortal>
  );
}

function PayrollTableRow({
  item,
  rowIndex,
  registerMode,
  salaryVisible,
  selected,
  onToggleSelect,
  onOpenDrawer,
  onOpenAdvanceBreakdown,
  onOpenKpi: _onOpenKpi,
  onPatch: _onPatch,
  onDelete,
  onPrint,
  onMarkPaid,
  onSalaryHistory,
}: {
  item: PayrollItem;
  rowIndex: number;
  registerMode: "projected" | "accrued";
  salaryVisible: boolean;
  selected: boolean;
  onToggleSelect: () => void;
  onOpenDrawer: () => void;
  onOpenAdvanceBreakdown: () => void;
  onOpenKpi: () => void;
  onPatch: (id: string, patch: Partial<PayrollItem>) => void;
  onDelete: () => void;
  onPrint: () => void;
  onMarkPaid: () => void;
  onSalaryHistory: () => void;
}) {
  const totalCash = Number(item.paidCash || 0);
  const totalBankGpay = Number(item.paidBankOrGpay || 0) + Number(item.paidGpay || 0);
  const totalPaid = totalCash + totalBankGpay;
  const balanceDue = Math.max(0, Math.round(item.netSalary - totalPaid));
  const advanceCredit = Math.max(0, Math.round(totalPaid - item.netSalary));
  const isHold = item.paymentStatus === "HOLD";
  const isPaidInFull =
    !isHold &&
    ((totalPaid >= item.netSalary && (item.netSalary > 0 || totalPaid > 0)) ||
      (item.paymentStatus === "PAID" && balanceDue === 0));
  const isPartial = !isHold && !isPaidInFull && totalPaid > 0;
  const isDaily = Boolean(item.isDailyRate || item.payCycle === "DAILY");
  const rateLabel = salaryVisible
    ? item.category === "OFFICE" && !isDaily
      ? `${formatINR(item.baseRate)} / mo`
      : `${formatINR(item.baseRate)} / day`
    : item.category === "OFFICE" && !isDaily
    ? "₹•••••• / mo"
    : "₹•••••• / day";
  const rowMask = (val: number) => (salaryVisible ? formatINR(val) : "₹••••••");
  const actualMarked = item.actualMarkedDays ?? item.attendanceSummary?.markedPayableSoFar ?? item.daysPresent;
  const remainingLeft = item.remainingWorkingDays ?? item.attendanceSummary?.remainingScheduledDays ?? 0;
  const earnedTillToday =
    typeof item.earnedTillDate === "number"
      ? item.earnedTillDate
      : item.category === "OFFICE" && isDaily
      ? Math.round(item.baseRate * actualMarked)
      : item.category === "OFFICE" && item.totalWorkingDays > 0 && actualMarked < item.totalWorkingDays
      ? Math.round((item.baseRate / item.totalWorkingDays) * actualMarked)
      : item.grossSalary;

  const totalAdvDed = (item.advanceDeduction || 0) + (item.expenseBalanceDeduction || 0);
  const earnedNetToday = Math.round(
    earnedTillToday +
      item.otAndIncentive +
      (item.performanceIncentive || 0) +
      item.nightDutyAmount +
      (item.vehicleAllowance || 0) -
      totalAdvDed
  );
  const lopDays =
    item.category === "OFFICE"
      ? Math.max(0, Math.round((item.totalWorkingDays - item.daysPresent) * 100) / 100)
      : 0;
  const lopAmount =
    item.category === "OFFICE" ? Math.max(0, Math.round(item.baseRate - item.grossSalary)) : 0;
  const todayLabel = new Date().toLocaleDateString("en-IN", {
    month: "short",
    day: "numeric",
    timeZone: "Asia/Kolkata",
  });
  const initials = getTwoLetterInitials(item.employeeName);
  const avatarTone = getRichGradientAvatar(item.employeeName, rowIndex);
  const displayEmpName = toTitleCase(item.employeeName);
  const displayDesignation = toTitleCase(
    item.designation || (item.company === "INVI_CREATION" ? "Invi Creation" : "Staff")
  );
  const hasAnyAdjustment =
    item.otAndIncentive > 0 ||
    item.lastMonthBalance !== 0 ||
    totalAdvDed > 0 ||
    (item.performanceIncentive || 0) > 0 ||
    (item.vehicleAllowance || 0) > 0;

  const channelLabel =
    item.paymentChannel === "CASH"
      ? "Office Cash"
      : item.paymentChannel === "OFFICE_GPAY"
      ? item.gpayWallet || "GPay"
      : item.paymentChannel === "AGENT_ACCOUNT"
      ? "Agent Acct"
      : item.paymentChannel || "Bank";

  const isAccruedMode = registerMode === "accrued" && item.category === "OFFICE";
  const displayGross = isAccruedMode ? earnedTillToday : item.grossSalary;
  const displayNet = isAccruedMode ? earnedNetToday : item.netSalary;

  return (
    <tr
      className={`transition ${
        selected
          ? "bg-indigo-50/40 hover:bg-indigo-50/60"
          : isPaidInFull
          ? "bg-emerald-50/35 hover:bg-emerald-50/60"
          : "hover:bg-slate-50/80"
      }`}
    >
      <td className="py-4 px-4 align-middle">
        <input
          type="checkbox"
          checked={selected}
          onChange={onToggleSelect}
          className="rounded border-slate-300 text-[#4F46E5] focus:ring-[#4F46E5] cursor-pointer"
        />
      </td>

      {/* 1. EMPLOYEE */}
      <td className="py-4 px-5 min-w-[230px] align-middle">
        <button
          type="button"
          onClick={onOpenDrawer}
          className="flex items-center gap-3 text-left group cursor-pointer min-w-0"
        >
          <div
            className={`w-10 h-10 rounded-full ${avatarTone} flex items-center justify-center font-bold text-xs shrink-0 tracking-wide`}
          >
            {initials}
          </div>
          <div className="min-w-0">
            <div className="font-semibold text-[14px] text-slate-900 group-hover:text-[#4F46E5] transition whitespace-nowrap">
              {displayEmpName}
            </div>
            <div className="text-[11.5px] text-slate-500 truncate max-w-[205px] mt-0.5">
              <span className="font-mono text-slate-600">{item.employeeCode}</span> • {displayDesignation}
            </div>
          </div>
        </button>
      </td>

      {/* 2. SALARY & DAYS */}
      <td className="py-4 px-5 min-w-[145px] align-middle tabular-nums">
        <div className="text-[13px] font-semibold text-slate-900 whitespace-nowrap">{rateLabel}</div>
        <div className="text-xs text-slate-500 mt-0.5 whitespace-nowrap">
          {actualMarked} / {item.totalWorkingDays} days
        </div>
      </td>

      {/* 3. EARNED GROSS */}
      <td className="py-4 px-5 min-w-[165px] align-middle tabular-nums">
        <div
          className={`text-[15px] font-bold whitespace-nowrap ${
            isAccruedMode ? "text-indigo-700" : "text-slate-900"
          }`}
        >
          {rowMask(displayGross)}
        </div>
        {isAccruedMode ? (
          <>
            <div className="text-[11px] font-semibold text-indigo-600 mt-0.5 whitespace-nowrap">
              {actualMarked}d pay ({todayLabel})
            </div>
            <div className="text-[11px] font-medium text-slate-400 mt-0.5 whitespace-nowrap">
              {isDaily ? `${item.daysPresent}d × ${rowMask(item.baseRate)}/d` : `Full Month: ${rowMask(item.grossSalary)}`}
            </div>
          </>
        ) : item.category === "OFFICE" ? (
          <>
            {lopDays > 0 || lopAmount > 0 ? (
              <div className="text-[11px] font-semibold text-rose-600 mt-0.5 whitespace-nowrap">
                −{rowMask(lopAmount)} LOP
              </div>
            ) : (
              <div className="text-[11px] font-semibold text-emerald-700 mt-0.5 whitespace-nowrap">
                Full Pay
              </div>
            )}
            <div className="text-[11px] font-medium text-indigo-600 mt-0.5 whitespace-nowrap">
              So Far ({actualMarked}d): {rowMask(earnedTillToday)}
            </div>
          </>
        ) : (
          <div className="text-[11px] font-medium text-slate-500 mt-0.5 whitespace-nowrap">
            {item.daysPresent}d × {rowMask(item.baseRate)}/d
          </div>
        )}
      </td>

      {/* 4. ADJUSTMENTS */}
      <td className="py-4 px-5 min-w-[175px] align-middle tabular-nums">
        <button
          type="button"
          onClick={onOpenDrawer}
          className="flex flex-wrap items-center gap-1 text-left group cursor-pointer"
          title="Click to edit OT, Prev Bal, KPI, or Advances"
        >
          {hasAnyAdjustment ? (
            <>
              {item.otAndIncentive > 0 && (
                <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-bold whitespace-nowrap">
                  +{formatINR(item.otAndIncentive)} OT
                </span>
              )}
              {item.lastMonthBalance !== 0 && (
                <span
                  className={`px-2 py-0.5 rounded-md border text-[11px] font-bold whitespace-nowrap ${
                    item.lastMonthBalance > 0
                      ? "bg-sky-50 text-sky-700 border-sky-200"
                      : "bg-amber-50 text-amber-800 border-amber-200"
                  }`}
                >
                  {item.lastMonthBalance > 0
                    ? `+${formatINR(item.lastMonthBalance)}`
                    : `−${formatINR(Math.abs(item.lastMonthBalance))}`}{" "}
                  Prev Bal
                </span>
              )}
              {totalAdvDed > 0 && (
                <span
                  role="button"
                  tabIndex={0}
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenAdvanceBreakdown();
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      e.stopPropagation();
                      onOpenAdvanceBreakdown();
                    }
                  }}
                  className="px-2 py-0.5 rounded-md bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11px] font-bold whitespace-nowrap cursor-pointer"
                  title="Click to inspect itemized advance deduction dates & wallets"
                >
                  −{formatINR(totalAdvDed)} Adv
                </span>
              )}
              {(item.performanceIncentive || 0) > 0 && (
                <span className="px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-200 text-[11px] font-bold whitespace-nowrap">
                  +{formatINR(item.performanceIncentive || 0)} KPI
                </span>
              )}
              {(item.vehicleAllowance || 0) > 0 && (
                <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200 text-[11px] font-bold whitespace-nowrap">
                  +{formatINR(item.vehicleAllowance || 0)} Veh
                </span>
              )}
            </>
          ) : (
            <span className="text-[11.5px] font-medium text-slate-400 group-hover:text-indigo-600 transition whitespace-nowrap">
              + Adjust
            </span>
          )}
        </button>
      </td>

      {/* 5. NET PAYABLE & ACTION */}
      <td className="py-4 px-5 min-w-[330px] align-middle tabular-nums bg-slate-50/75">
        <div className="flex items-center justify-end gap-3.5">
          <div className="text-right">
            <div className="text-[16px] font-extrabold text-slate-950 whitespace-nowrap">
              {rowMask(displayNet)}
            </div>
            {item.category === "OFFICE" && (
              <div className="text-[10.5px] font-semibold text-indigo-700 whitespace-nowrap">
                {isAccruedMode
                  ? `Full Month Proj: ${rowMask(item.netSalary)}`
                  : `So Far (${todayLabel}): ${rowMask(earnedNetToday)}`}
              </div>
            )}
            {item.lastMonthBalance > 0 && (
              <div className="text-[10px] font-bold text-amber-700 whitespace-nowrap">
                + Prev Approved Due: {rowMask(item.lastMonthBalance)}
              </div>
            )}
            {isPaidInFull ? (
              <div
                className="text-[10.5px] font-medium text-slate-600 max-w-[140px] truncate ml-auto"
                title={item.paymentRef ? `${channelLabel} • UTR: ${item.paymentRef}` : `${channelLabel} • Paid`}
              >
                {channelLabel} • {item.paymentRef ? `UTR: ${item.paymentRef}` : "Paid"}
              </div>
            ) : isPartial ? (
              <div className="text-[10.5px] font-semibold text-amber-700 whitespace-nowrap">
                {rowMask(balanceDue)} Due
              </div>
            ) : isHold ? (
              <div className="text-[10.5px] font-semibold text-rose-600 whitespace-nowrap">On Hold</div>
            ) : null}
          </div>

          <div className="flex items-center gap-1 whitespace-nowrap shrink-0">
            <button
              type="button"
              onClick={onMarkPaid}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] transition cursor-pointer ${
                isPaidInFull
                  ? "bg-emerald-600 text-white hover:bg-emerald-700 font-bold shadow-xs"
                  : isPartial
                  ? "bg-amber-500 text-white hover:bg-amber-600 font-bold shadow-xs"
                  : "bg-emerald-600 text-white hover:bg-emerald-700 font-bold shadow-xs"
              }`}
              title={
                isPaidInFull
                  ? "Receipt / UTR — View or edit Cash/Bank/GPay split & UTR reference"
                  : "Record Salary Payment"
              }
            >
              {isPaidInFull ? (
                <>
                  <CheckCircle2 size={12} className="text-white shrink-0" />
                  <span>PAID • {rowMask(totalPaid > 0 ? totalPaid : item.netSalary)}</span>
                </>
              ) : isPartial ? (
                <span>Pay {rowMask(balanceDue)}</span>
              ) : (
                <span>Pay Now</span>
              )}
            </button>
            <button
              type="button"
              onClick={onOpenDrawer}
              className="p-1.5 rounded-lg text-slate-500 hover:text-[#4F46E5] hover:bg-indigo-50 transition cursor-pointer"
              title="Edit Salary, OT & Deductions"
            >
              <Pencil size={13.5} />
            </button>
            <button
              type="button"
              onClick={onSalaryHistory}
              className="p-1.5 rounded-lg text-indigo-600 hover:bg-indigo-50 transition cursor-pointer"
              title="View Lifetime & Yearly Salary Report"
            >
              <History size={13.5} />
            </button>
            <button
              type="button"
              onClick={onPrint}
              className="p-1.5 rounded-lg text-slate-500 hover:text-[#4F46E5] hover:bg-indigo-50 transition cursor-pointer"
              title="View & Print Official Payslip"
            >
              <Printer size={13.5} />
            </button>
            <button
              type="button"
              onClick={onDelete}
              className="p-1.5 rounded-lg text-slate-400 hover:text-[#E11D48] hover:bg-rose-50 transition cursor-pointer"
              title="Delete Row"
            >
              <Trash2 size={13.5} />
            </button>
          </div>
        </div>
      </td>
    </tr>
  );
}
