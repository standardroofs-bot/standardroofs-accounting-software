import { NextRequest, NextResponse } from "next/server";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { prisma } from "@/lib/prisma";
import { COOKIE_NAME, LAST_ACTIVE_COOKIE, createSessionToken, getDefaultPermissionsForRole, resolveEffectivePermissions } from "@/lib/auth";
import {
  ACTIVE_COMPANY_COOKIE,
  ensureCanonicalStandardRoofsAccess,
  ensureStandardRoofsUsersUnified,
  isInternalStandardRoofsEmail,
} from "@/lib/tenant";
import { provisionNeonTenantBranch } from "@/lib/tenantDb";

export const dynamic = "force-dynamic";

const GOOGLE_JWKS = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));

function getPublicOrigin(req: NextRequest): string {
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host") || "localhost:3000";
  const isLocal = host.startsWith("localhost") || host.startsWith("127.0.0.1");
  const proto = req.headers.get("x-forwarded-proto") || (isLocal ? "http" : "https");
  return `${proto}://${host}`;
}

function resolveGoogleRedirectUri(origin: string): string {
  const envUri = process.env.GOOGLE_REDIRECT_URI;
  if (envUri) {
    try {
      if (new URL(envUri).host === new URL(origin).host) {
        return envUri;
      }
    } catch {}
  }
  return `${origin}/api/auth/google/callback`;
}

export async function GET(req: NextRequest) {
  const origin = getPublicOrigin(req);
  const loginRedirect = (err: string) =>
    NextResponse.redirect(`${origin}/login?error=${encodeURIComponent(err)}`);

  try {
    const clientId = process.env.GOOGLE_CLIENT_ID;
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
    if (!clientId || !clientSecret) {
      return loginRedirect("Google Sign-In is not configured on this server.");
    }

    const { searchParams } = new URL(req.url);
    const code = searchParams.get("code");
    const state = searchParams.get("state");
    const cookieState = req.cookies.get("sr_oauth_state")?.value;
    const cookieNonce = req.cookies.get("sr_oauth_nonce")?.value;
    const codeVerifier = req.cookies.get("sr_oauth_verifier")?.value;

    if (!code || !state || !cookieState || state !== cookieState || !cookieNonce || !codeVerifier) {
      return loginRedirect("Invalid OAuth state. Please try again.");
    }

    const redirectUri = resolveGoogleRedirectUri(origin);
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
        code_verifier: codeVerifier,
      }),
    });

    const tokenData = await tokenRes.json();
    if (!tokenRes.ok || !tokenData.id_token) {
      return loginRedirect("Failed to exchange Google authorization code.");
    }

    const { payload } = await jwtVerify(tokenData.id_token, GOOGLE_JWKS, {
      audience: clientId,
      issuer: ["https://accounts.google.com", "accounts.google.com"],
    });

    if (payload.nonce !== cookieNonce) {
      return loginRedirect("Invalid OAuth nonce.");
    }
    if (payload.email_verified !== true || typeof payload.email !== "string" || typeof payload.sub !== "string") {
      return loginRedirect("Google account email is not verified.");
    }

    const email = payload.email.toLowerCase();
    const sub = payload.sub;

    let user = await prisma.user.findFirst({
      where: {
        OR: [{ googleSub: sub }, { email: { equals: email, mode: "insensitive" } }],
      },
    });

    if (!user && isInternalStandardRoofsEmail(email)) {
      return loginRedirect("Internal @standardroofs.in account must be provisioned by Super Admin.");
    }

    if (!user) {
      // Auto-provision new Google sign-ins with their own fresh Company & SUPER_ADMIN workspace
      const trialCompanyId = `trial-${sub.slice(0, 12)}`;
      const companyCode = `TRL-${sub.slice(0, 6).toUpperCase()}`;
      const displayName = typeof payload.name === "string" ? payload.name : email.split("@")[0];
      const workspaceName = `${displayName}'s Workspace`;
      const trialEndsAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
      await prisma.company.upsert({
        where: { id: trialCompanyId },
        update: {},
        create: {
          id: trialCompanyId,
          code: companyCode,
          name: workspaceName,
          tagline: "7-Day Free Trial Workspace",
          location: "",
          planStatus: "TRIAL",
          trialEndsAt,
        },
      });
      user = await prisma.user.create({
        data: {
          email,
          name: displayName,
          passwordHash: "",
          role: "SUPER_ADMIN",
          permissions: getDefaultPermissionsForRole("SUPER_ADMIN") as any,
          googleSub: sub,
          active: true,
          mustChangePassword: false,
          defaultCompanyId: trialCompanyId,
          companyAccess: {
            create: {
              companyId: trialCompanyId,
              role: "SUPER_ADMIN",
              isDefault: true,
            },
          },
        },
      });
      const neon = await provisionNeonTenantBranch({
        companyId: trialCompanyId,
        companyCode,
        companyName: workspaceName,
        trialEndsAt,
        user: { id: user.id, name: user.name, email: user.email, passwordHash: "", googleSub: sub },
      });
      if (neon.tenantDbUrl || neon.neonBranchId) {
        await prisma.company.update({
          where: { id: trialCompanyId },
          data: { tenantDbUrl: neon.tenantDbUrl, neonBranchId: neon.neonBranchId },
        });
      }
    } else if (!user.active) {
      return loginRedirect("This SR-Books account is inactive.");
    }

    if (user.googleSub && user.googleSub !== sub) {
      return loginRedirect("Google account mismatch for this SR-Books user.");
    }

    if (!user.googleSub) {
      user = await prisma.user.update({
        where: { id: user.id },
        data: { googleSub: sub },
      });
    }

    // Ensure non-internal user has a valid active isolated Company (NEVER standard-roofs)
    if (!isInternalStandardRoofsEmail(email)) {
      await prisma.userCompanyAccess.deleteMany({
        where: { userId: user.id, companyId: "standard-roofs" },
      });
    }
    const existingAccess = await prisma.userCompanyAccess.findFirst({
      where: { userId: user.id },
      include: { company: true },
    });
    if (
      !existingAccess ||
      existingAccess.company?.isActive === false ||
      (!isInternalStandardRoofsEmail(email) && user.defaultCompanyId === "standard-roofs")
    ) {
      const fallbackCompany =
        user.defaultCompanyId && (isInternalStandardRoofsEmail(email) || user.defaultCompanyId !== "standard-roofs")
          ? await prisma.company.findUnique({ where: { id: user.defaultCompanyId } })
          : null;
      if (!fallbackCompany || fallbackCompany.isActive === false) {
        const trialCompanyId = `trial-${sub.slice(0, 12)}`;
        const displayName = user.name || email.split("@")[0];
        await prisma.company.upsert({
          where: { id: trialCompanyId },
          update: {},
          create: {
            id: trialCompanyId,
            code: `TRL-${sub.slice(0, 6).toUpperCase()}`,
            name: `${displayName}'s Workspace`,
            tagline: "7-Day Free Trial Workspace",
            location: "",
            planStatus: "TRIAL",
            trialEndsAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
          },
        });
        user = await prisma.user.update({
          where: { id: user.id },
          data: { defaultCompanyId: trialCompanyId, role: "SUPER_ADMIN" },
        });
        await prisma.userCompanyAccess.upsert({
          where: { userId_companyId: { userId: user.id, companyId: trialCompanyId } },
          update: { role: "SUPER_ADMIN", isDefault: true },
          create: { userId: user.id, companyId: trialCompanyId, role: "SUPER_ADMIN", isDefault: true },
        });
      }
    }

    if (isInternalStandardRoofsEmail(user.email)) {
      const canonicalId = await ensureStandardRoofsUsersUnified(true);
      await ensureCanonicalStandardRoofsAccess(user.id, user.role);
      user.defaultCompanyId = canonicalId;
    }

    const permissions = resolveEffectivePermissions(
      user.role,
      user.permissions as any,
      user.email
    );
    const sessionToken = await createSessionToken({
      userId: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      employeeId: user.employeeId || undefined,
      activeCompanyId: user.defaultCompanyId,
      permissions,
      mustChangePassword: user.mustChangePassword,
    });

    const isProd = process.env.NODE_ENV === "production";
    const res = NextResponse.redirect(`${origin}/`);
    res.cookies.set(COOKIE_NAME, sessionToken, {
      httpOnly: true,
      secure: isProd,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 12,
    });
    res.cookies.set(LAST_ACTIVE_COOKIE, String(Date.now()), {
      httpOnly: true,
      secure: isProd,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 12,
    });
    res.cookies.set("sr_company_id", user.defaultCompanyId, {
      httpOnly: false,
      secure: isProd,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 12,
    });
    res.cookies.set(ACTIVE_COMPANY_COOKIE, user.defaultCompanyId, {
      httpOnly: false,
      secure: isProd,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 12,
    });
    res.cookies.delete("sr_oauth_state");
    res.cookies.delete("sr_oauth_nonce");
    res.cookies.delete("sr_oauth_verifier");
    return res;
  } catch (err: any) {
    console.error("[GET /api/auth/google/callback] Error:", err);
    const detail = err?.message ? String(err.message).replace(/\s+/g, " ").slice(0, 160) : "Unknown error";
    return loginRedirect(`Google Sign-In verification failed: ${detail}`);
  }
}
