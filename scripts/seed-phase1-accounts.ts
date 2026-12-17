import { runPhase1Seed } from "../src/lib/phase1AccountsSeed";
import { prisma } from "../src/lib/prisma";

async function main() {
  await runPhase1Seed();
  const [codes, sequences, bankAccounts] = await Promise.all([
    prisma.expenseCode.count(),
    prisma.voucherSequence.count(),
    prisma.bankAccount.count(),
  ]);
  console.log(`Phase 1 seed complete: ${codes} expense codes, ${sequences} voucher sequences, ${bankAccounts} bank/cash/UPI ledgers.`);
}

main()
  .catch((err) => {
    console.error("Phase 1 seed failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
