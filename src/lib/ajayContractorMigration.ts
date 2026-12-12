import { prisma } from "@/lib/prisma";

let verifiedCompanyIds = new Set<string>();

async function allocateNextFreeContCode(): Promise<string> {
  const [contractors, empRows] = await Promise.all([
    prisma.contractor.findMany({
      where: { code: { startsWith: "CONT-", mode: "insensitive" } },
      select: { code: true },
    }),
    prisma.employeeOrLabour.findMany({
      where: { employeeCode: { startsWith: "CONT-", mode: "insensitive" } },
      select: { employeeCode: true },
    }),
  ]);

  const usedNumbers = new Set<number>();
  for (const c of contractors) {
    const m = /^CONT-(\d+)$/i.exec(String(c.code || "").trim());
    if (m) usedNumbers.add(parseInt(m[1], 10));
  }
  for (const e of empRows) {
    const m = /^CONT-(\d+)$/i.exec(String(e.employeeCode || "").trim());
    if (m) usedNumbers.add(parseInt(m[1], 10));
  }

  let nextNum = 1;
  // Start at 13 if 1..12 are used or gaps exist after existing contractors
  const maxUsed = usedNumbers.size > 0 ? Math.max(...Array.from(usedNumbers)) : 0;
  nextNum = Math.max(13, maxUsed + 1);
  while (usedNumbers.has(nextNum)) {
    nextNum++;
  }
  return `CONT-${String(nextNum).padStart(3, "0")}`;
}

/**
 * Idempotently converts Ajay / Ajai (SRL-006, TAMIL_LABOUR) to a Contractor Team
 * (category: "CONTRACTOR", next free CONT-XXX code, status: "ACTIVE"), preserving
 * all attendance history, advances, and reporting structure under Sivakumar & Gowri.
 */
export async function ensureAjayConvertedToContractor(
  companyId: string,
  companyUnit?: string | null,
  force = false
): Promise<{ converted: boolean; code?: string }> {
  if (companyUnit && companyUnit !== "STANDARD_ROOFS") {
    return { converted: false };
  }
  if (!force && verifiedCompanyIds.has(companyId)) {
    return { converted: false };
  }

  try {
    const ajayEmp = await prisma.employeeOrLabour.findFirst({
      where: {
        companyId,
        OR: [
          { employeeCode: { equals: "SRL-006", mode: "insensitive" } },
          {
            AND: [
              { category: "TAMIL_LABOUR" },
              {
                OR: [
                  { name: { contains: "Ajay", mode: "insensitive" } },
                  { name: { contains: "Ajai", mode: "insensitive" } },
                ],
              },
            ],
          },
        ],
      },
    });

    if (!ajayEmp) {
      // Check if already converted to CONTRACTOR with a Contractor row
      const existingContractor = await prisma.contractor.findFirst({
        where: {
          companyId,
          OR: [
            { name: { contains: "Ajay", mode: "insensitive" } },
            { name: { contains: "Ajai", mode: "insensitive" } },
          ],
        },
        select: { code: true },
      });
      verifiedCompanyIds.add(companyId);
      return { converted: false, code: existingContractor?.code || undefined };
    }

    const [sivakumar, gowri, existingAjayContractor] = await Promise.all([
      prisma.employeeOrLabour.findFirst({
        where: {
          companyId,
          OR: [
            { employeeCode: { equals: "SRE-005", mode: "insensitive" } },
            { name: { contains: "sivakumar", mode: "insensitive" } },
          ],
        },
        select: { id: true },
      }),
      prisma.employeeOrLabour.findFirst({
        where: {
          companyId,
          OR: [
            { employeeCode: { equals: "SRE-009", mode: "insensitive" } },
            { name: { contains: "gowri", mode: "insensitive" } },
          ],
        },
        select: { id: true },
      }),
      prisma.contractor.findFirst({
        where: {
          companyId,
          OR: [
            { name: { contains: "Ajay", mode: "insensitive" } },
            { name: { contains: "Ajai", mode: "insensitive" } },
          ],
        },
      }),
    ]);

    const nextContCode =
      existingAjayContractor?.code && /^CONT-\d+$/i.test(existingAjayContractor.code)
        ? existingAjayContractor.code.toUpperCase()
        : await allocateNextFreeContCode();

    await prisma.employeeOrLabour.update({
      where: { id: ajayEmp.id },
      data: {
        employeeCode: nextContCode,
        empCode: nextContCode,
        category: "CONTRACTOR",
        status: "ACTIVE",
        employmentStatus: "ACTIVE",
        active: true,
        isActive: true,
        designation: ajayEmp.designation && ajayEmp.designation !== "Tamil Labour" ? ajayEmp.designation : "Contractor Team",
        role: "Contractor Team",
        reportingManagerId: sivakumar?.id ?? ajayEmp.reportingManagerId ?? null,
        secondaryManagerId: gowri?.id ?? ajayEmp.secondaryManagerId ?? null,
      },
    });

    await prisma.contractor.upsert({
      where: { code: nextContCode },
      update: {
        name: ajayEmp.name,
        specialty: ajayEmp.tradeSpecialty || ajayEmp.designation || "Roofing Contractor",
        phone: ajayEmp.phone,
        fatherName: ajayEmp.fatherName,
        address: ajayEmp.address,
        aadhaarNumber: ajayEmp.aadhaarNumber,
        panNumber: ajayEmp.panNumber,
        bankName: ajayEmp.bankName,
        bankAccountNo: ajayEmp.bankAccountNo || ajayEmp.bankAccountNumber,
        bankIfsc: ajayEmp.bankIfsc || ajayEmp.ifscCode,
        ifscCode: ajayEmp.ifscCode || ajayEmp.bankIfsc,
        category: "CONTRACTOR",
        companyId,
        status: "ACTIVE",
        active: true,
      },
      create: {
        code: nextContCode,
        name: ajayEmp.name,
        specialty: ajayEmp.tradeSpecialty || ajayEmp.designation || "Roofing Contractor",
        phone: ajayEmp.phone,
        fatherName: ajayEmp.fatherName,
        address: ajayEmp.address,
        aadhaarNumber: ajayEmp.aadhaarNumber,
        panNumber: ajayEmp.panNumber,
        bankName: ajayEmp.bankName,
        bankAccountNo: ajayEmp.bankAccountNo || ajayEmp.bankAccountNumber,
        bankIfsc: ajayEmp.bankIfsc || ajayEmp.ifscCode,
        ifscCode: ajayEmp.ifscCode || ajayEmp.bankIfsc,
        category: "CONTRACTOR",
        companyId,
        status: "ACTIVE",
        active: true,
      },
    });

    verifiedCompanyIds.add(companyId);
    return { converted: true, code: nextContCode };
  } catch (err) {
    console.warn("[ensureAjayConvertedToContractor] Warning:", err);
    return { converted: false };
  }
}
