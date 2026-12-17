import crypto from "crypto";
import { toDecimal } from "./decimal";

export function normalizeNarration(text: string | null | undefined): string {
  return (text || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function formatYMD(dateInput: Date | string): string {
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) return "1970-01-01";
  return d.toISOString().slice(0, 10);
}

export function buildStatementFingerprint(params: {
  bankAccountId: string;
  date: Date | string;
  direction: "DEBIT" | "CREDIT";
  amount: number | string;
  utrReference?: string | null;
  narration?: string | null;
}): string {
  const ymd = formatYMD(params.date);
  const amt = toDecimal(params.amount).toFixed(2);
  const utr = (params.utrReference || "").trim().toUpperCase();
  const normDesc = normalizeNarration(params.narration);
  const raw = `${params.bankAccountId}|${ymd}|${params.direction}|${amt}|${utr}|${normDesc}`;
  return crypto.createHash("sha256").update(raw).digest("hex").slice(0, 32);
}
