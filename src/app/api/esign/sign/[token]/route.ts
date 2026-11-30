import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { readPdfBuffer, savePdfBuffer, generateSecureToken } from "@/lib/esignStorage";
import { applySignaturesAndFinalizePdf } from "@/lib/esignPdf";
import { dispatchInvite, sendCompletedCopiesEmail } from "@/lib/esignDispatch";
import { reverseGeocode } from "@/lib/esignGeocode";
import { CATEGORY_LABELS, type DocumentField } from "@/lib/esignTypes";

function getClientIp(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim();
  return req.headers.get("x-real-ip") || "127.0.0.1";
}

export async function GET(
  req: Request,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  const signer = await prisma.eSignSigner.findUnique({
    where: { token },
    include: {
      request: {
        include: {
          signers: { orderBy: { orderIndex: "asc" } },
        },
      },
    },
  });

  if (!signer) {
    return NextResponse.json(
      { error: "Invalid or expired signing link." },
      { status: 404 }
    );
  }

  if (signer.request.status === "VOIDED") {
    return NextResponse.json(
      { error: "This signature request has been voided by the sender." },
      { status: 410 }
    );
  }

  if (signer.request.status === "DECLINED") {
    return NextResponse.json(
      {
        error: `This signing request was declined${
          signer.request.declinedReason
            ? `: ${signer.request.declinedReason}`
            : "."
        }`,
      },
      { status: 410 }
    );
  }

  const isExpired = Boolean(
    signer.request.expiresAt &&
      new Date(signer.request.expiresAt).getTime() < Date.now() &&
      signer.request.status !== "COMPLETED"
  );

  const companyMeta =
    signer.request.companyId === "invi-creation"
      ? {
          name: "Invi Creation",
          tagline: "Women's Ethnic Wear & Digital Hub • Erode",
          website: "https://invicreation.in",
          phone: "+91-86084-75787",
        }
      : {
          name: "Standard Roofs",
          tagline: "Construction, Roofing & Structural Fabrication • Erode",
          website: "https://www.standardroofs.in",
          phone: "+91-86084-75787",
        };

  if (signer.status === "PENDING") {
    const ip = getClientIp(req);
    const ua = req.headers.get("user-agent") || "";
    await prisma.eSignSigner.update({
      where: { id: signer.id },
      data: { status: "VIEWED", viewedAt: new Date() },
    });
    await prisma.eSignAuditEvent.create({
      data: {
        requestId: signer.requestId,
        signerId: signer.id,
        action: "VIEWED",
        details: `${signer.name} (${signer.role}) opened the document`,
        ipAddress: ip,
        userAgent: ua,
      },
    });
  }

  const fields = JSON.parse(signer.request.fieldsJson || "[]") as DocumentField[];
  const requiredPasscode = Boolean(
    signer.accessPasscode || signer.request.accessPasscode
  );
  const isPasscodeVerified = !requiredPasscode || Boolean(signer.passcodeVerifiedAt);
  const requiredAttachments = JSON.parse(
    signer.request.requiredAttachmentsJson || "[]"
  );

  return NextResponse.json({
    company: companyMeta,
    signer: {
      id: signer.id,
      role: signer.role,
      name: signer.name,
      email: signer.email,
      status: signer.status === "PENDING" ? "VIEWED" : signer.status,
      signedAt: signer.signedAt,
      passcodeVerified: isPasscodeVerified,
      declinedReason: signer.declinedReason,
    },
    request: {
      id: signer.request.id,
      title: signer.request.title,
      projectName: signer.request.projectName,
      category: signer.request.category,
      message: signer.request.message,
      status: signer.request.status,
      declinedReason: signer.request.declinedReason,
      expiresAt: signer.request.expiresAt,
      isExpired,
      requirePhotoLocation: signer.request.requirePhotoLocation,
      isConfidential: signer.request.isConfidential,
      requiresPasscode: requiredPasscode,
      isPasscodeVerified,
      requiredAttachments,
      attachments: JSON.parse(signer.attachmentsJson || "[]"),
      signedHash: signer.request.signedHash,
      hasSignedPdf: Boolean(signer.request.signedPdfPath),
      signers: signer.request.signers.map((s) => ({
        id: s.id,
        role: s.role,
        name: s.name,
        status: s.status,
        signedAt: s.signedAt,
      })),
      fields,
    },
  });
}

export async function POST(
  req: Request,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  const signer = await prisma.eSignSigner.findUnique({
    where: { token },
    include: {
      request: {
        include: { signers: { orderBy: { orderIndex: "asc" } } },
      },
    },
  });

  if (!signer) {
    return NextResponse.json({ error: "Invalid link" }, { status: 404 });
  }

  if (signer.request.status === "VOIDED" || signer.request.status === "DECLINED") {
    return NextResponse.json(
      { error: "This signing request is no longer active." },
      { status: 400 }
    );
  }

  if (
    signer.request.expiresAt &&
    new Date(signer.request.expiresAt).getTime() < Date.now() &&
    signer.request.status !== "COMPLETED"
  ) {
    return NextResponse.json(
      { error: "This signing link has expired." },
      { status: 400 }
    );
  }

  if (signer.status === "SIGNED") {
    return NextResponse.json(
      { error: "You have already signed this document." },
      { status: 400 }
    );
  }

  if (signer.status === "WAITING") {
    return NextResponse.json(
      { error: "Waiting for an earlier signer in sequential order to complete first." },
      { status: 400 }
    );
  }

  const body = await req.json();

  if (body.action === "DECLINE_SIGNING") {
    const reason = String(body.reason || "").trim() || "Signer declined to sign.";
    const ip = getClientIp(req);
    const ua = req.headers.get("user-agent") || "";
    const now = new Date();

    await prisma.eSignSigner.update({
      where: { id: signer.id },
      data: { status: "DECLINED", declinedAt: now, declinedReason: reason },
    });

    await prisma.eSignRequest.update({
      where: { id: signer.requestId },
      data: { status: "DECLINED", declinedAt: now, declinedReason: reason },
    });

    await prisma.eSignAuditEvent.create({
      data: {
        requestId: signer.requestId,
        signerId: signer.id,
        action: "DECLINED",
        details: `${signer.name} (${signer.role}) declined to sign. Reason: ${reason}`,
        ipAddress: ip,
        userAgent: ua,
      },
    });

    return NextResponse.json({ success: true, status: "DECLINED" });
  }

  if (body.action === "REASSIGN_SIGNER") {
    const newName = String(body.newName || "").trim();
    const newEmail = String(body.newEmail || "").trim().toLowerCase();
    const newPhone = String(body.newPhone || "").trim();
    const reason = String(body.reason || "").trim() || "Forwarded to authorized colleague.";

    if (!newName || (!newEmail && !newPhone)) {
      return NextResponse.json(
        { error: "Please enter Name and either Email or Phone for the new signer." },
        { status: 400 }
      );
    }

    const ip = getClientIp(req);
    const ua = req.headers.get("user-agent") || "";
    const oldName = signer.name;
    const newToken = generateSecureToken();

    await prisma.eSignSigner.update({
      where: { id: signer.id },
      data: {
        name: newName,
        email: newEmail,
        phone: newPhone,
        token: newToken,
        status: "PENDING",
        reassignedReason: `Reassigned from ${oldName}. Reason: ${reason}`,
      },
    });

    await prisma.eSignAuditEvent.create({
      data: {
        requestId: signer.requestId,
        signerId: signer.id,
        action: "SENT",
        details: `${oldName} reassigned signing to ${newName} (${signer.role}). Reason: ${reason}`,
        ipAddress: ip,
        userAgent: ua,
      },
    });

    const originHeader = req.headers.get("origin") || "";
    const hostHeader = req.headers.get("host") || "localhost:3000";
    const protoHeader = req.headers.get("x-forwarded-proto") || "http";
    const baseUrl = (
      process.env.NEXT_PUBLIC_APP_URL ||
      originHeader ||
      `${protoHeader}://${hostHeader}`
    ).replace(/\/+$/, "");
    const signUrl = `${baseUrl}/sign/${newToken}`;

    await dispatchInvite({
      signerId: signer.id,
      requestId: signer.requestId,
      name: newName,
      email: newEmail,
      phone: newPhone,
      channels: signer.channels ? signer.channels.split(",") : ["WHATSAPP", "EMAIL"],
      documentTitle: signer.request.title,
      projectName: signer.request.projectName,
      message: `Document reassigned to you by ${oldName}. Note: ${reason}`,
      signUrl,
    });

    return NextResponse.json({ success: true, status: "REASSIGNED", signUrl });
  }

  if (body.action === "VERIFY_PASSCODE") {
    const entered = String(body.passcode || "").trim();
    const actual = String(signer.accessPasscode || signer.request.accessPasscode || "").trim();
    if (!actual || entered.toLowerCase() === actual.toLowerCase()) {
      await prisma.eSignSigner.update({
        where: { id: signer.id },
        data: { passcodeVerifiedAt: new Date() },
      });
      return NextResponse.json({ success: true, verified: true });
    }
    return NextResponse.json(
      { error: "Incorrect Access PIN. Please verify with the sender." },
      { status: 400 }
    );
  }

  const actualPasscode = signer.accessPasscode || signer.request.accessPasscode;
  if (actualPasscode && !signer.passcodeVerifiedAt) {
    return NextResponse.json(
      { error: "Confidential document requires access PIN verification before signing." },
      { status: 403 }
    );
  }

  const attachments = Array.isArray(body.attachments) ? body.attachments : [];
  const requiredList = JSON.parse(
    signer.request.requiredAttachmentsJson || "[]"
  ) as Array<{ id: string; label: string; required: boolean }>;

  for (const reqAtt of requiredList) {
    if (reqAtt.required) {
      const found = attachments.find((a: any) => a.id === reqAtt.id && Boolean(a.dataUrl));
      if (!found) {
        return NextResponse.json(
          { error: `Please upload required attachment: ${reqAtt.label}` },
          { status: 400 }
        );
      }
    }
  }

  const fieldValues = (body.fieldValues || {}) as Record<string, string>;
  const photoDataUrl = typeof body.photoDataUrl === "string" ? body.photoDataUrl : null;
  const rawSignatureDataUrl =
    typeof body.rawSignatureDataUrl === "string" ? body.rawSignatureDataUrl : null;
  const latitude = typeof body.latitude === "number" ? body.latitude : null;
  const longitude = typeof body.longitude === "number" ? body.longitude : null;
  const locationLabel =
    typeof body.locationLabel === "string" ? body.locationLabel.trim() : null;
  let locationAddress =
    typeof body.locationAddress === "string" ? body.locationAddress.trim() : null;

  if (!locationAddress && latitude != null && longitude != null) {
    try {
      const geo = await reverseGeocode(latitude, longitude);
      if (geo.address) locationAddress = geo.address;
    } catch {}
  }

  const allFields = JSON.parse(signer.request.fieldsJson || "[]") as DocumentField[];
  const myFields = allFields.filter((f) => f.role === signer.role);

  if (rawSignatureDataUrl) {
    for (const field of myFields) {
      if ((field.type === "signature" || field.type === "initials") && !fieldValues[field.id]) {
        fieldValues[field.id] = rawSignatureDataUrl;
      }
    }
  }

  for (const field of myFields) {
    if (field.required && !String(fieldValues[field.id] || "").trim()) {
      return NextResponse.json(
        { error: `Please complete required field: ${field.label}` },
        { status: 400 }
      );
    }
  }

  const ip = getClientIp(req);
  const ua = req.headers.get("user-agent") || "";
  const now = new Date();

  await prisma.eSignSigner.update({
    where: { id: signer.id },
    data: {
      status: "SIGNED",
      signedAt: now,
      ipAddress: ip,
      userAgent: ua,
      photoDataUrl,
      latitude,
      longitude,
      locationLabel,
      locationAddress,
      locationCapturedAt: photoDataUrl || latitude != null ? now : null,
      attachmentsJson: JSON.stringify(attachments),
      fieldValuesJson: JSON.stringify(fieldValues),
    },
  });

  await prisma.eSignAuditEvent.create({
    data: {
      requestId: signer.requestId,
      signerId: signer.id,
      action: "SIGNED",
      details: `${signer.name} (${signer.role}) signed the document`,
      ipAddress: ip,
      userAgent: ua,
    },
  });

  const updatedSigners = await prisma.eSignSigner.findMany({
    where: { requestId: signer.requestId },
    orderBy: { orderIndex: "asc" },
  });

  const nextWaiting = updatedSigners.find((s) => s.status === "WAITING");
  const allSigned = updatedSigners.every((s) => s.status === "SIGNED");

  const originHeader = req.headers.get("origin") || "";
  const hostHeader = req.headers.get("host") || "localhost:3000";
  const protoHeader = req.headers.get("x-forwarded-proto") || "http";
  const baseUrl = (
    process.env.NEXT_PUBLIC_APP_URL ||
    originHeader ||
    `${protoHeader}://${hostHeader}`
  ).replace(/\/+$/, "");

  const companyName =
    signer.request.companyId === "invi-creation" ? "Invi Creation" : "Standard Roofs";

  if (nextWaiting && signer.request.signingOrder === "SEQUENTIAL") {
    await prisma.eSignSigner.update({
      where: { id: nextWaiting.id },
      data: { status: "PENDING" },
    });
    await prisma.eSignRequest.update({
      where: { id: signer.requestId },
      data: { status: "PARTIAL" },
    });

    await dispatchInvite({
      signerId: nextWaiting.id,
      requestId: signer.requestId,
      name: nextWaiting.name,
      email: nextWaiting.email,
      phone: nextWaiting.phone,
      channels: nextWaiting.channels.split(","),
      documentTitle: signer.request.title,
      projectName: signer.request.projectName,
      message: signer.request.message,
      signUrl: `${baseUrl}/sign/${nextWaiting.token}`,
      companyName,
    });
  } else if (!allSigned) {
    await prisma.eSignRequest.update({
      where: { id: signer.requestId },
      data: { status: "PARTIAL" },
    });
  }

  const originalBuffer = await readPdfBuffer(signer.request.originalPdfPath);
  const finalizedBuffer = await applySignaturesAndFinalizePdf({
    originalPdfBuffer: originalBuffer,
    requestId: signer.request.id,
    title: signer.request.title,
    projectName: signer.request.projectName,
    categoryLabel:
      CATEGORY_LABELS[signer.request.category] || signer.request.category,
    originalHash: signer.request.originalHash,
    fields: allFields,
    signers: updatedSigners.map((s) => ({
      id: s.id,
      role: s.role,
      name: s.name,
      email: s.email,
      phone: s.phone,
      signedAt: s.signedAt,
      ipAddress: s.ipAddress,
      userAgent: s.userAgent,
      photoDataUrl: s.photoDataUrl,
      latitude: s.latitude,
      longitude: s.longitude,
      locationLabel: s.locationLabel,
      locationAddress: s.locationAddress,
      passcodeVerified: Boolean(s.passcodeVerifiedAt),
      attachments: JSON.parse(s.attachmentsJson || "[]"),
      fieldValues: JSON.parse(s.fieldValuesJson || "{}"),
    })),
    companyName,
    publicBaseUrl: baseUrl,
  });

  const savedSigned = await savePdfBuffer("signed", signer.request.title, finalizedBuffer);

  if (allSigned) {
    await prisma.eSignRequest.update({
      where: { id: signer.requestId },
      data: {
        status: "COMPLETED",
        signedPdfPath: savedSigned.relativePath,
        signedHash: savedSigned.hash,
        completedAt: new Date(),
      },
    });

    await prisma.eSignAuditEvent.create({
      data: {
        requestId: signer.requestId,
        action: "COMPLETED",
        details: `All parties signed. Final PDF sealed (SHA-256: ${savedSigned.hash.slice(0, 16)}...)`,
      },
    });

    await sendCompletedCopiesEmail({
      documentTitle: signer.request.title,
      projectName: signer.request.projectName || "",
      recipients: updatedSigners.map((s) => ({ name: s.name, email: s.email })),
      pdfBuffer: finalizedBuffer,
      companyName,
    }).catch(() => {});
  } else {
    await prisma.eSignRequest.update({
      where: { id: signer.requestId },
      data: {
        status: "PARTIAL",
        signedPdfPath: savedSigned.relativePath,
        signedHash: savedSigned.hash,
      },
    });
  }

  return NextResponse.json({ ok: true, allSigned });
}
