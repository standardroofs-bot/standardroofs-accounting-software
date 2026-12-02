import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

function extractTrailingNumber(code: string): number | null {
  const m = code.match(/(\d+)$/);
  return m ? parseInt(m[1], 10) : null;
}

async function main() {
  const all = await prisma.employeeOrLabour.findMany({
    orderBy: [{ createdAt: "asc" }, { employeeCode: "asc" }],
    select: { id: true, employeeCode: true, empCode: true, category: true, companyId: true, name: true },
  });

  const usedCodes = new Set<string>(all.map((r) => r.employeeCode));
  let updatedCount = 0;

  // Separate office vs labour
  const officeRows = all.filter((r) => r.category === "OFFICE_STAFF");
  const labourRows = all.filter((r) => r.category === "TAMIL_LABOUR" || r.category === "HINDI_LABOUR");

  const assignNormalized = async (rows: typeof all, prefix: "SRE-" | "SRL-") => {
    let nextSeq = 1;
    for (const row of rows) {
      if (row.employeeCode.startsWith(prefix)) {
        if (row.empCode !== row.employeeCode) {
          await prisma.employeeOrLabour.update({
            where: { id: row.id },
            data: { empCode: row.employeeCode },
          });
        }
        continue;
      }

      const num = extractTrailingNumber(row.employeeCode);
      let candidateNum = num && num > 0 && num < 9000 ? num : nextSeq;
      let candidate = `${prefix}${String(candidateNum).padStart(3, "0")}`;
      while (usedCodes.has(candidate)) {
        candidateNum = nextSeq++;
        candidate = `${prefix}${String(candidateNum).padStart(3, "0")}`;
      }
      if (candidateNum >= nextSeq) nextSeq = candidateNum + 1;

      usedCodes.delete(row.employeeCode);
      usedCodes.add(candidate);

      await prisma.employeeOrLabour.update({
        where: { id: row.id },
        data: { employeeCode: candidate, empCode: candidate },
      });
      await prisma.payrollItem.updateMany({
        where: { employeeId: row.id },
        data: { employeeCode: candidate },
      });
      updatedCount++;
    }
  };

  await assignNormalized(officeRows, "SRE-");
  await assignNormalized(labourRows, "SRL-");

  console.log(
    `Normalized employee codes: updated=${updatedCount}, officeTotal=${officeRows.length}, labourTotal=${labourRows.length}`
  );
  await prisma.$disconnect();
}

main().catch((err) => {
  console.error("Failed to normalize employee codes:", err);
  process.exit(1);
});
