import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { toDecimal, Decimal } from "@/lib/decimal";
import { getNextVoucherNumber, postDoubleEntryTransaction } from "@/lib/accounting";
import { requireAuthorizedSession } from "@/lib/rbac";
import { checkAccountingPeriodLock } from "@/lib/periodLock";
import { BankTransactionType, VoucherType } from "@prisma/client";

export async function POST(request: Request) {
  const auth = await requireAuthorizedSession("banking", "EDIT");
  if (auth.error) return auth.error;
  try {
    const body = await request.json();
    const { action, statementLineId } = body;

    if (!statementLineId || !action) {
      return NextResponse.json({ success: false, error: "statementLineId and action are required." }, { status: 400 });
    }

    const line = await prisma.bankStatementLine.findUniqueOrThrow({
      where: { id: statementLineId },
      include: { matches: true },
    });

    // 1. IGNORE
    if (action === "IGNORE") {
      const updated = await prisma.bankStatementLine.update({
        where: { id: line.id },
        data: {
          matchStatus: "IGNORED",
          reviewedById: auth.session.userId,
          reviewNotes: body.reviewNotes || "Ignored by reviewer",
        },
      });
      return NextResponse.json({ success: true, line: updated });
    }

    // 2. MANUAL_MATCH or SPLIT_MATCH (no duplicate accounting entry created)
    if (action === "MANUAL_MATCH" || action === "SPLIT_MATCH") {
      const matches: Array<{ entityType: string; entityId: string; matchedAmount: number }> = body.matches || [];
      if (matches.length === 0) {
        return NextResponse.json({ success: false, error: "At least one match target is required." }, { status: 400 });
      }

      const lineAmount = toDecimal(line.creditAmount).greaterThan(0)
        ? toDecimal(line.creditAmount)
        : toDecimal(line.debitAmount);

      const sumMatched = matches.reduce((s, m) => s.plus(toDecimal(m.matchedAmount)), new Decimal(0));
      if (sumMatched.minus(lineAmount).abs().greaterThan(0.05)) {
        return NextResponse.json(
          {
            success: false,
            error: `Split match total (${sumMatched.toFixed(2)}) must equal statement line amount (${lineAmount.toFixed(2)}).`,
          },
          { status: 400 }
        );
      }

      const updated = await prisma.$transaction(async (tx) => {
        await tx.bankStatementLineMatch.deleteMany({ where: { statementLineId: line.id } });
        for (const m of matches) {
          await tx.bankStatementLineMatch.create({
            data: {
              statementLineId: line.id,
              entityType: m.entityType,
              entityId: m.entityId,
              matchedAmount: toDecimal(m.matchedAmount).toFixed(2),
              createdById: auth.session.userId,
            },
          });
        }

        const row = await tx.bankStatementLine.update({
          where: { id: line.id },
          data: {
            matchStatus: "MATCHED",
            matchedEntityType: matches[0].entityType,
            matchedEntityId: matches[0].entityId,
            reviewedById: auth.session.userId,
            reviewNotes: body.reviewNotes || `${action} (${matches.length} record(s))`,
          },
          include: { matches: true },
        });

        await tx.bankStatementImport.update({
          where: { id: line.importId },
          data: {
            reconciledLines: { increment: line.matchStatus === "MATCHED" ? 0 : 1 },
          },
        });

        return row;
      });

      return NextResponse.json({ success: true, line: updated });
    }

    // 3. POST_UNMATCHED: allowed ONLY for verified UNMATCHED or POSSIBLE_MATCH rows
    if (action === "POST_UNMATCHED") {
      if (line.matchStatus === "DUPLICATE" || line.matchStatus === "MATCHED" || line.postedAt) {
        return NextResponse.json(
          { success: false, error: `Cannot post statement line with status '${line.matchStatus}'.` },
          { status: 409 }
        );
      }

      const { targetAccountId, category = "UNCATEGORIZED", payeeOrPayer, purpose } = body;
      if (!targetAccountId) {
        return NextResponse.json({ success: false, error: "Counter Chart of Accounts head is required." }, { status: 400 });
      }

      const lockError = await checkAccountingPeriodLock(line.transactionDate);
      if (lockError) return NextResponse.json({ success: false, error: lockError }, { status: 423 });

      const isCredit = toDecimal(line.creditAmount).greaterThan(0);
      const amt = isCredit ? toDecimal(line.creditAmount) : toDecimal(line.debitAmount);

      const [fy, bankAccount] = await Promise.all([
        prisma.financialYear.findFirstOrThrow({ where: { isCurrent: true } }),
        prisma.bankAccount.findUniqueOrThrow({ where: { id: line.bankAccountId } }),
      ]);

      const result = await prisma.$transaction(async (tx) => {
        // Atomic duplicate fingerprint guard
        const existingDup = await tx.bankTransaction.findFirst({
          where: { bankAccountId: line.bankAccountId, duplicateFingerprint: line.fingerprint },
        });
        if (existingDup) {
          throw new Error(`Duplicate prevented: Statement fingerprint already posted as ${existingDup.voucherNumber}.`);
        }

        const seq = await getNextVoucherNumber(fy.id, isCredit ? "BANK_RECEIPT" : "BANK_PAYMENT", tx);
        const je = await postDoubleEntryTransaction(
          {
            voucherType: isCredit ? VoucherType.RECEIPT : VoucherType.PAYMENT,
            financialYearId: fy.id,
            entryNumber: seq.voucherNumber,
            date: line.transactionDate,
            narration: purpose || line.narration,
            referenceNumber: line.utrReference || undefined,
            createdById: auth.session.userId,
            lines: isCredit
              ? [
                  { accountId: bankAccount.accountId, debit: amt, credit: 0 },
                  { accountId: targetAccountId, debit: 0, credit: amt },
                ]
              : [
                  { accountId: targetAccountId, debit: amt, credit: 0 },
                  { accountId: bankAccount.accountId, debit: 0, credit: amt },
                ],
          },
          tx
        );

        const bankTx = await tx.bankTransaction.create({
          data: {
            voucherNumber: seq.voucherNumber,
            date: line.transactionDate,
            bankAccountId: bankAccount.id,
            type: isCredit ? BankTransactionType.DEPOSIT : BankTransactionType.WITHDRAWAL,
            amount: amt.toFixed(2),
            referenceNumber: line.utrReference || null,
            payeeOrPayer: payeeOrPayer || line.narration.slice(0, 60),
            purpose: purpose || line.narration,
            category,
            status: "RECONCILED",
            isReconciled: true,
            reconciledAt: new Date(),
            journalEntryId: je.id,
            duplicateFingerprint: line.fingerprint,
            statementLineId: line.id,
          },
        });

        await tx.bankAccount.update({
          where: { id: bankAccount.id },
          data: {
            currentBalance: isCredit
              ? { increment: amt.toNumber() }
              : { decrement: amt.toNumber() },
          },
        });

        const updatedLine = await tx.bankStatementLine.update({
          where: { id: line.id },
          data: {
            matchStatus: "MATCHED",
            createdEntityType: "BankTransaction",
            createdEntityId: bankTx.id,
            postedAt: new Date(),
            reviewedById: auth.session.userId,
            reviewNotes: "Posted from verified unmatched statement row",
          },
        });

        return { bankTx, line: updatedLine };
      });

      return NextResponse.json({ success: true, ...result });
    }

    return NextResponse.json({ success: false, error: "Invalid reconcile action." }, { status: 400 });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
