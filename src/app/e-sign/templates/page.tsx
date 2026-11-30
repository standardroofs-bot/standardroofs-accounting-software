import { redirect } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { getActiveTenantContext } from "@/lib/tenant";
import TemplatesClient from "@/components/esign/TemplatesClient";
import type { DocumentField } from "@/lib/esignTypes";

export const dynamic = "force-dynamic";

export default async function ESignTemplatesPage() {
  const tenant = await getActiveTenantContext();
  if (!tenant.session || !tenant.userId) {
    redirect("/login");
  }

  const templates = await prisma.eSignTemplate.findMany({
    where: { companyId: tenant.companyId },
    orderBy: { updatedAt: "desc" },
    include: {
      _count: { select: { requests: true } },
    },
  });

  const serialized = templates.map((t) => {
    const fields = JSON.parse(t.fieldsJson || "[]") as DocumentField[];
    return {
      id: t.id,
      name: t.name,
      category: t.category,
      description: t.description,
      pageCount: t.pageCount,
      fieldsCount: fields.length,
      requestsCount: t._count.requests,
      updatedAt: t.updatedAt.toISOString(),
    };
  });

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-4">
      <div className="flex items-center gap-3">
        <Link
          href="/e-sign"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to e-Sign Hub</span>
        </Link>
      </div>
      <TemplatesClient initialTemplates={serialized} />
    </div>
  );
}
