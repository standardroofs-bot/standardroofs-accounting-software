import { createHash, randomBytes } from "crypto";
import fs from "fs/promises";
import path from "path";

const ROOT_STORAGE = path.resolve(process.cwd(), "storage", "esign");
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
  await ensureDirs();
  const safeSlug =
    filenameHint
      .replace(/[^a-zA-Z0-9_-]/g, "_")
      .replace(/_+/g, "_")
      .slice(0, 48) || "document";
  const uniqueName = `${Date.now()}-${randomBytes(6).toString("hex")}-${safeSlug}.pdf`;
  const relativePath = `${kind}/${uniqueName}`;
  const fullPath = resolveSafePath(relativePath);

  await fs.writeFile(fullPath, buffer);
  return {
    relativePath,
    hash: sha256Buffer(buffer),
    sizeBytes: buffer.byteLength,
  };
}

export async function readPdfBuffer(relativePath: string): Promise<Buffer> {
  const fullPath = resolveSafePath(relativePath);
  return await fs.readFile(fullPath);
}

export async function deletePdfBuffer(relativePath: string | null | undefined): Promise<void> {
  if (!relativePath) return;
  try {
    const fullPath = resolveSafePath(relativePath);
    await fs.unlink(fullPath);
  } catch {
    // ignore missing files
  }
}
