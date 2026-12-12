import { requireTrialWriteAccess } from "@/lib/trial";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getActiveTenantContext } from "@/lib/tenant";
import { getCurrentUserSession } from "@/lib/auth";
import { getSiteScopeForSession, matchesAllowedSite } from "@/lib/siteScope";
import { NO_CACHE_HEADERS } from "@/lib/noCache";
import { normalizeSiteKey, formatCanonicalSiteName, encodeLockedStartDate, parseLockedStartDate } from "@/lib/siteNormalization";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const tenant = await getActiveTenantContext();
    const session = await getCurrentUserSession();
    const siteScope = await getSiteScopeForSession(session);
    const [customSites, projects] = await Promise.all([
      prisma.attendanceSite.findMany({
        where: { companyId: tenant.companyId, isActive: true },
        orderBy: { name: "asc" },
        select: { id: true, name: true, location: true, siteStatus: true, completedAt: true },
      }),
      prisma.project.findMany({
        select: { name: true, siteLocation: true, status: true },
        orderBy: { name: "asc" },
      }),
    ]);

    const siteGroups = new Map<string, string[]>();
    const addVariant = (raw?: string | null) => {
      const k = normalizeSiteKey(raw);
      if (!k) return;
      const arr = siteGroups.get(k) || [];
      arr.push(String(raw).trim().replace(/\s+/g, " "));
      siteGroups.set(k, arr);
    };
    for (const s of customSites) addVariant(s.name);
    for (const p of projects) addVariant(p.name);

    const sites = Array.from(siteGroups.values())
      .map((vars) => formatCanonicalSiteName(vars))
      .sort((a, b) => a.localeCompare(b));

    const scopedSites = siteScope.isSiteScoped
      ? sites.filter((s) => matchesAllowedSite(s, siteScope.allowedSites))
      : sites;
    const scopedCustomSites = (siteScope.isSiteScoped
      ? customSites.filter((s) => matchesAllowedSite(s.name, siteScope.allowedSites))
      : customSites
    ).map((s) => ({
      ...s,
      lockedStartDate: parseLockedStartDate(s.location),
    }));

    return NextResponse.json({
      success: true,
      sites: scopedSites,
      customSites: scopedCustomSites,
      siteScope,
    }, { headers: NO_CACHE_HEADERS });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to load sites" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const trialBlock = await requireTrialWriteAccess();
  if (trialBlock) return trialBlock;
  try {
    const tenant = await getActiveTenantContext();
    const session = await getCurrentUserSession();
    const siteScope = await getSiteScopeForSession(session);
    if (!tenant.userId) {
      return NextResponse.json({ success: false, error: "Authentication required." }, { status: 401 });
    }
    const body = await request.json();
    const name = String(body?.name || "").trim();
    const location = body?.location ? String(body.location).trim() : null;
    if (!name) {
      return NextResponse.json({ success: false, error: "Site name is required." }, { status: 400 });
    }

    const site = await prisma.attendanceSite.upsert({
      where: { companyId_name: { companyId: tenant.companyId, name } },
      update: { isActive: true, ...(location ? { location } : {}) },
      create: {
        companyId: tenant.companyId,
        name,
        location,
        siteStatus: "UNFINISHED",
        isActive: true,
      },
    });

    return NextResponse.json({ success: true, site });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to add site" },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  const trialBlock = await requireTrialWriteAccess();
  if (trialBlock) return trialBlock;
  try {
    const tenant = await getActiveTenantContext();
    const session = await getCurrentUserSession();
    const siteScope = await getSiteScopeForSession(session);
    if (!tenant.userId) {
      return NextResponse.json({ success: false, error: "Authentication required." }, { status: 401 });
    }
    const body = await request.json();
    const name = String(body?.name || "").trim();
    if (!name) {
      return NextResponse.json({ success: false, error: "Site name is required." }, { status: 400 });
    }

    const existing = await prisma.attendanceSite.findUnique({
      where: { companyId_name: { companyId: tenant.companyId, name } },
    });

    if (body?.lockedStartDate) {
      const lockedDate = String(body.lockedStartDate).slice(0, 10);
      const nextLoc = encodeLockedStartDate(existing?.location, lockedDate);
      const site = await prisma.attendanceSite.upsert({
        where: { companyId_name: { companyId: tenant.companyId, name } },
        update: { location: nextLoc },
        create: {
          companyId: tenant.companyId,
          name,
          location: nextLoc,
          siteStatus: "UNFINISHED",
          isActive: true,
        },
      });
      return NextResponse.json({ success: true, site, lockedStartDate: lockedDate });
    }

    const nextStatus = body?.siteStatus === "FINISHED" ? "FINISHED" : "UNFINISHED";

    const site = await prisma.attendanceSite.upsert({
      where: { companyId_name: { companyId: tenant.companyId, name } },
      update: {
        siteStatus: nextStatus,
        completedAt: nextStatus === "FINISHED" ? new Date() : null,
      },
      create: {
        companyId: tenant.companyId,
        name,
        siteStatus: nextStatus,
        completedAt: nextStatus === "FINISHED" ? new Date() : null,
        isActive: true,
      },
    });

    return NextResponse.json({ success: true, site });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to update site status" },
      { status: 500 }
    );
  }
}
