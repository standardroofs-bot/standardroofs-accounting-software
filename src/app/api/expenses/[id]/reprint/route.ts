import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuthorizedSession } from "@/lib/rbac";

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuthorizedSession("expenses", "VIEW");
  if (auth.error) return auth.error;
  try {
    const { id } = await params;
    const updated = await prisma.expenseClaim.update({
      where: { id },
      data: { reprintCount: { increment: 1 } },
      select: { id: true, voucherNumber: true, reprintCount: true },
    });
    return NextResponse.json({ success: true, expense: updated });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
