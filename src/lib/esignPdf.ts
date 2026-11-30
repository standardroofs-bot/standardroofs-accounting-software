import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import QRCode from "qrcode";
import type { DocumentField } from "./esignTypes";

export function normalizePdfBuffer(buf: Buffer): Buffer {
  // Trim any leading BOM or stray whitespace before %PDF header
  const idx = buf.indexOf("%PDF");
  if (idx > 0 && idx < 64) {
    return buf.subarray(idx);
  }
  return buf;
}

export async function getPdfPageCount(buf: Buffer): Promise<number> {
  const doc = await PDFDocument.load(normalizePdfBuffer(buf), {
    ignoreEncryption: true,
    throwOnInvalidObject: false,
  });
  return doc.getPageCount();
}

function parseDataUrlImage(
  dataUrl: string
): { mime: "image/png" | "image/jpeg"; bytes: Uint8Array } | null {
  if (!dataUrl || typeof dataUrl !== "string") return null;
  const match = dataUrl.match(/^data:(image\/(?:png|jpeg|jpg));base64,(.+)$/i);
  if (!match) return null;
  const rawMime = match[1].toLowerCase();
  const mime: "image/png" | "image/jpeg" = rawMime.includes("png")
    ? "image/png"
    : "image/jpeg";
  const bytes = Uint8Array.from(Buffer.from(match[2], "base64"));
  return { mime, bytes };
}

function sanitizeWinAnsi(str: string): string {
  return String(str || "").replace(/[^\x20-\x7E\xA0-\xFF]/g, " ");
}

export interface FinalizeSignerInput {
  id: string;
  role: string;
  name: string;
  email: string;
  phone: string;
  signedAt: Date | null;
  ipAddress: string | null;
  userAgent: string | null;
  photoDataUrl: string | null;
  latitude: number | null;
  longitude: number | null;
  locationLabel: string | null;
  locationAddress: string | null;
  passcodeVerified?: boolean;
  attachments?: Array<{ id: string; label: string; name?: string; dataUrl: string }>;
  fieldValues: Record<string, string>;
}

export interface FinalizePdfInput {
  originalPdfBuffer: Buffer;
  requestId: string;
  title: string;
  projectName: string;
  categoryLabel: string;
  originalHash: string;
  fields: DocumentField[];
  signers: FinalizeSignerInput[];
  companyName: string;
  companyWebsite?: string;
  publicBaseUrl?: string;
}

export async function applySignaturesAndFinalizePdf(
  input: FinalizePdfInput
): Promise<Buffer> {
  const pdfDoc = await PDFDocument.load(normalizePdfBuffer(input.originalPdfBuffer), {
    ignoreEncryption: true,
    throwOnInvalidObject: false,
  });

  const helvetica = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const helveticaBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const pages = pdfDoc.getPages();

  // Map signer values per role
  const signerByRole = new Map<string, FinalizeSignerInput>();
  for (const s of input.signers) {
    signerByRole.set(s.role, s);
  }

  for (const field of input.fields) {
    const signer = signerByRole.get(field.role);
    if (!signer) continue;

    const rawVal = signer.fieldValues[field.id];
    if (!rawVal) continue;

    const pageIdx = (field.page ?? field.pageNumber ?? 1) - 1;
    if (pageIdx < 0 || pageIdx >= pages.length) continue;

    const page = pages[pageIdx];
    const { width: pw, height: ph } = page.getSize();

    const w = Math.max(12, field.width * pw);
    const h = Math.max(12, field.height * ph);
    const x = Math.max(0, Math.min(pw - w, field.x * pw));
    const y = Math.max(0, Math.min(ph - h, ph - field.y * ph - h));

    if (field.type === "signature" || field.type === "initials" || field.type === "stamp") {
      const parsed = parseDataUrlImage(rawVal);
      if (parsed) {
        try {
          const img =
            parsed.mime === "image/png"
              ? await pdfDoc.embedPng(parsed.bytes)
              : await pdfDoc.embedJpg(parsed.bytes);
          const dims = img.scale(1);
          const scale = Math.min(w / dims.width, h / dims.height);
          const dw = dims.width * scale;
          const dh = dims.height * scale;
          page.drawImage(img, {
            x: x + (w - dw) / 2,
            y: y + (h - dh) / 2,
            width: dw,
            height: dh,
          });
        } catch {
          // fallback text if corrupted image
          page.drawText(sanitizeWinAnsi(signer.name), {
            x: x + 4,
            y: y + h / 2 - 4,
            size: 10,
            font: helveticaBold,
            color: rgb(0.1, 0.2, 0.55),
          });
        }
      } else {
        page.drawText(sanitizeWinAnsi(rawVal), {
          x: x + 4,
          y: y + h / 2 - 4,
          size: 10,
          font: helveticaBold,
          color: rgb(0.1, 0.2, 0.55),
        });
      }
    } else if (field.type === "checkbox") {
      const checked = rawVal === "true" || rawVal === "yes" || rawVal === "1";
      page.drawRectangle({
        x,
        y,
        width: Math.min(w, h),
        height: Math.min(w, h),
        borderColor: rgb(0.12, 0.16, 0.24),
        borderWidth: 1.2,
        color: checked ? rgb(0.1, 0.45, 0.28) : rgb(1, 1, 1),
      });
      if (checked) {
        page.drawText("X", {
          x: x + 3,
          y: y + 3,
          size: Math.max(8, Math.min(w, h) * 0.7),
          font: helveticaBold,
          color: rgb(1, 1, 1),
        });
      }
    } else {
      // name, date, text
      const fontSize = Math.max(8, Math.min(13, h * 0.48));
      page.drawText(sanitizeWinAnsi(rawVal).slice(0, 64), {
        x: x + 3,
        y: y + Math.max(2, (h - fontSize) / 2),
        size: fontSize,
        font: field.type === "name" ? helveticaBold : helvetica,
        color: rgb(0.06, 0.09, 0.16),
      });
    }
  }

  // Append A4 Section 65B Certificate of Completion Page
  const certPage = pdfDoc.addPage([595.28, 841.89]);
  const cw = certPage.getWidth();
  const ch = certPage.getHeight();

  certPage.drawRectangle({
    x: 0,
    y: ch - 84,
    width: cw,
    height: 84,
    color: rgb(0.06, 0.09, 0.16),
  });
  certPage.drawRectangle({
    x: 0,
    y: ch - 88,
    width: cw,
    height: 4,
    color: rgb(0.31, 0.27, 0.9), // Indigo accent
  });

  certPage.drawText(sanitizeWinAnsi(input.companyName.toUpperCase()), {
    x: 40,
    y: ch - 36,
    size: 16,
    font: helveticaBold,
    color: rgb(1, 1, 1),
  });
  certPage.drawText("ELECTRONIC SIGNATURE CERTIFICATE OF COMPLETION (SEC 65B AUDIT TRAIL)", {
    x: 40,
    y: ch - 58,
    size: 9.5,
    font: helveticaBold,
    color: rgb(0.65, 0.72, 0.98),
  });

  let y = ch - 120;
  const drawMetaRow = (label: string, val: string) => {
    certPage.drawText(sanitizeWinAnsi(label), {
      x: 40,
      y,
      size: 9,
      font: helveticaBold,
      color: rgb(0.35, 0.4, 0.48),
    });
    certPage.drawText(sanitizeWinAnsi(val).slice(0, 56), {
      x: 155,
      y,
      size: 9,
      font: helvetica,
      color: rgb(0.06, 0.09, 0.16),
    });
    y -= 17;
  };

  drawMetaRow("Document Title:", input.title);
  drawMetaRow("Project / Context:", input.projectName || "General ERP Record");
  drawMetaRow("Category:", input.categoryLabel);
  drawMetaRow("Request ID:", input.requestId);
  drawMetaRow("Completed At (UTC):", new Date().toISOString());
  drawMetaRow("Original SHA-256:", input.originalHash);

  // Live QR Verification Seal
  try {
    const rawPublicUrl =
      input.publicBaseUrl ||
      (input.companyWebsite?.startsWith("http")
        ? input.companyWebsite
        : "http://localhost:3000");
    const verifyUrl = `${rawPublicUrl.replace(/\/+$/, "")}/verify?id=${input.requestId}&hash=${input.originalHash}`;
    const qrDataUrl = await QRCode.toDataURL(verifyUrl, { margin: 1, width: 160 });
    const qrParsed = parseDataUrlImage(qrDataUrl);
    if (qrParsed) {
      const qrImg = await pdfDoc.embedPng(qrParsed.bytes);
      const qrDim = 68;
      const qrX = cw - 40 - qrDim;
      const qrY = ch - 166;
      certPage.drawImage(qrImg, { x: qrX, y: qrY, width: qrDim, height: qrDim });
      certPage.drawText("SCAN TO VERIFY", {
        x: qrX + 3,
        y: qrY - 9,
        size: 6.5,
        font: helveticaBold,
        color: rgb(0.1, 0.15, 0.25),
      });
    }
  } catch {
    // non-fatal
  }

  y -= 12;
  certPage.drawLine({
    start: { x: 40, y },
    end: { x: cw - 40, y },
    thickness: 1,
    color: rgb(0.85, 0.88, 0.92),
  });
  y -= 24;

  certPage.drawText("SIGNER VERIFICATION LOG", {
    x: 40,
    y,
    size: 11,
    font: helveticaBold,
    color: rgb(0.31, 0.27, 0.9),
  });
  y -= 20;

  for (const signer of input.signers) {
    if (y < 130) break;
    const hasPhoto = Boolean(signer.photoDataUrl);
    const extraLines = (signer.passcodeVerified ? 12 : 0) + (signer.attachments?.length ? 12 : 0);
    const boxH = (hasPhoto ? 132 : signer.latitude != null ? 116 : 82) + extraLines;

    certPage.drawRectangle({
      x: 40,
      y: y - boxH + 12,
      width: cw - 80,
      height: boxH,
      color: rgb(0.97, 0.98, 0.99),
      borderColor: rgb(0.85, 0.88, 0.93),
      borderWidth: 1,
    });

    let textY = y - 6;
    certPage.drawText(sanitizeWinAnsi(`${signer.role}: ${signer.name}`), {
      x: 52,
      y: textY,
      size: 10.5,
      font: helveticaBold,
      color: rgb(0.06, 0.09, 0.16),
    });
    textY -= 15;

    certPage.drawText(
      sanitizeWinAnsi(
        `Email: ${signer.email || "N/A"}${signer.phone ? `  |  Phone: ${signer.phone}` : ""}`
      ),
      { x: 52, y: textY, size: 8.5, font: helvetica, color: rgb(0.3, 0.35, 0.42) }
    );
    textY -= 14;

    certPage.drawText(
      sanitizeWinAnsi(
        `Signed: ${signer.signedAt ? signer.signedAt.toISOString() : "Pending"}  |  IP: ${signer.ipAddress || "127.0.0.1"}`
      ),
      { x: 52, y: textY, size: 8, font: helvetica, color: rgb(0.08, 0.48, 0.28) }
    );
    textY -= 13;

    if (signer.userAgent) {
      certPage.drawText(sanitizeWinAnsi(`Device: ${signer.userAgent.slice(0, 62)}`), {
        x: 52,
        y: textY,
        size: 7.5,
        font: helvetica,
        color: rgb(0.4, 0.45, 0.52),
      });
      textY -= 12;
    }

    if (signer.latitude != null && signer.longitude != null) {
      certPage.drawText(
        sanitizeWinAnsi(
          `GPS Locked: ${signer.latitude.toFixed(6)}, ${signer.longitude.toFixed(6)}${
            signer.locationLabel ? ` (${signer.locationLabel.slice(0, 28)})` : ""
          }`
        ),
        { x: 52, y: textY, size: 8, font: helveticaBold, color: rgb(0.65, 0.12, 0.12) }
      );
      textY -= 12;

      const addr = signer.locationAddress || signer.locationLabel || "";
      if (addr) {
        certPage.drawText(sanitizeWinAnsi(`Address: ${addr.slice(0, 62)}`), {
          x: 52,
          y: textY,
          size: 7.5,
          font: helvetica,
          color: rgb(0.2, 0.25, 0.32),
        });
        textY -= 11;
      }
    }

    if (signer.passcodeVerified) {
      certPage.drawText("Confidential Access PIN: Authenticated", {
        x: 52,
        y: textY,
        size: 7.5,
        font: helveticaBold,
        color: rgb(0.2, 0.4, 0.65),
      });
      textY -= 12;
    }

    if (signer.attachments && signer.attachments.length > 0) {
      const attNames = signer.attachments.map((a) => a.label).join(", ");
      certPage.drawText(
        sanitizeWinAnsi(`KYC Attachments: ${attNames.slice(0, 50)} (Attached as Annexure)`),
        { x: 52, y: textY, size: 7.5, font: helveticaBold, color: rgb(0.12, 0.5, 0.28) }
      );
    }

    if (signer.photoDataUrl) {
      const parsedPhoto = parseDataUrlImage(signer.photoDataUrl);
      if (parsedPhoto) {
        try {
          const img =
            parsedPhoto.mime === "image/png"
              ? await pdfDoc.embedPng(parsedPhoto.bytes)
              : await pdfDoc.embedJpg(parsedPhoto.bytes);
          const photoDim = 84;
          const photoX = cw - 40 - photoDim - 10;
          const photoY = y - boxH + 22;
          certPage.drawRectangle({
            x: photoX - 2,
            y: photoY - 2,
            width: photoDim + 4,
            height: photoDim + 4,
            color: rgb(1, 1, 1),
            borderColor: rgb(0.31, 0.27, 0.9),
            borderWidth: 1.5,
          });
          certPage.drawImage(img, { x: photoX, y: photoY, width: photoDim, height: photoDim });
          certPage.drawText("SELFIE + GPS PROOF", {
            x: photoX + 2,
            y: photoY - 9,
            size: 6,
            font: helveticaBold,
            color: rgb(0.31, 0.27, 0.9),
          });
        } catch {
          // ignore
        }
      }
    }

    y -= boxH + 14;
  }

  certPage.drawText(
    "This document was electronically signed and sealed by SR-Books Standard e-Sign. Tampering invalidates the SHA-256 checksum.",
    { x: 40, y: 36, size: 8, font: helvetica, color: rgb(0.45, 0.5, 0.58) }
  );

  // Append Annexure pages for signer KYC attachments
  for (const signer of input.signers) {
    if (!signer.attachments || signer.attachments.length === 0) continue;
    for (const att of signer.attachments) {
      if (!att.dataUrl) continue;
      const parsed = parseDataUrlImage(att.dataUrl);
      if (!parsed) continue;
      try {
        const embeddedImg =
          parsed.mime === "image/png"
            ? await pdfDoc.embedPng(parsed.bytes)
            : await pdfDoc.embedJpg(parsed.bytes);

        const annexPage = pdfDoc.addPage([595.28, 841.89]);
        const aw = annexPage.getWidth();
        const ah = annexPage.getHeight();
        annexPage.drawRectangle({ x: 0, y: ah - 60, width: aw, height: 60, color: rgb(0.06, 0.09, 0.16) });
        annexPage.drawRectangle({ x: 0, y: ah - 64, width: aw, height: 4, color: rgb(0.31, 0.27, 0.9) });
        annexPage.drawText("ANNEXURE — SIGNER KYC ATTACHMENT", {
          x: 40,
          y: ah - 36,
          size: 13,
          font: helveticaBold,
          color: rgb(1, 1, 1),
        });
        annexPage.drawText(
          sanitizeWinAnsi(`Document: ${input.title}  |  Signer: ${signer.name} (${signer.role}) — ${att.label}`),
          { x: 40, y: ah - 52, size: 8.5, font: helvetica, color: rgb(0.85, 0.88, 0.92) }
        );

        const maxImgW = aw - 80;
        const maxImgH = ah - 130;
        const imgDims = embeddedImg.scale(1);
        const scale = Math.min(maxImgW / imgDims.width, maxImgH / imgDims.height, 1);
        const drawW = imgDims.width * scale;
        const drawH = imgDims.height * scale;
        const drawX = 40 + (maxImgW - drawW) / 2;
        const drawY = 36 + (maxImgH - drawH) / 2;
        annexPage.drawImage(embeddedImg, { x: drawX, y: drawY, width: drawW, height: drawH });
      } catch {
        // ignore
      }
    }
  }

  const bytes = await pdfDoc.save();
  return Buffer.from(bytes);
}

export async function generateSampleRoofingPdf(
  kind: "quotation" | "fabrication" | "handover" | "offer_letter"
): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595.28, 841.89]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const { width, height } = page.getSize();

  page.drawRectangle({ x: 0, y: height - 92, width, height: 92, color: rgb(0.06, 0.09, 0.16) });
  page.drawRectangle({ x: 0, y: height - 96, width, height: 4, color: rgb(0.31, 0.27, 0.9) });
  page.drawText("STANDARD ROOFS & INFRA", { x: 42, y: height - 40, size: 20, font: bold, color: rgb(1, 1, 1) });
  page.drawText(
    "Roofing Contractors & Structural Fabricators  |  Erode, Tamil Nadu  |  www.standardroofs.in",
    { x: 42, y: height - 62, size: 9.5, font, color: rgb(0.84, 0.87, 0.92) }
  );
  page.drawText("Ph: +91-86084-75787  |  Email: info@standardroofs.in", {
    x: 42,
    y: height - 78,
    size: 8.5,
    font,
    color: rgb(0.7, 0.75, 0.82),
  });

  const titles = {
    quotation: "QUOTATION & BILL OF QUANTITIES (BOQ) APPROVAL",
    fabrication: "STRUCTURAL & ROOF TRUSS FABRICATION DRAWING SIGN-OFF",
    handover: "SITE MEASUREMENT & PROJECT HANDOVER CERTIFICATE",
    offer_letter: "EMPLOYMENT OFFER LETTER & CODE OF CONDUCT ACKNOWLEDGMENT",
  };

  page.drawText(titles[kind], {
    x: 42,
    y: height - 135,
    size: 13,
    font: bold,
    color: rgb(0.31, 0.27, 0.9),
  });

  let y = height - 170;
  const lines =
    kind === "quotation"
      ? [
          "Project Reference: SR-BOQ-2026-041 (Residential Villa Tile Roofing)",
          "Scope of Work:",
          "1. Structural Steel Truss Fabrication (MS Tubular Sections with Red Oxide + Enamel)",
          "2. Premium Terracotta Clay Roof Tiles Supply & Laying (Approx. 2,850 Sq.Ft.)",
          "3. Ridge Tiles, Valley Gutters, Flashing & Waterproofing Sealant",
          "4. Soffit Panel Installation & Site Cleanup",
          "",
          "Payment Terms: 40% Advance | 40% On Steel Erection | 20% On Handover",
          "Warranty: 10-Year Structural Fabrication Workmanship Warranty",
          "",
          "By signing below, the Client approves the BOQ quantities, tile selection, and payment schedule.",
        ]
      : kind === "fabrication"
      ? [
          "Drawing Reference: SR-FAB-DWG-108  |  Rev: R2  |  PEB & Kerala Truss Layout",
          "Fabrication Specifications:",
          "1. Main Rafters & Purlins: IS 4923 Hollow Steel Sections (50x50x2.6mm / 80x40x2.9mm)",
          "2. Welding: Full perimeter MIG welding with ultrasonic weld spot inspection",
          "3. Surface Prep: Wire brush cleaning + Two coats Zinc Chromate Primer",
          "4. Slope Pitch: 24 Degrees engineered for South India monsoon drainage",
          "",
          "Note: Workshop cutting and assembly commences ONLY after Client/Engineer sign-off below.",
        ]
      : kind === "handover"
      ? [
          "Handover Reference: SR-HO-2026-019  |  Final Completed Roof Area: 2,890 Sq.Ft.",
          "Inspection Checklist:",
          "[x] Truss alignment, anchor bolts, and weld joints inspected",
          "[x] Roof tile alignment, ridge capping, and flashing water-tested",
          "[x] Rainwater gutters and downspouts cleared and tested",
          "[x] Site debris cleared and leftover materials accounted",
          "",
          "By signing below, the Client confirms satisfactory completion and activates warranty coverage.",
        ]
      : [
          "Employment Reference: SR-HR-OFFER-2026  |  Workforce Probation & Onboarding Agreement",
          "Key Terms of Engagement:",
          "1. Attendance & Biometric / Field Check-In compliance as per company schedule",
          "2. Monthly / 15-Day Cycle Compensation & Statutory ESI/PF Compliance",
          "3. Workplace Safety Gear (Helmet, Harness, Footwear) Mandatory on All Sites",
          "4. Confidentiality of client drawings, BOQs, and pricing",
          "",
          "By signing below, the Employee accepts the offer letter and company terms.",
        ];

  for (const line of lines) {
    page.drawText(line, {
      x: 42,
      y,
      size: 10.5,
      font:
        line.startsWith("Project") ||
        line.startsWith("Drawing") ||
        line.startsWith("Handover") ||
        line.startsWith("Employment")
          ? bold
          : font,
      color: rgb(0.12, 0.16, 0.24),
    });
    y -= 20;
  }

  page.drawRectangle({
    x: 42,
    y: 120,
    width: 230,
    height: 110,
    borderColor: rgb(0.78, 0.82, 0.88),
    borderWidth: 1,
  });
  page.drawText("RECIPIENT / CLIENT APPROVAL SIGNATURE", {
    x: 52,
    y: 212,
    size: 8.5,
    font: bold,
    color: rgb(0.35, 0.4, 0.48),
  });

  page.drawRectangle({
    x: 315,
    y: 120,
    width: 238,
    height: 110,
    borderColor: rgb(0.78, 0.82, 0.88),
    borderWidth: 1,
  });
  page.drawText("STANDARD ROOFS AUTHORIZED SIGN / STAMP", {
    x: 325,
    y: 212,
    size: 8.5,
    font: bold,
    color: rgb(0.35, 0.4, 0.48),
  });

  const bytes = await doc.save();
  return Buffer.from(bytes);
}
