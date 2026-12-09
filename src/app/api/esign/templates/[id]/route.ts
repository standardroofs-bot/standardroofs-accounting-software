import { requireTrialWriteAccess } from "@/lib/trial";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getActiveTenantContext } from "@/lib/tenant";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const tenant = await getActiveTenantContext();
  if (!tenant.session || !tenant.userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const template = await prisma.eSignTemplate.findFirst({
    where: { id, companyId: tenant.companyId },
    include: { createdBy: { select: { name: true, email: true } } },
  });

  if (!template) {
    return NextResponse.json({ error: "Template not found" }, { status: 404 });
  }

  return NextResponse.json({ template });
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
  const existing = await prisma.eSignTemplate.findFirst({
    where: { id, companyId: tenant.companyId },
  });
  if (!existing) {
    return NextResponse.json({ error: "Template not found" }, { status: 404 });
  }

  const body = await req.json();

  const updated = await prisma.eSignTemplate.update({
    where: { id },
    data: {
      ...(body.name !== undefined ? { name: String(body.name).trim() } : {}),
      ...(body.category !== undefined ? { category: String(body.category) } : {}),
      ...(body.description !== undefined
        ? { description: String(body.description).trim() }
        : {}),
      ...(body.requirePhotoLocation !== undefined
        ? { requirePhotoLocation: Boolean(body.requirePhotoLocation) }
        : {}),
      ...(body.roles !== undefined ? { rolesJson: JSON.stringify(body.roles) } : {}),
      ...(body.fields !== undefined
        ? { fieldsJson: JSON.stringify(body.fields) }
        : {}),
    },
  });

  return NextResponse.json({ template: updated });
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
  const existing = await prisma.eSignTemplate.findFirst({
    where: { id, companyId: tenant.companyId },
  });
  if (!existing) {
    return NextResponse.json({ error: "Template not found" }, { status: 404 });
  }

  await prisma.recycleBinItem.create({
    data: {
      companyId: tenant.companyId,
      entityType: "ESIGN_TEMPLATE",
      entityId: existing.id,
      title: existing.name,
      subtitle: `E-Sign Template (${existing.category})`,
      payloadJson: JSON.stringify(existing),
      deletedBy: tenant.session.name || "Admin",
    },
  });

  await prisma.eSignRequest.updateMany({
    where: { templateId: id },
    data: { templateId: null },
  });
  await prisma.eSignTemplate.delete({ where: { id } });
  return NextResponse.json({ ok: true, movedToRecycleBin: true });
}
