import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { toDecimal } from "@/lib/decimal";
import { requireAuthorizedSession } from "@/lib/rbac";
import { withNoCache } from "@/lib/noCache";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuthorizedSession("projects", "VIEW");
  if (auth.error) return auth.error;
  try {
    const { id } = await params;
    const revisions = await prisma.projectQuoteRevision.findMany({
      where: { projectId: id },
      include: {
        requestedBy: { select: { id: true, name: true, email: true } },
        reviewedBy: { select: { id: true, name: true, email: true } },
      },
      orderBy: { revisionNumber: "desc" },
    });
    return withNoCache(NextResponse.json({ success: true, revisions }));
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuthorizedSession("projects", "CREATE");
  if (auth.error) return auth.error;
  try {
    const { id } = await params;
    const body = await request.json();
    const { newValue, zohoCrmRef, reason } = body;

    if (!newValue || !reason?.trim()) {
      return NextResponse.json(
        { success: false, error: "New Quote Value and Reason are required." },
        { status: 400 }
      );
    }

    const project = await prisma.project.findUnique({ where: { id } });
    if (!project) {
      return NextResponse.json({ success: false, error: "Project not found." }, { status: 404 });
    }

    const lastRev = await prisma.projectQuoteRevision.findFirst({
      where: { projectId: id },
      orderBy: { revisionNumber: "desc" },
      select: { revisionNumber: true },
    });

    const revision = await prisma.$transaction(async (tx) => {
      const rev = await tx.projectQuoteRevision.create({
        data: {
          projectId: id,
          revisionNumber: (lastRev?.revisionNumber || 0) + 1,
          previousValue: toDecimal(project.contractValue).toFixed(2),
          newValue: toDecimal(newValue).toFixed(2),
          zohoCrmRef: zohoCrmRef ? String(zohoCrmRef).trim() : project.zohoCrmRef,
          reason: String(reason).trim(),
          status: "PENDING",
          requestedById: auth.session.userId,
        },
      });

      await tx.auditLog.create({
        data: {
          action: "QUOTE_REVISION_REQUEST",
          entityType: "Project",
          entityId: id,
          oldValues: JSON.stringify({ contractValue: project.contractValue.toString(), zohoCrmRef: project.zohoCrmRef }),
          newValues: JSON.stringify({ newValue: toDecimal(newValue).toFixed(2), reason }),
          performedById: auth.session.userId,
        },
      });

      return rev;
    });

    return NextResponse.json({ success: true, revision });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
