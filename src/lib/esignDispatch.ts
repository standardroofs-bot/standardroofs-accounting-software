import nodemailer from "nodemailer";

export interface DispatchTarget {
  signerId: string;
  requestId: string;
  name: string;
  email: string;
  phone: string;
  channels: string[];
  documentTitle: string;
  projectName: string;
  message: string;
  signUrl: string;
  companyName?: string;
  accentColor?: string;
}

export interface DispatchResult {
  email: { sent: boolean; reason?: string };
  whatsapp: { autoSent: boolean; deepLink: string; reason?: string };
  sms: { autoSent: boolean; deepLink: string; reason?: string };
}

export function buildShortMessage(params: {
  signerName: string;
  companyName: string;
  documentTitle: string;
  signUrl: string;
}) {
  return `Hello ${params.signerName}, ${params.companyName} sent "${params.documentTitle}" for your electronic signature. Review & sign here: ${params.signUrl}`;
}

export function normalizeWhatsAppDigits(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

export function buildWhatsAppDeepLink(phone: string, text: string): string {
  const digits = normalizeWhatsAppDigits(phone);
  const encoded = encodeURIComponent(text);
  return digits
    ? `https://wa.me/${digits}?text=${encoded}`
    : `https://wa.me/?text=${encoded}`;
}

export function buildSmsDeepLink(phone: string, text: string): string {
  const cleanPhone = phone.replace(/[^\d+]/g, "");
  return `sms:${cleanPhone}?body=${encodeURIComponent(text)}`;
}

export async function dispatchInvite(
  target: DispatchTarget
): Promise<DispatchResult> {
  const companyName = target.companyName || "Standard Roofs";
  const accentColor = target.accentColor || "#4F46E5";
  const host = process.env.SMTP_HOST || "";
  const port = Number(process.env.SMTP_PORT || 587);
  const user = process.env.SMTP_USER || "";
  const pass = process.env.SMTP_PASS || "";
  const from = process.env.SMTP_FROM || `${companyName} <noreply@standardroofs.in>`;

  const textBody = buildShortMessage({
    signerName: target.name,
    companyName,
    documentTitle: target.documentTitle,
    signUrl: target.signUrl,
  });

  const result: DispatchResult = {
    email: { sent: false },
    whatsapp: {
      autoSent: false,
      deepLink: buildWhatsAppDeepLink(target.phone || "", textBody),
    },
    sms: {
      autoSent: false,
      deepLink: buildSmsDeepLink(target.phone || "", textBody),
    },
  };

  if (target.channels.includes("EMAIL") && target.email) {
    if (!host || !user || !pass) {
      result.email.reason = "SMTP not configured (share link generated)";
    } else {
      try {
        const transporter = nodemailer.createTransport({
          host,
          port,
          secure: port === 465,
          auth: { user, pass },
        });
        await transporter.sendMail({
          from,
          to: target.email,
          subject: `Action Required: Sign "${target.documentTitle}" — ${companyName}`,
          html: `
            <div style="font-family:Segoe UI,Arial,sans-serif;max-width:600px;margin:0 auto;border:1px solid #e2e8f0;border-radius:10px;overflow:hidden;">
              <div style="background:#0f172a;padding:20px 24px;border-bottom:4px solid ${accentColor};">
                <h1 style="margin:0;color:#ffffff;font-size:20px;">${companyName}</h1>
                <p style="margin:4px 0 0;color:#cbd5e1;font-size:13px;">Standard e-Sign Electronic Execution</p>
              </div>
              <div style="padding:24px;background:#ffffff;color:#0f172a;">
                <p style="margin-top:0;">Hello <strong>${target.name}</strong>,</p>
                <p>You have been invited to review and electronically sign <strong>"${target.documentTitle}"</strong>${target.projectName ? ` (${target.projectName})` : ""}.</p>
                ${target.message ? `<p style="background:#f8fafc;padding:12px;border-left:3px solid ${accentColor};font-size:13px;color:#334155;">${target.message}</p>` : ""}
                <p style="margin:24px 0;">
                  <a href="${target.signUrl}" style="display:inline-block;background:${accentColor};color:#ffffff;text-decoration:none;padding:12px 24px;border-radius:8px;font-weight:600;">Review & Sign Document</a>
                </p>
                <p style="font-size:12px;color:#64748b;">Or open: ${target.signUrl}</p>
              </div>
            </div>`,
        });
        result.email.sent = true;
      } catch (err) {
        result.email.reason = err instanceof Error ? err.message : "Email dispatch failed";
      }
    }
  }

  return result;
}

export async function sendCompletedCopiesEmail(params: {
  documentTitle: string;
  projectName: string;
  recipients: { name: string; email: string }[];
  pdfBuffer: Buffer;
  companyName?: string;
}): Promise<void> {
  const host = process.env.SMTP_HOST || "";
  const port = Number(process.env.SMTP_PORT || 587);
  const user = process.env.SMTP_USER || "";
  const pass = process.env.SMTP_PASS || "";
  const companyName = params.companyName || "Standard Roofs";
  const from = process.env.SMTP_FROM || `${companyName} <noreply@standardroofs.in>`;

  if (!host || !user || !pass) return;

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
  });

  const safeTitle = params.documentTitle.replace(/[^a-zA-Z0-9_-]/g, "_");
  for (const r of params.recipients) {
    if (!r.email) continue;
    try {
      await transporter.sendMail({
        from,
        to: r.email,
        subject: `Completed Copy: ${params.documentTitle} (Signed & Sealed)`,
        html: `
          <div style="font-family:Segoe UI,Arial,sans-serif;max-width:600px;margin:0 auto;border:1px solid #e2e8f0;border-radius:10px;overflow:hidden;">
            <div style="background:#0f172a;padding:20px 24px;border-bottom:4px solid #16a34a;">
              <h1 style="margin:0;color:#ffffff;font-size:20px;">${companyName}</h1>
              <p style="margin:4px 0 0;color:#86efac;font-size:13px;">Document Execution Completed</p>
            </div>
            <div style="padding:24px;background:#ffffff;color:#0f172a;">
              <p style="margin-top:0;">Hello <strong>${r.name}</strong>,</p>
              <p>All signers have electronically signed and verified <strong>"${params.documentTitle}"</strong>. Your finalized PDF with audit certificate is attached.</p>
            </div>
          </div>`,
        attachments: [
          {
            filename: `${safeTitle}_Signed_Sealed.pdf`,
            content: params.pdfBuffer,
            contentType: "application/pdf",
          },
        ],
      });
    } catch {
      // non-fatal
    }
  }
}
