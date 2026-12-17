import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { toDecimal } from "@/lib/decimal";
import { getNextVoucherNumber, postDoubleEntryTransaction } from "@/lib/accounting";
import { requireAuthorizedSession } from "@/lib/rbac";
import { withNoCache } from "@/lib/noCache";
import { checkAccountingPeriodLock } from "@/lib/periodLock";
import { VoucherType } from "@prisma/client";

export async function GET() {
  const auth = await requireAuthorizedSession("banking", "VIEW");
  if (auth.error) return auth.error;
  try {
    const transfers = await prisma.accountTransfer.findMany({
      include: {
        fromAccount: { select: { id: true, accountName: true, bankName: true, ledgerType: true, upiId: true } },
        toAccount: { select: { id: true, accountName: true, bankName: true, ledgerType: true, upiId: true } },
        createdBy: { select: { id: true, name: true } },
      },
      orderBy: { date: "desc" },
      take: 100,
    });
    return withNoCache(NextResponse.json({ success: true, transfers }));
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const auth = await requireAuthorizedSession("banking", "CREATE");
  if (auth.error) return auth.error;
  try {
    const body = await request.json();
    const { fromAccountId, toAccountId, amount: amountStr, date, referenceNumber, narration } = body;

    if (!fromAccountId || !toAccountId || !amountStr) {
      return NextResponse.json(
        { success: false, error: "Source account, destination account, and amount are required." },
        { status: 400 }
      );
    }
    if (fromAccountId === toAccountId) {
      return NextResponse.json(
        { success: false, error: "Source and destination ledgers must be different." },
        { status: 400 }
      );
    }

    const amount = toDecimal(amountStr);
    if (amount.lessThanOrEqualTo(0)) {
      return NextResponse.json({ success: false, error: "Transfer amount must be greater than zero." }, { status: 400 });
    }

    const txDate = date ? new Date(date) : new Date();
    const lockError = await checkAccountingPeriodLock(txDate);
    if (lockError) {
      return NextResponse.json({ success: false, error: lockError }, { status: 423 });
    }

    const [fy, fromAccount, toAccount] = await Promise.all([
      prisma.financialYear.findFirstOrThrow({ where: { isCurrent: true } }),
      prisma.bankAccount.findUniqueOrThrow({ where: { id: fromAccountId } }),
      prisma.bankAccount.findUniqueOrThrow({ where: { id: toAccountId } }),
    ]);

    const result = await prisma.$transaction(async (tx) => {
      const seq = await getNextVoucherNumber(fy.id, "ACCOUNT_TRANSFER", tx);
      const transferNarration =
        narration?.trim() || `Internal Transfer: ${fromAccount.accountName} -> ${toAccount.accountName}`;

      // Zero income/expense impact: pure Contra journal entry
      const journal = await postDoubleEntryTransaction(
        {
          voucherType: VoucherType.CONTRA,
          financialYearId: fy.id,
          entryNumber: seq.voucherNumber,
          date: txDate,
          narration: transferNarration,
          referenceNumber: referenceNumber || undefined,
          createdById: auth.session.userId,
          lines: [
            {
              accountId: toAccount.accountId,
              debit: amount,
              credit: 0,
              narration: `Transfer In from ${fromAccount.accountName}`,
            },
            {
              accountId: fromAccount.accountId,
              debit: 0,
              credit: amount,
              narration: `Transfer Out to ${toAccount.accountName}`,
            },
          ],
        },
        tx
      );

      await tx.bankAccount.update({
        where: { id: fromAccount.id },
        data: { currentBalance: { decrement: amount.toNumber() } },
      });
      await tx.bankAccount.update({
        where: { id: toAccount.id },
        data: { currentBalance: { increment: amount.toNumber() } },
      });

      const transfer = await tx.accountTransfer.create({
        data: {
          transferNumber: seq.voucherNumber,
          date: txDate,
          fromAccountId: fromAccount.id,
          toAccountId: toAccount.id,
          amount: amount.toFixed(2),
          referenceNumber: referenceNumber ? String(referenceNumber).trim() : null,
          narration: transferNarration,
          financialYearId: fy.id,
          journalEntryId: journal.id,
          status: "POSTED",
          createdById: auth.session.userId,
        },
        include: {
          fromAccount: { select: { id: true, accountName: true, ledgerType: true } },
          toAccount: { select: { id: true, accountName: true, ledgerType: true } },
        },
      });

      await tx.auditLog.create({
        data: {
          action: "CREATE",
          entityType: "AccountTransfer",
          entityId: transfer.id,
          newValues: JSON.stringify({
            transferNumber: transfer.transferNumber,
            from: fromAccount.accountName,
            to: toAccount.accountName,
            amount: amount.toFixed(2),
          }),
          performedById: auth.session.userId,
        },
      });

      return transfer;
    });

    return NextResponse.json({ success: true, transfer: result });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
