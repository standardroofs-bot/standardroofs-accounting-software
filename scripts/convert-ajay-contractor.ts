import dotenv from "dotenv";
dotenv.config({ path: ".env" });
dotenv.config({ path: ".env.local", override: true });
import { ensureAjayConvertedToContractor } from "../src/lib/ajayContractorMigration";
import { resolveCanonicalStandardRoofsCompanyId } from "../src/lib/tenant";
import { prisma } from "../src/lib/prisma";

async function main() {
  const companyId = await resolveCanonicalStandardRoofsCompanyId(true);
  const result = await ensureAjayConvertedToContractor(companyId, "STANDARD_ROOFS", true);
  console.log("[convert-ajay-contractor]", { companyId, ...result });
}

main()
  .catch((err) => {
    console.error("[convert-ajay-contractor] Error:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
