import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import {
  COOKIE_NAME,
  LAST_ACTIVE_COOKIE,
  createSessionToken,
  getDefaultPermissionsForRole,
} from "@/lib/auth";
import { ACTIVE_COMPANY_COOKIE } from "@/lib/tenant";
import { provisionNeonTenantBranch } from "@/lib/tenantDb";

export const dynamic = "force-dynamic";

function validateStrongPassword(password: string): string | null {
  if (password.length <= 12) {
    return "Password must be strictly more than 12 characters (at least 13 characters).";
  }
  if (!/[A-Z]/.test(password)) {
    return "Password must include at least one uppercase letter.";
  }
  if (!/[a-z]/.test(password)) {
    return "Password must include at least one lowercase letter.";
  }
  if (!/[0-9]/.test(password)) {
    return "Password must include at least one number.";
  }
  if (!/[^A-Za-z0-9]/.test(password)) {
    return "Password must include at least one special character.";
  }
  return null;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const name = typeof body?.name === "string" ? body.name.trim() : "";
    const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body?.password === "string" ? body.password : "";
    const workspaceName = typeof body?.workspaceName === "string" ? body.workspaceName.trim() : "";

    if (!name || name.length < 2) {
      return NextResponse.json({ success: false, error: "Full name is required." }, { status: 400 });
    }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ success: false, error: "Valid email address is required." }, { status: 400 });
    }

    const pwdError = validateStrongPassword(password);
    if (pwdError) {
      return NextResponse.json({ success: false, error: pwdError }, { status: 400 });
    }

    const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (existing) {
      return NextResponse.json(
        { success: false, error: "An account with this email already exists. Please sign in." },
        { status: 409 }
      );
    }

    const suffix = crypto.randomBytes(6).toString("hex");
    const trialCompanyId = `trial-${suffix}`;
    const companyCode = `TRL-${suffix.slice(0, 6).toUpperCase()}`;
    const passwordHash = await bcrypt.hash(password, 12);
    const permissions = getDefaultPermissionsForRole("SUPER_ADMIN");
    const trialEndsAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const finalWorkspaceName = workspaceName || `${name}'s Workspace`;

    const user = await prisma.$transaction(async (tx) => {
      await tx.company.create({
        data: {
          id: trialCompanyId,
          code: companyCode,
          name: finalWorkspaceName,
          tagline: "7-Day Free Trial Workspace",
          location: "",
          planStatus: "TRIAL",
          trialEndsAt,
        },
      });

      return tx.user.create({
        data: {
          name,
          email,
          passwordHash,
          role: "SUPER_ADMIN",
          permissions: permissions as any,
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
    });

    const neon = await provisionNeonTenantBranch({
      companyId: trialCompanyId,
      companyCode,
      companyName: finalWorkspaceName,
      trialEndsAt,
      user: { id: user.id, name: user.name, email: user.email, passwordHash },
    });
    if (neon.tenantDbUrl || neon.neonBranchId) {
      await prisma.company.update({
        where: { id: trialCompanyId },
        data: { tenantDbUrl: neon.tenantDbUrl, neonBranchId: neon.neonBranchId },
      });
    }

    const sessionToken = await createSessionToken({
      userId: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      activeCompanyId: trialCompanyId,
      permissions,
      mustChangePassword: false,
    });

    const isProd = process.env.NODE_ENV === "production";
    const res = NextResponse.json({ success: true, redirectTo: "/" });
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
    res.cookies.set("sr_company_id", trialCompanyId, {
      httpOnly: false,
      secure: isProd,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 12,
    });
    res.cookies.set(ACTIVE_COMPANY_COOKIE, trialCompanyId, {
      httpOnly: false,
      secure: isProd,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 12,
    });
    return res;
  } catch (err: any) {
    console.error("[POST /api/auth/register] Error:", err);
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to create account." },
      { status: 500 }
    );
  }
}
