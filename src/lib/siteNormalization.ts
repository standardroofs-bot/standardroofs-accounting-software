/**
 * Canonical site name normalization & deduplication across attendance & reports.
 * Merges variants such as "Amarnath" / "Amarnath site" -> "Amarnath Site",
 * "Ananthi" / "Ananthi Site" / "Ananthi site" -> "Ananthi Site",
 * and case/whitespace duplicates like "Kalloviyam Gokul" into one canonical entry.
 */
export function normalizeSiteKey(raw?: string | null): string {
  const collapsed = String(raw || "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
  if (!collapsed) return "";
  return collapsed.replace(/\s+site$/i, "").trim();
}

export function formatCanonicalSiteName(variants: string[]): string {
  const cleaned = variants
    .map((v) => String(v || "").trim().replace(/\s+/g, " "))
    .filter(Boolean);
  if (cleaned.length === 0) return "";

  // Prefer a variant that has "Site" capitalized if multiple variants exist with "site"
  const withCapitalSite = cleaned.find((v) => /\sSite$/.test(v));
  if (withCapitalSite) return withCapitalSite;

  const hasLowerSite = cleaned.some((v) => /\ssite$/i.test(v));
  const base = cleaned.find((v) => !/\ssite$/i.test(v)) || cleaned[0];
  const titleBase = base
    .split(" ")
    .map((w) => (w.length > 0 ? w[0].toUpperCase() + w.slice(1) : w))
    .join(" ");

  if (hasLowerSite && !/\ssite$/i.test(titleBase)) {
    return `${titleBase} Site`;
  }
  return titleBase;
}

export function parseLockedStartDate(location?: string | null): string | null {
  if (!location) return null;
  const m = /START:(\d{4}-\d{2}-\d{2})/.exec(location);
  return m ? m[1] : null;
}

export function encodeLockedStartDate(existingLocation: string | null | undefined, startDate: string): string {
  const base = String(existingLocation || "")
    .replace(/\|?START:\d{4}-\d{2}-\d{2}/g, "")
    .trim();
  return base ? `${base}|START:${startDate}` : `START:${startDate}`;
}
