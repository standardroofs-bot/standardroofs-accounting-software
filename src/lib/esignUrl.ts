import type { ReadonlyHeaders } from "next/dist/server/web/spec-extension/adapters/headers";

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

/**
 * Resolve public signing base URL in strict priority order:
 * 1. NEXT_PUBLIC_APP_URL or APP_URL env var
 * 2. Incoming x-forwarded-proto + x-forwarded-host (or host) if NOT localhost/127.0.0.1
 * 3. http://localhost:3000 fallback
 */
export function getPublicAppUrlFromHeaders(
  headersList: Pick<Headers | ReadonlyHeaders, "get"> | null | undefined
): string {
  const envUrl = process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL || "";
  if (envUrl.trim()) {
    return cleanUrl(envUrl);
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

  return "http://localhost:3000";
}

export function getPublicAppUrl(req?: Request | null): string {
  return getPublicAppUrlFromHeaders(req?.headers);
}
