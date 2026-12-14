import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { dispatchOtpCode, generate6DigitOtp, hashOtp } from "@/lib/twoFactor";

export async function POST(request: Request) {
  try {
    const { email } = await request.json();
    const cleanEmail = String(email || "").trim().toLowerCase();

    if (!cleanEmail || !cleanEmail.includes("@")) {
      return NextResponse.json(
        { success: false, error: "Please enter a valid official email address." },
        { status: 400 }
      );
    }

    const user = await prisma.user.findFirst({
      where: { email: { equals: cleanEmail, mode: "insensitive" }, active: true },
    });

    if (user) {
      const otp = generate6DigitOtp();
      const resetOtpHash = hashOtp(otp);
      const resetOtpExpiresAt = new Date(Date.now() + 10 * 60 * 1000);

      await prisma.user.update({
        where: { id: user.id },
        data: {
          resetOtpHash,
          resetOtpExpiresAt,
          resetOtpAttempts: 0,
        },
      });

      const dispatchRes = await dispatchOtpCode({
        email: user.email,
        otp,
        purpose: "PASSWORD_RESET",
        userName: user.name,
      });

      if (!dispatchRes.emailSent) {
        return NextResponse.json(
          {
            success: false,
            error:
              "Email delivery is not configured on this server (SMTP or RESEND_API_KEY missing). Contact Super Admin to reset password.",
          },
          { status: 503 }
        );
      }
    }

    return NextResponse.json({
      success: true,
      message: `If ${cleanEmail} is registered, a 6-digit recovery OTP has been sent exclusively to that email (valid for 10 minutes).`,
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message || "Failed to initiate password reset." }, { status: 500 });
  }
}
