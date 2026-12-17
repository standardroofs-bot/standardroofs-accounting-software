import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { toDecimal, Decimal } from "@/lib/decimal";
import { getNextVoucherNumber, postDoubleEntryTransaction } from "@/lib/accounting";
import { requireAuthorizedSession } from "@/lib/rbac";
import { withNoCache } from "@/lib/noCache";
import { checkAccountingPeriodLock } from "@/lib/periodLock";
import { VoucherType } from "@prisma/client";

export async function GET(request: Request) {
  const auth = await requireAuthorizedSession("invoices", "VIEW");
  if (auth.error) return auth.error;
  try {
    const { searchParams } = new URL(request.url);
    const customerId = searchParams.get("customerId");

    const [payments, advances] = await Promise.all([
      prisma.invoicePayment.findMany({
        where: customerId ? { invoice: { customerId } } : {},
        include: {
          invoice: {
            select: {
              id: true,
              invoiceNumber: true,
              totalAmount: true,
              balanceDue: true,
              customer: { select: { id: true, name: true } },
            },
          },
        },
        orderBy: { paymentDate: "desc" },
        take: 150,
      }),
      prisma.customerAdvance.findMany({
        where: customerId ? { customerId } : {},
        include: { customer: { select: { id: true, name: true } } },
        orderBy: { date: "desc" },
        take: 100,
      }),
    ]);

    return withNoCache(NextResponse.json({ success: true, payments, advances }));
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

/**
 * Separate Customer Receipt & Advance entry (Invoice != Payment):
 * Supports multi-invoice allocation, part payments, unallocated customer advance liability,
 * and cheque status tracking.
 */
export async function POST(request: Request) {
  const auth = await requireAuthorizedSession("invoices", "CREATE");
  if (auth.error) return auth.error;
  try {
    const body = await request.json();
    const {
      customerId,
      projectId,
      paymentDate,
      totalReceivedAmount,
      paymentMode = "NEFT",
      bankAccountId,
      referenceNumber,
      chequeNumber,
      chequeDate,
      chequeStatus,
      notes,
      allocations = [], // [{ invoiceId, amount, tdsAmount }]
    } = body;

    if (!customerId || !totalReceivedAmount) {
      return NextResponse.json({ success: false, error: "Customer and received amount are required." }, { status: 400 });
    }

    const totalAmt = toDecimal(totalReceivedAmount);
    if (totalAmt.lessThanOrEqualTo(0)) {
      return NextResponse.json({ success: false, error: "Received amount must be > 0." }, { status: 400 });
    }

    const txDate = paymentDate ? new Date(paymentDate) : new Date();
    const lockError = await checkAccountingPeriodLock(txDate);
    if (lockError) {
      return NextResponse.json({ success: false, error: lockError }, { status: 423 });
    }

    const [fy, arAccount, cashAccount] = await Promise.all([
      prisma.financialYear.findFirstOrThrow({ where: { isCurrent: true } }),
      prisma.account.findUniqueOrThrow({ where: { code: "1030" } }),
      prisma.account.findUniqueOrThrow({ where: { code: "1010" } }),
    ]);

    let debitAccountId = cashAccount.id;
    if (paymentMode !== "CASH" && bankAccountId) {
      const bank = await prisma.bankAccount.findUnique({ where: { id: bankAccountId } });
      if (bank) debitAccountId = bank.accountId;
    }

    const result = await prisma.$transaction(async (tx) => {
      let allocatedTotal = new Decimal(0);
      const createdPayments: any[] = [];

      for (const alloc of allocations as Array<{ invoiceId: string; amount: number; tdsAmount?: number }>) {
        const allocAmt = toDecimal(alloc.amount || 0);
        const tdsAmt = toDecimal(alloc.tdsAmount || 0);
        if (allocAmt.lessThanOrEqualTo(0)) continue;

        const inv = await tx.invoice.findUniqueOrThrow({ where: { id: alloc.invoiceId } });
        const seq = await getNextVoucherNumber(fy.id, "RECEIPT", tx);
        const settled = allocAmt.plus(tdsAmt);

        const je = await postDoubleEntryTransaction(
          {
            voucherType: VoucherType.RECEIPT,
            financialYearId: fy.id,
            entryNumber: seq.voucherNumber,
            date: txDate,
            narration: `Customer Receipt ${seq.voucherNumber} against ${inv.invoiceNumber}`,
            referenceNumber: referenceNumber || chequeNumber || undefined,
            createdById: auth.session.userId,
            lines: [
              { accountId: debitAccountId, debit: allocAmt, credit: 0, customerId, projectId: inv.projectId || undefined },
              { accountId: arAccount.id, debit: 0, credit: settled, customerId, projectId: inv.projectId || undefined },
              ...(tdsAmt.greaterThan(0)
                ? [{ accountId: arAccount.id, debit: tdsAmt, credit: 0, narration: "TDS 194C Receivable", customerId }]
                : []),
            ],
          },
          tx
        );

        const pmt = await tx.invoicePayment.create({
          data: {
            invoiceId: inv.id,
            paymentDate: txDate,
            amount: allocAmt.toFixed(2),
            tdsAmount: tdsAmt.toFixed(2),
            paymentMode,
            referenceNumber: referenceNumber || null,
            chequeNumber: chequeNumber || null,
            chequeDate: chequeDate ? new Date(chequeDate) : null,
            chequeStatus: paymentMode === "CHEQUE" ? chequeStatus || "RECEIVED" : null,
            notes: notes || null,
            journalEntryId: je.id,
          },
        });
        createdPayments.push(pmt);

        const newPaid = toDecimal(inv.amountPaid).plus(settled);
        const newBal = Decimal.max(0, toDecimal(inv.totalAmount).minus(newPaid));
        await tx.invoice.update({
          where: { id: inv.id },
          data: {
            amountPaid: newPaid.toFixed(2),
            tdsDeducted: toDecimal(inv.tdsDeducted).plus(tdsAmt).toFixed(2),
            balanceDue: newBal.toFixed(2),
            status: newBal.isZero() ? "PAID" : "PARTIAL",
          },
        });
        allocatedTotal = allocatedTotal.plus(allocAmt);
      }

      // Unallocated excess -> CustomerAdvance liability
      const unallocated = totalAmt.minus(allocatedTotal);
      let advanceRecord: any = null;
      if (unallocated.greaterThan(0)) {
        const advSeq = await getNextVoucherNumber(fy.id, "CUSTOMER_ADVANCE", tx);
        advanceRecord = await tx.customerAdvance.create({
          data: {
            receiptNumber: advSeq.voucherNumber,
            date: txDate,
            customerId,
            projectId: projectId || null,
            amount: unallocated.toFixed(2),
            paymentMode,
            bankAccountId: bankAccountId || null,
            referenceNumber: referenceNumber || chequeNumber || null,
            allocatedAmount: "0.00",
            remainingBalance: unallocated.toFixed(2),
            status: "ACTIVE",
            notes: notes || "Unallocated Customer Advance",
          },
        });
      }

      if (paymentMode !== "CASH" && bankAccountId) {
        await tx.bankAccount.update({
          where: { id: bankAccountId },
          data: { currentBalance: { increment: totalAmt.toNumber() } },
        });
      }

      return { createdPayments, advanceRecord };
    });

    return NextResponse.json({ success: true, ...result });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  const auth = await requireAuthorizedSession("invoices", "EDIT");
  if (auth.error) return auth.error;
  try {
    const body = await request.json();
    const { paymentId, chequeStatus, bounceCharges = 0, notes } = body;
    if (!paymentId || !chequeStatus) {
      return NextResponse.json({ success: false, error: "paymentId and chequeStatus are required." }, { status: 400 });
    }

    const existing = await prisma.invoicePayment.findUniqueOrThrow({
      where: { id: paymentId },
      include: { invoice: true },
    });

    const updated = await prisma.$transaction(async (tx) => {
      const pmt = await tx.invoicePayment.update({
        where: { id: paymentId },
        data: {
          chequeStatus,
          bounceCharges: toDecimal(bounceCharges).toFixed(2),
          ...(notes !== undefined && { notes }),
        },
      });

      // If cheque bounced from non-bounced state, restore invoice balanceDue
      if (chequeStatus === "BOUNCED" && existing.chequeStatus !== "BOUNCED") {
        const reversedAmt = toDecimal(existing.amount).plus(toDecimal(existing.tdsAmount));
        const newPaid = Decimal.max(0, toDecimal(existing.invoice.amountPaid).minus(reversedAmt));
        const newBal = toDecimal(existing.invoice.totalAmount).minus(newPaid);
        await tx.invoice.update({
          where: { id: existing.invoiceId },
          data: {
            amountPaid: newPaid.toFixed(2),
            balanceDue: newBal.toFixed(2),
            status: newPaid.isZero() ? "UNPAID" : "PARTIAL",
          },
        });
      }

      await tx.auditLog.create({
        data: {
          action: "CHEQUE_STATUS_UPDATE",
          entityType: "InvoicePayment",
          entityId: paymentId,
          oldValues: JSON.stringify({ chequeStatus: existing.chequeStatus }),
          newValues: JSON.stringify({ chequeStatus, bounceCharges }),
          performedById: auth.session.userId,
        },
      });

      return pmt;
    });

    return NextResponse.json({ success: true, payment: updated });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
