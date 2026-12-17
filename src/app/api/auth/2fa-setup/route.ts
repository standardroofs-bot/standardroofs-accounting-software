import { NextRequest, NextResponse } from "next/server";
import QRCode from "qrcode";
import { prisma } from "@/lib/prisma";
import { getCurrentUserSession, isEffectiveSuperAdmin } from "@/lib/auth";
import {
  buildOtpAuthUri,
  generateTotpSecret,
  getBoundTwoFactorPhone,
  maskPhone,
  normalizeLast10Digits,
  OFFICIAL_ACCOUNT_PHONES,
  verify2faChallengeToken,
} from "@/lib/twoFactor";
import { getActiveTenantContext, STANDARD_ROOFS_COMPANY_ID } from "@/lib/tenant";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const challengeToken = searchParams.get("challengeToken");
    const phoneCheck = searchParams.get("phone");
    const targetUserIdParam = searchParams.get("userId");
    const listAll = searchParams.get("list") === "1";

    const session = await getCurrentUserSession();
    let actorUserId: string | null = session?.userId || null;
    let isSuper = session ? isEffectiveSuperAdmin(session.role, session.email) : false;
    let viaChallenge = false;

    if (!actorUserId && challengeToken) {
      const challenge = await verify2faChallengeToken(challengeToken);
      if (challenge) {
        actorUserId = challenge.userId;
        viaChallenge = true;
      }
    }

    if (!actorUserId) {
      return NextResponse.json({ success: false, error: "Authentication required." }, { status: 401 });
    }

    if (listAll) {
      if (!isSuper) {
        return NextResponse.json({ success: false, error: "Forbidden." }, { status: 403 });
      }
      const tenant = await getActiveTenantContext();
      const isPrimary = tenant.companyId === STANDARD_ROOFS_COMPANY_ID;
      const users = await prisma.user.findMany({
        where: {
          active: true,
          ...(isPrimary
            ? {}
            : {
                OR: [
                  { companyAccess: { some: { companyId: tenant.companyId } } },
                  { defaultCompanyId: tenant.companyId },
                ],
              }),
        },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          phone: true,
          twoFactorEnabled: true,
          twoFactorPhone: true,
          twoFactorSecret: true,
          loginOtpHash: true,
        },
        orderBy: { email: "asc" },
      });

      const accounts = users.map((u) => {
        const bound = getBoundTwoFactorPhone(u.email, u.twoFactorPhone || u.phone);
        return {
          id: u.id,
          name: u.name,
          email: u.email,
          role: u.role,
          maskedPhone: maskPhone(bound),
          isOfficialBound: Boolean(OFFICIAL_ACCOUNT_PHONES[u.email.toLowerCase()]),
          twoFactorEnabled: u.twoFactorEnabled,
          hasTotpPaired: Boolean(u.twoFactorSecret),
          verifiedOnce: u.loginOtpHash === "VERIFIED_ONCE" && Boolean(u.twoFactorSecret),
        };
      });

      return NextResponse.json({ success: true, accounts });
    }

    const targetId = targetUserIdParam && isSuper ? targetUserIdParam : actorUserId;
    const user = await prisma.user.findUnique({
      where: { id: targetId },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        twoFactorPhone: true,
        twoFactorSecret: true,
      },
    });

    if (!user) {
      return NextResponse.json({ success: false, error: "User not found." }, { status: 404 });
    }

    const secret = user.twoFactorSecret || generateTotpSecret();
    const boundPhone = getBoundTwoFactorPhone(user.email, user.twoFactorPhone || user.phone);

    if (viaChallenge) {
      const expectedLast10 = normalizeLast10Digits(boundPhone);
      const providedLast10 = normalizeLast10Digits(phoneCheck);
      if (!expectedLast10) {
        return NextResponse.json(
          {
            success: false,
            error: "No registered mobile number is bound to this account. Contact Super Admin in Settings to pair.",
          },
          { status: 403 }
        );
      }
      if (!providedLast10 || providedLast10 !== expectedLast10) {
        return NextResponse.json(
          {
            success: false,
            error: `Phone number mismatch! Please enter this account's exact registered 10-digit mobile number (${maskPhone(boundPhone)}).`,
          },
          { status: 403 }
        );
      }
    }

    if (!user.twoFactorSecret || (boundPhone && user.twoFactorPhone !== boundPhone)) {
      await prisma.user.update({
        where: { id: user.id },
        data: {
          twoFactorSecret: secret,
          twoFactorPhone: boundPhone,
          twoFactorEnabled: true,
        },
      });
    }

    const otpAuthUri = buildOtpAuthUri(user.email, secret);
    const qrDataUrl = await QRCode.toDataURL(otpAuthUri, { width: 220, margin: 1 });

    return NextResponse.json({
      success: true,
      userId: user.id,
      email: user.email,
      name: user.name,
      maskedPhone: maskPhone(boundPhone),
      qrDataUrl,
      manualKey: secret,
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message || "Failed to load 2FA setup." }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getCurrentUserSession();
    if (!session || !isEffectiveSuperAdmin(session.role, session.email)) {
      return NextResponse.json({ success: false, error: "Forbidden: Super Admin or Technical access required." }, { status: 403 });
    }

    const { action, targetUserId } = await req.json();
    if (action === "reset_totp" && targetUserId) {
      const target = await prisma.user.findUnique({ where: { id: String(targetUserId) } });
      if (!target) {
        return NextResponse.json({ success: false, error: "User not found." }, { status: 404 });
      }
      const nextSecret = generateTotpSecret();
      const boundPhone = getBoundTwoFactorPhone(target.email, target.twoFactorPhone || target.phone);
      await prisma.user.update({
        where: { id: target.id },
        data: {
          twoFactorSecret: nextSecret,
          twoFactorPhone: boundPhone,
          twoFactorEnabled: true,
          loginOtpHash: null,
          loginOtpExpiresAt: null,
          loginOtpAttempts: 0,
        },
      });

      await prisma.auditLog.create({
        data: {
          performedById: session.userId,
          action: "2FA_DEVICE_RESET",
          entityType: "User",
          entityId: target.id,
          newValues: JSON.stringify({ targetEmail: target.email, resetBy: session.email }),
        },
      }).catch(() => {});

      const otpAuthUri = buildOtpAuthUri(target.email, nextSecret);
      const qrDataUrl = await QRCode.toDataURL(otpAuthUri, { width: 220, margin: 1 });

      return NextResponse.json({
        success: true,
        message: `Reset Zoho OneAuth secret for ${target.email}.`,
        qrDataUrl,
        manualKey: nextSecret,
        email: target.email,
        maskedPhone: maskPhone(boundPhone),
      });
    }

    return NextResponse.json({ success: false, error: "Invalid action." }, { status: 400 });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message || "Failed to update 2FA." }, { status: 500 });
  }
}
