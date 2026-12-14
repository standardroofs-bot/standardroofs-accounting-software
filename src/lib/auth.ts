import { SignJWT, jwtVerify } from "jose";
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { UserRole } from "@prisma/client";

function getSecretKey(): Uint8Array {
  const secret = process.env.AUTH_SECRET || process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error(
      "FATAL SECURITY ERROR: process.env.AUTH_SECRET or SESSION_SECRET must be configured and at least 32 characters long."
    );
  }
  return new TextEncoder().encode(secret);
}

export const COOKIE_NAME = "sr_session";
export const LAST_ACTIVE_COOKIE = "sr_last_active";
export const IDLE_TIMEOUT_MS =
  Number(process.env.SESSION_IDLE_TIMEOUT_MINUTES || 30) * 60 * 1000;

export type ModuleKey =
  | "dashboard"
  | "estimates"
  | "customers"
  | "projects"
  | "invoices"
  | "credit_debit_notes"
  | "advances"
  | "recurring"
  | "price_catalog"
  | "suppliers"
  | "expenses"
  | "fleet"
  | "inventory"
  | "labour"
  | "reports"
  | "capital"
  | "cashbook"
  | "banking"
  | "accounts"
  | "vouchers"
  | "machines"
  | "import"
  | "settings"
  | "audit"
  | "users"
  | "approvals"
  | "esign";

export interface ModulePermission {
  view: boolean;
  create: boolean;
  edit: boolean;
  approve: boolean;
}

export type UserPermissions = Record<ModuleKey, ModulePermission>;

export interface SessionPayload {
  userId: string;
  email: string;
  name: string;
  role: UserRole;
  employeeId?: string;
  activeCompanyId?: string;
  allowedCompanyIds?: string[];
  permissions?: UserPermissions;
  mustChangePassword?: boolean;
}

export const ALL_MODULES: ModuleKey[] = [
  "dashboard",
  "estimates",
  "customers",
  "projects",
  "invoices",
  "credit_debit_notes",
  "advances",
  "recurring",
  "price_catalog",
  "suppliers",
  "expenses",
  "fleet",
  "inventory",
  "labour",
  "reports",
  "capital",
  "cashbook",
  "banking",
  "accounts",
  "vouchers",
  "machines",
  "import",
  "settings",
  "audit",
  "users",
  "approvals",
  "esign",
];

export function getFullPermissions(): UserPermissions {
  const p: Partial<UserPermissions> = {};
  for (const m of ALL_MODULES) {
    p[m] = { view: true, create: true, edit: true, approve: true };
  }
  return p as UserPermissions;
}

export function getNoPermissions(): UserPermissions {
  const p: Partial<UserPermissions> = {};
  for (const m of ALL_MODULES) {
    p[m] = { view: false, create: false, edit: false, approve: false };
  }
  return p as UserPermissions;
}

export function getDefaultPermissionsForRole(role: UserRole): UserPermissions {
  const perms = getNoPermissions();

  if (role === UserRole.SUPER_ADMIN || role === UserRole.MANAGING_DIRECTOR) {
    return getFullPermissions();
  }

  if (role === UserRole.ACCOUNTANT) {
    const accModules: ModuleKey[] = [
      "dashboard",
      "estimates",
      "customers",
      "projects",
      "invoices",
      "credit_debit_notes",
      "advances",
      "recurring",
      "price_catalog",
      "suppliers",
      "expenses",
      "fleet",
      "inventory",
      "labour",
      "reports",
      "capital",
      "cashbook",
      "banking",
      "accounts",
      "vouchers",
      "machines",
      "import",
      "approvals",
      "audit",
      "esign",
    ];
    accModules.forEach((m) => {
      perms[m] = { view: true, create: true, edit: true, approve: true };
    });
    return perms;
  }

  if (role === UserRole.HR_MANAGER) {
    // HR Manager gets access to labour, advances, expenses, machines, esign. Financial pages remain blocked!
    perms.labour = { view: true, create: true, edit: true, approve: true };
    perms.advances = { view: true, create: true, edit: true, approve: true };
    perms.expenses = { view: true, create: true, edit: true, approve: false };
    perms.machines = { view: true, create: false, edit: false, approve: false };
    perms.approvals = { view: true, create: false, edit: false, approve: true };
    perms.esign = { view: true, create: true, edit: true, approve: true };
    return perms;
  }

  if (role === UserRole.ACCOUNTS_EXECUTIVE) {
    const execModules: ModuleKey[] = [
      "dashboard",
      "invoices",
      "estimates",
      "customers",
      "suppliers",
      "expenses",
      "cashbook",
      "banking",
      "vouchers",
      "esign",
    ];
    execModules.forEach((m) => {
      perms[m] = { view: true, create: true, edit: true, approve: false };
    });
    return perms;
  }

  if (role === UserRole.PROJECT_MANAGER) {
    const pmModules: ModuleKey[] = [
      "projects",
      "estimates",
      "machines",
      "inventory",
      "fleet",
      "expenses",
      "esign",
    ];
    pmModules.forEach((m) => {
      perms[m] = { view: true, create: true, edit: true, approve: false };
    });
    return perms;
  }

  if (role === UserRole.SITE_SUPERVISOR) {
    // Site Supervisor gets only expenses (photo upload) and machines
    perms.expenses = { view: true, create: true, edit: false, approve: false };
    perms.machines = { view: true, create: false, edit: false, approve: false };
    perms.fleet = { view: true, create: true, edit: false, approve: false };
    return perms;
  }

  if (role === UserRole.VIEWER) {
    const viewModules: ModuleKey[] = [
      "dashboard",
      "invoices",
      "estimates",
      "projects",
      "fleet",
      "inventory",
    ];
    viewModules.forEach((m) => {
      perms[m] = { view: true, create: false, edit: false, approve: false };
    });
    return perms;
  }

  return perms;
}

export async function createSessionToken(payload: SessionPayload): Promise<string> {
  return await new SignJWT({ ...payload })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("12h")
    .sign(getSecretKey());
}

export async function verifySessionToken(token: string): Promise<SessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getSecretKey());
    return payload as unknown as SessionPayload;
  } catch (err) {
    return null;
  }
}

export async function getCurrentUserSession(): Promise<SessionPayload | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;
  if (!token) return null;
  return await verifySessionToken(token);
}

const INTERNAL_WORKFORCE_FULL_ACCESS_EMAILS = new Set([
  "superadmin@standardroofs.in",
  "info@standardroofs.in",
  "accounts@standardroofs.in",
  "hr@standardroofs.in",
  "technical@standardroofs.in",
  "seniormanager@standardroofs.in",
  "manager@standardroofs.in",
]);

export function isInternalWorkforceFullAccessEmail(email?: string | null): boolean {
  return INTERNAL_WORKFORCE_FULL_ACCESS_EMAILS.has(String(email || "").trim().toLowerCase());
}

const SUPER_ADMIN_EMAILS = new Set([
  "superadmin@standardroofs.in",
  "info@standardroofs.in",
  "technical@standardroofs.in",
]);

export function isSuperAdminEmail(email?: string | null): boolean {
  return SUPER_ADMIN_EMAILS.has(String(email || "").trim().toLowerCase());
}

export function isEffectiveSuperAdmin(role?: string | null, email?: string | null): boolean {
  const r = String(role || "").toUpperCase();
  return r === "SUPER_ADMIN" || r === "MANAGING_DIRECTOR" || isSuperAdminEmail(email);
}

export function resolveEffectivePermissions(
  role: UserRole,
  customPermissions?: Partial<UserPermissions> | null,
  email?: string | null
): UserPermissions {
  if (isEffectiveSuperAdmin(role, email)) {
    return getFullPermissions();
  }
  const base: UserPermissions = customPermissions
    ? ({ ...getDefaultPermissionsForRole(role), ...customPermissions } as UserPermissions)
    : getDefaultPermissionsForRole(role);

  if (role === UserRole.HR_MANAGER) {
    base.advances = { view: true, create: true, edit: true, approve: true };
  }

  if (isInternalWorkforceFullAccessEmail(email)) {
    const full = { view: true, create: true, edit: true, approve: true };
    base.labour = full;
    base.advances = full;
    base.reports = full;
    base.approvals = full;
    base.esign = full;
    base.settings = {
      view: true,
      create: Boolean(base.settings?.create),
      edit: Boolean(base.settings?.edit),
      approve: Boolean(base.settings?.approve),
    };
  }
  return base;
}

export function hasModulePermission(
  user: SessionPayload,
  module: ModuleKey,
  action: "view" | "create" | "edit" | "approve" = "view"
): boolean {
  if (isEffectiveSuperAdmin(user.role, user.email)) {
    return true;
  }
  const perms = resolveEffectivePermissions(user.role, user.permissions, user.email);
  return !!perms[module]?.[action];
}

export const HR_AND_ADMIN_ROLES = new Set<UserRole>([
  UserRole.SUPER_ADMIN,
  UserRole.MANAGING_DIRECTOR,
  UserRole.HR_MANAGER,
]);

export async function requireHrOrAdminSession(): Promise<
  | { session: SessionPayload; errorResponse?: undefined }
  | { session?: undefined; errorResponse: NextResponse }
> {
  const session = await getCurrentUserSession();
  if (!session) {
    return {
      errorResponse: NextResponse.json(
        { success: false, error: "Authentication required." },
        { status: 401 }
      ),
    };
  }
  if (session.mustChangePassword) {
    return {
      errorResponse: NextResponse.json(
        { success: false, error: "Password reset required before accessing this resource." },
        { status: 403 }
      ),
    };
  }
  if (!HR_AND_ADMIN_ROLES.has(session.role)) {
    return {
      errorResponse: NextResponse.json(
        { success: false, error: "Forbidden: Restricted to HR and Admin roles." },
        { status: 403 }
      ),
    };
  }
  const { getActiveTenantContext } = await import("@/lib/tenant");
  const { enforceTrialWriteAccess } = await import("@/lib/trial");
  const tenant = await getActiveTenantContext();
  if (!tenant.companyId) {
    return {
      errorResponse: NextResponse.json(
        { success: false, error: "Forbidden: No active company workspace." },
        { status: 403 }
      ),
    };
  }
  const trialBlock = await enforceTrialWriteAccess(tenant.companyId);
  if (trialBlock) {
    return { errorResponse: trialBlock };
  }
  return { session };
}
