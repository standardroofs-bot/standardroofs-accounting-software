import { PrismaClient, UserRole } from "@prisma/client";
import { execFile } from "child_process";
import { promisify } from "util";
import fs from "fs";
import path from "path";
import { prisma } from "@/lib/prisma";
import { STANDARD_ROOFS_COMPANY_ID } from "@/lib/tenant";
import { getDefaultPermissionsForRole } from "@/lib/auth";

const execFileAsync = promisify(execFile);

const globalForTenantPrisma = globalThis as unknown as {
  tenantPrismaPool?: Map<string, PrismaClient>;
};

const tenantPrismaPool =
  globalForTenantPrisma.tenantPrismaPool ?? new Map<string, PrismaClient>();

if (process.env.NODE_ENV !== "production") {
  globalForTenantPrisma.tenantPrismaPool = tenantPrismaPool;
}

/**
 * Returns a tenant-scoped PrismaClient when the Company has a dedicated
 * Neon branch URL (`tenantDbUrl`), or falls back to the primary `prisma` client
 * (always used for Standard Roofs). Never logs or exposes `tenantDbUrl`.
 */
export async function getTenantPrisma(companyId: string): Promise<PrismaClient> {
  if (!companyId || companyId === STANDARD_ROOFS_COMPANY_ID) {
    return prisma;
  }

  const cached = tenantPrismaPool.get(companyId);
  if (cached) return cached;

  const company = await prisma.company.findUnique({
    where: { id: companyId },
    select: { tenantDbUrl: true },
  });

  if (!company?.tenantDbUrl) {
    return prisma;
  }

  const client = new PrismaClient({
    datasources: { db: { url: company.tenantDbUrl } },
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });

  if (tenantPrismaPool.size >= 50) {
    const oldestKey = tenantPrismaPool.keys().next().value;
    if (oldestKey) {
      const oldClient = tenantPrismaPool.get(oldestKey);
      tenantPrismaPool.delete(oldestKey);
      oldClient?.$disconnect().catch(() => {});
    }
  }

  tenantPrismaPool.set(companyId, client);
  return client;
}

export interface NeonProvisionInput {
  companyId: string;
  companyCode: string;
  companyName: string;
  trialEndsAt: Date;
  user: {
    id: string;
    name: string;
    email: string;
    passwordHash: string;
    googleSub?: string | null;
  };
}

/**
 * Provisions an isolated Neon branch for a newly signed-up trial tenant
 * when `NEON_API_KEY` and `NEON_PROJECT_ID` are configured.
 * Falls back gracefully to `{ tenantDbUrl: null, neonBranchId: null }` if unconfigured.
 * Never logs, prints, or returns `tenantDbUrl` in errors.
 */
export async function provisionNeonTenantBranch(
  input: NeonProvisionInput
): Promise<{ tenantDbUrl: string | null; neonBranchId: string | null }> {
  const apiKey = process.env.NEON_API_KEY?.trim();
  const projectId = process.env.NEON_PROJECT_ID?.trim();
  const parentBranchId = process.env.NEON_PARENT_BRANCH_ID?.trim();

  if (!apiKey || !projectId) {
    return { tenantDbUrl: null, neonBranchId: null };
  }

  try {
    const bodyPayload: Record<string, unknown> = {
      branch: {
        name: `tenant-${input.companyId}`,
        ...(parentBranchId ? { parent_id: parentBranchId } : {}),
        init_source: "schema-only",
      },
      endpoints: [{ type: "read_write" }],
    };

    const res = await fetch(
      `https://console.neon.tech/api/v2/projects/${encodeURIComponent(projectId)}/branches`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(bodyPayload),
      }
    );

    if (!res.ok) {
      console.error("[provisionNeonTenantBranch] Neon API returned status", res.status);
      return { tenantDbUrl: null, neonBranchId: null };
    }

    const data: any = await res.json();
    const neonBranchId: string | null = data?.branch?.id || null;
    const tenantDbUrl: string | null =
      data?.connection_uris?.[0]?.connection_uri || null;

    if (!neonBranchId || !tenantDbUrl) {
      return { tenantDbUrl: null, neonBranchId };
    }

    // Apply Prisma migrations if a migrations directory exists
    const migrationsDir = path.join(process.cwd(), "prisma", "migrations");
    if (fs.existsSync(migrationsDir)) {
      try {
        const prismaBin = path.join(
          process.cwd(),
          "node_modules",
          ".bin",
          process.platform === "win32" ? "prisma.cmd" : "prisma"
        );
        await execFileAsync(prismaBin, ["migrate", "deploy"], {
          env: { ...process.env, DATABASE_URL: tenantDbUrl, DIRECT_URL: tenantDbUrl },
          timeout: 60000,
        });
      } catch {
        console.warn("[provisionNeonTenantBranch] migrate deploy skipped or failed on new branch");
      }
    }

    // Seed only the tenant's own Company, User, and UserCompanyAccess in the new branch
    const tenantClient = new PrismaClient({
      datasources: { db: { url: tenantDbUrl } },
    });
    try {
      const permissions = getDefaultPermissionsForRole(UserRole.SUPER_ADMIN);
      await tenantClient.company.upsert({
        where: { id: input.companyId },
        update: {},
        create: {
          id: input.companyId,
          code: input.companyCode,
          name: input.companyName,
          tagline: "7-Day Free Trial Workspace",
          location: "",
          planStatus: "TRIAL",
          trialEndsAt: input.trialEndsAt,
          neonBranchId,
        },
      });
      await tenantClient.user.upsert({
        where: { email: input.user.email },
        update: {},
        create: {
          id: input.user.id,
          name: input.user.name,
          email: input.user.email,
          passwordHash: input.user.passwordHash,
          role: UserRole.SUPER_ADMIN,
          permissions: permissions as any,
          googleSub: input.user.googleSub || null,
          active: true,
          mustChangePassword: false,
          defaultCompanyId: input.companyId,
          companyAccess: {
            create: {
              companyId: input.companyId,
              role: UserRole.SUPER_ADMIN,
              isDefault: true,
            },
          },
        },
      });
    } catch {
      console.warn("[provisionNeonTenantBranch] Tenant DB seed skipped (schema may need sync)");
    } finally {
      await tenantClient.$disconnect().catch(() => {});
    }

    return { tenantDbUrl, neonBranchId };
  } catch {
    console.error("[provisionNeonTenantBranch] Failed to provision Neon branch");
    return { tenantDbUrl: null, neonBranchId: null };
  }
}
