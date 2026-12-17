import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { UserRole } from "@prisma/client";
import {
  COOKIE_NAME,
  createSessionToken,
  isSuperAdminEmail,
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
  createTrustedDeviceToken,
  getSecretVersion,
  TRUSTED_DEVICE_COOKIE,
  verify2faChallengeToken,
  verifyHashedOtp,
  verifyTotpCode,
} from "@/lib/twoFactor";

export async function POST(request: Request) {
  try {
    const { challengeToken, code } = await request.json();

    if (!challengeToken || !code) {
      return NextResponse.json(
        { success: false, error: "Challenge token and 6-digit verification code are required." },
        { status: 400 }
      );
    }

    const cleanCode = String(code).replace(/\D/g, "");
    if (cleanCode.length !== 6) {
      return NextResponse.json(
        { success: false, error: "Please enter a valid 6-digit verification code." },
        { status: 400 }
      );
    }

    const challenge = await verify2faChallengeToken(String(challengeToken));
    if (!challenge) {
      return NextResponse.json(
        { success: false, error: "2FA session expired. Please sign in with email and password again." },
        { status: 401 }
      );
    }

    const user = await prisma.user.findUnique({
      where: { id: challenge.userId },
    });

    if (!user || !user.active) {
      return NextResponse.json(
        { success: false, error: "Account not found or deactivated." },
        { status: 401 }
      );
    }

    if ((user.loginOtpAttempts || 0) >= 5) {
      return NextResponse.json(
        { success: false, error: "Maximum 2FA attempts exceeded. Please sign in again." },
        { status: 429 }
      );
    }

    const isTotpValid = verifyTotpCode(user.twoFactorSecret, cleanCode, 1);
    const isOtpNotExpired = Boolean(user.loginOtpExpiresAt && user.loginOtpExpiresAt > new Date());
    const isSmsOrEmailOtpValid = isOtpNotExpired && verifyHashedOtp(cleanCode, user.loginOtpHash);

    if (!isTotpValid && !isSmsOrEmailOtpValid) {
      await prisma.user.update({
        where: { id: user.id },
        data: { loginOtpAttempts: (user.loginOtpAttempts || 0) + 1 },
      });
      const remaining = Math.max(0, 5 - ((user.loginOtpAttempts || 0) + 1));
      return NextResponse.json(
        {
          success: false,
          error:
            remaining > 0
              ? `Invalid 6-digit code. ${remaining} attempt(s) remaining.`
              : "Maximum 2FA attempts exceeded. Please sign in again.",
        },
        { status: 401 }
      );
    }

    // Mark this account as having completed its one-time 2FA verification
    await prisma.user.update({
      where: { id: user.id },
      data: {
        loginOtpHash: "VERIFIED_ONCE",
        loginOtpExpiresAt: null,
        loginOtpAttempts: 0,
      },
    });

    const effectiveUserRole = isSuperAdminEmail(user.email) ? UserRole.SUPER_ADMIN : user.role;

    if (isInternalStandardRoofsEmail(user.email)) {
      await ensureStandardRoofsUsersUnified(true);
      await ensureCanonicalStandardRoofsAccess(user.id, effectiveUserRole);
    }

    const allowedCompanies = await getUserAllowedCompanies(
      user.id,
      effectiveUserRole,
      user.defaultCompanyId || STANDARD_ROOFS_COMPANY_ID
    );
    const defaultCompany = allowedCompanies.find((c) => c.isDefault) || allowedCompanies[0];
    const activeCompanyId = defaultCompany.id;
    const effectiveRole = isSuperAdminEmail(user.email)
      ? UserRole.SUPER_ADMIN
      : defaultCompany.role || effectiveUserRole;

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

    await prisma.auditLog.create({
      data: {
        performedById: user.id,
        action: "LOGIN_2FA_VERIFIED",
        entityType: "User",
        entityId: user.id,
        newValues: JSON.stringify({
          method: isTotpValid ? "ZOHO_ONEAUTH_TOTP" : "SMS_OR_EMAIL_OTP",
          email: user.email,
        }),
      },
    }).catch(() => {});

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
      maxAge: 12 * 60 * 60,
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

    if (user.twoFactorSecret) {
      const trustedToken = await createTrustedDeviceToken({
        userId: user.id,
        email: user.email,
        secretVersion: getSecretVersion(user.twoFactorSecret),
      });
      response.cookies.set(TRUSTED_DEVICE_COOKIE, trustedToken, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: 30 * 24 * 60 * 60, // 30 days on this verified device
      });
    }

    return response;
  } catch (error: any) {
    console.error("2FA Verify Error:", error);
    return NextResponse.json({ success: false, error: error.message || "2FA verification failed." }, { status: 500 });
  }
}
