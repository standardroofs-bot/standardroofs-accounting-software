import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import {
  getCurrentUserSession,
  createSessionToken,
  COOKIE_NAME,
  LAST_ACTIVE_COOKIE,
  getDefaultPermissionsForRole,
} from "@/lib/auth";
import { getUserAllowedCompanies, STANDARD_ROOFS_COMPANY_ID } from "@/lib/tenant";

export async function POST(request: Request) {
  try {
    const session = await getCurrentUserSession();
    if (!session) {
      return NextResponse.json(
        { success: false, error: "Authentication required." },
        { status: 401 }
      );
    }

    const { currentPassword, newPassword } = await request.json();
    if (!currentPassword || !newPassword) {
      return NextResponse.json(
        { success: false, error: "Current password and new password are required." },
        { status: 400 }
      );
    }

    if (typeof newPassword !== "string" || newPassword.length < 10) {
      return NextResponse.json(
        { success: false, error: "New password must be at least 10 characters long." },
        { status: 400 }
      );
    }

    const user = await prisma.user.findUnique({
      where: { id: session.userId },
    });
    if (!user || !user.active) {
      return NextResponse.json(
        { success: false, error: "User account not found or deactivated." },
        { status: 404 }
      );
    }

    const currentMatches = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!currentMatches) {
      return NextResponse.json(
        { success: false, error: "Current temporary password is incorrect." },
        { status: 401 }
      );
    }

    const sameAsOld = await bcrypt.compare(newPassword, user.passwordHash);
    if (sameAsOld || newPassword === currentPassword) {
      return NextResponse.json(
        { success: false, error: "New password must be distinct from your temporary password." },
        { status: 400 }
      );
    }

    const newHash = await bcrypt.hash(newPassword, 12);
    await prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash: newHash,
        mustChangePassword: false,
      },
    });

    const allowedCompanies = await getUserAllowedCompanies(
      user.id,
      user.role,
      user.defaultCompanyId || STANDARD_ROOFS_COMPANY_ID
    );
    const defaultCompany = allowedCompanies.find((c) => c.isDefault) || allowedCompanies[0];
    const activeCompanyId = session.activeCompanyId || defaultCompany.id;
    const effectiveRole = defaultCompany.role || user.role;
    const permissions =
      (user.permissions as any) || getDefaultPermissionsForRole(effectiveRole);

    const freshToken = await createSessionToken({
      userId: user.id,
      email: user.email,
      name: user.name,
      role: effectiveRole,
      employeeId: user.employeeId || undefined,
      activeCompanyId,
      allowedCompanyIds: allowedCompanies.map((c) => c.id),
      permissions,
      mustChangePassword: false,
    });

    const response = NextResponse.json({
      success: true,
      message: "Password updated successfully.",
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: effectiveRole,
        mustChangePassword: false,
      },
    });

    response.cookies.set(COOKIE_NAME, freshToken, {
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

    return response;
  } catch (err: any) {
    console.error("Change password error:", err);
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to update password." },
      { status: 500 }
    );
  }
}
