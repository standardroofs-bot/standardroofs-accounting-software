import fs from "fs";
import path from "path";
import type { ReadonlyHeaders } from "next/dist/server/web/spec-extension/adapters/headers";
import { prisma } from "@/lib/prisma";

function cleanUrl(raw: string): string {
  return raw.trim().replace(/\/+$/, "");
}

function isLocalHost(host: string): boolean {
  const lower = host.toLowerCase();
  return (
    !lower ||
    lower.startsWith("localhost") ||
    lower.startsWith("127.0.0.1") ||
    lower.startsWith("0.0.0.0") ||
    lower.startsWith("[::1]")
  );
}

export function readActiveTunnelUrl(): string | null {
  try {
    const rawCwd = process.cwd();
    const candidates = [
      path.resolve(rawCwd, "public", "active-tunnel.json"),
      path.resolve(rawCwd, "..", "..", "public", "active-tunnel.json"),
    ];
    for (const filePath of candidates) {
      if (!fs.existsSync(filePath)) continue;
      const raw = fs.readFileSync(filePath, "utf8").replace(/^\uFEFF/, "").trim();
      const parsed = JSON.parse(raw);
      if (
        parsed?.status === "HEALTHY" &&
        typeof parsed?.url === "string" &&
        parsed.url.startsWith("https://")
      ) {
        return cleanUrl(parsed.url);
      }
    }
  } catch {
    // ignore tunnel read errors
  }
  return null;
}

/**
 * Synchronous header + env + active-tunnel resolver.
 */
export function getPublicAppUrlFromHeaders(
  headersList: Pick<Headers | ReadonlyHeaders, "get"> | null | undefined,
  dbPublicUrl?: string | null
): string {
  const envUrl =
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.APP_URL ||
    process.env.NEXT_PUBLIC_BASE_URL ||
    "";
  if (envUrl.trim()) {
    return cleanUrl(envUrl);
  }

  if (dbPublicUrl && dbPublicUrl.trim() && !isLocalHost(dbPublicUrl.replace(/^https?:\/\//, ""))) {
    return cleanUrl(dbPublicUrl);
  }

  if (headersList) {
    const fwdHost = headersList.get("x-forwarded-host")?.split(",")[0]?.trim() || "";
    const host = fwdHost || headersList.get("host")?.split(",")[0]?.trim() || "";
    if (host && !isLocalHost(host)) {
      const fwdProto = headersList.get("x-forwarded-proto")?.split(",")[0]?.trim();
      const proto = fwdProto || (host.includes("localhost") ? "http" : "https");
      return cleanUrl(`${proto}://${host}`);
    }
  }

  const tunnelUrl = readActiveTunnelUrl();
  if (tunnelUrl) {
    return tunnelUrl;
  }

  if (process.env.VERCEL_URL) {
    return cleanUrl(`https://${process.env.VERCEL_URL}`);
  }

  return "http://localhost:3000";
}

export function getPublicAppUrl(req?: Request | null, dbPublicUrl?: string | null): string {
  return getPublicAppUrlFromHeaders(req?.headers, dbPublicUrl);
}

/**
 * Async resolver that also queries Company.esignPublicUrl from PostgreSQL.
 */
export async function resolvePublicAppUrl(
  req?: Request | null,
  companyId?: string | null
): Promise<string> {
  let dbUrl: string | null = null;
  if (companyId) {
    try {
      const co = await prisma.company.findUnique({
        where: { id: companyId },
        select: { esignPublicUrl: true },
      });
      dbUrl = co?.esignPublicUrl || null;
    } catch {
      // ignore if column unavailable
    }
  }
  return getPublicAppUrlFromHeaders(req?.headers, dbUrl);
}

export async function resolvePublicAppUrlFromHeaders(
  headersList: Pick<Headers | ReadonlyHeaders, "get"> | null | undefined,
  companyId?: string | null
): Promise<string> {
  let dbUrl: string | null = null;
  if (companyId) {
    try {
      const co = await prisma.company.findUnique({
        where: { id: companyId },
        select: { esignPublicUrl: true },
      });
      dbUrl = co?.esignPublicUrl || null;
    } catch {
      // ignore
    }
  }
  return getPublicAppUrlFromHeaders(headersList, dbUrl);
}
