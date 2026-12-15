import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getActiveTenantContext } from "@/lib/tenant";
import AuditClient from "./AuditClient";

export const dynamic = "force-dynamic";

export default async function AuditPage() {
  const tenant = await getActiveTenantContext();
  if (!tenant.session || !tenant.companyId) {
    redirect("/login");
  }

  const auditLogs = await prisma.auditLog.findMany({
    where: {
      performedBy: {
        OR: [
          { defaultCompanyId: tenant.companyId },
          { companyAccess: { some: { companyId: tenant.companyId } } },
        ],
      },
    },
    take: 100,
    orderBy: { createdAt: "desc" },
    include: {
      performedBy: { select: { name: true, role: true } },
    },
  });

  return <AuditClient initialLogs={JSON.parse(JSON.stringify(auditLogs))} />;
}
