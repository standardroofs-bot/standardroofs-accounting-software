import { cookies } from "next/headers";
import { UserRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getCurrentUserSession, isEffectiveSuperAdmin, isSuperAdminEmail, SessionPayload } from "@/lib/auth";

export const STANDARD_ROOFS_COMPANY_ID = "standard-roofs";
export const INVI_CREATION_COMPANY_ID = "invi-creation";
export const ACTIVE_COMPANY_COOKIE = "sr_active_company";

const INTERNAL_STANDARD_ROOFS_EMAILS = [
  "superadmin@standardroofs.in",
  "info@standardroofs.in",
  "accounts@standardroofs.in",
  "hr@standardroofs.in",
  "technical@standardroofs.in",
  "seniormanager@standardroofs.in",
  "manager@standardroofs.in",
];

let lastUnifiedSyncAt = 0;
let cachedCanonicalCompanyId: string | null = null;

export function isInternalStandardRoofsEmail(email?: string | null): boolean {
  return String(email || "").trim().toLowerCase().endsWith("@standardroofs.in");
}

export async function resolveCanonicalStandardRoofsCompanyId(forceRefresh = false): Promise<string> {
  if (!forceRefresh && cachedCanonicalCompanyId && Date.now() - lastUnifiedSyncAt < 60_000) {
    return cachedCanonicalCompanyId;
  }
  try {
    const superAdmin = await prisma.user.findFirst({
      where: { email: { equals: "superadmin@standardroofs.in", mode: "insensitive" } },
      select: { defaultCompanyId: true },
    });
    if (superAdmin?.defaultCompanyId) {
      const co = await prisma.company.findUnique({
        where: { id: superAdmin.defaultCompanyId },
        select: { id: true, isActive: true },
      });
      if (co && co.isActive !== false) {
        cachedCanonicalCompanyId = co.id;
        return co.id;
      }
    }

    const srl1 = await prisma.employeeOrLabour.findFirst({
      where: { employeeCode: "SRL-001" },
      orderBy: { dailyWage: "desc" },
      select: { companyId: true },
    });
    if (srl1?.companyId) {
      cachedCanonicalCompanyId = srl1.companyId;
      return srl1.companyId;
    }

    const stdCo = await prisma.company.findFirst({
      where: { OR: [{ id: STANDARD_ROOFS_COMPANY_ID }, { code: "STANDARD_ROOFS" }] },
      select: { id: true },
    });
    if (stdCo?.id) {
      cachedCanonicalCompanyId = stdCo.id;
      return stdCo.id;
    }
  } catch (err) {
    console.warn("[resolveCanonicalStandardRoofsCompanyId] Warning:", err);
  }
  return STANDARD_ROOFS_COMPANY_ID;
}

export async function ensureCanonicalStandardRoofsAccess(userId: string, fallbackRole: UserRole) {
  try {
    const canonicalId = await resolveCanonicalStandardRoofsCompanyId();
    await prisma.company.upsert({
      where: { id: canonicalId },
      update: { planStatus: "ACTIVE", tenantDbUrl: null, isActive: true },
      create: {
        id: canonicalId,
        code: "STANDARD_ROOFS",
        name: "Standard Roofs",
        tagline: "Construction & Roofing • Erode",
        gstin: "33AEWFS5187G1ZD",
        planStatus: "ACTIVE",
        tenantDbUrl: null,
        isActive: true,
      },
    });
    await prisma.userCompanyAccess.upsert({
      where: { userId_companyId: { userId, companyId: canonicalId } },
      update: { isDefault: true },
      create: {
        userId,
        companyId: canonicalId,
        role: fallbackRole,
        isDefault: true,
      },
    });
    await prisma.userCompanyAccess.updateMany({
      where: {
        userId,
        companyId: { notIn: [canonicalId, INVI_CREATION_COMPANY_ID] },
      },
      data: { isDefault: false },
    });
    await prisma.user.update({
      where: { id: userId },
      data: { defaultCompanyId: canonicalId },
    });
  } catch (err) {
    console.warn("[ensureCanonicalStandardRoofsAccess] Warning:", err);
  }
}

export async function ensureStandardRoofsUsersUnified(force = false): Promise<string> {
  const canonicalId = await resolveCanonicalStandardRoofsCompanyId(force);
  if (!force && Date.now() - lastUnifiedSyncAt < 60_000) {
    return canonicalId;
  }
  lastUnifiedSyncAt = Date.now();
  try {
    const users = await prisma.user.findMany({
      where: {
        OR: INTERNAL_STANDARD_ROOFS_EMAILS.map((email) => ({
          email: { equals: email, mode: "insensitive" as const },
        })),
      },
      select: {
        id: true,
        role: true,
        defaultCompanyId: true,
        companyAccess: { select: { companyId: true, isDefault: true } },
      },
    });

    for (const u of users) {
      const hasCanonicalDefault =
        u.defaultCompanyId === canonicalId &&
        u.companyAccess.some((ca) => ca.companyId === canonicalId && ca.isDefault);
      if (!hasCanonicalDefault) {
        await ensureCanonicalStandardRoofsAccess(u.id, u.role);
      }
    }

    if (force) {
      await deduplicateStandardRoofsRecords(canonicalId);
    }
  } catch (err) {
    console.warn("[ensureStandardRoofsUsersUnified] Warning:", err);
  }
  return canonicalId;
}

export async function deduplicateStandardRoofsRecords(canonicalId: string): Promise<void> {
  try {
    // Find any shadow EmployeeOrLabour rows with SRE-/SRL-/CONT- codes outside canonicalId (excluding Invi Creation)
    const shadowEmps = await prisma.employeeOrLabour.findMany({
      where: {
        companyId: { notIn: [canonicalId, INVI_CREATION_COMPANY_ID] },
        OR: [
          { employeeCode: { startsWith: "SRE-", mode: "insensitive" } },
          { employeeCode: { startsWith: "SRL-", mode: "insensitive" } },
          { employeeCode: { startsWith: "CONT-", mode: "insensitive" } },
        ],
      },
      select: { id: true, employeeCode: true, companyId: true },
    });

    if (shadowEmps.length > 0) {
      const canonicalEmps = await prisma.employeeOrLabour.findMany({
        where: { companyId: canonicalId },
        select: { id: true, employeeCode: true },
      });
      const canonicalByCode = new Map(
        canonicalEmps.map((e) => [String(e.employeeCode || "").trim().toUpperCase(), e.id])
      );

      for (const s of shadowEmps) {
        const code = String(s.employeeCode || "").trim().toUpperCase();
        const targetId = canonicalByCode.get(code);
        if (!targetId) {
          await prisma.employeeOrLabour.update({
            where: { id: s.id },
            data: { companyId: canonicalId, companyUnit: "STANDARD_ROOFS" },
          });
          canonicalByCode.set(code, s.id);
        } else if (targetId !== s.id) {
          // Move any non-conflicting child records to canonical employee, then archive shadow row
          await prisma.employeeAdvance.updateMany({
            where: { employeeId: s.id },
            data: { employeeId: targetId, companyId: canonicalId },
          });
          await prisma.employeeOrLabour.update({
            where: { id: s.id },
            data: { status: "ARCHIVED", isActive: false, active: false },
          });
        }
      }
    }

    // Also ensure shadow Contractor rows with CONT- codes are unified into canonicalId
    const shadowContractors = await prisma.contractor.findMany({
      where: {
        companyId: { notIn: [canonicalId, INVI_CREATION_COMPANY_ID] },
        code: { startsWith: "CONT-", mode: "insensitive" },
      },
      select: { id: true, code: true },
    });
    if (shadowContractors.length > 0) {
      const canonicalContractors = await prisma.contractor.findMany({
        where: { companyId: canonicalId },
        select: { id: true, code: true },
      });
      const canonicalContractorCodes = new Set(
        canonicalContractors.map((c) => String(c.code || "").trim().toUpperCase())
      );
      for (const sc of shadowContractors) {
        const code = String(sc.code || "").trim().toUpperCase();
        if (!canonicalContractorCodes.has(code)) {
          await prisma.contractor.update({
            where: { id: sc.id },
            data: { companyId: canonicalId },
          });
          canonicalContractorCodes.add(code);
        }
      }
    }
  } catch (err) {
    console.warn("[deduplicateStandardRoofsRecords] Warning:", err);
  }
}

export interface TenantCompanySummary {
  id: string;
  code: string;
  name: string;
  tagline: string | null;
  gstin: string | null;
  role: UserRole;
  isDefault: boolean;
}

export interface TenantContext {
  session: SessionPayload | null;
  userId: string | null;
  role: UserRole;
  isSuperAdmin: boolean;
  isGroupSuperAdmin: boolean;
  companyId: string;
  companyCode: string;
  companyName: string;
  companyTagline: string;
  companyGstin: string | null;
  companyUnit: string;
  allowedCompanies: TenantCompanySummary[];
}

export function getCompanyUnitForCompanyId(companyId: string, companyCode?: string | null): string {
  if (!companyId) return "";
  if (companyId === INVI_CREATION_COMPANY_ID) return "INVI_CREATION";
  if (companyId === STANDARD_ROOFS_COMPANY_ID) return "STANDARD_ROOFS";
  return companyCode || companyId;
}

const DEFAULT_COMPANIES: Record<string, { code: "STANDARD_ROOFS" | "INVI_CREATION"; name: string; tagline: string; gstin: string | null }> = {
  [STANDARD_ROOFS_COMPANY_ID]: {
    code: "STANDARD_ROOFS",
    name: "Standard Roofs",
    tagline: "Construction & Roofing • Erode",
    gstin: "33AEWFS5187G1ZD",
  },
  [INVI_CREATION_COMPANY_ID]: {
    code: "INVI_CREATION",
    name: "Invi Creation",
    tagline: "Women's Ethnic Wear & Digital Hub • Erode",
    gstin: null,
  },
};

export async function getUserAllowedCompanies(userId: string, fallbackRole: UserRole, fallbackCompanyId?: string | null): Promise<TenantCompanySummary[]> {
  try {
    const rows = await prisma.userCompanyAccess.findMany({
      where: { userId },
      include: {
        company: {
          select: {
            id: true,
            code: true,
            name: true,
            tagline: true,
            gstin: true,
            isActive: true,
          },
        },
      },
      orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
    });
    if (rows.length > 0) {
      return rows
        .filter((r) => r.company?.isActive !== false)
        .map((r) => ({
          id: r.companyId,
          code: r.company.code,
          name: r.company.name,
          tagline: r.company.tagline,
          gstin: r.company.gstin,
          role: r.role,
          isDefault: r.isDefault,
        }));
    }
  } catch {
    // Fallback cleanly if UserCompanyAccess table is still initializing
  }

  if (!fallbackCompanyId) {
    return [];
  }

  try {
    const company = await prisma.company.findUnique({
      where: { id: fallbackCompanyId },
      select: {
        id: true,
        code: true,
        name: true,
        tagline: true,
        gstin: true,
        isActive: true,
      },
    });
    if (company && company.isActive !== false) {
      return [
        {
          id: company.id,
          code: company.code,
          name: company.name,
          tagline: company.tagline,
          gstin: company.gstin,
          role: fallbackRole,
          isDefault: true,
        },
      ];
    }
  } catch {
    // Fail closed if DB lookup fails
  }

  return [];
}

export async function getActiveTenantContext(): Promise<TenantContext> {
  const session = await getCurrentUserSession();
  const cookieStore = await cookies();
  const cookieCompanyId = cookieStore.get(ACTIVE_COMPANY_COOKIE)?.value;

  if (!session) {
    return {
      session: null,
      userId: null,
      role: UserRole.VIEWER,
      isSuperAdmin: false,
      isGroupSuperAdmin: false,
      companyId: "",
      companyCode: "",
      companyName: "",
      companyTagline: "",
      companyGstin: null,
      companyUnit: "",
      allowedCompanies: [],
    };
  }

  let canonicalIdForInternal: string | null = null;
  if (isInternalStandardRoofsEmail(session.email)) {
    canonicalIdForInternal = await ensureStandardRoofsUsersUnified();
  }

  const allowedCompanies = await getUserAllowedCompanies(
    session.userId,
    session.role,
    canonicalIdForInternal || session.activeCompanyId || null
  );

  if (allowedCompanies.length === 0) {
    return {
      session,
      userId: session.userId,
      role: session.role,
      isSuperAdmin: false,
      isGroupSuperAdmin: false,
      companyId: "",
      companyCode: "",
      companyName: "",
      companyTagline: "",
      companyGstin: null,
      companyUnit: "",
      allowedCompanies: [],
    };
  }

  let requestedId = cookieCompanyId || session.activeCompanyId;
  if (isInternalStandardRoofsEmail(session.email)) {
    const canonicalId = canonicalIdForInternal || (await resolveCanonicalStandardRoofsCompanyId());
    if (requestedId !== canonicalId && requestedId !== INVI_CREATION_COMPANY_ID) {
      requestedId = canonicalId;
    }
  }
  const activeEntry =
    allowedCompanies.find((c) => c.id === requestedId) ||
    allowedCompanies.find((c) => c.isDefault) ||
    allowedCompanies[0];

  const companyId = activeEntry.id;
  const meta = DEFAULT_COMPANIES[companyId];
  const effectiveRole = isSuperAdminEmail(session.email)
    ? UserRole.SUPER_ADMIN
    : activeEntry.role || session.role;

  return {
    session,
    userId: session.userId,
    role: effectiveRole,
    isSuperAdmin: isEffectiveSuperAdmin(effectiveRole, session.email),
    isGroupSuperAdmin:
      allowedCompanies.length > 1 && isEffectiveSuperAdmin(effectiveRole, session.email),
    companyId,
    companyCode: activeEntry.code || meta?.code || "",
    companyName: activeEntry.name || meta?.name || "",
    companyTagline: activeEntry.tagline ?? meta?.tagline ?? "",
    companyGstin: activeEntry.gstin ?? meta?.gstin ?? null,
    companyUnit: getCompanyUnitForCompanyId(companyId, activeEntry.code),
    allowedCompanies,
  };
}

/**
 * Legacy single-company tables (Account, JournalEntry, ExpenseClaim, SubContractor, Vehicle, Machine, etc.)
 * do not carry a `companyId` column. For any non-Standard-Roofs workspace without its own dedicated Neon
 * branch (`tenantDbUrl`), return true so Standard Roofs' legacy data is never leaked to new/Google logins.
 */
export async function isSharedLegacyTableBlockedForTenant(tenant: TenantContext): Promise<boolean> {
  if (!tenant.companyId) return true;
  if (tenant.companyId === STANDARD_ROOFS_COMPANY_ID) return false;
  try {
    const company = await prisma.company.findUnique({
      where: { id: tenant.companyId },
      select: { tenantDbUrl: true },
    });
    return !company?.tenantDbUrl;
  } catch {
    return true;
  }
}
