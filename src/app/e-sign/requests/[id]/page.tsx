import { notFound, redirect } from "next/navigation";
import { headers } from "next/headers";
import { prisma } from "@/lib/prisma";
import { getActiveTenantContext } from "@/lib/tenant";
import RequestDetailClient from "@/components/esign/RequestDetailClient";

export const dynamic = "force-dynamic";

export default async function ESignRequestDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const tenant = await getActiveTenantContext();
  if (!tenant.session || !tenant.userId) {
    redirect("/login");
  }

  const { id } = await params;
  const req = await prisma.eSignRequest.findFirst({
    where: { id, companyId: tenant.companyId },
    include: {
      signers: { orderBy: { orderIndex: "asc" } },
      auditEvents: { orderBy: { createdAt: "desc" } },
    },
  });

  if (!req) {
    notFound();
  }

  const h = await headers();
  const host = h.get("host") || "localhost:3000";
  const proto = h.get("x-forwarded-proto") || "http";
  const publicBaseUrl = (
    process.env.NEXT_PUBLIC_APP_URL || `${proto}://${host}`
  ).replace(/\/+$/, "");

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
      <RequestDetailClient
        publicBaseUrl={publicBaseUrl}
        request={{
          id: req.id,
          title: req.title,
          projectName: req.projectName,
          category: req.category,
          organization: { name: tenant.companyName },
          message: req.message,
          status: req.status,
          signingOrder: req.signingOrder,
          originalHash: req.originalHash,
          signedHash: req.signedHash,
          hasSignedPdf: Boolean(req.signedPdfPath),
          createdAt: req.createdAt.toISOString(),
          completedAt: req.completedAt ? req.completedAt.toISOString() : null,
          signers: req.signers.map((s) => ({
            id: s.id,
            role: s.role,
            name: s.name,
            email: s.email,
            phone: s.phone,
            status: s.status,
            token: s.token,
            viewedAt: s.viewedAt ? s.viewedAt.toISOString() : null,
            signedAt: s.signedAt ? s.signedAt.toISOString() : null,
            ipAddress: s.ipAddress,
          })),
          auditEvents: req.auditEvents.map((e) => ({
            id: e.id,
            action: e.action,
            details: e.details,
            ipAddress: e.ipAddress,
            createdAt: e.createdAt.toISOString(),
          })),
        }}
      />
    </div>
  );
}
