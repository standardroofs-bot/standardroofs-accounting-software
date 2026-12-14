import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { verifyHashedOtp } from "@/lib/twoFactor";

export async function POST(request: Request) {
  try {
    const { email, otp, newPassword } = await request.json();
    const cleanEmail = String(email || "").trim().toLowerCase();
    const cleanOtp = String(otp || "").replace(/\D/g, "");
    const pwd = String(newPassword || "");

    if (!cleanEmail || cleanOtp.length !== 6) {
      return NextResponse.json(
        { success: false, error: "Valid email and 6-digit email OTP are required." },
        { status: 400 }
      );
    }

    if (pwd.length < 8 || !/[A-Za-z]/.test(pwd) || !/[0-9!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]/.test(pwd)) {
      return NextResponse.json(
        {
          success: false,
          error: "Password must be at least 8 characters and include letters plus a number or symbol.",
        },
        { status: 400 }
      );
    }

    const user = await prisma.user.findFirst({
      where: { email: { equals: cleanEmail, mode: "insensitive" }, active: true },
    });

    if (!user || !user.resetOtpHash || !user.resetOtpExpiresAt) {
      return NextResponse.json(
        { success: false, error: "Invalid or expired password reset OTP." },
        { status: 400 }
      );
    }

    if ((user.resetOtpAttempts || 0) >= 5) {
      return NextResponse.json(
        { success: false, error: "Too many invalid OTP attempts. Please request a new reset OTP." },
        { status: 429 }
      );
    }

    if (user.resetOtpExpiresAt <= new Date()) {
      return NextResponse.json(
        { success: false, error: "Reset OTP has expired (10-minute limit). Please request a new OTP." },
        { status: 400 }
      );
    }

    if (!verifyHashedOtp(cleanOtp, user.resetOtpHash)) {
      await prisma.user.update({
        where: { id: user.id },
        data: { resetOtpAttempts: (user.resetOtpAttempts || 0) + 1 },
      });
      return NextResponse.json(
        { success: false, error: "Incorrect 6-digit email OTP." },
        { status: 401 }
      );
    }

    const passwordHash = await bcrypt.hash(pwd, 12);

    await prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash,
        mustChangePassword: false,
        resetOtpHash: null,
        resetOtpExpiresAt: null,
        resetOtpAttempts: 0,
      },
    });

    await prisma.auditLog.create({
      data: {
        performedById: user.id,
        action: "PASSWORD_RESET",
        entityType: "User",
        entityId: user.id,
        newValues: JSON.stringify({ email: user.email, method: "SELF_SERVICE_EMAIL_OTP" }),
      },
    }).catch(() => {});

    return NextResponse.json({
      success: true,
      message: "Password updated successfully. You can now sign in with your new password and 2FA code.",
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message || "Failed to reset password." }, { status: 500 });
  }
}
