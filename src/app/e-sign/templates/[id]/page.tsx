import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getActiveTenantContext } from "@/lib/tenant";
import TemplateBuilderClient from "@/components/esign/TemplateBuilderClient";

export const dynamic = "force-dynamic";

export default async function ESignTemplateDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const tenant = await getActiveTenantContext();
  if (!tenant.session || !tenant.userId) {
    redirect("/login");
  }

  const { id } = await params;
  const template = await prisma.eSignTemplate.findFirst({
    where: { id, companyId: tenant.companyId },
  });
  if (!template) {
    notFound();
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
      <TemplateBuilderClient
        template={{
          id: template.id,
          name: template.name,
          category: template.category,
          description: template.description,
          requirePhotoLocation: template.requirePhotoLocation,
          roles: JSON.parse(template.rolesJson || "[]"),
          fields: JSON.parse(template.fieldsJson || "[]"),
        }}
      />
    </div>
  );
}
