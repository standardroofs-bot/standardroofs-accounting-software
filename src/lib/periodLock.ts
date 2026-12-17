import { prisma } from "./prisma";

/**
 * Checks whether a given transaction date falls inside a locked AccountingPeriodLock
 * for the company. Returns an error message string if locked, or null if open.
 */
export async function checkAccountingPeriodLock(
  dateInput: Date | string,
  companyId = "standard-roofs"
): Promise<string | null> {
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) return null;

  const year = d.getFullYear();
  const month = d.getMonth() + 1; // 1-12

  const lock = await prisma.accountingPeriodLock.findFirst({
    where: {
      companyId,
      year,
      month,
      isLocked: true,
    },
    select: { year: true, month: true, reason: true },
  });

  if (!lock) return null;
  const mm = String(lock.month).padStart(2, "0");
  return `Accounting period ${mm}/${lock.year} is locked by Owner/Admin${lock.reason ? ` (${lock.reason})` : ""}. Request an unlock or use an open period.`;
}
