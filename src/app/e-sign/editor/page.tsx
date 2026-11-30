import { redirect } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { getActiveTenantContext } from "@/lib/tenant";
import PdfEditorClient from "@/components/esign/PdfEditorClient";

export const dynamic = "force-dynamic";

export default async function ESignPdfEditorPage() {
  const tenant = await getActiveTenantContext();
  if (!tenant.session || !tenant.userId) {
    redirect("/login");
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Link
            href="/e-sign"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to e-Sign Hub</span>
          </Link>
          <div>
            <h1 className="text-lg font-bold text-slate-900">
              Standard PDF Editor Studio
            </h1>
            <p className="text-xs text-slate-500">
              Merge PDFs, edit text, add whiteout/highlights, stamps, or signatures, and export or save as an E-Sign template.
            </p>
          </div>
        </div>
      </div>
      <PdfEditorClient />
    </div>
  );
}
