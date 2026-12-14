# Completed Upgrades Log

> Newest entries go at the top (`Date | Feature/Fix | Files Modified`).

- **2026-12-14 | Mandatory Per-Login 2FA (Zoho OneAuth TOTP + Account-Locked Mobile OTP), Technical Super-Admin Parity & Self-Service Forgot Password**
  Added 2FA & OTP fields on `User` in `prisma/schema.prisma` (`twoFactorEnabled`, `twoFactorSecret`, `twoFactorPhone`, `loginOtpHash`, `loginOtpExpiresAt`, `loginOtpAttempts`, `resetOtpHash`, `resetOtpExpiresAt`, `resetOtpAttempts`); granted `technical@standardroofs.in` full `SUPER_ADMIN` parity across `auth.ts`, `rbac.ts`, `tenant.ts`, `/api/auth/me`, and `/settings`; implemented `src/lib/twoFactor.ts` with official account-locked mobile bindings (`96864 75787` for `info@`/`superadmin@`, `63821 21634` for `technical@`, `86084 75737` for `accounts@`, `86084 75767` for `hr@`, `86084 75799` for `seniormanager@`, `86084 75790` for `manager@`), RFC 6238 TOTP verification, and SMS/Email OTP dispatch; built `/api/auth/login` (2FA challenge), `/api/auth/verify-2fa`, `/api/auth/2fa-setup`, `/api/auth/forgot-password`, and `/api/auth/reset-password`; updated `/login` with browser autofill, 2-step Zoho OneAuth/OTP verification + QR pairing, and 3-step Forgot Password recovery; added `TwoFactorSecurityTab.tsx` in `/settings`.
  Files: `prisma/schema.prisma`, `src/lib/twoFactor.ts`, `src/lib/auth.ts`, `src/lib/rbac.ts`, `src/lib/tenant.ts`, `src/middleware.ts`, `src/app/api/auth/login/route.ts`, `src/app/api/auth/verify-2fa/route.ts`, `src/app/api/auth/2fa-setup/route.ts`, `src/app/api/auth/forgot-password/route.ts`, `src/app/api/auth/reset-password/route.ts`, `src/app/api/auth/me/route.ts`, `src/app/login/page.tsx`, `src/components/settings/TwoFactorSecurityTab.tsx`, `src/app/settings/page.tsx`

- **2026-12-14 | Highlighted `+ Add New Work Status` & `+ Add New Site` Dropdowns, Per-Category Roster Active/Leave/Relieved Counts & Active-Only Attendance Grid**
  Added highlighted `+ Add New Work Status...` (persisted in `localStorage`) and highlighted `+ Add New Site...` across `/attendance` dropdowns; updated `RosterManagerDrawer.tsx` to display per-category `All / Active / On Leave / Relieved` counts for Office Staff, Tamil Labour, Hindi Crew, and Contractors (with contractor deduplication); enforced strict `isActive: true` + `employmentStatus: "ACTIVE"` filtering for employees and `status: "ACTIVE", active: true` for contractors in `/api/attendance` so only active people appear in Attendance.
  Files: `src/app/attendance/page.tsx`, `src/components/workforce/RosterManagerDrawer.tsx`, `src/app/api/attendance/route.ts`

- **2026-12-14 | Fixed-Monthly Salary Pro-ration in Dossier/Reports, Contractor Modal Scroll + Add New Site, Total vs Currently Active Labours & Contractors Roster**
  Fixed `EmployeeMultiYearDossierModal.tsx` and `/api/attendance/history` so fixed-monthly Office Staff (`payCycle !== "DAILY"`, e.g. Sri Manikandan ₹18,000/mo) pro-rate by actual working days in the month (`₹18,000 / 27 = ₹666.67/day` -> `12d = ₹8,000`) instead of falling back to legacy `dailyWage = 850` or `/26`; wrapped Contractor Day Cell modal in `ViewportPortal` with `max-h-[90vh] overflow-y-auto` and added `siteOptions` + `+ Add New Site...` inline creation; split `/people` summary bar into `Total Labours` vs `Currently Active Labours` (`isActive && employmentStatus === "ACTIVE"`); added `Contractors` tab and status toggling to `RosterManagerDrawer.tsx` & `/api/attendance`.
  Files: `src/app/api/attendance/history/route.ts`, `src/components/attendance/EmployeeMultiYearDossierModal.tsx`, `src/app/attendance/page.tsx`, `src/app/api/labour/route.ts`, `src/app/people/page.tsx`, `src/components/workforce/RosterManagerDrawer.tsx`, `src/app/api/attendance/route.ts`

- **2026-12-14 | Persistent KYC Storage & 404 Recovery, Office Staff Roster/Report Separation & Full Official Payslip Details + Dynamic LOP**
  Persisted KYC uploads to `<repo-root>/uploads/kyc` outside `.next/standalone`, preserved `uploads/` in `deploy/deploy-sr-books.sh`, returned `{ success: false, missingFile: true }` 404 JSON on missing files, and replaced `alert()` in `WorkerKycProfileDrawer.tsx` & `/people` with an in-app banner/modal offering immediate Re-upload/Replace; fixed `RosterManagerDrawer.tsx` so `SRE-`/`OFFICE_STAFF` classify under Office Staff instead of Hindi Crew; separated Office Staff vs. Labour report titles/columns (`In / Out Time`, `Permission / OT`, hiding Morning/Evening/Split Site columns & zero incentives) in `EmployeeMultiYearDossierModal.tsx` and `/api/attendance/history`; populated full employee profile details (DOJ, Mobile, Masked Bank A/C, PAN/Aadhaar last-4, Pay Basis) and dynamic Paid Days / LOP calculation on `BrandedPayslip.tsx` & `/api/payroll`.
  Files: `src/lib/uploadPaths.ts`, `src/app/api/upload/kyc/route.ts`, `src/app/api/files/[...path]/route.ts`, `deploy/deploy-sr-books.sh`, `src/components/labour/WorkerKycProfileDrawer.tsx`, `src/app/people/page.tsx`, `src/components/workforce/RosterManagerDrawer.tsx`, `src/app/api/attendance/history/route.ts`, `src/components/attendance/EmployeeMultiYearDossierModal.tsx`, `src/app/api/payroll/route.ts`, `src/components/payroll/BrandedPayslip.tsx`, `src/app/payroll/page.tsx`

- **2026-12-12 | Site-Wise Contractor Teams Breakdown, Top-Right Close Button, Contractor Site Value/Paid/Balance & Labour Report Cleanup**
  Added Contractor Teams (team name, team lead, members/man-days, total site amount, given so far, balance) to `GET /api/attendance/site-report` and `SiteSpendReportModal.tsx` (including Preview/Excel/A4 export) and pinned the modal close (`X`) button to the top-right; added Total Site Value, Amount Given So Far & Balance Remaining for Contractor Teams in `/people` and `/api/labour`; removed Current Site from the Labour Report preview/PDF (`EmployeeMultiYearDossierModal.tsx`).
  Files: `src/app/api/attendance/site-report/route.ts`, `src/components/attendance/SiteSpendReportModal.tsx`, `src/components/attendance/EmployeeMultiYearDossierModal.tsx`, `src/app/people/page.tsx`, `src/app/api/labour/route.ts`, `src/app/api/labour/[id]/route.ts`

- **2026-12-12 | Spotlight 1-Click Photo Upload, Multi-Year Extension (2025–2035) & Bottom Summary Totals with Per-Day Advances/OT**
  Added 1-click camera photo upload/replace on `/people` Spotlight avatar; extended workforce & FY selectors through 2035 across `workforceYears.ts`, attendance history/export/settings, `my-attendance`, `labour/reports`, and `Header.tsx`; moved `ReportPreviewModal` summary KPIs below the data table (both in-app and Clean A4 PDF) and mapped `advancesList` + OT + Cost-to-Company into `EmployeeMultiYearDossierModal.tsx` rows and bottom totals.
  Files: `src/lib/workforceYears.ts`, `src/app/people/page.tsx`, `src/components/common/ReportPreviewModal.tsx`, `src/components/attendance/EmployeeMultiYearDossierModal.tsx`, `src/app/api/attendance/history/route.ts`, `src/app/api/labour/reports/route.ts`, `src/app/my-attendance/page.tsx`, `src/components/attendance/AttendanceSettingsModal.tsx`, `src/components/attendance/UniversalAttendanceExportModal.tsx`, `src/components/layout/Header.tsx`

- **2026-12-12 | Safe Blob View & Download in Worker KYC Drawer (Prevent Broken .json Downloads)**
  Replaced direct `<a download>` links in `WorkerKycProfileDrawer.tsx` with `handleSafeFileAction` so View/Download checks the server response first, downloads with the proper extension via Blob URL, and shows a clear re-upload prompt if an older pre-fix file was wiped during an earlier deployment.
  Files: `src/components/labour/WorkerKycProfileDrawer.tsx`

- **2026-12-12 | Permanent Root KYC Storage Outside Standalone & Graceful Document Viewer**
  Added `src/lib/uploadPaths.ts` so `POST /api/upload/kyc`, `GET /api/files/[...path]`, and `GET /api/labour/[id]/dossier` resolve the true repository root outside `.next/standalone` (preventing `deploy-sr-books.sh` rebuilds from wiping uploaded KYC files), added URI-decoded lookup + R2 dossier fallback, added `View` / `Download` buttons to Edit Employee KYC fields, and added a clean missing-file notice in `/people` document preview modal.
  Files: `src/lib/uploadPaths.ts`, `src/app/api/upload/kyc/route.ts`, `src/app/api/files/[...path]/route.ts`, `src/app/api/labour/[id]/dossier/route.ts`, `src/app/people/page.tsx`

- **2026-12-12 | SafeAvatar Fallback for Broken Profile Photos & Persistent Local KYC Upload Path**
  Added `SafeAvatar.tsx` with automatic `onError` fallback to clean initials badges across `/people` (table, cards, spotlight, edit modal) and `WorkerKycProfileDrawer.tsx` so missing/404 `photoUrl` files never show broken image icons; updated `POST /api/upload/kyc` to also persist local uploads in `uploads/kyc/` outside `.next/standalone/public` so deployments never wipe uploaded files.
  Files: `src/components/ui/SafeAvatar.tsx`, `src/app/people/page.tsx`, `src/components/labour/WorkerKycProfileDrawer.tsx`, `src/app/api/upload/kyc/route.ts`

- **2026-12-12 | Labour Dossier Custom Date Range, Month Selector & Cross-Year Specific-Day Filtering**
  Added `Custom` date range (`From` – `To`) and direct `Month (Jan–Dec)` selector to `EmployeeMultiYearDossierModal.tsx`, and updated `computePeriodData` to scan all years for `Day` and `Custom` ranges so Preview & Export (`.xlsx` / Clean A4 PDF) always exports the exact selected period.
  Files: `src/components/attendance/EmployeeMultiYearDossierModal.tsx`

- **2026-12-12 | Labour-Friendly Dossier (FY/Month/15-Day/Day, Site, Wages, Conditional Incentive, Advances), Site Live Status & Office Roster**
  Removed `Total Days`/`Sundays`/`Org Working Days` from `EmployeeMultiYearDossierModal.tsx` and added `Day`/`1–15`/`16–End`/`Month`/`FY 2026–27` drill-down with `Days Worked`, `Currently Assigned` & `Past Sites`, `Per-Day Wage`, `Earned Wages`, conditional `Incentive` (shown only when > 0), date-wise `Advances Deducted`, `Net Payable`, `Total Cost to Company`, and live Date-by-Date table (`history/route.ts`); added `currentSite` live deployment status in `site-report/route.ts` & `SiteSpendReportModal.tsx`; separated Office vs Total Labours active counts in `/people` and added Office Staff (`SRE-`) to `RosterManagerDrawer.tsx`.
  Files: `src/app/api/attendance/history/route.ts`, `src/components/attendance/EmployeeMultiYearDossierModal.tsx`, `src/app/api/attendance/site-report/route.ts`, `src/components/attendance/SiteSpendReportModal.tsx`, `src/app/people/page.tsx`, `src/components/workforce/RosterManagerDrawer.tsx`

- **2026-12-12 | 12-Point Attendance, Site-Wise, Dual-Approval, Office Status, KYC Viewer & Report Preview Upgrade**
  Fixed Export modal clipping (`UniversalAttendanceExportModal.tsx`), added clean `#sr-print-sheet` `@media print` A4 formatting (`globals.css` + `ReportPreviewModal.tsx`), deduplicated site names (`siteNormalization.ts`), added fixed/locked site start dates + fixed `Currently Working` vs `Previously Worked` (`site-report/route.ts`, `sites/route.ts`, `SiteSpendReportModal.tsx`), wired HR Excel/update instant notifications + mandatory Manager & Senior Manager dual approval (`attendanceApproval.ts`, `approval/route.ts`, `historical-import/route.ts`, `attendance/route.ts`, `Header.tsx`, `attendance/page.tsx`), enabled Office `On Leave`/`Archived` filters + multi-root KYC file serving & in-app PDF/Image viewer/download (`files/[...path]/route.ts`, `labour/[id]/route.ts`, `people/page.tsx`), wired mandatory Preview-before-Download across `/attendance`, `/people`, `/people/reports`, and `/payroll`, and upgraded `EmployeeMultiYearDossierModal.tsx` with Day/15-Day/Month/FY (`Apr 2026–Mar 2027`) drill-down & export.
  Files: `src/app/globals.css`, `src/components/common/ReportPreviewModal.tsx`, `src/components/attendance/UniversalAttendanceExportModal.tsx`, `src/lib/siteNormalization.ts`, `src/app/api/attendance/sites/route.ts`, `src/app/api/attendance/site-report/route.ts`, `src/components/attendance/SiteSpendReportModal.tsx`, `src/lib/attendanceApproval.ts`, `src/app/api/attendance/approval/route.ts`, `src/app/api/historical-import/route.ts`, `src/app/api/attendance/route.ts`, `src/components/layout/Header.tsx`, `src/app/attendance/page.tsx`, `src/app/api/files/[...path]/route.ts`, `src/app/api/labour/[id]/route.ts`, `src/app/people/page.tsx`, `src/app/people/reports/page.tsx`, `src/app/payroll/page.tsx`, `src/components/attendance/EmployeeMultiYearDossierModal.tsx`

- **2026-12-12 | AureusERP Modules Ported Natively (CRM, Project Tasks, Maintenance Tickets, Recruitment ATS & Fabrication BOM)**
  Converted core AureusERP modules into SR-Books' Next.js 15 + Prisma + Neon PostgreSQL stack with zero conflict: added `CrmLead`, `ProjectTask`, `MaintenanceTicket`, `JobOpening`, `JobApplicant`, `BillOfMaterials`, `BomLine`, and `ManufacturingOrder` in `prisma/schema.prisma`, created tenant-scoped/RBAC/no-cache API routes (`/api/crm`, `/api/tasks`, `/api/maintenance`, `/api/recruitment`, `/api/manufacturing`) including 1-click Lead -> Site and Candidate -> `SRE-`/`SRL-` Hire, built 5 UI pages (`/crm`, `/tasks`, `/maintenance`, `/recruitment`, `/manufacturing`) with `useCrossAccountRefresh`, and wired `middleware.ts` + `Sidebar.tsx`.
  Files: `prisma/schema.prisma`, `src/middleware.ts`, `src/components/layout/Sidebar.tsx`, `src/app/api/crm/route.ts`, `src/app/api/tasks/route.ts`, `src/app/api/maintenance/route.ts`, `src/app/api/recruitment/route.ts`, `src/app/api/manufacturing/route.ts`, `src/app/crm/page.tsx`, `src/app/tasks/page.tsx`, `src/app/maintenance/page.tsx`, `src/app/recruitment/page.tsx`, `src/app/manufacturing/page.tsx`

- **2026-12-12 | Canonical 7-Account Sync, Split-Site Persistence, Super Admin Audit Badges, Ajay Contractor Migration & Deploy Hardening**
  Unified all 7 `@standardroofs.in` accounts (including `info@standardroofs.in`) onto the canonical `Standard Roofs` `Company` with shadow-company deduplication, `no-store`/`Pragma: no-cache` API headers, and 15s/focus `useCrossAccountRefresh` across `/attendance`, `/people`, `/people/reports`, `/people/org-chart`, and `/payroll`; fixed `POST`/`PATCH`/`GET /api/attendance` split-site persistence (`site`, `eveningSite`, `isSplitDay`); added `resolveActorRoleLabel` + Super Admin/MD badges + audit logging across attendance/labour/advances/payroll mutations; added idempotent `Ajay`/`SRL-006` -> `CONTRACTOR` migration; hardened `/api/health` and `deploy/deploy-sr-books.sh`.
  Files: `src/lib/tenant.ts`, `src/lib/auth.ts`, `src/lib/noCache.ts`, `src/hooks/useCrossAccountRefresh.ts`, `src/lib/attendanceActivity.ts`, `src/lib/ajayContractorMigration.ts`, `scripts/convert-ajay-contractor.ts`, `src/app/api/auth/google/callback/route.ts`, `src/app/api/auth/me/route.ts`, `src/app/api/attendance/route.ts`, `src/app/api/attendance/audit/route.ts`, `src/app/api/labour/route.ts`, `src/app/api/labour/[id]/route.ts`, `src/app/api/labour/org-chart/route.ts`, `src/app/api/advances/route.ts`, `src/app/api/advances/[id]/route.ts`, `src/app/api/payroll/approve/route.ts`, `src/app/api/payroll/reopen/route.ts`, `src/app/api/health/route.ts`, `src/app/attendance/page.tsx`, `src/app/people/page.tsx`, `src/app/people/reports/page.tsx`, `src/app/people/org-chart/page.tsx`, `src/app/payroll/page.tsx`, `deploy/deploy-sr-books.sh`

- **2026-12-11 | Full Workforce/Salary/HR-Master Access for All 6 Internal Accounts & 3-Tab HR Master Settings**
  Added `isInternalWorkforceFullAccessEmail` in `src/lib/auth.ts` granting all 6 `@standardroofs.in` accounts full permissions for `labour`, `advances`, `reports`, `approvals`, `esign`, and `settings.view` (`/settings?tab=hr-master`); unmasked `dailyWage`/`monthlySalary` in `/api/labour`, `/api/labour/[id]`, `/people`, and `/payroll` so Edit pre-fills real DB wages; restricted `Company & GST Settings` tab to `SUPER_ADMIN`, kept `/settings?tab=hr-master` in the `hr_payroll` Sidebar workspace, and split `EmployeeHrMasterTab.tsx` into Office Staff, Tamil Labours, and Hindi Labours tabs.
  Files: `src/lib/auth.ts`, `src/app/api/labour/route.ts`, `src/app/api/labour/[id]/route.ts`, `src/app/people/page.tsx`, `src/app/payroll/page.tsx`, `src/app/settings/page.tsx`, `src/components/settings/EmployeeHrMasterTab.tsx`, `src/components/layout/Sidebar.tsx`

- **2026-12-11 | Dynamic Canonical Company Resolution & `ensureStandardRoofsUsersUnified` Sync**
  Added `resolveCanonicalStandardRoofsCompanyId` and `ensureStandardRoofsUsersUnified` in `src/lib/tenant.ts` and wired them into `/api/auth/login`, `/api/auth/me`, and `getActiveTenantContext` so all 6 `@standardroofs.in` internal accounts (`superadmin`, `accounts`, `hr`, `technical`, `seniormanager`, `manager`) automatically unify onto Super Admin's exact canonical `Company` row and overwrite stale `sr_active_company` cookies.
  Files: `src/lib/tenant.ts`, `src/app/api/auth/login/route.ts`, `src/app/api/auth/me/route.ts`

- **2026-12-11 | Canonical Standard Roofs Unification, Split-Site Spend Badges & Zero-Cache Workforce APIs**
  Added `isInternalStandardRoofsEmail` and `ensureCanonicalStandardRoofsAccess` across `tenant.ts`, `/api/auth/login`, `/api/auth/google/callback`, and `/api/auth/me` so all `@standardroofs.in` accounts resolve to the single canonical `standard-roofs` company; deduplicated `GET /api/labour` by `employeeCode`; added `Split Day (AM → PM)` and `0.5d AM` / `0.5d PM` badges in `SiteSpendReportModal.tsx`; enforced `Cache-Control: no-store, no-cache, must-revalidate` on `/api/labour`, `/api/attendance`, `/api/labour/reports`, and `/api/payroll`.
  Files: `src/lib/tenant.ts`, `src/app/api/auth/login/route.ts`, `src/app/api/auth/google/callback/route.ts`, `src/app/api/auth/me/route.ts`, `src/app/api/labour/route.ts`, `src/app/api/attendance/route.ts`, `src/app/api/labour/reports/route.ts`, `src/app/api/payroll/route.ts`, `src/components/attendance/SiteSpendReportModal.tsx`

- **2026-12-11 | Per-Day Office Staff Pay (Gowri SRE-009 ₹1,000/day) & Contractor Team Day-by-Day Dossier**
  Added `Pay Basis / Salary Type` (`MONTHLY` vs `DAILY`) to Office Staff add/edit in `/people` & `/api/labour`, implemented `isDailyRateEmployee` across `payrollAttendanceSync.ts`, `/api/payroll`, and `/payroll` so per-day office staff calculate `dailyWage × payableDays` (`Gowri SRE-009 = ₹1,000/day`), and populated `dailyRecords`, `present`, `absent`, `payableDays`, and `crewLabel` for Contractor Teams in `/api/attendance/history` and `EmployeeMultiYearDossierModal.tsx`.
  Files: `src/lib/payrollAttendanceSync.ts`, `src/app/api/payroll/route.ts`, `src/app/payroll/page.tsx`, `src/app/api/labour/route.ts`, `src/app/people/page.tsx`, `src/app/api/attendance/history/route.ts`, `src/components/attendance/EmployeeMultiYearDossierModal.tsx`

- **2026-12-11 | Split-Site Persistence & Full Cross-Module Attendance/Reports Sync Audit**
  Fixed split-site (`morningSite`/`eveningSite`) persistence & clearing in `POST /api/attendance` and `src/app/attendance/page.tsx` optimistic state; added `morningSite`, `eveningSite`, `isSplitDay`, `permissionMinutes`, and `payableDays` to `/api/attendance/history` and rendered `Morning → Evening` with `cache: "no-store"` in `EmployeeMultiYearDossierModal.tsx`; aligned `/api/labour/reports` `permissionMinutes`, split-site deduplication, and `payableDays` (`L = 0.0`, `PL = 1.0`, `H = 0.5`, `P/1H = 1.0`) with Payroll; added `→` fallback splitting in `/api/attendance/site-report`.
  Files: `src/app/api/attendance/route.ts`, `src/app/attendance/page.tsx`, `src/app/api/attendance/history/route.ts`, `src/components/attendance/EmployeeMultiYearDossierModal.tsx`, `src/app/api/labour/reports/route.ts`, `src/app/api/attendance/site-report/route.ts`

- **2026-12-11 | RBAC Full Advances Module Access for HR Manager & Manager**
  Added `resolveEffectivePermissions` in `src/lib/auth.ts` and wired it into `hasModulePermission`, `/api/auth/me`, and `/api/auth/login` so `HR_MANAGER` plus `hr@standardroofs.in` and `manager@standardroofs.in` always receive full `advances` (`view`, `create`, `edit`, `approve`) permissions in both session/middleware checks and `/api/auth/me` (`permissions` & `modules`).
  Files: `src/lib/auth.ts`, `src/app/api/auth/me/route.ts`, `src/app/api/auth/login/route.ts`

- **2026-12-11 | Extended Attendance Years & FY Selector, Leadership-Only Manager Filter, Compact People Layout & Live Attendance Analytics**
  Expanded `/attendance` year selector to `2024–2036`, added `2027-28` through `2031-32` in `Header.tsx` FY selector, filtered Reporting Manager dropdowns in `/people` (`Senior Manager`, `Manager`, `Supervisor` for field/contractor segments; leadership-only for Office), tightened `/people` vertical spacing, and replaced hardcoded `Show Analytics` mock data in `/attendance` with live DB-computed attendance rate, pending/unmarked counts, OT/permissions, workforce strength, and category comparison bars.
  Files: `src/app/attendance/page.tsx`, `src/components/layout/Header.tsx`, `src/app/people/page.tsx`

- **2026-12-10 | Default Payroll Register to Earned Till Today (Live So-Far Pay)**
  Defaulted `/payroll` `registerMode` to `"accrued"` (`Earned Till Today (Live Accrual)`) so `Earned Gross` shows actual days worked pay (e.g. `9d pay` = `₹5,000` for Adhi) by default, with `Full Month` shown beneath and `So Far (Nd)` shown even in `Payday Projected` mode.
  Files: `src/app/payroll/page.tsx`

- **2026-12-10 | Pure Payroll So-Far Math (No Unapproved Prev Bal Leak) & Dec 1–10 Attendance Sync**
  Stopped pulling unapproved/DRAFT prior payroll runs into `lastMonthBalance` (`computePreviousCycleBalanceMap`), kept `soFarNet`/`earnedNetToday` 100% pure current-month earned pay with verified prior due shown separately, and added idempotent `scripts/sync-dec-2026-attendance.ts` syncing Dec 1–10 Office Staff, Tamil Labours, Hindi Crew & Contractors into `local-dev`.
  Files: `src/lib/payrollAttendanceSync.ts`, `src/app/api/payroll/route.ts`, `src/app/payroll/page.tsx`, `scripts/sync-dec-2026-attendance.ts`

- **2026-12-10 | Payroll Auto-Unmask, MD & HR Cash Readiness, 5-Year Months, Separate Monthly Reports & People Advance Search**
  Auto-unmasked `/payroll` salaries by default for `SUPER_ADMIN`/`MANAGING_DIRECTOR`/`ADMIN`/`HR_MANAGER`, displayed side-by-side `So Far Pay` (live attendance accrual) & `Total Projected Pay`, added the **MD & HR Payroll Cash Readiness (So Far Till Today)** banner + `combinedSummary`/`officeReportItems`/`labourReportItems` in `/api/payroll`, defaulted month to current IST month with +60 months (5 years) grouped by year, upgraded Monthly Summary Sheet into separate Office Team & Labours/Crew reports with Excel/Print export, and fixed `₹₹` double-rupee typo + added search/filter pills/totals in `/people` Advance Ledger.
  Files: `src/app/people/page.tsx`, `src/app/api/payroll/route.ts`, `src/app/payroll/page.tsx`

- **2026-12-10 | People Advance Ledger & Carry-Forward, Live Workforce Reports Sync & Color-Coded Activity Logs**
  Added Advance Management & Carry-Forward Ledger view + Spotlight date-wise history & Carry-Forward toggle in `/people` (supporting `CARRY_FORWARD` in `/api/advances` & `/api/advances/[id]`); fixed `/api/labour/reports` to match short (`P`/`H`/`1H`/`PL`/`A`/`L`) and long attendance codes plus `totalPermHours` & `approvedOtHours`, upgraded `/people/reports` with vibrant color-coded chips, Perm/OT pills, and multi-segment progress bars; color-coded `/attendance` Recent Activity & Who Changed What logs by actor palette and action type.
  Files: `src/app/api/advances/route.ts`, `src/app/api/advances/[id]/route.ts`, `src/app/people/page.tsx`, `src/app/api/labour/reports/route.ts`, `src/app/people/reports/page.tsx`, `src/app/attendance/page.tsx`

- **2026-12-10 | Org Chart Fit-to-Screen SVG Connector Alignment Fix**
  Removed `transition-transform duration-200` on `treeInnerRef` so `recomputeConnectors` measures `getBoundingClientRect()` at the settled `zoom` scale instead of mid-CSS-transition (preventing SVG connector lines from shifting right on Fit/Zoom), and accounted for `px-24` (`192px`) padding in `fitToScreen`.
  Files: `src/app/people/org-chart/page.tsx`

- **2026-12-10 | Ravi `SR-CTO` Owner Code & `/api/users` Company-Access Visibility Fix**
  Migrated Ravi's code from `SRE-014` to `SR-CTO` across `applyStandardRoofsHierarchyAndBirthdays`, `/people/org-chart`, and local DB so no `SRE-` employee ID appears for Ravi; updated `GET`/`PUT /api/users` to include and upsert `UserCompanyAccess` for users with empty `companyAccess` rows matching `defaultCompanyId`.
  Files: `src/app/api/labour/org-chart/route.ts`, `src/app/people/org-chart/page.tsx`, `src/app/api/users/route.ts`

- **2026-12-10 | Granular Workspace Permissions & Attendance Approval Flow for 5 Role Logins**
  Configured exact workspace permissions (`Accounts` full on finance/view-only elsewhere, `HR` full on HR&Payroll/view-only elsewhere, `Technical` Super Admin, `Senior Manager` view+approve across modules, `Manager` HR full + view+approve elsewhere), updated `/api/attendance/approval` + `/attendance` UI + `attendanceActivity.ts` notifications so HR submits attendance and Senior Manager/Manager review & approve.
  Files: `src/middleware.ts`, `src/app/api/attendance/approval/route.ts`, `src/lib/attendanceActivity.ts`, `src/app/attendance/page.tsx`

- **2026-12-10 | Owner Status for Ravi/CEO, Org Chart Roles & Granular RBAC Permission Enforcement**
  Marked Ravi (`SRE-014` CTO) and Prabhakaran T (`SR-CEO` CEO) as Owners across Standard People (`isOwnerPerson`, hiding Employment Status toggles and guarding `PATCH /api/labour`); updated Org Chart roles/badges for Sri Manikandan (`Team Lead - Technical Team & AI Project Lead`), Periyasamy (`Project Lead & Accountant`), Adhi & Kavinkumar (`AI Engineer`), Kaviya (`AI Engineer & Inventory Management`), Monika (`HR`), and Sabari (`Digital Marketer`); removed hardcoded `HR_MANAGER` middleware/Sidebar bypasses so `User.permissions` strictly controls route, dashboard, and sidebar visibility.
  Files: `src/lib/workforceOrg.ts`, `src/app/people/page.tsx`, `src/app/api/labour/route.ts`, `src/app/api/labour/org-chart/route.ts`, `src/app/people/org-chart/page.tsx`, `src/middleware.ts`, `src/components/layout/Sidebar.tsx`, `src/app/page.tsx`, `src/app/users/page.tsx`

- **2026-12-09 | Org Chart Viewport Scroll, Top Clearance, True Scaled Wrapper & Pan Isolation**
  Removed `justify-center` negative-scroll overflow bug on `/people/org-chart`, added `px-24 pt-12 pb-20` + `scroll-mt-24` clearance below the sticky toolbar so `CEO` + `CTO` cards are never clipped, wrapped `treeInnerRef` (`origin-top-left`) in a `ResizeObserver`-measured spacer `div` (`width: w * zoom`, `height: h * zoom`) with `mx-auto` and programmatic `centerCanvas` scroll centering, added `Expand All / Collapse Field Crews` toggle, and standardized card width to `w-[230px]` with background click-and-drag panning.
  Files: `src/app/people/org-chart/page.tsx`

- **2026-12-09 | Org Chart Partner CEO+CTO Bridge, Dynamic SVG Connectors, Readable 85% Scale & Executive Workforce Reports**
  Redesigned `/people/org-chart` with readable 85% default zoom (`100%`/`Fit`/`Center`/`+`/`-`), dynamic SVG orthogonal/dashed connectors via `getBoundingClientRect()`, side-by-side Co-Executive Partners (`Prabhakaran T` CEO ↔ `Ravi` CTO) bridge, dual reporting (`Sivakumar` + `Gowri`) on Field Workforce & Contractor branches, and glassmorphic executive cards; upgraded `/people/reports` with interactive Quick Alerts & Top Sites strip, Attendance Day Chips (`P`/`H`/`1H`/`PL`/`A`/`L`), Payable Days badge, Sites/Advances pills, `NO RUN` status badge, and `Executive Table` vs `Worker Cards Grid` layout toggle.
  Files: `src/app/api/labour/org-chart/route.ts`, `src/app/people/org-chart/page.tsx`, `src/app/people/reports/page.tsx`

- **2026-12-09 | Org Chart Auto-Sync (Ravi CTO + Thiyagu), Visual Workforce Reports, Drag-Drop Isolation & Birthday Celebrations**
  Added idempotent auto-sync on `GET /api/labour/org-chart` for `STANDARD_ROOFS` (force-creating/linking `Ravi` `SRE-014` CTO, `Thiyagu` `SRE-001` Supervisor under Sivakumar + Gowri, `Sri Manikandan` `SRE-006` directly under `SR-CEO`, and seeding employee birthdays); upgraded `/people/reports` with visual Attendance Distribution bar, Payable vs. Worked comparison, Advance/Payout meters, and avatar badges; fixed `/people/org-chart` drag-and-drop isolation from canvas panning, sticky action bar, custom role + DOB in `+ Add Person / Role`; added `BirthdayCelebrationBanner` (confetti/sparkle animation + `Preview Birthday Wish`) on `/people`, `/people/org-chart`, and `Header.tsx` bell dropdown.
  Files: `src/lib/workforceOrg.ts`, `src/app/api/labour/org-chart/route.ts`, `src/app/people/org-chart/page.tsx`, `src/app/people/reports/page.tsx`, `src/app/people/page.tsx`, `src/components/workforce/BirthdayCelebrationBanner.tsx`, `src/components/layout/Header.tsx`

- **2026-12-09 | Attendance Clean-up, Complete People Reporting Manager, Executive Workforce Reports & Org Chart Auto-Fit/Add Branch**
  Removed `Show Wages` button and wage display from `/attendance`; added explicit `Reporting to:` / `Also reports to:` + inline Primary/Secondary manager editing across all 4 tabs, Cards view, Spotlight, and Edit modal in `/people` (and contractor linkage in `/api/labour`); overhauled `/people/reports` with executive hero header, 5 accent KPI cards, stacked attendance bars, and status pills; upgraded `/people/org-chart` with auto-fit on load, `Center`, gradient role headers, `+ Add Branch` (`PUT /api/labour/org-chart`), and updated `Apply Standard Roofs Hierarchy` (`Sri Manikandan` `SRE-006` -> `CEO` `SR-CEO`; `Ravi` `SRE-014` -> `CTO` under `CEO`; `Gowri` -> `CEO` + `CTO`; `Sivakumar` -> `Gowri` + `CTO`).
  Files: `src/app/attendance/page.tsx`, `src/app/api/labour/route.ts`, `src/app/people/page.tsx`, `src/app/people/reports/page.tsx`, `src/app/api/labour/org-chart/route.ts`, `src/app/people/org-chart/page.tsx`

- **2026-12-09 | Neon Tenant DB Provisioning, Clean Trial Dashboard, Drag-and-Drop Org Chart (CEO + CTO Ravi) & People Reporting Manager**
  Added `Company.tenantDbUrl` / `Company.neonBranchId` + `EmployeeOrLabour.secondaryManagerId` in `prisma/schema.prisma`; added `src/lib/tenantDb.ts` (`getTenantPrisma` & Neon branch provisioning for new Google/Create-Account signups); removed remaining ICICI/Erode/Member hardcoded strings on non-Standard Roofs dashboards & `Header.tsx`; ensured trial `SUPER_ADMIN` permissions + `pointer-events-none` on `Sidebar.tsx` active pill; upgraded `/people/org-chart` with drag-and-drop reassignment, `+ Add Person / Role` modal, Fit-to-Screen, CTO `Ravi` (`SRE-014`), and dual reporting (`Gowri` -> CEO + CTO, `Sivakumar` -> Gowri + CTO, `Sri Manikandan` -> Sivakumar + Gowri); added **Reporting Manager** column and inline assign in `/people`.
  Files: `prisma/schema.prisma`, `src/lib/tenantDb.ts`, `src/lib/tenant.ts`, `src/app/api/auth/register/route.ts`, `src/app/api/auth/google/callback/route.ts`, `src/app/api/auth/me/route.ts`, `src/app/page.tsx`, `src/components/dashboard/HomeVisualDashboard.tsx`, `src/components/layout/Header.tsx`, `src/components/layout/Sidebar.tsx`, `src/app/api/labour/route.ts`, `src/app/api/labour/org-chart/route.ts`, `src/app/people/org-chart/page.tsx`, `src/app/people/page.tsx`

- **2026-12-09 | Self-Serve Trial Signup (>12-Char Password) & Dynamic OAuth Redirect Host**
  Added self-serve `Create Account (7-Day Trial)` on `/login` and `POST /api/auth/register` enforcing passwords strictly > 12 chars (13+, upper, lower, number, special) and provisioning an isolated 7-day `TRIAL` `Company` with `SUPER_ADMIN` role; updated `/api/auth/google` and `/api/auth/google/callback` to dynamically match `x-forwarded-host` when `GOOGLE_REDIRECT_URI` host differs.
  Files: `src/app/api/auth/register/route.ts`, `src/app/login/page.tsx`, `src/middleware.ts`, `src/app/api/auth/google/route.ts`, `src/app/api/auth/google/callback/route.ts`

- **2026-12-09 | Multi-Tenant Isolation, Trial Enforcement, HR Analytics, Workforce Reports, Org Chart Hierarchy & UI Polish**
  Hardened fail-closed multi-tenant isolation (`src/lib/tenant.ts`, `/`, `/api/search`, legacy GET guards, Google OAuth `SUPER_ADMIN` trial workspace provisioning, `enforceTrialWriteAccess` 402 gates + trial banner); replaced `/people` placeholder analytics with live DB HR metrics + KYC/policy/milestone stats and separated Workforce Edit from `/settings` `Employee & HR Master` tab; fixed `HistoricalExcelImportModal` viewport clipping; upgraded `/people/reports` with Worker/Month/Year views; added `CEO` + Standard Roofs hierarchy preset & collapsible field/contractor branches in `/people/org-chart`; fixed Sidebar longest-href active highlight and polished Header/Attendance/People/ViewportPortal responsive layout.
  Files: `src/lib/tenant.ts`, `src/lib/trial.ts`, `src/lib/rbac.ts`, `src/lib/auth.ts`, `src/app/api/auth/google/callback/route.ts`, `src/app/api/auth/me/route.ts`, `src/app/api/billing/trial-status/route.ts`, `src/app/page.tsx`, `src/components/dashboard/HomeVisualDashboard.tsx`, `src/app/api/search/route.ts`, `src/app/api/labour/route.ts`, `src/app/api/labour/reports/route.ts`, `src/app/api/labour/org-chart/route.ts`, `src/app/people/page.tsx`, `src/app/people/reports/page.tsx`, `src/app/people/org-chart/page.tsx`, `src/app/settings/page.tsx`, `src/components/settings/EmployeeHrMasterTab.tsx`, `src/components/payroll/HistoricalExcelImportModal.tsx`, `src/components/layout/Header.tsx`, `src/components/layout/Sidebar.tsx`, `src/components/ui/ViewportPortal.tsx`, `src/app/attendance/page.tsx`, plus trial-write guards on mutation API routes.

- **2026-12-08 | Org Chart Top-Down Tree + Inline Assign & 7-Day Trial Schema/API**
  Upgraded `/people/org-chart` to a top-down tree with connector lines, zoom/fit, collapse/expand, search, inline `reportingManagerId` assignment (`PATCH /api/labour/org-chart`), and an Unassigned Manager drawer; added `Company.planStatus`/`trialEndsAt`, `src/lib/trial.ts`, `GET /api/billing/trial-status`, and 7-day trial provisioning in `GET /api/auth/google/callback`.
  Files: `prisma/schema.prisma`, `src/app/api/labour/org-chart/route.ts`, `src/app/people/org-chart/page.tsx`, `src/app/api/auth/google/callback/route.ts`, `src/lib/trial.ts`, `src/app/api/billing/trial-status/route.ts`

- **2026-12-08 | Batch C: Google Sign-In Only (PKCE + JWKS + `googleSub` Binding)**
  Added `GET /api/auth/google` and `GET /api/auth/google/callback` with CSRF `state`, `nonce`, PKCE (`S256`), Google JWKS ID token verification (`aud`, `iss`, `email_verified === true`), `googleSub` binding, and pre-provisioned active-user matching.
  Files: `src/app/api/auth/google/route.ts`, `src/app/api/auth/google/callback/route.ts`

- **2026-12-08 | Batch B: Appointment Letter Template & Generator (`/people/appointment-letter`)**
  Added printable/PDF-ready Appointment Letter Generator with Primary Responsibilities, Work Timing, Timing Calendar (Paid & Unpaid Leaves), and performance-based Bonus sections.
  Files: `src/app/people/appointment-letter/page.tsx`

- **2026-12-08 | Batch A: Schema, Org Chart, HR Analytics & Workforce Validation**
  Applied approved `prisma/schema.prisma` additions (`User.googleSub`, `EmployeeOrLabour` reporting hierarchy, marital/family fields, `policySigned`, appointment letter fields), added `src/lib/workforceOrg.ts`, `GET /api/labour/org-chart`, `/people/org-chart` UI with 4 HR Analytics KPIs, and Sidebar/`/people` links.
  Files: `prisma/schema.prisma`, `src/lib/workforceOrg.ts`, `src/app/api/labour/org-chart/route.ts`, `src/app/people/org-chart/page.tsx`, `src/components/layout/Sidebar.tsx`, `src/app/people/page.tsx`

- **2026-12-07 | Attendance Change Logs Audit Endpoint (`GET /api/attendance/audit`)**
  Added filterable attendance audit log endpoint (`startDate`, `endDate`, `actorEmail`, `workerCode`, `actionType`, `search`) restricted to `SUPER_ADMIN`, `MANAGING_DIRECTOR`, and `HR_MANAGER` without blocking normal attendance marking.
  Files: `src/app/api/attendance/audit/route.ts`

- **2026-12-07 | Advance Carry-Forward & History Timeline (`GET /api/advances/history`)**
  Added chronological per-worker advance history endpoint reconciling `AttendanceRecord.dailyAdvance`, `EmployeeAdvance`, and `PayrollItem.advanceDeduction` (excluding legacy `LabourAdvance` to avoid double-counting) with running carry-forward balance.
  Files: `src/app/api/advances/history/route.ts`

- **2026-12-07 | Site-Wise Role Filters (`PROJECT_MANAGER` / `SITE_SUPERVISOR`)**
  Added `getSiteScopeForSession` server-side site scoping in `src/lib/siteScope.ts` and enforced it in `GET /api/labour/reports` and `GET /api/attendance/sites` without restricting `SUPER_ADMIN`, `MANAGING_DIRECTOR`, `HR_MANAGER`, `ACCOUNTANT`, or `VIEWER`.
  Files: `src/lib/siteScope.ts`, `src/app/api/labour/reports/route.ts`, `src/app/api/attendance/sites/route.ts`

- **2026-12-07 | Workforce Reports (`/people/reports` + `GET /api/labour/reports`)**
  Added consolidated Workforce Reports with 4 tabs (Employee, Tamil Labour, Hindi Labour, Contractor), period presets + custom range, attendance/OT/advance/payroll/KYC breakdown, role-based amount masking (`ACCOUNTANT` masked `—`), Excel/PDF/Print exports, Sidebar link, and `/people` Reports button.
  Files: `src/app/api/labour/reports/route.ts`, `src/app/people/reports/page.tsx`, `src/components/layout/Sidebar.tsx`, `src/app/people/page.tsx`

- **2026-12-07 | RBAC Hardening: Unmapped API Prefixes, Contractor/Bill/Payment Auth, Company-Switch Reset Bypass, Permission-Filtered Search**
  Added the missing page/API prefixes to `ROUTE_MODULE_MAP` (`bills`, `payments-made`, `purchase-orders`, `sales-orders`, `contractors`, `historical-import`, `performance`, `roofing-masters`), so they no longer default-allow for any authenticated user. Added `requireAuthorizedSession` to `/api/contractors` (projects), `/api/bills` and `/api/payments-made` (suppliers) and replaced the `prisma.user.findFirstOrThrow()` "default user" audit attribution with the real session user. Blocked `/api/auth/switch-company` while `mustChangePassword` is set, preserved the flag in the re-minted token, and aligned company cookies to the 12h JWT lifetime. `/api/search` now requires a session and filters results by module view permission.
  Files: `src/middleware.ts`, `src/app/api/contractors/route.ts`, `src/app/api/bills/route.ts`, `src/app/api/payments-made/route.ts`, `src/app/api/auth/switch-company/route.ts`, `src/app/api/search/route.ts`

- **2026-12-05 | Ubuntu 26.04 Production Deploy Files (`sr-books`, Nginx, PM2, Neon)**
  Added root PM2 config (`ecosystem.config.cjs`), `.env.example`, Nginx HTTP proxy config for `erp.standardroofcare.com`, and `deploy/deploy-sr-books.sh`.
  Files: `ecosystem.config.cjs`, `.env.example`, `deploy/erp.standardroofcare.com.nginx`, `deploy/deploy-sr-books.sh`

- **2026-12-04 | Centered `SiteSpendReportModal`, Finished/Unfinished Sites & 4-Role Breakdown (`f8f0b2a`)**
  Wrapped `SiteSpendReportModal` in `ViewportPortal`, defaulted selected sites to `All Time (Full Project)`, added `UNFINISHED`/`FINISHED` status tracking + toggle, and broke down Welders, Layers, Helpers, and Other Roles.
  Files: `prisma/schema.prisma`, `src/app/api/attendance/sites/route.ts`, `src/app/api/attendance/site-report/route.ts`, `src/components/attendance/SiteSpendReportModal.tsx`

- **2026-12-04 | Responsive Attendance Toolbar, `RELIEVED` Status, Archive Selector & Inline `+ Add New Site...` (`88b4e5d`)**
  Added `employmentStatus` (`ACTIVE` / `INACTIVE` / `RELIEVED`) across `/people`, `/attendance`, `RosterManagerDrawer`, and `/api/payroll/generate`, fixed `AppraisalArchiveModal` worker selector + scrolling, upgraded Attendance category tabs, and added `AttendanceSite` inline creation + Projects drill-down.
  Files: `prisma/schema.prisma`, `src/app/api/labour/route.ts`, `src/app/api/attendance/route.ts`, `src/app/api/attendance/sites/route.ts`, `src/app/api/payroll/generate/route.ts`, `src/app/attendance/page.tsx`, `src/app/people/page.tsx`, `src/app/projects/page.tsx`, `src/components/workforce/RosterManagerDrawer.tsx`, `src/components/payroll/AppraisalArchiveModal.tsx`

- **2026-12-02 | Roster Scroll Lock, Conditional 2-Site Split, OT/Perm `M`/`E` Badges, Experience Letter & Clean Advance Modal (`67d1613`)**
  Locked background scroll in `RosterManagerDrawer`, added conditional 2-site toggle + `otSlot` (`M`/`E`) badges in Attendance, added Experience Certificate template in `OfferLetterAndExitModal`, and removed `"Paid From"` from `QuickEmployeeAdvanceModal`.
  Files: `prisma/schema.prisma`, `src/app/api/attendance/route.ts`, `src/app/attendance/page.tsx`, `src/components/workforce/RosterManagerDrawer.tsx`, `src/components/labour/OfferLetterAndExitModal.tsx`, `src/components/advances/QuickEmployeeAdvanceModal.tsx`

- **2026-12-02 | Morning/Evening Sites, Clean Payslip & Advances, Historical Excel Import & Appraisal Archive (`85add14`)**
  Added `morningSite`/`eveningSite` tracking, cleaned payment mode clutter from `BrandedPayslip` & `/advances`, built `/api/historical-import` + `HistoricalExcelImportModal`, and built `AppraisalArchiveModal`.
  Files: `prisma/schema.prisma`, `src/app/api/historical-import/route.ts`, `src/app/api/payroll/employee-history/route.ts`, `src/components/payroll/BrandedPayslip.tsx`, `src/components/payroll/HistoricalExcelImportModal.tsx`, `src/components/payroll/AppraisalArchiveModal.tsx`, `src/app/advances/page.tsx`

- **2026-12-02 | `SRE`/`SRL` Code Standardization, Rotational `isActive`, Attendance Approval & 3-Way Audit Notifications (`7e19091`)**
  Normalized `SRE-XXX` (Office) and `SRL-XXX` (Labour) codes, added `AttendanceBatchApproval`, `AttendanceAuditLog`, and `Notification` bell + `/attendance` Change Log.
  Files: `prisma/schema.prisma`, `scripts/normalize-emp-codes.ts`, `src/lib/attendanceActivity.ts`, `src/app/api/attendance/approval/route.ts`, `src/app/api/notifications/route.ts`, `src/components/layout/Header.tsx`, `src/middleware.ts`

---

## Current Codebase Architecture Summary
- **Stack:** Next.js 15 (App Router, `standalone` output), TypeScript, Prisma ORM, Neon PostgreSQL, Cloudflare R2 (`src/lib/r2Storage.ts`), `bcryptjs` + `jose` JWT sessions.
- **Workforce & Payroll:** Multi-tenant (`companyId`: `standard-roofs`, `invi-creation`), `SRE-` / `SRL-` codes, `ACTIVE` / `INACTIVE` / `RELIEVED` status, AM/PM split-site tracking, Daily Batch Approval, 4-role Site Spend Reports, and clean Payslips/Advances.
- **Workflow & Security:** Test on `http://127.0.0.1:3000` first, verify with `tsc --noEmit`, `next build`, and `npx tsx scripts/verify-rbac-auth.ts`, and sync `origin main`, `company main`, and `backups/sr-books-backup.bundle`.
