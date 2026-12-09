import { requireTrialWriteAccess } from "@/lib/trial";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getActiveTenantContext } from "@/lib/tenant";
import { savePdfBuffer } from "@/lib/esignStorage";
import {
  generateSampleRoofingPdf,
  getPdfPageCount,
  normalizePdfBuffer,
} from "@/lib/esignPdf";
import {
  convertDocxToPdf,
  convertSpreadsheetToPdf,
} from "@/lib/esignConvert";
import { ROLE_COLORS } from "@/lib/esignTypes";

export async function GET() {
  const tenant = await getActiveTenantContext();
  if (!tenant.session || !tenant.userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const templates = await prisma.eSignTemplate.findMany({
    where: { companyId: tenant.companyId },
    orderBy: { updatedAt: "desc" },
    include: {
      createdBy: { select: { name: true, email: true } },
      _count: { select: { requests: true } },
    },
  });

  return NextResponse.json({ templates });
}

export async function POST(req: Request) {
  const trialBlock = await requireTrialWriteAccess();
  if (trialBlock) return trialBlock;
  const tenant = await getActiveTenantContext();
  if (!tenant.session || !tenant.userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const formData = await req.formData();
    const name = String(formData.get("name") || "").trim();
    const category = String(formData.get("category") || "QUOTATION_BOQ");
    const description = String(formData.get("description") || "").trim();
    const sampleKind = formData.get("sampleKind") as
      | "quotation"
      | "fabrication"
      | "handover"
      | "offer_letter"
      | null;
    const file = formData.get("file") as File | null;

    let pdfBuffer: Buffer;
    let defaultName = name;

    if (file && file.size > 0) {
      const arrayBuf = await file.arrayBuffer();
      const rawBuffer = Buffer.from(arrayBuf);
      const lowerName = file.name.toLowerCase();
      if (!defaultName) {
        defaultName = file.name.replace(/\.(pdf|docx|doc|xlsx|xls|csv)$/i, "");
      }

      if (lowerName.endsWith(".docx")) {
        pdfBuffer = await convertDocxToPdf(rawBuffer, defaultName || "Word Document");
      } else if (
        lowerName.endsWith(".xlsx") ||
        lowerName.endsWith(".xls") ||
        lowerName.endsWith(".csv")
      ) {
        pdfBuffer = await convertSpreadsheetToPdf(
          rawBuffer,
          defaultName || "Spreadsheet"
        );
      } else if (lowerName.endsWith(".doc")) {
        return NextResponse.json(
          {
            error:
              "Legacy .doc binary format is not supported. Please Save As .docx or .pdf and upload.",
          },
          { status: 400 }
        );
      } else {
        pdfBuffer = normalizePdfBuffer(rawBuffer);
      }
    } else if (sampleKind) {
      pdfBuffer = await generateSampleRoofingPdf(sampleKind);
      if (!defaultName) {
        defaultName =
          sampleKind === "quotation"
            ? "Standard Roofs Quotation & BOQ"
            : sampleKind === "fabrication"
            ? "Fabrication Truss Drawing Approval"
            : sampleKind === "offer_letter"
            ? "Employee Offer & Onboarding Agreement"
            : "Site Measurement & Handover Certificate";
      }
    } else {
      return NextResponse.json(
        { error: "Please upload a PDF/Word/Excel file or pick a sample template." },
        { status: 400 }
      );
    }

    const pageCount = await getPdfPageCount(pdfBuffer);
    const saved = await savePdfBuffer("uploads", defaultName || "Template", pdfBuffer);

    const recipientRole = sampleKind === "offer_letter" ? "Employee" : "Client";
    const defaultRoles = [
      { name: recipientRole, color: ROLE_COLORS[0] },
      { name: "Standard Roofs", color: ROLE_COLORS[1] },
    ];

    const defaultFields = sampleKind
      ? [
          {
            id: `f_${Date.now()}_1`,
            type: "signature",
            role: recipientRole,
            label: `${recipientRole} Signature`,
            required: true,
            page: 1,
            x: 0.08,
            y: 0.75,
            width: 0.34,
            height: 0.09,
          },
          {
            id: `f_${Date.now()}_2`,
            type: "date",
            role: recipientRole,
            label: "Date Signed",
            required: true,
            page: 1,
            x: 0.08,
            y: 0.85,
            width: 0.2,
            height: 0.038,
          },
          {
            id: `f_${Date.now()}_3`,
            type: "stamp",
            role: "Standard Roofs",
            label: "Authorized Sign / Stamp",
            required: true,
            page: 1,
            x: 0.56,
            y: 0.74,
            width: 0.34,
            height: 0.1,
          },
        ]
      : [];

    const template = await prisma.eSignTemplate.create({
      data: {
        companyId: tenant.companyId,
        name: defaultName || "Untitled Template",
        category,
        description,
        pdfPath: saved.relativePath,
        fileSizeBytes: saved.sizeBytes,
        pageCount,
        originalHash: saved.hash,
        rolesJson: JSON.stringify(defaultRoles),
        fieldsJson: JSON.stringify(defaultFields),
        createdById: tenant.userId,
      },
    });

    return NextResponse.json({ template }, { status: 201 });
  } catch (err) {
    console.error("Create template error:", err);
    return NextResponse.json(
      { error: "Failed to process document. Check that the file is valid." },
      { status: 400 }
    );
  }
}
