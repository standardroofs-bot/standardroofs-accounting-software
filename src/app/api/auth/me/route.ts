import { NextResponse } from "next/server";
import { getCurrentUserSession, isSuperAdminEmail, resolveEffectivePermissions } from "@/lib/auth";
import { resolveUserAvatarUrl } from "@/lib/twoFactor";
import { UserRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { NO_CACHE_HEADERS } from "@/lib/noCache";
import {
  ACTIVE_COMPANY_COOKIE,
  ensureCanonicalStandardRoofsAccess,
  ensureStandardRoofsUsersUnified,
  getActiveTenantContext,
  isInternalStandardRoofsEmail,
  STANDARD_ROOFS_COMPANY_ID,
  INVI_CREATION_COMPANY_ID,
} from "@/lib/tenant";

export async function GET() {
  try {
    const session = await getCurrentUserSession();
    if (!session) {
      return NextResponse.json({ success: false, error: "Not authenticated" }, { status: 401 });
    }

    const user = await prisma.user.findUnique({
      where: { id: session.userId },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        employeeId: true,
        defaultCompanyId: true,
        permissions: true,
        active: true,
        mustChangePassword: true,
      },
    });

    if (!user || !user.active) {
      return NextResponse.json({ success: false, error: "User deactivated or not found" }, { status: 401 });
    }

    if (isInternalStandardRoofsEmail(user.email)) {
      const canonicalId = await ensureStandardRoofsUsersUnified();
      if (
        user.defaultCompanyId !== canonicalId &&
        user.defaultCompanyId !== INVI_CREATION_COMPANY_ID
      ) {
        await ensureCanonicalStandardRoofsAccess(user.id, user.role);
      }
    }

    const tenant = await getActiveTenantContext();
    if (!tenant.companyId) {
      return NextResponse.json({ success: false, error: "Forbidden: No active company workspace." }, { status: 403 });
    }

    const resolvedRole = isSuperAdminEmail(user.email) ? UserRole.SUPER_ADMIN : tenant.role;
    const effectivePermissions = resolveEffectivePermissions(
      resolvedRole,
      user.permissions as any,
      user.email
    );
    const allowedModules = Object.entries(effectivePermissions)
      .filter(([, perm]) => Boolean(perm?.view))
      .map(([mod]) => mod);

    const res = NextResponse.json({
      success: true,
      user: {
        ...user,
        role: resolvedRole,
        avatarUrl: resolveUserAvatarUrl(user.id),
        permissions: effectivePermissions,
        modules: allowedModules,
        activeCompanyId: tenant.companyId,
        activeCompany: {
          id: tenant.companyId,
          code: tenant.companyCode,
          name: tenant.companyName,
          tagline: tenant.companyTagline,
          gstin: tenant.companyGstin,
        },
        allowedCompanies: tenant.allowedCompanies,
        isGroupSuperAdmin: tenant.isGroupSuperAdmin,
      },
    }, { headers: NO_CACHE_HEADERS });
    if (isInternalStandardRoofsEmail(user.email)) {
      res.cookies.set(ACTIVE_COMPANY_COOKIE, tenant.companyId, {
        httpOnly: false,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: 12 * 60 * 60,
      });
    }
    return res;
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
