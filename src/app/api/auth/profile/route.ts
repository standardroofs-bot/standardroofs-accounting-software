import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { getCurrentUserSession, isSuperAdminEmail } from "@/lib/auth";
import { UserRole } from "@prisma/client";
import { getUploadWriteDirs } from "@/lib/uploadPaths";
import {
  generateTotpSecret,
  getBoundTwoFactorPhone,
  maskPhone,
  OFFICIAL_ACCOUNT_PHONES,
  resolveUserAvatarUrl,
  TRUSTED_DEVICE_COOKIE,
} from "@/lib/twoFactor";

export async function GET() {
  try {
    const session = await getCurrentUserSession();
    if (!session) {
      return NextResponse.json({ success: false, error: "Authentication required." }, { status: 401 });
    }

    const user = await prisma.user.findUnique({
      where: { id: session.userId },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        phone: true,
        twoFactorPhone: true,
        twoFactorEnabled: true,
        twoFactorSecret: true,
        defaultCompanyId: true,
        createdAt: true,
      },
    });

    if (!user) {
      return NextResponse.json({ success: false, error: "User not found." }, { status: 404 });
    }

    const recentLogs = await prisma.auditLog.findMany({
      where: { performedById: user.id },
      orderBy: { createdAt: "desc" },
      take: 12,
      select: {
        id: true,
        action: true,
        entityType: true,
        newValues: true,
        createdAt: true,
      },
    });

    const boundPhone = getBoundTwoFactorPhone(user.email, user.twoFactorPhone || user.phone);
    const effectiveRole = isSuperAdminEmail(user.email) ? UserRole.SUPER_ADMIN : user.role;

    return NextResponse.json({
      success: true,
      profile: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: effectiveRole,
        phone: boundPhone || "",
        maskedPhone: maskPhone(boundPhone),
        isOfficialBound: Boolean(OFFICIAL_ACCOUNT_PHONES[user.email.toLowerCase()]),
        twoFactorEnabled: user.twoFactorEnabled,
        hasTotpPaired: Boolean(user.twoFactorSecret),
        avatarUrl: resolveUserAvatarUrl(user.id),
        createdAt: user.createdAt,
      },
      recentLogs,
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message || "Failed to load profile." }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const session = await getCurrentUserSession();
    if (!session) {
      return NextResponse.json({ success: false, error: "Authentication required." }, { status: 401 });
    }

    const body = await req.json();
    const nextName = typeof body?.name === "string" ? body.name.trim() : "";
    const nextPhone = typeof body?.phone === "string" ? body.phone.trim() : "";

    if (!nextName || nextName.length < 2) {
      return NextResponse.json({ success: false, error: "Full name must be at least 2 characters." }, { status: 400 });
    }

    const isOfficial = Boolean(OFFICIAL_ACCOUNT_PHONES[session.email.toLowerCase()]);
    const updateData: Record<string, any> = { name: nextName };

    if (!isOfficial && nextPhone) {
      updateData.phone = nextPhone;
      updateData.twoFactorPhone = nextPhone;
    }

    const updated = await prisma.user.update({
      where: { id: session.userId },
      data: updateData,
      select: { id: true, name: true, email: true, phone: true, twoFactorPhone: true },
    });

    await prisma.auditLog.create({
      data: {
        performedById: session.userId,
        action: "PROFILE_UPDATED",
        entityType: "User",
        entityId: session.userId,
        newValues: JSON.stringify({ name: updated.name }),
      },
    }).catch(() => {});

    return NextResponse.json({ success: true, profile: updated });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message || "Failed to update profile." }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getCurrentUserSession();
    if (!session) {
      return NextResponse.json({ success: false, error: "Authentication required." }, { status: 401 });
    }

    const contentType = req.headers.get("content-type") || "";
    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      const file = formData.get("file") as File | null;
      if (!file) {
        return NextResponse.json({ success: false, error: "No image file provided." }, { status: 400 });
      }
      if (file.size > 5 * 1024 * 1024) {
        return NextResponse.json({ success: false, error: "Profile picture must be under 5 MB." }, { status: 400 });
      }

      const extMatch = (file.name || "").match(/\.([a-zA-Z0-9]+)$/);
      const ext = extMatch ? extMatch[1].toLowerCase() : "png";
      if (!["png", "jpg", "jpeg", "webp"].includes(ext)) {
        return NextResponse.json(
          { success: false, error: "Only PNG, JPG, JPEG, or WEBP images are allowed." },
          { status: 400 }
        );
      }

      const buffer = Buffer.from(await file.arrayBuffer());
      const filename = `user_${session.userId}.${ext}`;
      const avatarDirs = getUploadWriteDirs("avatars");
      for (const dir of avatarDirs) {
        if (!fs.existsSync(dir)) {
          fs.mkdirSync(dir, { recursive: true });
        }
        // Remove previous extensions for this user
        for (const oldExt of ["png", "jpg", "jpeg", "webp"]) {
          const oldPath = path.join(dir, `user_${session.userId}.${oldExt}`);
          if (fs.existsSync(oldPath)) {
            try {
              fs.unlinkSync(oldPath);
            } catch {}
          }
        }
        fs.writeFileSync(path.join(dir, filename), buffer);
      }

      const avatarUrl = `/api/files/avatars/${filename}?v=${Date.now()}`;
      return NextResponse.json({ success: true, avatarUrl });
    }

    const body = await req.json();
    if (body?.action === "change_password") {
      const currentPassword = String(body.currentPassword || "");
      const newPassword = String(body.newPassword || "");

      if (
        newPassword.length < 8 ||
        !/[A-Za-z]/.test(newPassword) ||
        !/[0-9!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]/.test(newPassword)
      ) {
        return NextResponse.json(
          {
            success: false,
            error: "New password must be at least 8 characters and include letters plus a number or symbol.",
          },
          { status: 400 }
        );
      }

      const user = await prisma.user.findUnique({ where: { id: session.userId } });
      if (!user) {
        return NextResponse.json({ success: false, error: "User not found." }, { status: 404 });
      }

      if (user.passwordHash) {
        const ok = await bcrypt.compare(currentPassword, user.passwordHash);
        if (!ok) {
          return NextResponse.json({ success: false, error: "Current password is incorrect." }, { status: 401 });
        }
      }

      const passwordHash = await bcrypt.hash(newPassword, 12);
      await prisma.user.update({
        where: { id: user.id },
        data: { passwordHash, mustChangePassword: false },
      });

      await prisma.auditLog.create({
        data: {
          performedById: user.id,
          action: "PASSWORD_CHANGED",
          entityType: "User",
          entityId: user.id,
          newValues: JSON.stringify({ email: user.email }),
        },
      }).catch(() => {});

      return NextResponse.json({ success: true, message: "Password updated successfully." });
    }

    if (body?.action === "revoke_trusted_devices") {
      const nextSecret = generateTotpSecret();
      await prisma.user.update({
        where: { id: session.userId },
        data: {
          twoFactorSecret: nextSecret,
          loginOtpHash: null,
          loginOtpExpiresAt: null,
          loginOtpAttempts: 0,
        },
      });

      await prisma.auditLog.create({
        data: {
          performedById: session.userId,
          action: "2FA_DEVICES_REVOKED",
          entityType: "User",
          entityId: session.userId,
          newValues: JSON.stringify({ email: session.email }),
        },
      }).catch(() => {});

      const res = NextResponse.json({
        success: true,
        message: "All trusted devices revoked. Next login will require a fresh 2FA code & Zoho OneAuth re-pairing.",
      });
      res.cookies.delete(TRUSTED_DEVICE_COOKIE);
      return res;
    }

    return NextResponse.json({ success: false, error: "Invalid action." }, { status: 400 });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message || "Profile action failed." }, { status: 500 });
  }
}
