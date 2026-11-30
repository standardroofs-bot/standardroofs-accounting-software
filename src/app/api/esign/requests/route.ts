import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getActiveTenantContext } from "@/lib/tenant";
import { dispatchInvite } from "@/lib/esignDispatch";
import {
  generateSecureToken,
  readPdfBuffer,
  savePdfBuffer,
} from "@/lib/esignStorage";
import {
  generateSampleRoofingPdf,
  normalizePdfBuffer,
} from "@/lib/esignPdf";
import {
  convertDocxToPdf,
  convertSpreadsheetToPdf,
} from "@/lib/esignConvert";
import { ROLE_COLORS, type DocumentField } from "@/lib/esignTypes";

export async function GET() {
  const tenant = await getActiveTenantContext();
  if (!tenant.session || !tenant.userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const requests = await prisma.eSignRequest.findMany({
    where: { companyId: tenant.companyId },
    orderBy: { createdAt: "desc" },
    include: {
      signers: { orderBy: { orderIndex: "asc" } },
      template: { select: { id: true, name: true } },
    },
  });

  return NextResponse.json({ requests });
}

interface IncomingSigner {
  role: string;
  name: string;
  email?: string;
  phone?: string;
}

export async function POST(req: Request) {
  const tenant = await getActiveTenantContext();
  if (!tenant.session || !tenant.userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const contentType = req.headers.get("content-type") || "";
    let body: Record<string, any> = {};
    let uploadedPdfBuffer: Buffer | null = null;
    let uploadedTitle = "";

    if (contentType.includes("multipart/form-data")) {
      const fd = await req.formData();
      const file = fd.get("file") as File | null;
      if (file && file.size > 0) {
        const raw = Buffer.from(await file.arrayBuffer());
        const lower = file.name.toLowerCase();
        uploadedTitle = file.name.replace(/\.(pdf|docx|doc|xlsx|xls|csv)$/i, "");
        if (lower.endsWith(".docx")) {
          uploadedPdfBuffer = await convertDocxToPdf(raw, uploadedTitle || "Document");
        } else if (lower.endsWith(".xlsx") || lower.endsWith(".xls") || lower.endsWith(".csv")) {
          uploadedPdfBuffer = await convertSpreadsheetToPdf(raw, uploadedTitle || "Spreadsheet");
        } else {
          uploadedPdfBuffer = normalizePdfBuffer(raw);
        }
      }
      body = {
        templateId: fd.get("templateId") ? String(fd.get("templateId")) : undefined,
        sampleKind: fd.get("sampleKind") ? String(fd.get("sampleKind")) : undefined,
        title: fd.get("title") ? String(fd.get("title")) : uploadedTitle,
        projectName: fd.get("projectName") ? String(fd.get("projectName")) : "",
        category: fd.get("category") ? String(fd.get("category")) : "GENERAL",
        message: fd.get("message") ? String(fd.get("message")) : "",
        mode: fd.get("mode") ? String(fd.get("mode")) : "SINGLE",
        signingOrder: fd.get("signingOrder") ? String(fd.get("signingOrder")) : "PARALLEL",
        requirePhotoLocation: fd.get("requirePhotoLocation") === "true",
        isConfidential: fd.get("isConfidential") === "true",
        accessPasscode: fd.get("accessPasscode") ? String(fd.get("accessPasscode")) : "",
        channels: JSON.parse(String(fd.get("channels") || '["EMAIL","WHATSAPP"]')),
        signers: JSON.parse(String(fd.get("signers") || "[]")),
        bulkRecipients: JSON.parse(String(fd.get("bulkRecipients") || "[]")),
        fields: fd.get("fields") ? JSON.parse(String(fd.get("fields"))) : undefined,
        requiredAttachments: JSON.parse(String(fd.get("requiredAttachments") || "[]")),
        expiresInDays: fd.get("expiresInDays") ? Number(fd.get("expiresInDays")) : 0,
        linkedRecordType: fd.get("linkedRecordType") ? String(fd.get("linkedRecordType")) : null,
        linkedRecordId: fd.get("linkedRecordId") ? String(fd.get("linkedRecordId")) : null,
      };
    } else {
      body = await req.json();
    }

    const templateId = String(body.templateId || "").trim();
    const title = String(body.title || uploadedTitle || "Electronic Signature Request").trim();
    const projectName = String(body.projectName || "").trim();
    let category = String(body.category || "GENERAL").trim();
    const message = String(body.message || "").trim();
    const mode = body.mode === "BULK" ? "BULK" : "SINGLE";
    const signingOrder = body.signingOrder === "SEQUENTIAL" ? "SEQUENTIAL" : "PARALLEL";
    let requirePhotoLocation = Boolean(body.requirePhotoLocation);
    const isConfidential = Boolean(body.isConfidential);
    const accessPasscode = isConfidential
      ? String(body.accessPasscode || "").trim() || null
      : null;

    if (isConfidential && !accessPasscode) {
      return NextResponse.json(
        { error: "Please set an Access Passcode / PIN for confidential documents." },
        { status: 400 }
      );
    }

    const reqAttsInput = Array.isArray(body.requiredAttachments)
      ? body.requiredAttachments
      : [];
    const requiredAttachmentsJson = JSON.stringify(reqAttsInput);

    let expiresAt: Date | null = null;
    if (body.expiresInDays && Number(body.expiresInDays) > 0) {
      expiresAt = new Date(
        Date.now() + Number(body.expiresInDays) * 24 * 60 * 60 * 1000
      );
    }

    const channels =
      Array.isArray(body.channels) && body.channels.length > 0
        ? (body.channels as string[])
        : ["EMAIL", "WHATSAPP"];

    let originalBuffer: Buffer;
    let fields: DocumentField[] = Array.isArray(body.fields) ? body.fields : [];
    let defaultRole = "Client";

    if (templateId) {
      const template = await prisma.eSignTemplate.findFirst({
        where: { id: templateId, companyId: tenant.companyId },
      });
      if (!template) {
        return NextResponse.json({ error: "Template not found" }, { status: 404 });
      }
      originalBuffer = await readPdfBuffer(template.pdfPath);
      if (fields.length === 0) {
        fields = JSON.parse(template.fieldsJson || "[]") as DocumentField[];
      }
      if (!body.category) category = template.category;
      if (body.requirePhotoLocation === undefined) {
        requirePhotoLocation = template.requirePhotoLocation;
      }
      const roles = JSON.parse(template.rolesJson || "[]") as { name: string }[];
      defaultRole = roles[0]?.name || fields[0]?.role || "Client";
    } else if (uploadedPdfBuffer) {
      originalBuffer = uploadedPdfBuffer;
      if (fields.length === 0) {
        const firstRole =
          Array.isArray(body.signers) && body.signers[0]?.role
            ? String(body.signers[0].role)
            : "Client";
        defaultRole = firstRole;
        fields = [
          {
            id: `f_${Date.now()}_sig`,
            type: "signature",
            role: firstRole,
            label: `${firstRole} Signature`,
            required: true,
            page: 1,
            x: 0.08,
            y: 0.8,
            width: 0.3,
            height: 0.085,
          },
          {
            id: `f_${Date.now()}_date`,
            type: "date",
            role: firstRole,
            label: "Date Signed",
            required: true,
            page: 1,
            x: 0.42,
            y: 0.82,
            width: 0.18,
            height: 0.04,
          },
        ];
      }
    } else if (body.sampleKind) {
      originalBuffer = await generateSampleRoofingPdf(body.sampleKind);
      if (fields.length === 0) {
        const firstRole =
          Array.isArray(body.signers) && body.signers[0]?.role
            ? String(body.signers[0].role)
            : body.sampleKind === "offer_letter"
            ? "Employee"
            : "Client";
        defaultRole = firstRole;
        fields = [
          {
            id: `f_${Date.now()}_sig`,
            type: "signature",
            role: firstRole,
            label: `${firstRole} Signature`,
            required: true,
            page: 1,
            x: 0.08,
            y: 0.76,
            width: 0.32,
            height: 0.085,
          },
          {
            id: `f_${Date.now()}_date`,
            type: "date",
            role: firstRole,
            label: "Date",
            required: true,
            page: 1,
            x: 0.08,
            y: 0.86,
            width: 0.18,
            height: 0.038,
          },
        ];
      }
    } else {
      return NextResponse.json(
        { error: "Select a template or upload a PDF document to send for signature." },
        { status: 400 }
      );
    }

    const originHeader = req.headers.get("origin") || "";
    const hostHeader = req.headers.get("host") || "localhost:3000";
    const protoHeader = req.headers.get("x-forwarded-proto") || "http";
    const baseUrl = (
      process.env.NEXT_PUBLIC_APP_URL ||
      originHeader ||
      `${protoHeader}://${hostHeader}`
    ).replace(/\/+$/, "");

    if (mode === "BULK") {
      const bulkRows = Array.isArray(body.bulkRecipients)
        ? (body.bulkRecipients as IncomingSigner[])
        : [];
      if (bulkRows.length === 0) {
        return NextResponse.json(
          { error: "Add at least one recipient for bulk dispatch." },
          { status: 400 }
        );
      }

      const createdRequests = [];
      for (const r of bulkRows) {
        const cleanName = String(r.name || "").trim();
        const cleanEmail = String(r.email || "").trim().toLowerCase();
        const cleanPhone = String(r.phone || "").trim();
        if (!cleanName || (!cleanEmail && !cleanPhone)) continue;

        const copiedPdf = await savePdfBuffer("uploads", `${title}-${cleanName}`, originalBuffer);
        const token = generateSecureToken();
        const roleName = r.role || defaultRole;

        const created = await prisma.eSignRequest.create({
          data: {
            companyId: tenant.companyId,
            title: `${title} — ${cleanName}`,
            projectName,
            category,
            message,
            status: "PENDING",
            signingOrder: "PARALLEL",
            requirePhotoLocation,
            isConfidential,
            accessPasscode,
            requiredAttachmentsJson,
            expiresAt,
            originalPdfPath: copiedPdf.relativePath,
            fileSizeBytes: copiedPdf.sizeBytes,
            originalHash: copiedPdf.hash,
            fieldsJson: JSON.stringify(fields),
            linkedRecordType: body.linkedRecordType || null,
            linkedRecordId: body.linkedRecordId || null,
            templateId: templateId || null,
            createdById: tenant.userId,
            signers: {
              create: [
                {
                  role: roleName,
                  name: cleanName,
                  email: cleanEmail,
                  phone: cleanPhone,
                  channels: channels.join(","),
                  orderIndex: 0,
                  accessPasscode: accessPasscode || null,
                  token,
                  status: "PENDING",
                },
              ],
            },
            auditEvents: {
              create: {
                action: "CREATED",
                details: `Bulk e-sign request sent to ${cleanName} by ${tenant.session.name}`,
                seenByAdmin: true,
              },
            },
          },
          include: { signers: true },
        });

        const signer = created.signers[0];
        const signUrl = `${baseUrl}/sign/${signer.token}`;
        const dispatch = await dispatchInvite({
          signerId: signer.id,
          requestId: created.id,
          name: signer.name,
          email: signer.email,
          phone: signer.phone,
          channels,
          documentTitle: created.title,
          projectName: created.projectName,
          message: created.message,
          signUrl,
          companyName: tenant.companyName,
        });

        createdRequests.push({ request: created, signUrl, dispatch });
      }

      if (createdRequests.length === 0) {
        return NextResponse.json(
          { error: "Each recipient needs a Name and either Email or Phone." },
          { status: 400 }
        );
      }

      return NextResponse.json(
        {
          mode: "BULK",
          count: createdRequests.length,
          request: createdRequests[0].request,
          items: createdRequests,
        },
        { status: 201 }
      );
    }

    // Single / Multi-party mode
    const signersInput = Array.isArray(body.signers)
      ? (body.signers as IncomingSigner[])
      : [];
    if (signersInput.length === 0) {
      return NextResponse.json(
        { error: "At least one recipient is required." },
        { status: 400 }
      );
    }

    for (const s of signersInput) {
      if (
        !String(s.name || "").trim() ||
        (!String(s.email || "").trim() && !String(s.phone || "").trim())
      ) {
        return NextResponse.json(
          { error: `Enter Name and Email or Phone for ${s.role || "Recipient"}.` },
          { status: 400 }
        );
      }
    }

    const copiedPdf = await savePdfBuffer("uploads", title, originalBuffer);

    const created = await prisma.eSignRequest.create({
      data: {
        companyId: tenant.companyId,
        title,
        projectName,
        category,
        message,
        status: "PENDING",
        signingOrder,
        requirePhotoLocation,
        isConfidential,
        accessPasscode,
        requiredAttachmentsJson,
        expiresAt,
        originalPdfPath: copiedPdf.relativePath,
        fileSizeBytes: copiedPdf.sizeBytes,
        originalHash: copiedPdf.hash,
        fieldsJson: JSON.stringify(fields),
        linkedRecordType: body.linkedRecordType || null,
        linkedRecordId: body.linkedRecordId || null,
        templateId: templateId || null,
        createdById: tenant.userId,
        signers: {
          create: signersInput.map((s, idx) => ({
            role: String(s.role || defaultRole || ROLE_COLORS[idx] || "Client"),
            name: String(s.name || "").trim(),
            email: String(s.email || "").trim().toLowerCase(),
            phone: String(s.phone || "").trim(),
            channels: channels.join(","),
            orderIndex: idx,
            accessPasscode: accessPasscode || null,
            token: generateSecureToken(),
            status:
              signingOrder === "SEQUENTIAL" && idx > 0 ? "WAITING" : "PENDING",
          })),
        },
        auditEvents: {
          create: {
            action: "CREATED",
            details: `Sent "${title}" to ${signersInput.map((s) => s.name).join(", ")} by ${tenant.session.name}`,
            seenByAdmin: true,
          },
        },
      },
      include: { signers: { orderBy: { orderIndex: "asc" } } },
    });

    const dispatchResults = [];
    for (const signer of created.signers) {
      if (signer.status !== "PENDING") continue;
      const signUrl = `${baseUrl}/sign/${signer.token}`;
      const dispatch = await dispatchInvite({
        signerId: signer.id,
        requestId: created.id,
        name: signer.name,
        email: signer.email,
        phone: signer.phone,
        channels,
        documentTitle: created.title,
        projectName: created.projectName,
        message: created.message,
        signUrl,
        companyName: tenant.companyName,
      });

      if (dispatch.email.sent || dispatch.whatsapp.autoSent || dispatch.sms.autoSent) {
        await prisma.eSignAuditEvent.create({
          data: {
            requestId: created.id,
            signerId: signer.id,
            action: "SENT",
            details: `Dispatched to ${signer.name}`,
            seenByAdmin: true,
          },
        });
      }

      dispatchResults.push({
        signerId: signer.id,
        name: signer.name,
        signUrl,
        dispatch,
      });
    }

    return NextResponse.json(
      { mode: "SINGLE", request: created, dispatchResults },
      { status: 201 }
    );
  } catch (err) {
    console.error("Create e-sign request error:", err);
    return NextResponse.json(
      { error: "Failed to create signature request." },
      { status: 500 }
    );
  }
}
