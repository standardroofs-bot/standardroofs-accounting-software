"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import {
  Plus,
  Moon,
  Sun,
  Calendar,
  Building,
  Search,
  User,
  ArrowDownLeft,
  ArrowUpRight,
  Landmark,
  FileText,
  Truck,
  Warehouse,
  Receipt,
  ReceiptIndianRupee,
  Wallet,
  Bell,
  AlertTriangle,
  Clock,
  ShieldCheck,
  CheckCircle2,
  LogOut,
  Menu,
  ChevronDown,
  Lock,
  Check,
} from "lucide-react";
import Link from "next/link";
import { useSidebar } from "./AppShell";

interface HeaderProps {
  onQuickCreate?: (type: "inflow" | "outflow" | "transfer" | "journal") => void;
}

export function Header({ onQuickCreate }: HeaderProps) {
  const router = useRouter();
  const { toggleMobileSidebar } = useSidebar();
  const [isDark, setIsDark] = useState(false);
  const [showQuickMenu, setShowQuickMenu] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [showOrgSwitcher, setShowOrgSwitcher] = useState(false);
  const [switchingOrg, setSwitchingOrg] = useState(false);
  const [selectedFY, setSelectedFY] = useState("2026-27");
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [trialStatus, setTrialStatus] = useState<{
    planStatus: "ACTIVE" | "TRIAL";
    daysLeft: number | null;
    isExpired: boolean;
  } | null>(null);

  // Global Search state (⌘K / Ctrl+K)
  const [globalQuery, setGlobalQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchLoading, setSearchLoading] = useState(false);
  const [dbResults, setDbResults] = useState<
    Array<{ id: string; type: string; title: string; subtitle: string; href: string }>
  >([]);
  const [activeResultIdx, setActiveResultIdx] = useState(0);
  const searchContainerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const MODULE_SHORTCUTS = [
    { id: "mod-gst", type: "Module", title: "GST & Tax Reports (GSTR-1 / 3B)", subtitle: "GST filings, tax summary & financial statements", href: "/reports", keywords: "gst tax gstr1 gstr3b report" },
    { id: "mod-people", type: "Module", title: "Standard People (HR & KYC)", subtitle: "Staff, site labour, contractors & KYC", href: "/people", keywords: "people staff labour employee hr kyc" },
    { id: "mod-att", type: "Module", title: "Standard Attendance", subtitle: "Live muster, permissions, OT & holidays", href: "/attendance", keywords: "attendance muster present absent leave" },
    { id: "mod-pay", type: "Module", title: "Standard Payroll", subtitle: "Monthly salary runs & payslips", href: "/payroll", keywords: "payroll salary wages payslip" },
    { id: "mod-adv", type: "Module", title: "Staff & Crew Advances", subtitle: "Employee advances & payroll recovery", href: "/advances", keywords: "advance loan recovery" },
    { id: "mod-esign", type: "Module", title: "E-Sign Documents Hub", subtitle: "Send agreements via WhatsApp, SMS & Email", href: "/e-sign", keywords: "esign sign pdf whatsapp agreement" },
    { id: "mod-inv", type: "Module", title: "Tax Invoices", subtitle: "GST invoices, proforma & payments", href: "/invoices", keywords: "invoice gst tax bill sales" },
    { id: "mod-est", type: "Module", title: "Estimates & Quotations", subtitle: "Roofing quotes & estimates", href: "/estimates", keywords: "estimate quote proposal" },
    { id: "mod-cus", type: "Module", title: "Customers", subtitle: "Clients, GSTIN & receivables", href: "/customers", keywords: "customer client gstin" },
    { id: "mod-ven", type: "Module", title: "Vendors & Suppliers", subtitle: "Suppliers, GSTIN & payables", href: "/vendors", keywords: "vendor supplier gstin" },
    { id: "mod-acc", type: "Module", title: "Chart of Accounts", subtitle: "Ledgers, GST input/output & balances", href: "/accounts", keywords: "account ledger gst chart" },
    { id: "mod-bank", type: "Module", title: "Banking & Reconciliation", subtitle: "Bank accounts, contra & statements", href: "/banking", keywords: "bank icici statement utr" },
    { id: "mod-cash", type: "Module", title: "Cashbook", subtitle: "Daily cash inflows & outflows", href: "/cashbook", keywords: "cashbook cash petty" },
    { id: "mod-prj", type: "Module", title: "Standard Sites & Projects", subtitle: "Roofing project sites & costing", href: "/projects", keywords: "project site roofing" },
    { id: "mod-mat", type: "Module", title: "Materials & Inventory", subtitle: "Tiles, steel, sheets & stock", href: "/inventory", keywords: "material inventory stock tiles steel" },
    { id: "mod-exp", type: "Module", title: "Site Expenses", subtitle: "Expense vouchers & site claims", href: "/expenses", keywords: "expense voucher" },
    { id: "mod-set", type: "Module", title: "Company Settings", subtitle: "GST, FY lock, E-Sign public URL & backup", href: "/settings", keywords: "settings gst config url" },
  ];

  const trimmedQuery = globalQuery.trim().toLowerCase();
  const matchedModules = trimmedQuery
    ? MODULE_SHORTCUTS.filter(
        (m) =>
          m.title.toLowerCase().includes(trimmedQuery) ||
          m.subtitle.toLowerCase().includes(trimmedQuery) ||
          m.keywords.includes(trimmedQuery)
      ).slice(0, 4)
    : [];
  const combinedResults = [...matchedModules, ...dbResults];

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchInputRef.current?.focus();
        setSearchOpen(true);
      } else if (e.key === "Escape") {
        setSearchOpen(false);
      }
    };
    const onClickOutside = (e: MouseEvent) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onClickOutside);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onClickOutside);
    };
  }, []);

  useEffect(() => {
    const q = globalQuery.trim();
    if (!q) {
      setDbResults([]);
      setSearchLoading(false);
      return;
    }
    setSearchLoading(true);
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`, {
          signal: controller.signal,
        });
        const data = await res.json();
        if (data.success) {
          setDbResults(data.results || []);
          setActiveResultIdx(0);
        }
      } catch (err: any) {
        if (err?.name !== "AbortError") {
          console.error("Global search error:", err);
        }
      } finally {
        setSearchLoading(false);
      }
    }, 180);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [globalQuery]);

  useEffect(() => {
    fetch("/api/auth/me", { cache: "no-store" })
      .then((res) => res.json())
      .then((data) => {
        if (data.success) setCurrentUser(data.user);
      })
      .catch((err) => console.error(err));

    fetch("/api/labour/org-chart", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.success && Array.isArray(data?.analytics?.upcomingBirthdays)) {
          setBirthdayAlerts(data.analytics.upcomingBirthdays);
        }
      })
      .catch(() => {});

    fetch("/api/billing/trial-status", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.success) {
          setTrialStatus({
            planStatus: data.planStatus,
            daysLeft: data.daysLeft,
            isExpired: Boolean(data.isExpired),
          });
        }
      })
      .catch(() => {});

    const isDarkMode = document.documentElement.classList.contains("dark");
    setIsDark(isDarkMode);
  }, []);

  const handleSwitchCompany = async (companyId: string) => {
    if (switchingOrg || companyId === currentUser?.activeCompanyId) {
      setShowOrgSwitcher(false);
      return;
    }
    setSwitchingOrg(true);
    try {
      const res = await fetch("/api/auth/switch-company", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ companyId }),
      });
      const data = await res.json();
      if (data.success) {
        try {
          Object.keys(sessionStorage)
            .filter((k) => k.startsWith("sr_att_cache_"))
            .forEach((k) => sessionStorage.removeItem(k));
        } catch {}
        window.location.reload();
      }
    } catch (err) {
      console.error("Failed to switch company:", err);
    } finally {
      setSwitchingOrg(false);
      setShowOrgSwitcher(false);
    }
  };

  const handleLogout = async () => {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch (err) {
      console.error("Logout error", err);
    } finally {
      // Clear client storage
      try {
        localStorage.clear();
        sessionStorage.clear();
      } catch (e) {}
      // Replace history to prevent browser back-button navigation
      window.location.replace("/login");
    }
  };

  const [alerts, setAlerts] = useState<any[]>([
    {
      id: "1",
      title: "Invoice Sequence #33 Ready",
      description: "Next sequential tax invoice SR/26-27/0033 ready for generation.",
      type: "info",
      href: "/invoices/new",
      time: "Current",
    },
    {
      id: "2",
      title: "Bolero Pickup Insurance / FC",
      description: "Annual FC inspection due next month for TN-33 cargo vehicle.",
      type: "warning",
      href: "/fleet",
      time: "Reminder",
    },
    {
      id: "3",
      title: "Double-Entry Balance Verified",
      description: "Trial Balance & Cash Flow balanced to ₹ 0.00 exact parity.",
      type: "success",
      href: "/reports",
      time: "Automated",
    },
  ]);
  const [notifications, setNotifications] = useState<
    Array<{
      id: string;
      title: string;
      message: string;
      type: string;
      link: string | null;
      isRead: boolean;
      createdAt: string;
    }>
  >([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [birthdayAlerts, setBirthdayAlerts] = useState<
    Array<{ id: string; name: string; employeeCode: string; dateLabel: string; daysUntil: number }>
  >([]);

  useEffect(() => {
    let active = true;
    const fetchNotifications = async () => {
      try {
        const res = await fetch("/api/notifications", { cache: "no-store" });
        if (!res.ok) return;
        const data = await res.json();
        if (active && data?.success) {
          setNotifications(data.notifications || []);
          setUnreadCount(Number(data.unreadCount || 0));
        }
      } catch {
        // Silent fallback when offline or unauthenticated
      }
    };
    fetchNotifications();
    const timer = setInterval(fetchNotifications, 30000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  const handleNotificationClick = async (notif: { id: string; link: string | null; isRead: boolean }) => {
    setShowNotifications(false);
    if (!notif.isRead) {
      setNotifications((prev) => prev.map((n) => (n.id === notif.id ? { ...n, isRead: true } : n)));
      setUnreadCount((c) => Math.max(0, c - 1));
      fetch("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: notif.id }),
      }).catch(() => {});
    }
    if (notif.link) {
      router.push(notif.link);
    }
  };

  const handleMarkAllRead = async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    setUnreadCount(0);
    try {
      await fetch("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ markAll: true }),
      });
    } catch {}
  };

  const toggleDarkMode = () => {
    const nextDark = !isDark;
    setIsDark(nextDark);
    if (nextDark) {
      document.documentElement.classList.add("dark");
      localStorage.setItem("sr_theme", "dark");
    } else {
      document.documentElement.classList.remove("dark");
      localStorage.setItem("sr_theme", "light");
    }
  };

  const allowedCompanies: any[] = Array.isArray(currentUser?.allowedCompanies)
    ? currentUser.allowedCompanies
    : [];
  const activeCompany = currentUser?.activeCompany || {
    id: "",
    code: "",
    name: "Workspace",
    tagline: "",
  };
  const isStandardRoofs = activeCompany.id === "standard-roofs";
  const isInviActive = activeCompany.id === "invi-creation" || activeCompany.code === "INVI_CREATION";
  const canSwitchOrg = allowedCompanies.length > 1;

  const displayName = currentUser?.name || "User";
  const displayRole =
    currentUser?.role === "SUPER_ADMIN"
      ? isStandardRoofs
        ? "Super Admin"
        : "Workspace Owner"
      : currentUser?.role?.replace(/_/g, " ") || "Workspace Owner";

  const initials =
    displayName
      .split(" ")
      .map((w: string) => w[0])
      .join("")
      .slice(0, 2)
      .toUpperCase() || "PT";

  return (
    <>
    <header className="h-14 bg-white/95 backdrop-blur-md border-b border-slate-200/90 shadow-2xs flex items-center justify-between gap-3 px-3 sm:px-5 lg:px-6 sticky top-0 z-30 transition-colors whitespace-nowrap select-none">
      {/* Left: Hamburger (mobile) + Organization Switcher / Active Tenant + Search */}
      <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
        {/* Mobile Hamburger Drawer Button */}
        <button
          onClick={toggleMobileSidebar}
          className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 lg:hidden transition shrink-0"
          title="Open Navigation Menu"
          aria-label="Open Navigation Menu"
        >
          <Menu size={20} />
        </button>

        <div className="relative shrink-0">
          {canSwitchOrg ? (
            <button
              type="button"
              onClick={() => setShowOrgSwitcher((v) => !v)}
              disabled={switchingOrg}
              className={`flex items-center gap-2 px-2.5 py-1.5 rounded-xl border transition cursor-pointer ${
                isInviActive
                  ? "bg-purple-50 hover:bg-purple-100 border-purple-200 text-purple-950"
                  : "bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-900"
              }`}
              title="Switch Active Organization"
            >
              <Building
                className={`shrink-0 ${isInviActive ? "text-purple-600" : "text-indigo-600"}`}
                size={17}
              />
              <div className="flex flex-col text-left">
                <span className="font-bold text-xs sm:text-sm leading-none flex items-center gap-1">
                  {activeCompany.name}
                  <ChevronDown size={13} className="text-slate-500" />
                </span>
                <span className="text-[10px] text-slate-500 font-medium leading-none mt-0.5 hidden sm:inline">
                  {activeCompany.tagline || (isInviActive ? "Digital Hub • Erode" : isStandardRoofs ? "Books & Roofing ERP" : "Cloud Accounting & HR")}
                </span>
              </div>
            </button>
          ) : (
            <div
              className={`flex items-center gap-2 px-2.5 py-1.5 rounded-xl border ${
                isInviActive
                  ? "bg-purple-50 border-purple-200 text-purple-950"
                  : "bg-slate-50 border-slate-200 text-slate-900"
              }`}
              title={`Locked to ${activeCompany.name}`}
            >
              <Building
                className={`shrink-0 ${isInviActive ? "text-purple-600" : "text-slate-800"}`}
                size={17}
              />
              <div className="flex flex-col text-left">
                <span className="font-bold text-xs sm:text-sm leading-none flex items-center gap-1">
                  {activeCompany.name}
                  <Lock size={11} className="text-slate-400" />
                </span>
                <span className="text-[10px] text-slate-500 font-medium leading-none mt-0.5 hidden sm:inline">
                  {activeCompany.tagline || (isInviActive ? "Digital Hub • Erode" : isStandardRoofs ? "Books & Roofing ERP" : "Cloud Accounting & HR")}
                </span>
              </div>
            </div>
          )}

          {canSwitchOrg && showOrgSwitcher && (
            <div className="absolute left-0 mt-2 w-72 rounded-xl bg-white border border-slate-200 shadow-2xl py-2 z-50 text-xs">
              <div className="px-3 py-1.5 border-b border-slate-100 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Select Active Organization
              </div>
              {allowedCompanies.map((org) => {
                const isSelected = org.id === activeCompany.id;
                const isInvi = org.id === "invi-creation" || org.code === "INVI_CREATION";
                return (
                  <button
                    key={org.id}
                    type="button"
                    onClick={() => handleSwitchCompany(org.id)}
                    className={`w-full px-3 py-2.5 flex items-center justify-between text-left transition cursor-pointer ${
                      isSelected ? "bg-indigo-50/70" : "hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className={`w-8 h-8 rounded-lg flex items-center justify-center font-extrabold text-xs shrink-0 ${
                          isInvi ? "bg-purple-100 text-purple-700" : "bg-indigo-100 text-indigo-700"
                        }`}
                      >
                        {isInvi ? "IC" : "SR"}
                      </div>
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 truncate">{org.name}</div>
                        <div className="text-[10.5px] text-slate-500 truncate">
                          {org.tagline || (isInvi ? "Women's Ethnic Wear & Digital Hub" : org.id === "standard-roofs" ? "Construction & Roofing • Erode" : "Cloud Accounting & HR")}
                        </div>
                      </div>
                    </div>
                    {isSelected && <Check size={15} className="text-indigo-600 shrink-0" />}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Financial Year Selector */}
        <div className="hidden sm:flex items-center gap-1.5 ml-2 px-2.5 py-1 rounded-md bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200">
          <Calendar size={13} className="text-slate-600 dark:text-slate-400 shrink-0" />
          <span>FY:</span>
          <select
            value={selectedFY}
            onChange={(e) => setSelectedFY(e.target.value)}
            className="bg-transparent border-none text-xs font-bold text-slate-900 dark:text-slate-100 focus:outline-none cursor-pointer"
          >
            <option value="2026-27">2026-27 (Active)</option>
            <option value="2025-26">2025-26 (Archived)</option>
            <option value="2027-28">2027-28</option>
            <option value="2028-29">2028-29</option>
            <option value="2029-30">2029-30</option>
            <option value="2030-31">2030-31</option>
            <option value="2031-32">2031-32</option>
            <option value="2032-33">2032-33</option>
            <option value="2033-34">2033-34</option>
            <option value="2034-35">2034-35</option>
            <option value="2035-36">2035-36</option>
          </select>
        </div>

        {/* Global Search (Tablet and Desktop) */}
        <div ref={searchContainerRef} className="hidden md:flex items-center relative ml-1 min-w-0 flex-1 max-w-md">
          <Search size={15} className="absolute left-3 text-slate-500 pointer-events-none" />
          <input
            ref={searchInputRef}
            type="text"
            value={globalQuery}
            onFocus={() => setSearchOpen(true)}
            onChange={(e) => {
              setGlobalQuery(e.target.value);
              setSearchOpen(true);
              setActiveResultIdx(0);
            }}
            onKeyDown={(e) => {
              if (!searchOpen || combinedResults.length === 0) return;
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setActiveResultIdx((prev) => (prev + 1) % combinedResults.length);
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActiveResultIdx((prev) => (prev - 1 + combinedResults.length) % combinedResults.length);
              } else if (e.key === "Enter") {
                e.preventDefault();
                const picked = combinedResults[activeResultIdx] || combinedResults[0];
                if (picked) {
                  setSearchOpen(false);
                  router.push(picked.href);
                }
              }
            }}
            placeholder="Search accounts, invoices, people, GST..."
            className="pl-8 pr-12 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs w-full min-w-0 focus:outline-none focus:ring-1 focus:ring-indigo-600 text-slate-900 dark:text-slate-200"
          />
          <kbd className="hidden lg:inline-flex items-center px-1.5 py-0.5 text-[10px] font-mono font-bold text-slate-500 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded absolute right-2 pointer-events-none">
            ⌘K
          </kbd>

          {searchOpen && trimmedQuery.length > 0 && (
            <div className="absolute left-0 top-full mt-2 w-80 sm:w-96 max-h-96 overflow-y-auto rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl py-1.5 z-50 text-xs">
              {searchLoading && combinedResults.length === 0 ? (
                <div className="px-3.5 py-4 text-center text-slate-500">Searching across SR-Books...</div>
              ) : combinedResults.length === 0 ? (
                <div className="px-3.5 py-4 text-center text-slate-500">
                  No results found for &ldquo;{globalQuery.trim()}&rdquo;
                </div>
              ) : (
                combinedResults.map((item, idx) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setSearchOpen(false);
                      router.push(item.href);
                    }}
                    className={`w-full px-3.5 py-2 flex items-center justify-between gap-2 text-left transition cursor-pointer ${
                      idx === activeResultIdx
                        ? "bg-indigo-50 dark:bg-indigo-950/50 text-indigo-900 dark:text-indigo-100"
                        : "hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-semibold truncate">{item.title}</div>
                      <div className="text-[11px] text-slate-500 truncate">{item.subtitle}</div>
                    </div>
                    <span className="shrink-0 text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                      {item.type}
                    </span>
                  </button>
                ))
              )}
            </div>
          )}
        </div>
      </div>

      {/* Right Controls */}
      <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
        {/* + Quick Create Button */}
        <div className="relative">
          <button
            onClick={() => setShowQuickMenu(!showQuickMenu)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-xs transition active:scale-95 cursor-pointer"
            title="Create New Transaction"
          >
            <Plus size={15} />
            <span className="hidden xs:inline">+ Quick Create</span>
            <span className="xs:hidden">Create</span>
          </button>

          {showQuickMenu && (
            <div className="absolute right-0 mt-2 w-64 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl py-2 z-50 text-xs animate-in fade-in zoom-in-95">
              <div className="px-3 py-1 font-bold text-[10px] uppercase tracking-wider text-slate-400 border-b border-slate-100 dark:border-slate-800 mb-1">
                Top 5 Daily Quick Actions
              </div>

              {/* 1. New Tax Invoice */}
              <Link
                href="/invoices/new"
                onClick={() => setShowQuickMenu(false)}
                className="flex items-center justify-between px-3 py-2 text-slate-700 dark:text-slate-200 hover:bg-amber-50 dark:hover:bg-amber-950/40 hover:text-amber-600 dark:hover:text-amber-400 transition"
              >
                <div className="flex items-center gap-2.5">
                  <Receipt size={16} className="text-amber-500" />
                  <span className="font-semibold">+ New Tax Invoice</span>
                </div>
                {isStandardRoofs && (
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-600 border border-amber-500/20 font-bold">
                    #33
                  </span>
                )}
              </Link>

              {/* 2. Record Cash In / Out */}
              <Link
                href="/cashbook"
                onClick={() => setShowQuickMenu(false)}
                className="flex items-center gap-2.5 px-3 py-2 text-slate-700 dark:text-slate-200 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 hover:text-emerald-600 dark:hover:text-emerald-400 transition"
              >
                <Wallet size={16} className="text-emerald-500" />
                <span className="font-medium">+ Record Cash In / Out</span>
              </Link>

              {/* 3. Log Site Expense */}
              <Link
                href="/expenses"
                onClick={() => setShowQuickMenu(false)}
                className="flex items-center gap-2.5 px-3 py-2 text-slate-700 dark:text-slate-200 hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:text-rose-600 dark:hover:text-rose-400 transition"
              >
                <ReceiptIndianRupee size={16} className="text-rose-500" />
                <span className="font-medium">+ Log Site Expense (Photo)</span>
              </Link>

              {/* 4. Vehicle Trip & Diesel */}
              <Link
                href="/fleet"
                onClick={() => setShowQuickMenu(false)}
                className="flex items-center gap-2.5 px-3 py-2 text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-blue-950/40 hover:text-blue-600 dark:hover:text-blue-400 transition"
              >
                <Truck size={16} className="text-blue-500" />
                <span className="font-medium">+ Vehicle Trip / Diesel ₹</span>
              </Link>

              {/* 5. Issue Material to Site */}
              <Link
                href="/inventory"
                onClick={() => setShowQuickMenu(false)}
                className="flex items-center gap-2.5 px-3 py-2 text-slate-700 dark:text-slate-200 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 hover:text-indigo-600 dark:hover:text-indigo-400 transition"
              >
                <Warehouse size={16} className="text-indigo-500" />
                <span className="font-medium">+ Issue Material to Site</span>
              </Link>

              <div className="border-t border-slate-100 dark:border-slate-800 my-1 pt-1">
                <Link
                  href="/import"
                  onClick={() => setShowQuickMenu(false)}
                  className="flex items-center gap-2.5 px-3 py-1.5 text-slate-500 dark:text-slate-400 hover:text-foreground text-[11px]"
                >
                  <FileText size={14} />
                  <span>Excel Bulk Importer (.xlsx)</span>
                </Link>
              </div>
            </div>
          )}
        </div>

        {/* Smart Alerts & Reminders Bell */}
        <div className="relative">
          <button
            onClick={() => setShowNotifications(!showNotifications)}
            className="p-2 rounded-lg text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition relative"
            title="Notifications & Smart Alerts"
          >
            <Bell size={17} />
            {unreadCount > 0 ? (
              <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-rose-600 text-white text-[9px] font-black flex items-center justify-center shadow animate-pulse">
                {unreadCount > 99 ? "99+" : unreadCount}
              </span>
            ) : (
              <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
            )}
          </button>

          {showNotifications && (
            <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl py-3 z-50 text-xs animate-in fade-in zoom-in-95">
              <div className="px-4 pb-2 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                <span className="font-bold text-slate-800 dark:text-slate-200">
                  Notifications & Alerts
                </span>
                <div className="flex items-center gap-2">
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={handleMarkAllRead}
                      className="text-[10px] font-bold text-blue-600 dark:text-blue-400 hover:underline"
                    >
                      Mark all read
                    </button>
                  )}
                  <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-amber-500/10 text-amber-600 font-bold">
                    {unreadCount > 0 ? `${unreadCount} unread` : `${alerts.length} active`}
                  </span>
                </div>
              </div>

              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-80 overflow-y-auto">
                {birthdayAlerts.map((b) => (
                  <Link
                    key={`bday-${b.id}`}
                    href="/people"
                    onClick={() => setShowNotifications(false)}
                    className="block p-3 bg-pink-50/40 hover:bg-pink-50 transition whitespace-normal"
                  >
                    <div className="flex items-start gap-2.5">
                      <span className="text-base leading-none mt-0.5">🎂</span>
                      <div className="min-w-0">
                        <div className="font-bold text-slate-800">
                          {b.daysUntil === 0 ? `Happy Birthday, ${b.name}!` : `Upcoming Birthday: ${b.name}`}
                        </div>
                        <div className="text-[11px] text-slate-600 mt-0.5">
                          {b.employeeCode} • {b.dateLabel} ({b.daysUntil === 0 ? "Today!" : `in ${b.daysUntil} day${b.daysUntil === 1 ? "" : "s"}`})
                        </div>
                      </div>
                    </div>
                  </Link>
                ))}
                {notifications.map((notif) => (
                  <button
                    key={notif.id}
                    type="button"
                    onClick={() => handleNotificationClick(notif)}
                    className={`w-full text-left block p-3 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition whitespace-normal ${
                      !notif.isRead ? "bg-blue-50/50 dark:bg-blue-950/20" : ""
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      {notif.type === "ATTENDANCE_CHANGES_REQUESTED" ? (
                        <AlertTriangle size={15} className="text-amber-500 mt-0.5 shrink-0" />
                      ) : notif.type === "ATTENDANCE_APPROVED" ? (
                        <CheckCircle2 size={15} className="text-emerald-500 mt-0.5 shrink-0" />
                      ) : (
                        <Bell size={15} className="text-blue-500 mt-0.5 shrink-0" />
                      )}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-slate-800 dark:text-slate-200 truncate">
                            {notif.title}
                          </span>
                          {!notif.isRead && (
                            <span className="w-2 h-2 rounded-full bg-blue-600 shrink-0" />
                          )}
                        </div>
                        <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5 leading-snug">
                          {notif.message}
                        </div>
                        <span className="text-[9px] text-slate-400 mt-1 block">
                          {new Date(notif.createdAt).toLocaleString("en-IN", {
                            timeZone: "Asia/Kolkata",
                            day: "2-digit",
                            month: "short",
                            hour: "2-digit",
                            minute: "2-digit",
                            hour12: true,
                          })}
                        </span>
                      </div>
                    </div>
                  </button>
                ))}

                {alerts.map((al) => (
                  <Link
                    key={al.id}
                    href={al.href}
                    onClick={() => setShowNotifications(false)}
                    className="block p-3 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition whitespace-normal"
                  >
                    <div className="flex items-start gap-2.5">
                      {al.type === "warning" ? (
                        <AlertTriangle size={15} className="text-amber-500 mt-0.5 shrink-0" />
                      ) : al.type === "success" ? (
                        <CheckCircle2 size={15} className="text-emerald-500 mt-0.5 shrink-0" />
                      ) : (
                        <Clock size={15} className="text-blue-500 mt-0.5 shrink-0" />
                      )}
                      <div>
                        <div className="font-bold text-slate-800 dark:text-slate-200">
                          {al.title}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                          {al.description}
                        </div>
                        <span className="text-[9px] text-slate-400 mt-1 block">
                          {al.time}
                        </span>
                      </div>
                    </div>
                  </Link>
                ))}
              </div>

              <div className="px-4 pt-2 border-t border-slate-100 dark:border-slate-800 text-center">
                <Link
                  href="/reports"
                  onClick={() => setShowNotifications(false)}
                  className="text-[11px] font-bold text-blue-600 dark:text-blue-400 hover:underline"
                >
                  View All Financial Indicators →
                </Link>
              </div>
            </div>
          )}
        </div>

        {/* Dark/Light mode toggle */}
        <button
          onClick={toggleDarkMode}
          className="p-2 rounded-lg text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
          title="Toggle Light/Dark Theme"
        >
          {isDark ? <Sun size={17} /> : <Moon size={17} />}
        </button>

        {/* User Badge & Logout */}
        <div className="flex items-center gap-2 sm:gap-3 pl-2 sm:pl-3 border-l border-slate-200 dark:border-slate-800">
          <Link
            href="/profile"
            className="flex items-center gap-2 rounded-xl px-1.5 py-1 hover:bg-slate-100 dark:hover:bg-slate-800/70 transition cursor-pointer"
            title="Profile & Security Settings"
          >
            <div className="w-8 h-8 rounded-full bg-indigo-600 text-white flex items-center justify-center font-bold text-xs shrink-0 shadow-xs ring-2 ring-indigo-500/15 overflow-hidden">
              {currentUser?.avatarUrl ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img src={currentUser.avatarUrl} alt={displayName} className="w-full h-full object-cover" />
              ) : (
                initials
              )}
            </div>
            <div className="hidden sm:flex flex-col text-left truncate max-w-[140px]">
              <span className="text-xs font-bold text-stone-800 dark:text-slate-200 leading-none truncate">
                {displayName}
              </span>
              <span className="text-[10px] text-stone-400 leading-none mt-1 truncate">
                {displayRole}
              </span>
            </div>
          </Link>

          <button
            onClick={handleLogout}
            className="p-1.5 rounded-lg text-stone-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition"
            title="Log Out of SR-Books (Strict Session End)"
          >
            <LogOut size={16} />
          </button>
        </div>
      </div>
    </header>
    {trialStatus?.planStatus === "TRIAL" && (
      <div
        className={`px-4 py-1.5 text-xs font-semibold flex flex-wrap items-center justify-between gap-2 border-b ${
          trialStatus.isExpired
            ? "bg-rose-600 text-white border-rose-700"
            : "bg-amber-50 text-amber-900 border-amber-200"
        }`}
      >
        <div className="flex items-center gap-2">
          <Clock size={14} className="shrink-0" />
          {trialStatus.isExpired ? (
            <span>
              7-Day Free Trial Expired — Read-only mode (exports still enabled). Upgrade to unlock creating &amp; editing records.
            </span>
          ) : (
            <span>
              7-Day Free Trial Active •{" "}
              <strong>{trialStatus.daysLeft ?? 0} day{trialStatus.daysLeft === 1 ? "" : "s"} left</strong>
            </span>
          )}
        </div>
        <Link
          href="/settings"
          className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold transition ${
            trialStatus.isExpired
              ? "bg-white text-rose-700 hover:bg-rose-50"
              : "bg-amber-200/80 text-amber-950 hover:bg-amber-300/80"
          }`}
        >
          {trialStatus.isExpired ? "Upgrade Workspace" : "Manage Plan"}
        </Link>
      </div>
    )}
    </>
  );
}
