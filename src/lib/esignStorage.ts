import { createHash, randomBytes } from "crypto";
import fs from "fs/promises";
import path from "path";
import { prisma } from "@/lib/prisma";
import { isR2Configured, uploadToR2, getFromR2, deleteFromR2 } from "@/lib/r2Storage";

const rawCwd = process.cwd();
const projectRoot =
  rawCwd.endsWith(`${path.sep}.next${path.sep}standalone`) ||
  rawCwd.endsWith(".next/standalone")
    ? path.resolve(rawCwd, "..", "..")
    : rawCwd;
const ROOT_STORAGE = process.env.VERCEL
  ? path.resolve("/tmp", "esign-storage")
  : path.resolve(projectRoot, "storage", "esign");
const UPLOADS_DIR = path.join(ROOT_STORAGE, "uploads");
const SIGNED_DIR = path.join(ROOT_STORAGE, "signed");

async function ensureDirs() {
  await fs.mkdir(UPLOADS_DIR, { recursive: true });
  await fs.mkdir(SIGNED_DIR, { recursive: true });
}

export function sha256Buffer(buf: Buffer): string {
  return createHash("sha256").update(buf).digest("hex");
}

export function generateSecureToken(): string {
  return randomBytes(24).toString("hex");
}

function resolveSafePath(relativePath: string): string {
  const normalized = path.normalize(relativePath).replace(/^(\.\.(\/|\\|$))+/, "");
  const fullPath = path.resolve(ROOT_STORAGE, normalized);
  if (!fullPath.startsWith(ROOT_STORAGE)) {
    throw new Error("Invalid storage path");
  }
  return fullPath;
}

export async function savePdfBuffer(
  kind: "uploads" | "signed",
  filenameHint: string,
  buffer: Buffer
): Promise<{ relativePath: string; hash: string; sizeBytes: number }> {
  const safeSlug =
    filenameHint
      .replace(/[^a-zA-Z0-9_-]/g, "_")
      .replace(/_+/g, "_")
      .slice(0, 48) || "document";
  const uniqueName = `${Date.now()}-${randomBytes(6).toString("hex")}-${safeSlug}.pdf`;
  const relativePath = `${kind}/${uniqueName}`;
  const hash = sha256Buffer(buffer);
  const sizeBytes = buffer.byteLength;

  // Upload to private Cloudflare R2 when configured in production
  if (isR2Configured()) {
    await uploadToR2(`esign/${relativePath}`, buffer, "application/pdf");
  }

  // Persist in PostgreSQL so serverless (Vercel) & local standalone always share PDFs
  const dbBytes = new Uint8Array(buffer) as Uint8Array<ArrayBuffer>;
  await prisma.eSignStoredFile.upsert({
    where: { path: relativePath },
    create: { path: relativePath, data: dbBytes, sha256: hash, sizeBytes },
    update: { data: dbBytes, sha256: hash, sizeBytes },
  });

  // Also cache to local disk when writable
  try {
    await ensureDirs();
    const fullPath = resolveSafePath(relativePath);
    await fs.writeFile(fullPath, buffer);
  } catch {
    // Serverless environments may have ephemeral/read-only local paths; DB copy is authoritative
  }

  return {
    relativePath,
    hash,
    sizeBytes,
  };
}

export async function readPdfBuffer(relativePath: string): Promise<Buffer> {
  const normalized = relativePath.replace(/\\/g, "/");
  const fullPath = resolveSafePath(normalized);
  try {
    return await fs.readFile(fullPath);
  } catch {
    // Fallback if standalone server.js was started with cwd inside .next/standalone
    try {
      const parentStorage = path.resolve(process.cwd(), "..", "..", "storage", "esign");
      const altPath = path.resolve(parentStorage, normalized);
      if (altPath.startsWith(parentStorage)) {
        return await fs.readFile(altPath);
      }
    } catch {
      // ignore local miss and fall back to PostgreSQL
    }
  }

  if (isR2Configured()) {
    try {
      return await getFromR2(`esign/${normalized}`);
    } catch {
      // fall back to PostgreSQL if object predates R2 migration
    }
  }

  const stored = await prisma.eSignStoredFile.findUnique({
    where: { path: normalized },
    select: { data: true },
  });
  if (!stored) {
    throw new Error(`PDF file not found: ${relativePath}`);
  }
  return Buffer.from(stored.data);
}

export async function deletePdfBuffer(relativePath: string | null | undefined): Promise<void> {
  if (!relativePath) return;
  const normalized = relativePath.replace(/\\/g, "/");
  try {
    const fullPath = resolveSafePath(normalized);
    await fs.unlink(fullPath);
  } catch {
    // ignore missing local files
  }
  if (isR2Configured()) {
    try {
      await deleteFromR2(`esign/${normalized}`);
    } catch {
      // ignore missing R2 object
    }
  }
  try {
    await prisma.eSignStoredFile.delete({ where: { path: normalized } });
  } catch {
    // ignore missing DB rows
  }
}
