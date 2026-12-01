import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getActiveTenantContext } from "@/lib/tenant";
import { readPdfBuffer } from "@/lib/esignStorage";
import { PDFDocument } from "pdf-lib";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const tenant = await getActiveTenantContext();
  if (!tenant.session || !tenant.userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const { searchParams } = new URL(req.url);
  const variant = searchParams.get("variant") || "signed";
  const download = searchParams.get("download") === "1";

  const request = await prisma.eSignRequest.findFirst({
    where: { id, companyId: tenant.companyId },
    include: {
      signers: {
        orderBy: { orderIndex: "asc" },
        select: { name: true },
      },
    },
  });
  if (!request) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const safeDocName = request.title
    .replace(/[^a-zA-Z0-9_-]/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "");
  const signerNames = request.signers
    .map((s) => s.name.trim())
    .filter(Boolean)
    .join("_")
    .replace(/[^a-zA-Z0-9_-]/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "");
  const safeName =
    signerNames && !safeDocName.toLowerCase().includes(signerNames.toLowerCase())
      ? `${safeDocName}-${signerNames}`
      : safeDocName;

  if (variant === "certificate" && request.signedPdfPath) {
    try {
      const fullBuffer = await readPdfBuffer(request.signedPdfPath);
      const origBuffer = await readPdfBuffer(request.originalPdfPath);
      const origDoc = await PDFDocument.load(origBuffer, { ignoreEncryption: true });
      const origPageCount = origDoc.getPageCount();

      const signedDoc = await PDFDocument.load(fullBuffer, { ignoreEncryption: true });
      const totalPageCount = signedDoc.getPageCount();

      if (totalPageCount > origPageCount) {
        const certDoc = await PDFDocument.create();
        const certPageIndices = Array.from(
          { length: totalPageCount - origPageCount },
          (_, i) => origPageCount + i
        );
        const copiedPages = await certDoc.copyPages(signedDoc, certPageIndices);
        copiedPages.forEach((p) => certDoc.addPage(p));
        const certBytes = await certDoc.save();
        return new NextResponse(new Uint8Array(certBytes), {
          headers: {
            "Content-Type": "application/pdf",
            "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${safeName}-AUDIT-CERTIFICATE.pdf"`,
            "Cache-Control": "no-store",
          },
        });
      }
    } catch {
      // fall back to full signed PDF
    }
  }

  const pathToRead =
    variant === "signed" && request.signedPdfPath
      ? request.signedPdfPath
      : request.originalPdfPath;

  const buffer = await readPdfBuffer(pathToRead);
  const suffix = variant === "signed" && request.signedPdfPath ? "-SIGNED" : "";

  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${safeName}${suffix}.pdf"`,
      "Cache-Control": "no-store",
    },
  });
}
