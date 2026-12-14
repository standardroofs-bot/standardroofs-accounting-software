import { NextResponse } from "next/server";
import { requireHrOrAdminSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getActiveTenantContext } from "@/lib/tenant";
import fs from "fs";
import path from "path";
import { isR2Configured, uploadToR2 } from "@/lib/r2Storage";
import { getUploadWriteDirs } from "@/lib/uploadPaths";

export async function POST(request: Request) {
  try {
    const auth = await requireHrOrAdminSession();
    if (auth.errorResponse) return auth.errorResponse;
    const tenant = await getActiveTenantContext();

    const formData = await request.formData();
    const file = formData.get("file") as File | null;
    const documentType = ((formData.get("documentType") || formData.get("docType")) as string) || "document";
    const employeeId = (formData.get("employeeId") || formData.get("workerId")) as string | null;
    const employeeCode = formData.get("employeeCode") as string | null;

    if (employeeId) {
      const targetEmp = await prisma.employeeOrLabour.findFirst({
        where: { id: employeeId, companyId: tenant.companyId },
        select: { id: true },
      });
      if (!targetEmp) {
        return NextResponse.json({ success: false, error: "Employee not found in active organization." }, { status: 404 });
      }
    }

    if (!file) {
      return NextResponse.json({ success: false, error: "No file provided." }, { status: 400 });
    }
    if (file.size > 15 * 1024 * 1024) {
      return NextResponse.json({ success: false, error: "File exceeds 15 MB limit." }, { status: 400 });
    }

    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);

    // Get file extension
    const originalName = file.name || "upload";
    const extMatch = originalName.match(/\.([a-zA-Z0-9]+)$/);
    const ext = extMatch ? extMatch[1].toLowerCase() : "png";

    const allowedExtensions = ["png", "jpg", "jpeg", "webp", "pdf", "svg", "doc", "docx", "xlsx", "xls"];
    if (!allowedExtensions.includes(ext)) {
      return NextResponse.json(
        { success: false, error: `Invalid file type .${ext}. Allowed formats: PDF, JPG, PNG, WEBP, DOC, DOCX, XLSX` },
        { status: 400 }
      );
    }

    const safePrefix = documentType.replace(/[^a-zA-Z0-9_-]/g, "_");
    const safeCode = (employeeCode || "emp").replace(/[^a-zA-Z0-9_-]/g, "_");
    const uniqueId = `${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const filename = `${safePrefix}_${safeCode}_${uniqueId}.${ext}`;

    if (isR2Configured()) {
      await uploadToR2(
        `kyc/${filename}`,
        buffer,
        file.type || "application/octet-stream"
      );
    }

    // Always persist a copy into persistent root uploads/kyc outside .next/standalone
    try {
      const uploadDirs = getUploadWriteDirs("kyc");
      for (const uploadDir of uploadDirs) {
        if (!fs.existsSync(uploadDir)) {
          fs.mkdirSync(uploadDir, { recursive: true });
        }
        fs.writeFileSync(path.join(uploadDir, filename), buffer);
      }
    } catch (diskErr) {
      if (!isR2Configured()) throw diskErr;
    }
    const publicUrl = `/api/files/kyc/${filename}`;

    // If employeeId is provided, optionally link directly to the database column
    if (employeeId) {
      const updateData: Record<string, string> = {};
      if (documentType === "photo" || documentType === "photoUrl") {
        updateData.photoUrl = publicUrl;
      } else if (documentType === "pan" || documentType === "panDocUrl") {
        updateData.panDocUrl = publicUrl;
      } else if (documentType === "aadhaar" || documentType === "aadhaarDocUrl") {
        updateData.aadhaarDocUrl = publicUrl;
      } else if (documentType === "driving_license" || documentType === "dl" || documentType === "drivingLicenseDocUrl") {
        updateData.drivingLicenseDocUrl = publicUrl;
      } else if (documentType === "bankPassbookDoc" || documentType === "bank_passbook") {
        updateData.bankPassbookDoc = publicUrl;
      } else if (documentType === "edu10thDoc" || documentType === "edu_10th") {
        updateData.edu10thDoc = publicUrl;
      } else if (documentType === "edu12thDoc" || documentType === "edu_12th") {
        updateData.edu12thDoc = publicUrl;
      } else if (documentType === "eduDegreeDoc" || documentType === "edu_degree") {
        updateData.eduDegreeDoc = publicUrl;
      } else if (documentType === "experienceLetterDoc" || documentType === "experience_letter") {
        updateData.experienceLetterDoc = publicUrl;
      }

      if (Object.keys(updateData).length > 0) {
        await prisma.employeeOrLabour.update({
          where: { id: employeeId },
          data: updateData,
        });
      }
    }

    return NextResponse.json({
      success: true,
      url: publicUrl,
      fileName: filename,
      originalName,
      size: file.size,
      mimeType: file.type,
      documentType,
    });
  } catch (error: any) {
    console.error("KYC Upload Error:", error);
    return NextResponse.json({ success: false, error: error.message || "Failed to upload file." }, { status: 500 });
  }
}
