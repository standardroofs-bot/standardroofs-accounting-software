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
  email: {
    sent: boolean;
    provider?: "smtp" | "resend";
    fallback?: "mailto";
    mailtoUrl?: string;
    reason?: string;
  };
  whatsapp: {
    autoSent: boolean;
    deepLink: string;
    message: string;
    reason?: string;
  };
  sms: {
    autoSent: boolean;
    provider?: "fast2sms" | "twilio";
    fallback?: "sms_uri";
    smsUrl?: string;
    smsText?: string;
    deepLink: string;
    reason?: string;
  };
}

export function buildShortMessage(params: {
  signerName: string;
  companyName: string;
  documentTitle: string;
  signUrl: string;
}) {
  return `Hello ${params.signerName},\n\n${params.companyName} sent "${params.documentTitle}" for your electronic signature.\n\nReview & Sign here:\n${params.signUrl}`;
}

export function normalizeWhatsAppDigits(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (!digits) return "";
  if (digits.length === 11 && digits.startsWith("0")) return `91${digits.slice(1)}`;
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

export function normalizeIndianPhoneE164(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (!digits) return "";
  if (digits.length === 10) return `+91${digits}`;
  if (digits.startsWith("91") && digits.length === 12) return `+${digits}`;
  return phone.startsWith("+") ? phone.replace(/[^\d+]/g, "") : `+${digits}`;
}

export function buildWhatsAppDeepLink(phone: string, text: string): string {
  const digits = normalizeWhatsAppDigits(phone);
  const encoded = encodeURIComponent(text);
  return digits
    ? `https://api.whatsapp.com/send?phone=${digits}&text=${encoded}`
    : `https://api.whatsapp.com/send?text=${encoded}`;
}

export function buildSmsDeepLink(phone: string, text: string): string {
  const cleanPhone = normalizeIndianPhoneE164(phone) || phone.replace(/[^\d+]/g, "");
  return `sms:${cleanPhone}?body=${encodeURIComponent(text)}`;
}

export function buildMailtoLink(params: {
  email: string;
  subject: string;
  body: string;
}): string {
  const to = encodeURIComponent(params.email || "");
  const subject = encodeURIComponent(params.subject);
  const body = encodeURIComponent(params.body);
  return `mailto:${to}?subject=${subject}&body=${body}`;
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
  const resendApiKey = process.env.RESEND_API_KEY || "";

  const fast2smsKey = process.env.FAST2SMS_API_KEY || "";
  const twilioSid = process.env.TWILIO_ACCOUNT_SID || "";
  const twilioToken = process.env.TWILIO_AUTH_TOKEN || "";
  const twilioFrom = process.env.TWILIO_FROM_NUMBER || "";

  const textBody = buildShortMessage({
    signerName: target.name,
    companyName,
    documentTitle: target.documentTitle,
    signUrl: target.signUrl,
  });

  const emailSubject = `Action Required: Sign "${target.documentTitle}" — ${companyName}`;
  const emailHtml = `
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
          <a href="${target.signUrl}" style="display:inline-block;background:${accentColor};color:#ffffff;text-decoration:none;padding:12px 24px;border-radius:8px;font-weight:600;">Review &amp; Sign Document</a>
        </p>
        <p style="font-size:12px;color:#64748b;word-break:break-all;">Or open: ${target.signUrl}</p>
      </div>
    </div>`;

  const mailtoUrl = buildMailtoLink({
    email: target.email || "",
    subject: emailSubject,
    body: textBody,
  });
  const smsDeepLink = buildSmsDeepLink(target.phone || "", textBody);

  const result: DispatchResult = {
    email: { sent: false, fallback: "mailto", mailtoUrl },
    whatsapp: {
      autoSent: false,
      deepLink: buildWhatsAppDeepLink(target.phone || "", textBody),
      message: textBody,
    },
    sms: {
      autoSent: false,
      fallback: "sms_uri",
      smsUrl: smsDeepLink,
      smsText: textBody,
      deepLink: smsDeepLink,
    },
  };

  // EMAIL DISPATCH (Resend or SMTP, else mailto fallback)
  if (target.channels.includes("EMAIL")) {
    if (!target.email) {
      result.email.reason = "No recipient email provided (mailto fallback ready)";
    } else if (resendApiKey) {
      try {
        const resp = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${resendApiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            from,
            to: [target.email],
            subject: emailSubject,
            html: emailHtml,
          }),
        });
        if (resp.ok) {
          result.email.sent = true;
          result.email.provider = "resend";
          delete result.email.fallback;
        } else {
          const errTxt = await resp.text().catch(() => "Resend API error");
          result.email.reason = errTxt.slice(0, 120);
        }
      } catch (err) {
        result.email.reason = err instanceof Error ? err.message : "Resend dispatch failed";
      }
    } else if (host && user && pass) {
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
          subject: emailSubject,
          html: emailHtml,
        });
        result.email.sent = true;
        result.email.provider = "smtp";
        delete result.email.fallback;
      } catch (err) {
        result.email.reason = err instanceof Error ? err.message : "SMTP dispatch failed";
      }
    } else {
      result.email.reason =
        "Add SMTP_HOST/SMTP_USER/SMTP_PASS or RESEND_API_KEY in .env for 1-click background email.";
    }
  }

  // SMS DISPATCH (Fast2SMS India or Twilio, else sms_uri fallback)
  if (target.channels.includes("SMS")) {
    const cleanDigits = normalizeWhatsAppDigits(target.phone || "");
    const clean10 = cleanDigits.length === 12 && cleanDigits.startsWith("91") ? cleanDigits.slice(2) : cleanDigits;
    const e164 = normalizeIndianPhoneE164(target.phone || "");

    if (!cleanDigits) {
      result.sms.reason = "No recipient mobile number provided";
    } else if (fast2smsKey && clean10.length === 10) {
      try {
        const resp = await fetch("https://www.fast2sms.com/dev/bulkV2", {
          method: "POST",
          headers: {
            authorization: fast2smsKey,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            route: "q",
            message: textBody,
            numbers: clean10,
          }),
        });
        if (resp.ok) {
          result.sms.autoSent = true;
          result.sms.provider = "fast2sms";
          delete result.sms.fallback;
        } else {
          result.sms.reason = `Fast2SMS HTTP ${resp.status}`;
        }
      } catch (err) {
        result.sms.reason = err instanceof Error ? err.message : "Fast2SMS dispatch failed";
      }
    } else if (twilioSid && twilioToken && twilioFrom && e164) {
      try {
        const creds = Buffer.from(`${twilioSid}:${twilioToken}`).toString("base64");
        const form = new URLSearchParams({
          To: e164,
          From: twilioFrom,
          Body: textBody,
        });
        const resp = await fetch(
          `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(twilioSid)}/Messages.json`,
          {
            method: "POST",
            headers: {
              Authorization: `Basic ${creds}`,
              "Content-Type": "application/x-www-form-urlencoded",
            },
            body: form.toString(),
          }
        );
        if (resp.ok) {
          result.sms.autoSent = true;
          result.sms.provider = "twilio";
          delete result.sms.fallback;
        } else {
          result.sms.reason = `Twilio HTTP ${resp.status}`;
        }
      } catch (err) {
        result.sms.reason = err instanceof Error ? err.message : "Twilio dispatch failed";
      }
    } else {
      result.sms.reason =
        "Add FAST2SMS_API_KEY or TWILIO_* in .env for automated SMS gateway delivery.";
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
