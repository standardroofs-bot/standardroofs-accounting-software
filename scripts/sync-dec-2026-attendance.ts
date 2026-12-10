import { prisma } from "../src/lib/prisma";
import { syncOpenDraftPayrollRunsForMonth } from "../src/lib/payrollAttendanceSync";

function dUtc(day: number): Date {
  return new Date(`2026-12-${String(day).padStart(2, "0")}T00:00:00.000Z`);
}

interface DayEntry {
  day: number;
  status: string;
  site?: string | null;
  advance?: number;
}

const OFFICE_DATA: Record<string, string[]> = {
  // Dec 1..10
  "SRE-001": ["P", "P", "P", "P", "P", "L", "P", "A", "P", "P"], // Thiyagu
  "SRE-002": ["P", "P", "P", "P", "A", "L", "P", "P", "A", "P"], // Monika
  "SRE-003": ["P", "P", "P", "P", "A", "L", "P", "P", "P", "P"], // Periyasamy
  "SRE-004": ["P", "P", "P", "H", "P", "L", "P", "P", "P", "P"], // Sabari
  "SRE-005": ["P", "P", "P", "P", "P", "L", "P", "P", "P", "P"], // Sivakumar
  "SRE-006": ["P", "P", "P", "P", "P", "L", "P", "P", "P", "P"], // Sri Manikandan
  "SRE-007": ["P", "A", "P", "P", "P", "L", "P", "H", "P", "P"], // Kavinkumar
  "SRE-008": ["P", "P", "P", "P", "P", "L", "P", "P", "P", "P"], // Adhi
  "SRE-009": ["P", "P", "P", "P", "P", "L", "P", "P", "P", "P"], // Gowri
  "SRE-010": ["P", "P", "P", "P", "A", "L", "P", "P", "P", "P"], // Kaviya
};

const TAMIL_DATA: Array<{ empCode?: string; name: string; entries: DayEntry[] }> = [
  {
    empCode: "SRL-001",
    name: "Thennarasu M",
    entries: [
      { day: 1, site: "Saravanan Villarasampatti", advance: 200, status: "P" },
      { day: 2, site: "Saravanan Villarasampatty", advance: 5000, status: "P" },
      { day: 3, site: "SSM", advance: 0, status: "P" },
      { day: 4, site: "SSM", advance: 200, status: "P" },
      { day: 5, site: "SSM", advance: 200, status: "P" },
      { day: 6, site: "Saravanan Villarasampatty", advance: 200, status: "P" },
      { day: 7, site: "SSM", advance: 0, status: "P" },
      { day: 8, site: "Saravanan Villarasampatty", advance: 0, status: "P" },
      { day: 9, site: "SSM", advance: 0, status: "P" },
      { day: 10, site: "SSM", advance: 0, status: "P" },
    ],
  },
  {
    empCode: "SRL-003",
    name: "Suresh P",
    entries: [
      { day: 1, site: "SSM", advance: 500, status: "P" },
      { day: 2, site: "SSM", advance: 0, status: "P" },
    ],
  },
  {
    empCode: "SRL-004",
    name: "Saran",
    entries: [
      { day: 4, site: "Amarnath Dharmapuri", advance: 0, status: "P" },
      { day: 7, site: "Amarnath Dharmapuri", advance: 0, status: "P" },
      { day: 8, site: "Venkatesh Salem", advance: 0, status: "P" },
      { day: 9, site: "Amarnath Dharmapuri", advance: 0, status: "P" },
      { day: 10, site: "Amarnath Dharmapuri", advance: 0, status: "P" },
    ],
  },
  {
    empCode: "SRL-005",
    name: "Santhosh G",
    entries: [
      { day: 1, site: null, advance: 1500, status: "A" },
      { day: 4, site: "Amarnath Dharmapuri", advance: 0, status: "P" },
      { day: 5, site: "Amarnath Dharmapuri", advance: 0, status: "P" },
    ],
  },
  {
    empCode: "SRL-006",
    name: "Ajai",
    entries: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((day) => ({
      day,
      site: "Ravichandran Chennai",
      advance: 0,
      status: "P",
    })),
  },
  {
    empCode: "SRL-023",
    name: "Sathish",
    entries: [
      { day: 1, site: "SSM", advance: 0, status: "P" },
      { day: 2, site: "SSM", advance: 3000, status: "P" },
      { day: 7, site: "Amarnath Dharmapuri", advance: 0, status: "P" },
    ],
  },
  {
    empCode: "SRL-026",
    name: "Lokesh",
    entries: [
      { day: 1, site: "Office", advance: 20000, status: "P" },
      { day: 2, site: null, advance: 0, status: "P" },
      { day: 3, site: "Alaya Water", advance: 0, status: "P" },
      { day: 4, site: "Kyro", advance: 0, status: "P" },
      { day: 5, site: "Kyro", advance: 0, status: "P" },
      { day: 6, site: null, advance: 0, status: "P" },
      { day: 7, site: "Kyro", advance: 0, status: "P" },
      { day: 8, site: "Loading Chennai", advance: 0, status: "P" },
      { day: 9, site: "Loading Chennai", advance: 0, status: "P" },
      { day: 10, site: null, advance: 0, status: "P" },
    ],
  },
  {
    empCode: "SRL-027",
    name: "Tamil",
    entries: [{ day: 2, site: null, advance: 4000, status: "A" }],
  },
  {
    empCode: "SRL-032",
    name: "Kavin",
    entries: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((day) => ({
      day,
      site: "Ravichandran Chennai",
      advance: 0,
      status: "P",
    })),
  },
  {
    empCode: "SRL-056",
    name: "Manikandan",
    entries: [
      { day: 1, site: "SSM", advance: 0, status: "P" },
      { day: 2, site: "SSM", advance: 0, status: "P" },
      { day: 3, site: "SSM", advance: 0, status: "P" },
      { day: 4, site: "SSM", advance: 0, status: "P" },
      { day: 5, site: "SSM", advance: 0, status: "P" },
      { day: 6, site: "Saravanan Villarasampatty", advance: 0, status: "P" },
      { day: 7, site: "SSM", advance: 0, status: "P" },
      { day: 8, site: "Saravanan Villarasampatty", advance: 0, status: "P" },
      { day: 9, site: "SSM", advance: 0, status: "P" },
      { day: 10, site: "SSM", advance: 0, status: "P" },
    ],
  },
  {
    empCode: "SRL-057",
    name: "Pachaiappan",
    entries: [
      { day: 5, site: "Amarnath Dharmapuri", advance: 0, status: "P" },
      { day: 7, site: "Amarnath Dharmapuri", advance: 0, status: "P" },
      { day: 8, site: "Venkatesh Salem", advance: 0, status: "P" },
      { day: 9, site: "Amarnath Dharmapuri", advance: 0, status: "P" },
      { day: 10, site: "Amarnath Dharmapuri", advance: 0, status: "P" },
    ],
  },
  {
    empCode: "SRL-061",
    name: "Sagappan",
    entries: [
      { day: 1, site: "Saravanan Villarasampatti", advance: 0, status: "P" },
      { day: 2, site: "Saravanan Villarasampatty", advance: 0, status: "P" },
      { day: 3, site: "SSM", advance: 0, status: "P" },
      { day: 4, site: "SSM", advance: 0, status: "P" },
      { day: 5, site: "SSM", advance: 0, status: "P" },
      { day: 6, site: "Saravanan Villarasampatty", advance: 0, status: "P" },
      { day: 7, site: "SSM", advance: 0, status: "P" },
      { day: 8, site: "Saravanan Villarasampatty", advance: 0, status: "P" },
      { day: 9, site: "SSM", advance: 0, status: "P" },
      { day: 10, site: "SSM", advance: 0, status: "P" },
    ],
  },
  {
    empCode: "SRL-062",
    name: "Poovarasan",
    entries: [
      { day: 1, site: "Saravanan Villarasampatti", advance: 400, status: "P" },
      { day: 2, site: null, advance: 500, status: "A" },
      { day: 3, site: "SSM", advance: 0, status: "P" },
      { day: 4, site: "SSM", advance: 0, status: "P" },
      { day: 5, site: "SSM", advance: 300, status: "P" },
      { day: 6, site: "Saravanan Villarasampatty", advance: 200, status: "P" },
      { day: 7, site: "SSM", advance: 0, status: "P" },
      { day: 8, site: "Saravanan Villarasampatty", advance: 0, status: "P" },
      { day: 9, site: "Ananthi Thindal", advance: 0, status: "P" },
      { day: 10, site: "SSM", advance: 0, status: "P" },
    ],
  },
  {
    name: "Praveen",
    entries: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((day) => ({
      day,
      site: "Ravichandran Chennai",
      advance: 0,
      status: "P",
    })),
  },
];

const HINDI_DATA: Array<{ empCode?: string; name: string; entries: DayEntry[] }> = [
  {
    name: "Ragul",
    entries: [
      { day: 1, site: "Office", status: "P" },
      { day: 2, site: "Saravanan Villarasampatti", status: "P" },
      { day: 3, site: "SSM", status: "P" },
      { day: 4, site: "SSM", status: "P" },
      { day: 5, site: "Tirupur", status: "P" },
      { day: 6, site: null, status: "L" },
      { day: 7, site: "Office", status: "P" },
      { day: 8, site: "Ananthi Thindal", status: "P" },
      { day: 9, site: "Ananthi Thindal", status: "P" },
      { day: 10, site: "Ananthi Thindal", status: "P" },
    ],
  },
  {
    empCode: "SRL-067",
    name: "Rakesh Kumar2",
    entries: [
      { day: 1, site: "SSM", status: "P" },
      { day: 2, site: "SSM", status: "P" },
      { day: 3, site: "SSM", status: "P" },
      { day: 4, site: "SSM", status: "P" },
      { day: 5, site: "SSM", status: "P" },
      { day: 6, site: null, status: "L" },
      { day: 7, site: "SSM", status: "P" },
      { day: 8, site: "Ananthi Thindal", status: "P" },
      { day: 9, site: "Ananthi Thindal", status: "P" },
      { day: 10, site: "Ananthi Thindal", status: "P" },
    ],
  },
  {
    empCode: "SRL-068",
    name: "Ajith",
    entries: [
      { day: 1, site: "Office", status: "P" },
      { day: 2, site: "Saravanan Villarasampatti", status: "H" },
      { day: 3, site: "SSM", status: "P" },
      { day: 4, site: "SSM", status: "P" },
      { day: 5, site: "Tirupur", status: "P" },
      { day: 6, site: null, status: "L" },
      { day: 7, site: "Office", status: "P" },
      { day: 8, site: "Ananthi Thindal", status: "P" },
      { day: 9, site: "Ananthi Thindal", status: "P" },
      { day: 10, site: "Ananthi Thindal", status: "P" },
    ],
  },
];

const CONTRACTOR_DATA: Array<{
  teamName: string;
  contractorId: string;
  entries: Array<{ day: number; site: string; headcount: number; status?: string }>;
}> = [
  {
    teamName: "Contractor Sakthi",
    contractorId: "cmwpz3es700rmwdko2ndoszhq",
    entries: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((day) => ({
      day,
      site: "Arunprasand Uthukuli",
      headcount: day === 3 ? 0 : 2,
      status: day === 3 ? "Absent/No Work" : "Site Work",
    })),
  },
  {
    teamName: "Prashop Team",
    contractorId: "cmwpz3gx100rnwdkowknt935w",
    entries: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((day) => ({
      day,
      site: "Amarnath Salem",
      headcount: 3,
      status: "Site Work",
    })),
  },
  {
    teamName: "Monier Suresh Team",
    contractorId: "cmwpz3j8z00rowdkozs322hq7",
    entries: [2, 3, 4, 5, 6, 7, 8, 9, 10].map((day) => ({
      day,
      site: "Lotus",
      headcount: day === 5 ? 0 : day <= 4 ? 2 : 3,
      status: day === 5 ? "Absent/No Work" : "Site Work",
    })),
  },
];

async function allocateNextSrlCode(): Promise<string> {
  const rows = await prisma.employeeOrLabour.findMany({
    where: { empCode: { startsWith: "SRL-" } },
    select: { empCode: true },
  });
  let maxNum = 0;
  for (const r of rows) {
    const m = r.empCode ? /^SRL-(\d+)$/i.exec(r.empCode) : null;
    if (m) maxNum = Math.max(maxNum, Number(m[1]));
  }
  return `SRL-${String(maxNum + 1).padStart(3, "0")}`;
}

async function ensureWorker(name: string, category: "TAMIL_LABOUR" | "HINDI_LABOUR", empCode?: string) {
  if (empCode) {
    const byCode = await prisma.employeeOrLabour.findFirst({ where: { empCode } });
    if (byCode) return byCode;
  }
  const byName = await prisma.employeeOrLabour.findFirst({
    where: { name: { equals: name, mode: "insensitive" }, category },
  });
  if (byName) return byName;

  const newCode = await allocateNextSrlCode();
  const created = await prisma.employeeOrLabour.create({
    data: {
      empCode: newCode,
      employeeCode: newCode,
      name,
      category,
      role: category === "TAMIL_LABOUR" ? "Site Labour" : "Hindi Helper",
      roleType: "DAILY_LABOUR",
      payCycle: "FIFTEEN_DAYS",
      baseWage: 700,
      dailyWage: 700,
      companyId: "standard-roofs",
      companyUnit: "STANDARD_ROOFS",
      employmentStatus: "ACTIVE",
      isActive: true,
    },
  });
  console.log(`Created missing worker: ${created.empCode} ${created.name} (${created.category})`);
  return created;
}

async function main() {
  let officeUpserts = 0;
  for (const [empCode, statuses] of Object.entries(OFFICE_DATA)) {
    const emp = await prisma.employeeOrLabour.findFirst({ where: { empCode } });
    if (!emp) {
      console.warn(`Missing office employee ${empCode}`);
      continue;
    }
    for (let i = 0; i < statuses.length; i++) {
      const date = dUtc(i + 1);
      const status = statuses[i];
      await prisma.attendanceRecord.upsert({
        where: { employeeId_date: { employeeId: emp.id, date } },
        create: {
          employeeId: emp.id,
          date,
          status,
          siteName: "Office",
          category: "OFFICE_STAFF",
          companyId: "standard-roofs",
          companyUnit: "STANDARD_ROOFS",
        },
        update: {
          status,
          category: "OFFICE_STAFF",
          companyId: "standard-roofs",
          companyUnit: "STANDARD_ROOFS",
        },
      });
      officeUpserts++;
    }
  }

  let tamilUpserts = 0;
  for (const worker of TAMIL_DATA) {
    const emp = await ensureWorker(worker.name, "TAMIL_LABOUR", worker.empCode);
    for (const e of worker.entries) {
      const date = dUtc(e.day);
      await prisma.attendanceRecord.upsert({
        where: { employeeId_date: { employeeId: emp.id, date } },
        create: {
          employeeId: emp.id,
          date,
          status: e.status,
          siteName: e.site ?? null,
          morningSite: e.site ?? null,
          eveningSite: e.site ?? null,
          dailyAdvance: e.advance ?? 0,
          category: "TAMIL_LABOUR",
          companyId: "standard-roofs",
          companyUnit: "STANDARD_ROOFS",
        },
        update: {
          status: e.status,
          siteName: e.site ?? null,
          morningSite: e.site ?? null,
          eveningSite: e.site ?? null,
          dailyAdvance: e.advance ?? 0,
          category: "TAMIL_LABOUR",
          companyId: "standard-roofs",
          companyUnit: "STANDARD_ROOFS",
        },
      });
      tamilUpserts++;
    }
  }

  let hindiUpserts = 0;
  for (const worker of HINDI_DATA) {
    const emp = await ensureWorker(worker.name, "HINDI_LABOUR", worker.empCode);
    for (const e of worker.entries) {
      const date = dUtc(e.day);
      await prisma.attendanceRecord.upsert({
        where: { employeeId_date: { employeeId: emp.id, date } },
        create: {
          employeeId: emp.id,
          date,
          status: e.status,
          siteName: e.site ?? null,
          morningSite: e.site ?? null,
          eveningSite: e.site ?? null,
          category: "HINDI_LABOUR",
          companyId: "standard-roofs",
          companyUnit: "STANDARD_ROOFS",
        },
        update: {
          status: e.status,
          siteName: e.site ?? null,
          morningSite: e.site ?? null,
          eveningSite: e.site ?? null,
          category: "HINDI_LABOUR",
          companyId: "standard-roofs",
          companyUnit: "STANDARD_ROOFS",
        },
      });
      hindiUpserts++;
    }
  }

  let contractorUpserts = 0;
  for (const team of CONTRACTOR_DATA) {
    for (const e of team.entries) {
      const date = dUtc(e.day);
      const existing = await prisma.contractorDailyLog.findFirst({
        where: {
          contractorTeamName: team.teamName,
          date,
          companyId: "standard-roofs",
        },
      });
      if (existing) {
        await prisma.contractorDailyLog.update({
          where: { id: existing.id },
          data: {
            contractorId: team.contractorId,
            siteName: e.site,
            headcount: e.headcount,
            siteWorkStatus: e.status || "Site Work",
          },
        });
      } else {
        await prisma.contractorDailyLog.create({
          data: {
            contractorTeamName: team.teamName,
            contractorId: team.contractorId,
            date,
            siteName: e.site,
            headcount: e.headcount,
            siteWorkStatus: e.status || "Site Work",
            companyId: "standard-roofs",
          },
        });
      }
      contractorUpserts++;
    }
  }

  // Clear stale leaked lastMonthBalance on 2026-12 MONTHLY_OFFICE payroll items if 2026-11 MONTHLY_OFFICE is not APPROVED/POSTED/PAID
  const novApproved = await prisma.payrollRun.findFirst({
    where: { month: "2026-11", cycleType: "MONTHLY_OFFICE", companyId: "standard-roofs", status: { in: ["APPROVED", "POSTED", "PAID"] } },
    select: { id: true },
  });
  if (!novApproved) {
    const decRuns = await prisma.payrollRun.findMany({
      where: { month: "2026-12", cycleType: "MONTHLY_OFFICE", companyId: "standard-roofs" },
      include: { items: true },
    });
    let clearedCount = 0;
    for (const run of decRuns) {
      for (const item of run.items) {
        if ((item.lastMonthBalance || 0) !== 0) {
          const newNet = Math.max(
            0,
            Math.round(
              (item.grossSalary || 0) +
                (item.otAndIncentive || 0) +
                (item.performanceIncentive || 0) +
                (item.nightDutyAmount || 0) +
                (item.vehicleAllowance || 0) -
                (item.advanceDeduction || 0) -
                (item.expenseBalanceDeduction || 0)
            )
          );
          const paid = (item.paidCash || 0) + (item.paidBankOrGpay || 0) + (item.paidGpay || 0);
          await prisma.payrollItem.update({
            where: { id: item.id },
            data: {
              lastMonthBalance: 0,
              netSalary: newNet,
              carryForwardBalance: Math.max(0, newNet - paid),
            },
          });
          clearedCount++;
        }
      }
    }
    if (clearedCount > 0) {
      console.log(`Cleared stale lastMonthBalance on ${clearedCount} Dec 2026 MONTHLY_OFFICE payroll items`);
    }
  }

  // Re-sync 2026-12 PayrollRuns
  const syncResult = await syncOpenDraftPayrollRunsForMonth("2026-12", "standard-roofs");

  console.log(
    JSON.stringify(
      {
        officeUpserts,
        tamilUpserts,
        hindiUpserts,
        contractorUpserts,
        syncResult,
      },
      null,
      2
    )
  );
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
