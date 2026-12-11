import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import bcrypt from "bcryptjs";
import {
  createSessionToken,
  COOKIE_NAME,
  LAST_ACTIVE_COOKIE,
  resolveEffectivePermissions,
} from "@/lib/auth";
import {
  ACTIVE_COMPANY_COOKIE,
  ensureCanonicalStandardRoofsAccess,
  ensureStandardRoofsUsersUnified,
  getUserAllowedCompanies,
  isInternalStandardRoofsEmail,
  STANDARD_ROOFS_COMPANY_ID,
} from "@/lib/tenant";
import {
  checkLoginLockout,
  recordFailedLoginAttempt,
  clearFailedLoginAttempts,
} from "@/lib/rateLimit";

function getRequestIp(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim();
  return req.headers.get("x-real-ip") || "127.0.0.1";
}

export async function POST(request: Request) {
  try {
    const { email, password } = await request.json();

    if (!email || !password) {
      return NextResponse.json(
        { success: false, error: "Email and password are required." },
        { status: 400 }
      );
    }

    const clientIp = getRequestIp(request);
    const cleanInput = email.trim().toLowerCase();
    const lockout = checkLoginLockout(clientIp, cleanInput);
    if (lockout.locked) {
      const res = NextResponse.json(
        {
          success: false,
          error: `Too many failed login attempts. Account temporarily locked. Try again in ${Math.ceil(lockout.retryAfter / 60)} minute(s).`,
          retryAfter: lockout.retryAfter,
        },
        { status: 429 }
      );
      res.headers.set("Retry-After", String(lockout.retryAfter));
      return res;
    }
    const user = await prisma.user.findFirst({
      where: {
        OR: [
          { email: cleanInput },
          { email: `${cleanInput}@standardroofs.in` },
          { email: `${cleanInput}@standardroofs.com` },
          {
            employeeId: {
              in: (
                await prisma.employeeOrLabour.findMany({
                  where: { employeeCode: { equals: email.trim(), mode: "insensitive" } },
                  select: { id: true },
                })
              ).map((e) => e.id),
            },
          },
        ],
      },
    });

    if (!user || !user.active) {
      recordFailedLoginAttempt(clientIp, cleanInput);
      return NextResponse.json(
        { success: false, error: "Invalid credentials or account is deactivated." },
        { status: 401 }
      );
    }

    const passwordMatch = await bcrypt.compare(password, user.passwordHash);
    if (!passwordMatch) {
      const failResult = recordFailedLoginAttempt(clientIp, cleanInput);
      if (failResult.locked) {
        const res = NextResponse.json(
          {
            success: false,
            error: "Too many failed login attempts. Account locked for 15 minutes.",
            retryAfter: failResult.retryAfter,
          },
          { status: 429 }
        );
        res.headers.set("Retry-After", String(failResult.retryAfter));
        return res;
      }
      return NextResponse.json(
        { success: false, error: "Invalid email or password." },
        { status: 401 }
      );
    }

    clearFailedLoginAttempts(clientIp, cleanInput);

    if (isInternalStandardRoofsEmail(user.email)) {
      await ensureStandardRoofsUsersUnified(true);
      await ensureCanonicalStandardRoofsAccess(user.id, user.role);
    }

    const allowedCompanies = await getUserAllowedCompanies(
      user.id,
      user.role,
      user.defaultCompanyId || STANDARD_ROOFS_COMPANY_ID
    );
    const defaultCompany = allowedCompanies.find((c) => c.isDefault) || allowedCompanies[0];
    const activeCompanyId = defaultCompany.id;
    const effectiveRole = defaultCompany.role || user.role;

    const permissions = resolveEffectivePermissions(
      effectiveRole,
      user.permissions as any,
      user.email
    );

    const token = await createSessionToken({
      userId: user.id,
      email: user.email,
      name: user.name,
      role: effectiveRole,
      employeeId: user.employeeId || undefined,
      activeCompanyId,
      allowedCompanyIds: allowedCompanies.map((c) => c.id),
      permissions,
      mustChangePassword: Boolean(user.mustChangePassword),
    });

    const response = NextResponse.json({
      success: true,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: effectiveRole,
        employeeId: user.employeeId || undefined,
        activeCompanyId,
        allowedCompanies,
        permissions,
        mustChangePassword: Boolean(user.mustChangePassword),
      },
    });

    response.cookies.set(COOKIE_NAME, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 12 * 60 * 60, // 12 hours max session
    });
    response.cookies.set(LAST_ACTIVE_COOKIE, String(Date.now()), {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 12 * 60 * 60,
    });
    response.cookies.set(ACTIVE_COMPANY_COOKIE, activeCompanyId, {
      httpOnly: false,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 12 * 60 * 60,
    });

    return response;
  } catch (error: any) {
    console.error("Login error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
