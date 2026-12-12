export const WORKFORCE_YEARS = [
  2025, 2026, 2027, 2028, 2029, 2030, 2031, 2032, 2033, 2034, 2035,
] as const;

export const MAX_WORKFORCE_YEAR = 2035;

export const WORKFORCE_YEAR_STRINGS: string[] = WORKFORCE_YEARS.map(String);

export const WORKFORCE_HISTORY_YEAR_STRINGS: string[] = ["2024", ...WORKFORCE_YEAR_STRINGS];

export const WORKFORCE_FINANCIAL_YEARS: Array<{ value: string; label: string }> =
  WORKFORCE_YEARS.map((y) => {
    const fy = `${y}-${String(y + 1).slice(-2)}`;
    const suffix = y === 2026 ? " (Active)" : y === 2025 ? " (Archived)" : "";
    return { value: fy, label: `${fy}${suffix}` };
  });
