import { prisma } from "./prisma";

export const DEFAULT_EXPENSE_CODES = [
  { code: "EXP001", name: "Roofing Materials & Consumables", category: "MATERIAL", costCentre: "SITE", isAuditorCompliance: false, sortOrder: 1 },
  { code: "EXP002", name: "Site Hardware, Fasteners & Welding", category: "MATERIAL", costCentre: "SITE", isAuditorCompliance: false, sortOrder: 2 },
  { code: "EXP003", name: "Direct Site Labour & Bata", category: "LABOUR", costCentre: "LABOUR", isAuditorCompliance: false, sortOrder: 3 },
  { code: "EXP004", name: "Sub-Contractor & Crew Advances", category: "CONTRACTOR", costCentre: "LABOUR", isAuditorCompliance: false, sortOrder: 4 },
  { code: "EXP005", name: "Freight, Loading & Crane Hire", category: "TRANSPORT", costCentre: "SITE", isAuditorCompliance: false, sortOrder: 5 },
  { code: "EXP006", name: "Diesel, Fuel & Fleet Tolls", category: "TRANSPORT", costCentre: "FLEET", isAuditorCompliance: false, sortOrder: 6 },
  { code: "EXP007", name: "Site Food, Tea & Accommodation", category: "FOOD_STAY", costCentre: "SITE", isAuditorCompliance: false, sortOrder: 7 },
  { code: "EXP008", name: "Tools, Machinery Hire & Repairs", category: "SITE_MISC", costCentre: "SITE", isAuditorCompliance: false, sortOrder: 8 },
  { code: "EXP009", name: "Office Rent, EB & Internet", category: "OFFICE_OVERHEAD", costCentre: "OFFICE", isAuditorCompliance: false, sortOrder: 9 },
  { code: "EXP010", name: "Office Stationery, Printing & Courier", category: "OFFICE_OVERHEAD", costCentre: "OFFICE", isAuditorCompliance: false, sortOrder: 10 },
  { code: "EXP011", name: "Sales Travel, Marketing & Client Misc", category: "OFFICE_OVERHEAD", costCentre: "OFFICE", isAuditorCompliance: false, sortOrder: 11 },
  { code: "EXP012", name: "Auditor & CA Statutory Fees", category: "AUDITOR_COMPLIANCE", costCentre: "AUDITOR_COMPLIANCE", isAuditorCompliance: true, sortOrder: 12 },
  { code: "EXP013", name: "GST, TDS, ROC & Compliance Expenses", category: "AUDITOR_COMPLIANCE", costCentre: "AUDITOR_COMPLIANCE", isAuditorCompliance: true, sortOrder: 13 },
] as const;

let seededPromise: Promise<void> | null = null;

export async function ensurePhase1AccountsSeeded(): Promise<void> {
  if (!seededPromise) {
    seededPromise = runPhase1Seed().catch((err) => {
      seededPromise = null;
      throw err;
    });
  }
  return seededPromise;
}

export async function runPhase1Seed(): Promise<void> {
  // 1. Ensure current FY 2026-27 (Apr 2026 - Mar 2027)
  let fy = await prisma.financialYear.findFirst({ where: { isCurrent: true } });
  if (!fy) {
    fy = await prisma.financialYear.upsert({
      where: { name: "2026-27" },
      update: { isCurrent: true },
      create: {
        name: "2026-27",
        startDate: new Date("2026-04-01T00:00:00.000Z"),
        endDate: new Date("2027-03-31T23:59:59.999Z"),
        isCurrent: true,
      },
    });
  }

  const shortFy = fy.name.slice(2) || "26-27";

  // 2. Ensure controlled VoucherSequence series
  const sequences = [
    { voucherType: "INVOICE", prefix: `SR/${shortFy}/` },
    { voucherType: "EXPENSE", prefix: `EXP/${shortFy}/` },
    { voucherType: "PURCHASE_ORDER", prefix: `PO/${shortFy}/` },
    { voucherType: "DELIVERY_CHALLAN", prefix: `DC/${shortFy}/` },
    { voucherType: "JOURNAL_VOUCHER", prefix: `JV/${shortFy}/` },
    { voucherType: "ACCOUNT_TRANSFER", prefix: `TRF/${shortFy}/` },
  ];

  for (const seq of sequences) {
    await prisma.voucherSequence.upsert({
      where: {
        financialYearId_voucherType: {
          financialYearId: fy.id,
          voucherType: seq.voucherType,
        },
      },
      update: {},
      create: {
        financialYearId: fy.id,
        voucherType: seq.voucherType,
        prefix: seq.prefix,
        nextNumber: 1,
        paddingLength: 4,
        formatPattern: "{PREFIX}{NUMBER}",
      },
    });
  }

  // 3. Seed EXP001 - EXP013 (idempotent)
  for (const item of DEFAULT_EXPENSE_CODES) {
    await prisma.expenseCode.upsert({
      where: { code: item.code },
      update: {},
      create: {
        code: item.code,
        name: item.name,
        category: item.category,
        costCentre: item.costCentre,
        isAuditorCompliance: item.isAuditorCompliance,
        sortOrder: item.sortOrder,
        isActive: true,
      },
    });
  }

  // 4. Ensure at least an Office Cash ledger exists in BankAccount if Cash CoA exists
  const cashCoa = await prisma.account.findFirst({
    where: { OR: [{ code: "1010" }, { subType: "CASH" }] },
    orderBy: { code: "asc" },
  });

  if (cashCoa) {
    const existingOfficeCash = await prisma.bankAccount.findFirst({
      where: { ledgerType: "OFFICE_CASH" },
    });
    if (!existingOfficeCash) {
      await prisma.bankAccount.upsert({
        where: { accountNumber: "OFFICE-CASH-MAIN" },
        update: { ledgerType: "OFFICE_CASH" },
        create: {
          accountName: "Office Cash",
          bankName: "Cash in Hand",
          accountNumber: "OFFICE-CASH-MAIN",
          ifscCode: "CASH",
          branchName: "Erode Head Office",
          openingBalance: 0,
          currentBalance: cashCoa.currentBalance,
          accountId: cashCoa.id,
          ledgerType: "OFFICE_CASH",
          holderName: "Standard Roofs Office",
          isPersonal: false,
          active: true,
        },
      });
    }
  }
}
