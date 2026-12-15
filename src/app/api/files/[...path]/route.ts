import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { getCurrentUserSession, hasModulePermission, HR_AND_ADMIN_ROLES, isInternalWorkforceFullAccessEmail } from "@/lib/auth";
import { isR2Configured, getFromR2, getSignedReadUrl } from "@/lib/r2Storage";
import { resolveUploadFile } from "@/lib/uploadPaths";

const MIME_MAP: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".pdf": "application/pdf",
  ".svg": "image/svg+xml",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".csv": "text/csv",
};

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  try {
    const session = await getCurrentUserSession();
    if (!session) {
      return NextResponse.json({ success: false, error: "Authentication required." }, { status: 401 });
    }

    if (session.mustChangePassword) {
      return NextResponse.json({ success: false, error: "Password reset required." }, { status: 403 });
    }

    const { path: segments } = await context.params;
    if (!segments || segments.length === 0) {
      return NextResponse.json({ success: false, error: "File path is required." }, { status: 400 });
    }

    const folder = segments[0]?.toLowerCase() || "";
    if (session.role === "EMPLOYEE" && folder !== "avatars") {
      return NextResponse.json({ success: false, error: "Forbidden." }, { status: 403 });
    }
    if (folder === "kyc" && !HR_AND_ADMIN_ROLES.has(session.role) && !isInternalWorkforceFullAccessEmail(session.email)) {
      return NextResponse.json({ success: false, error: "Forbidden: KYC documents are restricted to HR and Admin roles." }, { status: 403 });
    }
    if ((folder === "bills" || folder === "suppliers") && !hasModulePermission(session, "suppliers", "view")) {
      return NextResponse.json({ success: false, error: "Forbidden: Missing supplier document access." }, { status: 403 });
    }
    if (folder === "expenses" && !hasModulePermission(session, "expenses", "view")) {
      return NextResponse.json({ success: false, error: "Forbidden: Missing expense photo access." }, { status: 403 });
    }

    const resolved = resolveUploadFile(segments);
    if (resolved.invalidTraversal) {
      return NextResponse.json({ success: false, error: "Invalid file path." }, { status: 400 });
    }
    const targetPath = resolved.filePath;
    const foundFile = resolved.found;

    const ext = path.extname(targetPath).toLowerCase();
    const contentType = MIME_MAP[ext] || "application/octet-stream";
    const searchParams = new URL(_req.url).searchParams;
    const r2Key = segments.map((s) => s.replace(/^\/+|\/+$/g, "")).join("/");

    let fileBuffer: Buffer;
    if (foundFile) {
      fileBuffer = fs.readFileSync(targetPath);
    } else if (isR2Configured()) {
      if (searchParams.get("presign") === "1") {
        const signedUrl = await getSignedReadUrl(r2Key, 120);
        return NextResponse.json({ success: true, url: signedUrl, expiresInSeconds: 120 });
      }
      try {
        fileBuffer = await getFromR2(r2Key);
      } catch {
        return NextResponse.json(
          {
            success: false,
            missingFile: true,
            error: "Document file not found on disk. Please re-upload this document.",
          },
          { status: 404 }
        );
      }
    } else {
      return NextResponse.json(
        {
          success: false,
          missingFile: true,
          error: "Document file not found on disk. Please re-upload this document.",
        },
        { status: 404 }
      );
    }

    const isDownload = searchParams.get("download") === "1" || searchParams.get("download") === "true";
    const requestedName = searchParams.get("filename")?.trim();
    const baseName = path.basename(targetPath);
    const safeRequested = requestedName
      ? requestedName.replace(/[^a-zA-Z0-9._-]/g, "_")
      : baseName;
    const finalFileName =
      ext && !safeRequested.toLowerCase().endsWith(ext) ? `${safeRequested}${ext}` : safeRequested;
    const dispositionType = isDownload ? "attachment" : "inline";

    return new NextResponse(new Uint8Array(fileBuffer), {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": `${dispositionType}; filename="${finalFileName}"`,
        "Cache-Control": "private, no-store, max-age=0",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message || "Failed to serve file." }, { status: 500 });
  }
}
