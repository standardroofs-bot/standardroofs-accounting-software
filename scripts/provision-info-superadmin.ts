import crypto from "crypto";
import bcrypt from "bcryptjs";
import { PrismaClient, UserRole } from "@prisma/client";
import { getDefaultPermissionsForRole } from "../src/lib/auth";

const prisma = new PrismaClient();

function generateStrongPassword(length = 14): string {
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const lower = "abcdefghijkmnopqrstuvwxyz";
  const digits = "23456789";
  const symbols = "@#$%&*!";
  const all = upper + lower + digits + symbols;

  const chars: string[] = [
    upper[crypto.randomInt(upper.length)],
    lower[crypto.randomInt(lower.length)],
    digits[crypto.randomInt(digits.length)],
    symbols[crypto.randomInt(symbols.length)],
  ];

  for (let i = chars.length; i < length; i++) {
    chars.push(all[crypto.randomInt(all.length)]);
  }

  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }

  return chars.join("");
}

async function main() {
  const email = "info@standardroofs.in";
  const password = generateStrongPassword(14);
  const passwordHash = await bcrypt.hash(password, 12);

  const companies = await prisma.company.findMany({
    where: { isActive: true },
    select: { id: true, code: true, name: true },
    orderBy: { id: "asc" },
  });

  if (companies.length === 0) {
    throw new Error("No active companies found in database.");
  }

  const defaultCompany =
    companies.find((c) => c.id === "standard-roofs") || companies[0];

  const permissions = getDefaultPermissionsForRole(UserRole.SUPER_ADMIN) as any;

  const user = await prisma.user.upsert({
    where: { email },
    update: {
      name: "Standard Roofs Super Admin",
      passwordHash,
      role: UserRole.SUPER_ADMIN,
      active: true,
      mustChangePassword: false,
      defaultCompanyId: defaultCompany.id,
      permissions,
    },
    create: {
      name: "Standard Roofs Super Admin",
      email,
      passwordHash,
      role: UserRole.SUPER_ADMIN,
      active: true,
      mustChangePassword: false,
      defaultCompanyId: defaultCompany.id,
      permissions,
    },
    select: { id: true, email: true, role: true, active: true, mustChangePassword: true },
  });

  await prisma.userCompanyAccess.deleteMany({
    where: { userId: user.id },
  });

  await prisma.userCompanyAccess.createMany({
    data: companies.map((c) => ({
      userId: user.id,
      companyId: c.id,
      role: UserRole.SUPER_ADMIN,
      isDefault: c.id === defaultCompany.id,
    })),
  });

  console.log("PROVISIONED_SUPERADMIN_OK");
  console.log(`Email: ${user.email}`);
  console.log(`Password: ${password}`);
  console.log(`Role: ${user.role}`);
  console.log(`Companies: ${companies.map((c) => c.id).join(", ")}`);
}

main()
  .catch((err) => {
    console.error("Failed to provision info@standardroofs.in:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
