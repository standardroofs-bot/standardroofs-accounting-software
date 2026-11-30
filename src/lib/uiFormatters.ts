export function toTitleCase(input: string | null | undefined): string {
  if (!input) return "";
  const trimmed = input.trim();
  if (!trimmed) return "";

  const keepUppercase = new Set(["AI", "HR", "IT", "MD", "UI", "UX", "QA", "SR", "ICICI", "RBL", "UTR", "KYC", "PAN", "DL"]);

  return trimmed
    .split(/\s+/)
    .map((word) => {
      // Preserve punctuation boundaries cleanly while keeping short acronyms
      const clean = word.replace(/[^a-zA-Z0-9]/g, "");
      if (clean && keepUppercase.has(clean.toUpperCase())) {
        return word.toUpperCase();
      }
      // Preserve explicit camel/mixed casing like "iOS" only if mixed case; normalize ALL CAPS or all lowercase
      const isAllLower = word === word.toLowerCase();
      const isAllUpper = word === word.toUpperCase() && word.length > 2;
      if (isAllLower || isAllUpper) {
        return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
      }
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(" ");
}

export function getTwoLetterInitials(name: string | null | undefined): string {
  const words = String(name || "SR")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return "SR";
  if (words.length === 1) {
    const clean = words[0].replace(/[^a-zA-Z0-9]/g, "");
    return (clean.slice(0, 2) || words[0].slice(0, 2)).toUpperCase();
  }
  const first = words[0].charAt(0);
  const second = words[1].charAt(0);
  return `${first}${second}`.toUpperCase();
}

const RICH_GRADIENT_AVATARS = [
  "bg-gradient-to-br from-indigo-600 to-violet-600 text-white ring-1 ring-indigo-500/30 shadow-sm",
  "bg-gradient-to-br from-emerald-600 to-teal-600 text-white ring-1 ring-emerald-500/30 shadow-sm",
  "bg-gradient-to-br from-slate-800 to-slate-900 text-white ring-1 ring-slate-700/40 shadow-sm",
  "bg-gradient-to-br from-sky-600 to-blue-600 text-white ring-1 ring-sky-500/30 shadow-sm",
  "bg-gradient-to-br from-amber-500 to-orange-600 text-white ring-1 ring-amber-500/30 shadow-sm",
  "bg-gradient-to-br from-rose-600 to-pink-600 text-white ring-1 ring-rose-500/30 shadow-sm",
] as const;

export function getRichGradientAvatar(name: string | null | undefined, idx = 0): string {
  const str = String(name || "SR");
  let hash = idx;
  for (let i = 0; i < str.length; i++) {
    hash += str.charCodeAt(i);
  }
  return RICH_GRADIENT_AVATARS[Math.abs(hash) % RICH_GRADIENT_AVATARS.length];
}

export function buildFileDownloadUrl(url: string | null | undefined, fileNamePrefix: string): string {
  if (!url) return "#";
  if (!url.startsWith("/api/files/")) return url;
  const cleanPrefix = fileNamePrefix.replace(/[^a-zA-Z0-9._-]/g, "_");
  const separator = url.includes("?") ? "&" : "?";
  return `${url}${separator}download=1&filename=${encodeURIComponent(cleanPrefix)}`;
}

export function extractUploadedFileName(url: string | null | undefined, fallback: string): string {
  if (!url) return fallback;
  const last = url.split("?")[0].split("/").pop();
  return last || fallback;
}
