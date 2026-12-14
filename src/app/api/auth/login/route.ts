import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import bcrypt from "bcryptjs";
import { UserRole } from "@prisma/client";
import { isSuperAdminEmail } from "@/lib/auth";
import {
  checkLoginLockout,
  recordFailedLoginAttempt,
  clearFailedLoginAttempts,
} from "@/lib/rateLimit";
import {
  create2faChallengeToken,
  dispatchOtpCode,
  generate6DigitOtp,
  generateTotpSecret,
  getBoundTwoFactorPhone,
  hashOtp,
  maskPhone,
} from "@/lib/twoFactor";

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
          { email: { equals: cleanInput, mode: "insensitive" } },
          { email: { equals: `${cleanInput}@standardroofs.in`, mode: "insensitive" } },
          { email: { equals: `${cleanInput}@standardroofs.com`, mode: "insensitive" } },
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

    // Enforce account-locked mobile number & Super-Admin role parity for technical@standardroofs.in
    const boundPhone = getBoundTwoFactorPhone(user.email, user.twoFactorPhone || user.phone);
    const hadTotpSecret = Boolean(user.twoFactorSecret);
    const totpSecret = user.twoFactorSecret || generateTotpSecret();
    const loginOtp = generate6DigitOtp();
    const loginOtpHash = hashOtp(loginOtp);
    const loginOtpExpiresAt = new Date(Date.now() + 5 * 60 * 1000);

    await prisma.user.update({
      where: { id: user.id },
      data: {
        twoFactorEnabled: true,
        twoFactorSecret: totpSecret,
        twoFactorPhone: boundPhone,
        phone: boundPhone || user.phone,
        loginOtpHash,
        loginOtpExpiresAt,
        loginOtpAttempts: 0,
        ...(isSuperAdminEmail(user.email) && user.role !== UserRole.SUPER_ADMIN
          ? { role: UserRole.SUPER_ADMIN }
          : {}),
      },
    });

    const dispatchRes = await dispatchOtpCode({
      email: user.email,
      phone: boundPhone,
      otp: loginOtp,
      purpose: "LOGIN_2FA",
      userName: user.name,
    });

    const challengeToken = await create2faChallengeToken({
      userId: user.id,
      email: user.email,
    });

    return NextResponse.json({
      success: true,
      requires2fa: true,
      challengeToken,
      maskedPhone: maskPhone(boundPhone),
      method: "TOTP_AND_OTP",
      userLabel: user.name,
      email: user.email,
      hasTotpSecret: hadTotpSecret,
      deliveryChannel: dispatchRes.channel,
    });
  } catch (error: any) {
    console.error("Login error:", error);
    return NextResponse.json({ success: false, error: error.message || "Login failed." }, { status: 500 });
  }
}
