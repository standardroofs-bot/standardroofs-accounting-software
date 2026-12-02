import assert from "node:assert/strict";
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { PrismaClient, UserRole } from "@prisma/client";

const prisma = new PrismaClient();
const BASE_URL = process.env.VERIFY_BASE_URL || "http://127.0.0.1:3000";

function extractCookies(res: Response): string {
  const getSetCookie = (res.headers as unknown as { getSetCookie?: () => string[] }).getSetCookie;
  const rawList = getSetCookie ? getSetCookie.call(res.headers) : [];
  if (rawList.length > 0) {
    return rawList.map((c) => c.split(";")[0]).join("; ");
  }
  const single = res.headers.get("set-cookie");
  return single ? single.split(",")[0].split(";")[0] : "";
}

async function loginAs(email: string, password: string) {
  const res = await fetch(`${BASE_URL}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const body = await res.json();
  return { status: res.status, body, cookie: extractCookies(res) };
}

async function createProbeUser(role: UserRole, mustChangePassword: boolean) {
  const email = `__rbac_probe_${role.toLowerCase()}_${crypto.randomBytes(3).toString("hex")}@standardroofs.in`;
  const tempPwd = `Tmp#${crypto.randomBytes(8).toString("hex")}9A`;
  const hash = await bcrypt.hash(tempPwd, 10);
  const user = await prisma.user.create({
    data: {
      email,
      name: `RBAC Probe ${role}`,
      role,
      passwordHash: hash,
      defaultCompanyId: "standard-roofs",
      active: true,
      mustChangePassword,
    },
  });
  await prisma.userCompanyAccess.create({
    data: { userId: user.id, companyId: "standard-roofs", role, isDefault: true },
  });
  return { id: user.id, email, tempPwd };
}

async function main() {
  const probeIds: string[] = [];
  try {
    // 1. Verify all 10 provisioned @standardroofs.in accounts have bcrypt hashes & mustChangePassword=true
    const expectedEmails = [
      "srimanikandan@standardroofs.in",
      "monika@standardroofs.in",
      "gowrishanker.g@standardroofs.in",
      "sivakumar@standardroofs.in",
      "thiyagarajan@standardroofs.in",
      "periyasamy@standardroofs.in",
      "sabari@standardroofs.in",
      "adhikesavan@standardroofs.in",
      "kavinkumar@standardroofs.in",
      "ravi@standardroofs.in",
    ];
    const users = await prisma.user.findMany({
      where: { email: { in: expectedEmails } },
      select: { email: true, role: true, passwordHash: true, mustChangePassword: true },
    });
    assert.equal(users.length, 10, "All 10 @standardroofs.in users must exist");
    for (const u of users) {
      assert.ok(u.passwordHash.startsWith("$2"), `${u.email} must use bcrypt hash`);
      assert.equal(u.mustChangePassword, true, `${u.email} must have mustChangePassword=true`);
    }
    console.log("PASS [1/5]: All 10 @standardroofs.in accounts verified with bcrypt + mustChangePassword=true");

    // 2. Brute-force lockout test
    const lockoutEmail = `lockout_probe_${Date.now()}@standardroofs.in`;
    for (let i = 1; i <= 5; i++) {
      const r = await loginAs(lockoutEmail, "WrongPassword!123");
      assert.equal(r.status, 401, `Attempt ${i} should return 401`);
    }
    const lockedRes = await loginAs(lockoutEmail, "WrongPassword!123");
    assert.equal(lockedRes.status, 429, "6th failed attempt must trigger 429 lockout");
    console.log("PASS [2/5]: Brute-force login lockout returns 429 after 5 failed attempts");

    // 3. mustChangePassword enforcement & /api/auth/change-password flow
    const empProbe = await createProbeUser(UserRole.EMPLOYEE, true);
    probeIds.push(empProbe.id);
    const loginTemp = await loginAs(empProbe.email, empProbe.tempPwd);
    assert.equal(loginTemp.status, 200);
    assert.equal(loginTemp.body.user.mustChangePassword, true);

    const blockedBeforeReset = await fetch(`${BASE_URL}/api/my-attendance`, {
      headers: { Cookie: loginTemp.cookie },
    });
    assert.equal(blockedBeforeReset.status, 403, "API must return 403 while mustChangePassword=true");

    const weakReset = await fetch(`${BASE_URL}/api/auth/change-password`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: loginTemp.cookie },
      body: JSON.stringify({ currentPassword: empProbe.tempPwd, newPassword: "short" }),
    });
    assert.equal(weakReset.status, 400, "Weak password (<10 chars) must return 400");

    const newStrongPwd = `Strong#${crypto.randomBytes(8).toString("hex")}7Z`;
    const okReset = await fetch(`${BASE_URL}/api/auth/change-password`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: loginTemp.cookie },
      body: JSON.stringify({ currentPassword: empProbe.tempPwd, newPassword: newStrongPwd }),
    });
    assert.equal(okReset.status, 200, "Valid password change must return 200");
    const okResetCookie = extractCookies(okReset) || loginTemp.cookie;
    const okResetBody = await okReset.json();
    assert.equal(okResetBody.user.mustChangePassword, false);
    console.log("PASS [3/5]: mustChangePassword enforces 403 until strong (>=10 char) reset completes");

    // 4. HR & Admin allowed (200 / non-403)
    for (const role of [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER]) {
      const p = await createProbeUser(role, false);
      probeIds.push(p.id);
      const l = await loginAs(p.email, p.tempPwd);
      assert.equal(l.status, 200);

      const payrollRes = await fetch(`${BASE_URL}/api/payroll?month=2026-11`, {
        headers: { Cookie: l.cookie },
      });
      assert.equal(payrollRes.status, 200, `${role} should get 200 on /api/payroll`);

      const kycUploadRes = await fetch(`${BASE_URL}/api/upload/kyc`, {
        method: "POST",
        headers: { Cookie: l.cookie },
      });
      assert.notEqual(kycUploadRes.status, 403, `${role} must not get 403 on /api/upload/kyc`);
    }
    console.log("PASS [4/5]: SUPER_ADMIN & HR_MANAGER pass Payroll & KYC RBAC checks");

    // 5. Restricted roles receive 403 Forbidden on KYC & Payroll
    for (const role of [UserRole.PROJECT_MANAGER, UserRole.VIEWER, UserRole.EMPLOYEE]) {
      let cookie = okResetCookie;
      if (role !== UserRole.EMPLOYEE) {
        const p = await createProbeUser(role, false);
        probeIds.push(p.id);
        const l = await loginAs(p.email, p.tempPwd);
        assert.equal(l.status, 200);
        cookie = l.cookie;
      }

      const kycFileRes = await fetch(`${BASE_URL}/api/files/kyc/nonexistent.png`, {
        headers: { Cookie: cookie },
      });
      assert.equal(kycFileRes.status, 403, `${role} must get 403 on /api/files/kyc/*`);

      const kycUpRes = await fetch(`${BASE_URL}/api/upload/kyc`, {
        method: "POST",
        headers: { Cookie: cookie },
      });
      assert.equal(kycUpRes.status, 403, `${role} must get 403 on /api/upload/kyc`);

      const payGenRes = await fetch(`${BASE_URL}/api/payroll/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({}),
      });
      assert.equal(payGenRes.status, 403, `${role} must get 403 on /api/payroll/generate`);

      if (role !== UserRole.EMPLOYEE) {
        const payGetRes = await fetch(`${BASE_URL}/api/payroll?month=2026-11`, {
          headers: { Cookie: cookie },
        });
        assert.equal(payGetRes.status, 403, `${role} must get 403 on /api/payroll`);
      }
    }
    console.log("PASS [5/5]: Restricted roles (PROJECT_MANAGER, VIEWER, EMPLOYEE) receive 403 Forbidden");
    console.log("ALL RBAC & AUTH SECURITY CHECKS PASSED (100%).");
  } finally {
    if (probeIds.length > 0) {
      await prisma.userCompanyAccess.deleteMany({ where: { userId: { in: probeIds } } });
      await prisma.user.deleteMany({ where: { id: { in: probeIds } } });
    }
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("RBAC VERIFICATION FAILED:", err);
  process.exit(1);
});
