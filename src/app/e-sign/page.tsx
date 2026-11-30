import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getActiveTenantContext } from "@/lib/tenant";
import DashboardClient from "@/components/esign/DashboardClient";

export const dynamic = "force-dynamic";

export default async function ESignHomePage() {
  const tenant = await getActiveTenantContext();
  if (!tenant.session || !tenant.userId) {
    redirect("/login");
  }

  const [requests, templateCount] = await Promise.all([
    prisma.eSignRequest.findMany({
      where: { companyId: tenant.companyId },
      orderBy: { createdAt: "desc" },
      include: {
        signers: { orderBy: { orderIndex: "asc" } },
      },
    }),
    prisma.eSignTemplate.count({
      where: { companyId: tenant.companyId },
    }),
  ]);

  const serializedRequests = requests.map((r) => ({
    id: r.id,
    title: r.title,
    projectName: r.projectName,
    category: r.category,
    status: r.status,
    hasSignedPdf: Boolean(r.signedPdfPath),
    createdAt: r.createdAt.toISOString(),
    completedAt: r.completedAt ? r.completedAt.toISOString() : null,
    signers: r.signers.map((s) => ({
      id: s.id,
      role: s.role,
      name: s.name,
      email: s.email,
      phone: s.phone,
      status: s.status,
      token: s.token,
    })),
  }));

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
      <DashboardClient
        requests={serializedRequests}
        templateCount={templateCount}
      />
    </div>
  );
}
