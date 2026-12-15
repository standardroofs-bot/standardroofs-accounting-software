import crypto from "crypto";
import nodemailer from "nodemailer";
import { SignJWT, jwtVerify } from "jose";
import { resolveUploadFile } from "@/lib/uploadPaths";

export const TRUSTED_DEVICE_COOKIE = "sr_trusted_device";

export function normalizeLast10Digits(phone?: string | null): string {
  return String(phone || "").replace(/\D/g, "").slice(-10);
}

export function getSecretVersion(secret?: string | null): string {
  return crypto
    .createHash("sha256")
    .update(String(secret || ""))
    .digest("hex")
    .slice(0, 12);
}

export function resolveUserAvatarUrl(userId?: string | null): string | null {
  if (!userId) return null;
  for (const ext of ["png", "jpg", "jpeg", "webp"]) {
    const fileName = `user_${userId}.${ext}`;
    if (resolveUploadFile(["avatars", fileName]).found) {
      return `/api/files/avatars/${fileName}`;
    }
  }
  return null;
}

export const OFFICIAL_ACCOUNT_PHONES: Record<string, string> = {
  "info@standardroofs.in": "+91 96864 75787",
  "superadmin@standardroofs.in": "+91 96864 75787",
  "technical@standardroofs.in": "+91 63821 21634",
  "accounts@standardroofs.in": "+91 86084 75737",
  "hr@standardroofs.in": "+91 86084 75767",
  "seniormanager@standardroofs.in": "+91 86084 75799",
  "manager@standardroofs.in": "+91 86084 75790",
};

export function getBoundTwoFactorPhone(email?: string | null, fallbackPhone?: string | null): string | null {
  const clean = String(email || "").trim().toLowerCase();
  if (OFFICIAL_ACCOUNT_PHONES[clean]) {
    return OFFICIAL_ACCOUNT_PHONES[clean];
  }
  return fallbackPhone ? String(fallbackPhone).trim() : null;
}

export function maskPhone(phone?: string | null): string {
  const digits = String(phone || "").replace(/\D/g, "");
  if (digits.length < 4) return "Registered Mobile";
  return `+91 ••••• ${digits.slice(-5)}`;
}

function getChallengeSecret(): Uint8Array {
  const secret = process.env.JWT_SECRET || process.env.AUTH_SECRET || "sr-books-fallback-2fa-secret-key-2026";
  return new TextEncoder().encode(secret);
}

export async function create2faChallengeToken(payload: { userId: string; email: string }): Promise<string> {
  return await new SignJWT({
    userId: payload.userId,
    email: payload.email.toLowerCase(),
    purpose: "2fa_login",
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("5m")
    .sign(getChallengeSecret());
}

export async function verify2faChallengeToken(
  token: string
): Promise<{ userId: string; email: string } | null> {
  try {
    const { payload } = await jwtVerify(token, getChallengeSecret());
    if (payload.purpose !== "2fa_login" || typeof payload.userId !== "string" || typeof payload.email !== "string") {
      return null;
    }
    return { userId: payload.userId, email: payload.email };
  } catch {
    return null;
  }
}

export async function createTrustedDeviceToken(payload: {
  userId: string;
  email: string;
  secretVersion: string;
}): Promise<string> {
  return await new SignJWT({
    userId: payload.userId,
    email: payload.email.toLowerCase(),
    sv: payload.secretVersion,
    purpose: "trusted_device",
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("30d")
    .sign(getChallengeSecret());
}

export async function verifyTrustedDeviceToken(
  token: string | undefined | null,
  expectedUserId: string,
  expectedSecretVersion: string
): Promise<boolean> {
  if (!token || !expectedSecretVersion) return false;
  try {
    const { payload } = await jwtVerify(token, getChallengeSecret());
    return (
      payload.purpose === "trusted_device" &&
      payload.userId === expectedUserId &&
      payload.sv === expectedSecretVersion
    );
  } catch {
    return false;
  }
}

export function generate6DigitOtp(): string {
  return crypto.randomInt(100000, 1000000).toString();
}

export function hashOtp(otp: string): string {
  return crypto.createHash("sha256").update(otp.trim()).digest("hex");
}

export function verifyHashedOtp(otp: string, expectedHash?: string | null): boolean {
  if (!expectedHash) return false;
  const actual = hashOtp(otp);
  const aBuf = Buffer.from(actual, "hex");
  const bBuf = Buffer.from(expectedHash, "hex");
  if (aBuf.length !== bBuf.length) return false;
  return crypto.timingSafeEqual(aBuf, bBuf);
}

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function generateTotpSecret(byteLength = 20): string {
  const bytes = crypto.randomBytes(byteLength);
  let bits = 0;
  let value = 0;
  let output = "";
  for (let i = 0; i < bytes.length; i++) {
    value = (value << 8) | bytes[i];
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

function decodeBase32(secret: string): Buffer {
  const clean = secret.toUpperCase().replace(/[^A-Z2-7]/g, "");
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (let i = 0; i < clean.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(clean[i]);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

function computeTotpAtCounter(secret: string, counter: number): string {
  const key = decodeBase32(secret);
  const buf = Buffer.alloc(8);
  const high = Math.floor(counter / 0x100000000);
  const low = counter >>> 0;
  buf.writeUInt32BE(high, 0);
  buf.writeUInt32BE(low, 4);

  const hmac = crypto.createHmac("sha1", key).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(code % 1000000).padStart(6, "0");
}

export function verifyTotpCode(secret?: string | null, code?: string | null, window = 1): boolean {
  if (!secret || !code) return false;
  const cleanCode = String(code).replace(/\D/g, "");
  if (cleanCode.length !== 6) return false;
  const currentCounter = Math.floor(Date.now() / 1000 / 30);
  const codeBuf = Buffer.from(cleanCode, "utf8");
  for (let offset = -window; offset <= window; offset++) {
    const expected = computeTotpAtCounter(secret, currentCounter + offset);
    const expBuf = Buffer.from(expected, "utf8");
    if (expBuf.length === codeBuf.length && crypto.timingSafeEqual(expBuf, codeBuf)) {
      return true;
    }
  }
  return false;
}

export function buildOtpAuthUri(email: string, secret: string): string {
  const issuer = "SR-Books";
  const label = encodeURIComponent(`${issuer}:${email.trim().toLowerCase()}`);
  return `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
}

export async function dispatchOtpCode(params: {
  email: string;
  phone?: string | null;
  otp: string;
  purpose: "LOGIN_2FA" | "PASSWORD_RESET";
  userName?: string;
}): Promise<{ smsSent: boolean; emailSent: boolean; channel: "SMS" | "EMAIL" | "TOTP_ONLY" }> {
  const clean10 = String(params.phone || "").replace(/\D/g, "").slice(-10);
  let smsSent = false;
  let emailSent = false;

  const fast2smsKey = process.env.FAST2SMS_API_KEY || "";
  const twilioSid = process.env.TWILIO_ACCOUNT_SID || "";
  const twilioToken = process.env.TWILIO_AUTH_TOKEN || "";
  const twilioFrom = process.env.TWILIO_FROM_NUMBER || "";

  if (params.purpose === "LOGIN_2FA" && clean10.length === 10) {
    const smsText = `SR-Books ERP Login OTP: ${params.otp} (valid 5 mins). Do not share this code.`;
    if (twilioSid && twilioToken && twilioFrom) {
      try {
        const body = new URLSearchParams({
          To: `+91${clean10}`,
          From: twilioFrom,
          Body: smsText,
        });
        const resp = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${twilioSid}/Messages.json`, {
          method: "POST",
          headers: {
            Authorization: `Basic ${Buffer.from(`${twilioSid}:${twilioToken}`).toString("base64")}`,
            "Content-Type": "application/x-www-form-urlencoded",
          },
          body: body.toString(),
        });
        if (resp.ok) smsSent = true;
      } catch {
        // fallback below
      }
    } else if (fast2smsKey) {
      try {
        const resp = await fetch("https://www.fast2sms.com/dev/bulkV2", {
          method: "POST",
          headers: {
            authorization: fast2smsKey,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            route: "q",
            message: smsText,
            language: "english",
            numbers: clean10,
          }),
        });
        if (resp.ok) smsSent = true;
      } catch {
        // fallback below
      }
    }
  }

  // Send email OTP for PASSWORD_RESET always, or for LOGIN_2FA when SMS is not configured/failed
  if (params.purpose === "PASSWORD_RESET" || !smsSent) {
    const subject =
      params.purpose === "PASSWORD_RESET"
        ? "SR-Books ERP — Password Reset OTP"
        : "SR-Books ERP — Login Verification OTP";
    const expiryText = params.purpose === "PASSWORD_RESET" ? "10 minutes" : "5 minutes";
    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; padding: 20px; border: 1px solid #e2e8f0; border-radius: 12px;">
        <h2 style="color: #0f172a; margin: 0 0 8px 0;">Standard Roofs Books (SR-Books)</h2>
        <p style="color: #475569; font-size: 14px;">Hello ${params.userName || params.email},</p>
        <p style="color: #334155; font-size: 14px;">Your 6-digit verification code is:</p>
        <div style="font-size: 28px; font-weight: 800; letter-spacing: 6px; color: #1d4ed8; background: #eff6ff; padding: 14px 20px; border-radius: 10px; text-align: center; margin: 16px 0;">
          ${params.otp}
        </div>
        <p style="color: #64748b; font-size: 12px;">This code expires in ${expiryText}. Never share it with anyone.</p>
      </div>
    `;

    const resendApiKey = process.env.RESEND_API_KEY || "";
    const smtpHost = process.env.SMTP_HOST || "";
    const smtpPort = Number(process.env.SMTP_PORT || "587");
    const smtpUser = process.env.SMTP_USER || "";
    const smtpPass = process.env.SMTP_PASS || "";
    const smtpFrom = process.env.SMTP_FROM || smtpUser || "noreply@standardroofs.in";

    if (smtpHost && smtpUser && smtpPass) {
      try {
        const transporter = nodemailer.createTransport({
          host: smtpHost,
          port: smtpPort,
          secure: smtpPort === 465,
          auth: { user: smtpUser, pass: smtpPass },
        });
        await transporter.sendMail({
          from: smtpFrom,
          to: params.email,
          subject,
          html,
        });
        emailSent = true;
      } catch {
        // ignore
      }
    } else if (resendApiKey) {
      try {
        const resp = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${resendApiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            from: smtpFrom,
            to: [params.email],
            subject,
            html,
          }),
        });
        if (resp.ok) emailSent = true;
      } catch {
        // ignore
      }
    }
  }

  return {
    smsSent,
    emailSent,
    channel: smsSent ? "SMS" : emailSent ? "EMAIL" : "TOTP_ONLY",
  };
}
