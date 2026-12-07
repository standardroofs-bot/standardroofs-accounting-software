import { prisma } from "@/lib/prisma";
import { SessionPayload } from "@/lib/auth";

export interface SiteScope {
  isSiteScoped: boolean;
  allowedSites: string[];
}

const SITE_SCOPED_ROLES = new Set(["PROJECT_MANAGER", "SITE_SUPERVISOR"]);

/**
 * Resolves server-side site-scoping for site-assigned roles (PROJECT_MANAGER, SITE_SUPERVISOR).
 * SUPER_ADMIN, MANAGING_DIRECTOR, HR_MANAGER, ACCOUNTANT, and VIEWER are never site-restricted.
 */
export async function getSiteScopeForSession(session: SessionPayload | null): Promise<SiteScope> {
  if (!session || !SITE_SCOPED_ROLES.has(session.role)) {
    return { isSiteScoped: false, allowedSites: [] };
  }

  const user = await prisma.user.findUnique({
    where: { id: session.userId },
    select: { permissions: true },
  });

  const perms = (user?.permissions ?? session.permissions ?? {}) as Record<string, unknown>;
  const rawSites = Array.isArray(perms.assignedSites) ? perms.assignedSites : [];
  const allowedSites = rawSites
    .map((s) => (typeof s === "string" ? s.trim() : ""))
    .filter(Boolean);

  return {
    isSiteScoped: true,
    allowedSites,
  };
}

export function matchesAllowedSite(
  siteValue: string | null | undefined,
  allowedSites: string[]
): boolean {
  if (!siteValue) return false;
  const clean = siteValue.trim().toLowerCase();
  return allowedSites.some((s) => s.toLowerCase() === clean);
}
