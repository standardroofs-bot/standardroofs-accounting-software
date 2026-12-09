import { requireTrialWriteAccess } from "@/lib/trial";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getActiveTenantContext } from "@/lib/tenant";
import { readActiveTunnelUrl, resolvePublicAppUrl } from "@/lib/esignUrl";

export async function GET(req: Request) {
  const tenant = await getActiveTenantContext();
  if (!tenant.session || !tenant.userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const company = await prisma.company.findUnique({
    where: { id: tenant.companyId },
    select: { esignPublicUrl: true },
  });

  const resolvedUrl = await resolvePublicAppUrl(req, tenant.companyId);
  const tunnelUrl = readActiveTunnelUrl();

  return NextResponse.json({
    esignPublicUrl: company?.esignPublicUrl || "",
    tunnelUrl: tunnelUrl || "",
    resolvedUrl,
  });
}

export async function PATCH(req: Request) {
  const trialBlock = await requireTrialWriteAccess();
  if (trialBlock) return trialBlock;
  const tenant = await getActiveTenantContext();
  if (!tenant.session || !tenant.userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json();
  const raw = String(body.esignPublicUrl || "").trim().replace(/\/+$/, "");

  if (raw && !raw.startsWith("http://") && !raw.startsWith("https://")) {
    return NextResponse.json(
      { error: "Public URL must start with https:// or http://" },
      { status: 400 }
    );
  }

  await prisma.company.update({
    where: { id: tenant.companyId },
    data: { esignPublicUrl: raw || null },
  });

  const resolvedUrl = await resolvePublicAppUrl(req, tenant.companyId);
  return NextResponse.json({
    ok: true,
    esignPublicUrl: raw,
    resolvedUrl,
  });
}
