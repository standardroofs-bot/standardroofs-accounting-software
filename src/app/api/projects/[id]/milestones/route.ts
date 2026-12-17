import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { toDecimal } from "@/lib/decimal";
import { getNextVoucherNumber, postDoubleEntryTransaction } from "@/lib/accounting";
import { calculateGST, COMPANY_GST_STATE_CODE } from "@/lib/gst";
import { requireAuthorizedSession } from "@/lib/rbac";
import { withNoCache } from "@/lib/noCache";
import { VoucherType } from "@prisma/client";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuthorizedSession("projects", "VIEW");
  if (auth.error) return auth.error;
  try {
    const { id } = await params;
    const milestones = await prisma.projectBillingMilestone.findMany({
      where: { projectId: id },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    });
    return withNoCache(NextResponse.json({ success: true, milestones }));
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

    if (body.action === "CONVERT_TO_INVOICE") {
      const { milestoneId } = body;
      const ms = await prisma.projectBillingMilestone.findUniqueOrThrow({ where: { id: milestoneId } });
      if (ms.invoiceId) {
        return NextResponse.json({ success: false, error: "Milestone already converted to an invoice." }, { status: 400 });
      }

      const [project, fy, arAcc, incAcc, cgstAcc, sgstAcc, igstAcc] = await Promise.all([
        prisma.project.findUniqueOrThrow({ where: { id }, include: { customer: true } }),
        prisma.financialYear.findFirstOrThrow({ where: { isCurrent: true } }),
        prisma.account.findUniqueOrThrow({ where: { code: "1030" } }),
        prisma.account.findUniqueOrThrow({ where: { code: "4010" } }),
        prisma.account.findUniqueOrThrow({ where: { code: "2030" } }),
        prisma.account.findUniqueOrThrow({ where: { code: "2031" } }),
        prisma.account.findUniqueOrThrow({ where: { code: "2032" } }),
      ]);

      const stateCode = project.customer.stateCode || COMPANY_GST_STATE_CODE;
      const isInterState = stateCode !== COMPANY_GST_STATE_CODE;
      const taxable = toDecimal(ms.targetAmount);
      const gst = calculateGST(taxable, stateCode, toDecimal(18));

      const invoice = await prisma.$transaction(async (tx) => {
        const seq = await getNextVoucherNumber(fy.id, "INVOICE", tx);
        const je = await postDoubleEntryTransaction(
          {
            voucherType: VoucherType.INVOICE,
            financialYearId: fy.id,
            entryNumber: seq.voucherNumber,
            date: new Date(),
            narration: `Stage Billing (${ms.stageName}) for ${project.code}`,
            createdById: auth.session.userId,
            lines: [
              { accountId: arAcc.id, debit: gst.totalAmount, credit: 0, customerId: project.customerId, projectId: project.id },
              { accountId: incAcc.id, debit: 0, credit: taxable, customerId: project.customerId, projectId: project.id },
              ...(isInterState
                ? [{ accountId: igstAcc.id, debit: 0, credit: gst.igstAmount, customerId: project.customerId }]
                : [
                    { accountId: cgstAcc.id, debit: 0, credit: gst.cgstAmount, customerId: project.customerId },
                    { accountId: sgstAcc.id, debit: 0, credit: gst.sgstAmount, customerId: project.customerId },
                  ]),
            ],
          },
          tx
        );

        const inv = await tx.invoice.create({
          data: {
            invoiceNumber: seq.voucherNumber,
            sequenceNumber: seq.sequenceNumber,
            invoiceType: "ADVANCE_INVOICE",
            date: new Date(),
            customerId: project.customerId,
            projectId: project.id,
            financialYearId: fy.id,
            placeOfSupply: project.customer.state || "Tamil Nadu",
            placeOfSupplyStateCode: stateCode,
            isInterState,
            subTotal: taxable.toFixed(2),
            cgstTotal: gst.cgstAmount.toFixed(2),
            sgstTotal: gst.sgstAmount.toFixed(2),
            igstTotal: gst.igstAmount.toFixed(2),
            totalAmount: gst.totalAmount.toFixed(2),
            balanceDue: gst.totalAmount.toFixed(2),
            status: "UNPAID",
            subject: `Stage Billing: ${ms.stageName} (${ms.percentage}%)`,
            journalEntryId: je.id,
            items: {
              create: [
                {
                  description: `${project.name} — ${ms.stageName} (${ms.percentage}%)`,
                  hsnSacCode: "9954",
                  quantity: "1.00",
                  unit: "Lot",
                  unitPrice: taxable.toFixed(2),
                  taxableAmount: taxable.toFixed(2),
                  gstRate: "18.00",
                  cgstRate: gst.cgstRate.toFixed(2),
                  cgstAmount: gst.cgstAmount.toFixed(2),
                  sgstRate: gst.sgstRate.toFixed(2),
                  sgstAmount: gst.sgstAmount.toFixed(2),
                  igstRate: gst.igstRate.toFixed(2),
                  igstAmount: gst.igstAmount.toFixed(2),
                  totalAmount: gst.totalAmount.toFixed(2),
                },
              ],
            },
          },
        });

        await tx.projectBillingMilestone.update({
          where: { id: ms.id },
          data: { status: "INVOICED", invoiceId: inv.id },
        });

        return inv;
      });

      return NextResponse.json({ success: true, invoice });
    }

    const { stageName, percentage = 0, targetAmount, dueDate, notes, sortOrder = 0 } = body;
    if (!stageName || !targetAmount) {
      return NextResponse.json({ success: false, error: "stageName and targetAmount are required." }, { status: 400 });
    }

    const milestone = await prisma.projectBillingMilestone.create({
      data: {
        projectId: id,
        stageName: String(stageName).trim(),
        percentage: toDecimal(percentage).toFixed(2),
        targetAmount: toDecimal(targetAmount).toFixed(2),
        dueDate: dueDate ? new Date(dueDate) : null,
        notes: notes || null,
        sortOrder: Number(sortOrder) || 0,
      },
    });

    return NextResponse.json({ success: true, milestone });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
