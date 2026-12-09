import { requireTrialWriteAccess } from "@/lib/trial";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getActiveTenantContext } from "@/lib/tenant";
import { resolvePublicAppUrl } from "@/lib/esignUrl";
import { dispatchInvite } from "@/lib/esignDispatch";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const tenant = await getActiveTenantContext();
  if (!tenant.session || !tenant.userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const request = await prisma.eSignRequest.findFirst({
    where: { id, companyId: tenant.companyId },
    include: {
      signers: { orderBy: { orderIndex: "asc" } },
      auditEvents: { orderBy: { createdAt: "desc" }, include: { signer: true } },
      template: { select: { id: true, name: true } },
      createdBy: { select: { name: true, email: true } },
    },
  });

  if (!request) {
    return NextResponse.json({ error: "Request not found" }, { status: 404 });
  }

  return NextResponse.json({ request });
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const trialBlock = await requireTrialWriteAccess();
  if (trialBlock) return trialBlock;
  const tenant = await getActiveTenantContext();
  if (!tenant.session || !tenant.userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const existing = await prisma.eSignRequest.findFirst({
    where: { id, companyId: tenant.companyId },
    include: { signers: true },
  });
  if (!existing) {
    return NextResponse.json({ error: "Request not found" }, { status: 404 });
  }

  const body = await req.json();

  if (body.action === "void") {
    const updated = await prisma.eSignRequest.update({
      where: { id },
      data: { status: "VOIDED" },
    });
    await prisma.eSignAuditEvent.create({
      data: {
        requestId: id,
        action: "VOIDED",
        details: `Voided by ${tenant.session.name}`,
      },
    });
    return NextResponse.json({ request: updated });
  }

  if (body.action === "remind") {
    const signerId = String(body.signerId || "");
    const pendingSigners = existing.signers.filter(
      (s) =>
        (s.status === "PENDING" || s.status === "VIEWED") &&
        (!signerId || s.id === signerId)
    );
    const baseUrl = await resolvePublicAppUrl(req, tenant.companyId);

    const results = [];
    for (const s of pendingSigners) {
      const signUrl = `${baseUrl}/sign/${s.token}`;
      const dispatch = await dispatchInvite({
        signerId: s.id,
        requestId: existing.id,
        name: s.name,
        email: s.email,
        phone: s.phone,
        channels: s.channels ? s.channels.split(",") : ["EMAIL", "WHATSAPP"],
        documentTitle: existing.title,
        projectName: existing.projectName,
        message: existing.message,
        signUrl,
        companyName: tenant.companyName,
      });
      await prisma.eSignAuditEvent.create({
        data: {
          requestId: id,
          signerId: s.id,
          action: "REMINDED",
          details: `Reminder triggered for ${s.name} by ${tenant.session.name}`,
        },
      });
      results.push({ signerId: s.id, signUrl, dispatch });
    }
    return NextResponse.json({ ok: true, results });
  }

  return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const trialBlock = await requireTrialWriteAccess();
  if (trialBlock) return trialBlock;
  const tenant = await getActiveTenantContext();
  if (!tenant.session || !tenant.userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const existing = await prisma.eSignRequest.findFirst({
    where: { id, companyId: tenant.companyId },
    include: {
      signers: true,
      auditEvents: true,
    },
  });
  if (!existing) {
    return NextResponse.json({ error: "Request not found" }, { status: 404 });
  }

  await prisma.recycleBinItem.create({
    data: {
      companyId: tenant.companyId,
      entityType: "ESIGN_REQUEST",
      entityId: existing.id,
      title: existing.title,
      subtitle: `E-Sign Document (${existing.status})${
        existing.signers.length > 0
          ? ` · ${existing.signers.map((s) => s.name).join(", ")}`
          : ""
      }`,
      payloadJson: JSON.stringify(existing),
      deletedBy: tenant.session.name || "Admin",
    },
  });

  await prisma.eSignRequest.delete({ where: { id } });
  return NextResponse.json({ ok: true, movedToRecycleBin: true });
}
