import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { prisma } from "@/lib/prisma";
import { getActiveTenantContext } from "@/lib/tenant";
import NewRequestClient from "@/components/esign/NewRequestClient";
import type { DocumentField, SignerRole } from "@/lib/esignTypes";

export const dynamic = "force-dynamic";

export default async function ESignNewRequestPage({
  searchParams,
}: {
  searchParams: Promise<{ templateId?: string }>;
}) {
  const tenant = await getActiveTenantContext();
  if (!tenant.session || !tenant.userId) {
    redirect("/login");
  }

  const sp = await searchParams;
  const templates = await prisma.eSignTemplate.findMany({
    where: { companyId: tenant.companyId },
    orderBy: { updatedAt: "desc" },
  });

  const h = await headers();
  const host = h.get("host") || "localhost:3000";
  const proto = h.get("x-forwarded-proto") || "http";
  const publicBaseUrl = (
    process.env.NEXT_PUBLIC_APP_URL || `${proto}://${host}`
  ).replace(/\/+$/, "");

  const options = templates.map((t) => {
    const roles = JSON.parse(t.rolesJson || "[]") as SignerRole[];
    const fields = JSON.parse(t.fieldsJson || "[]") as DocumentField[];
    const usedRoleNames = Array.from(new Set(fields.map((f) => f.role)));
    const activeRoles =
      usedRoleNames.length > 0
        ? roles.filter((r) => usedRoleNames.includes(r.name))
        : roles.slice(0, 1);

    return {
      id: t.id,
      name: t.name,
      category: t.category,
      roles:
        activeRoles.length > 0
          ? activeRoles
          : [{ name: "Recipient", color: "#4F46E5" }],
    };
  });

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
      <NewRequestClient
        templates={options}
        initialTemplateId={sp.templateId}
        publicBaseUrl={publicBaseUrl}
      />
    </div>
  );
}
