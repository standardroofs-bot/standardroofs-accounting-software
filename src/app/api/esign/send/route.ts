import { requireTrialWriteAccess } from "@/lib/trial";
import { NextResponse } from "next/server";
import QRCode from "qrcode";
import { prisma } from "@/lib/prisma";
import { getActiveTenantContext } from "@/lib/tenant";
import { resolvePublicAppUrl } from "@/lib/esignUrl";
import { dispatchInvite } from "@/lib/esignDispatch";

function getClientIp(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim();
  return req.headers.get("x-real-ip") || "127.0.0.1";
}

export async function POST(req: Request) {
  const trialBlock = await requireTrialWriteAccess();
  if (trialBlock) return trialBlock;
  const tenant = await getActiveTenantContext();
  if (!tenant.session || !tenant.userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const requestId = String(body.requestId || "").trim();
    const signerId = String(body.signerId || "").trim();
    const channel = String(body.channel || "WHATSAPP").toUpperCase();

    if (!requestId || !signerId || !["WHATSAPP", "EMAIL", "SMS"].includes(channel)) {
      return NextResponse.json(
        { error: "requestId, signerId, and valid channel (WHATSAPP, EMAIL, SMS) are required." },
        { status: 400 }
      );
    }

    const request = await prisma.eSignRequest.findFirst({
      where: { id: requestId, companyId: tenant.companyId },
    });
    if (!request) {
      return NextResponse.json({ error: "Signature request not found." }, { status: 404 });
    }

    const signer = await prisma.eSignSigner.findFirst({
      where: { id: signerId, requestId: request.id },
    });
    if (!signer) {
      return NextResponse.json({ error: "Signer not found." }, { status: 404 });
    }

    const baseUrl = await resolvePublicAppUrl(req, tenant.companyId);
    const signUrl = `${baseUrl}/sign/${signer.token}`;

    const dispatch = await dispatchInvite({
      signerId: signer.id,
      requestId: request.id,
      name: signer.name,
      email: signer.email,
      phone: signer.phone,
      channels: [channel],
      documentTitle: request.title,
      projectName: request.projectName,
      message: request.message,
      signUrl,
      companyName: tenant.companyName,
    });

    const ip = getClientIp(req);
    const ua = req.headers.get("user-agent") || "";

    const channelLabel =
      channel === "WHATSAPP"
        ? "WhatsApp"
        : channel === "EMAIL"
        ? dispatch.email.sent
          ? `Email (${dispatch.email.provider?.toUpperCase()})`
          : "Email (mailto fallback)"
        : dispatch.sms.autoSent
        ? `SMS (${dispatch.sms.provider?.toUpperCase()})`
        : "SMS (device fallback)";

    const targetAddr =
      channel === "EMAIL"
        ? signer.email || "no-email"
        : signer.phone || "no-phone";

    await prisma.eSignAuditEvent.create({
      data: {
        requestId: request.id,
        signerId: signer.id,
        action: "SENT",
        details: `Sent via ${channelLabel} to ${signer.name} (${targetAddr}) by ${tenant.session.name}`,
        ipAddress: ip,
        userAgent: ua,
        seenByAdmin: true,
      },
    });

    const qrDataUrl = await QRCode.toDataURL(signUrl, { margin: 1, width: 220 }).catch(
      () => null
    );

    return NextResponse.json({
      ok: true,
      channel,
      signUrl,
      qrDataUrl,
      dispatch,
    });
  } catch (err) {
    console.error("[POST /api/esign/send]", err);
    return NextResponse.json(
      { error: "Failed to dispatch signing invitation." },
      { status: 500 }
    );
  }
}
