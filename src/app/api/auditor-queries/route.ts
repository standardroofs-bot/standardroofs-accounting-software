import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuthorizedSession } from "@/lib/rbac";
import { withNoCache } from "@/lib/noCache";

export async function GET(request: Request) {
  const auth = await requireAuthorizedSession("reports", "VIEW");
  if (auth.error) return auth.error;
  try {
    const { searchParams } = new URL(request.url);
    const status = searchParams.get("status");
    const queries = await prisma.auditorQuery.findMany({
      where: status && status !== "ALL" ? { status } : {},
      orderBy: { createdAt: "desc" },
      take: 200,
    });
    return withNoCache(NextResponse.json({ success: true, queries }));
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const auth = await requireAuthorizedSession("reports", "VIEW");
  if (auth.error) return auth.error;
  try {
    const body = await request.json();
    const { action = "RAISE", queryId, entityType, entityId, voucherNumber, question, replyText, attachmentUrl } = body;

    if (action === "RAISE") {
      if (!entityType || !entityId || !question?.trim()) {
        return NextResponse.json({ success: false, error: "entityType, entityId, and question are required." }, { status: 400 });
      }
      const created = await prisma.auditorQuery.create({
        data: {
          entityType,
          entityId,
          voucherNumber: voucherNumber || null,
          question: String(question).trim(),
          status: "OPEN",
          raisedById: auth.session.userId,
        },
      });
      return NextResponse.json({ success: true, query: created });
    }

    if (action === "REPLY") {
      if (!queryId || !replyText?.trim()) {
        return NextResponse.json({ success: false, error: "queryId and replyText are required." }, { status: 400 });
      }
      const updated = await prisma.auditorQuery.update({
        where: { id: queryId },
        data: {
          replyText: String(replyText).trim(),
          attachmentUrl: attachmentUrl || null,
          repliedById: auth.session.userId,
          repliedAt: new Date(),
          status: "REPLIED",
        },
      });
      return NextResponse.json({ success: true, query: updated });
    }

    if (action === "CLOSE") {
      if (!queryId) return NextResponse.json({ success: false, error: "queryId required." }, { status: 400 });
      const closed = await prisma.auditorQuery.update({
        where: { id: queryId },
        data: {
          status: "CLOSED",
          closedById: auth.session.userId,
          closedAt: new Date(),
        },
      });
      return NextResponse.json({ success: true, query: closed });
    }

    return NextResponse.json({ success: false, error: "Invalid action." }, { status: 400 });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
