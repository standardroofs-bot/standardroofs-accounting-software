import { requireTrialWriteAccess } from "@/lib/trial";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getActiveTenantContext } from "@/lib/tenant";
import { getCurrentUserSession } from "@/lib/auth";
import { getSiteScopeForSession, matchesAllowedSite } from "@/lib/siteScope";
import { NO_CACHE_HEADERS } from "@/lib/noCache";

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

    const seen = new Set<string>();
    const sites: string[] = [];
    for (const s of customSites) {
      if (s.name && !seen.has(s.name.toLowerCase())) {
        seen.add(s.name.toLowerCase());
        sites.push(s.name);
      }
    }
    for (const p of projects) {
      if (p.name && !seen.has(p.name.toLowerCase())) {
        seen.add(p.name.toLowerCase());
        sites.push(p.name);
      }
    }

    const scopedSites = siteScope.isSiteScoped
      ? sites.filter((s) => matchesAllowedSite(s, siteScope.allowedSites))
      : sites;
    const scopedCustomSites = siteScope.isSiteScoped
      ? customSites.filter((s) => matchesAllowedSite(s.name, siteScope.allowedSites))
      : customSites;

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
    const nextStatus = body?.siteStatus === "FINISHED" ? "FINISHED" : "UNFINISHED";
    if (!name) {
      return NextResponse.json({ success: false, error: "Site name is required." }, { status: 400 });
    }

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
