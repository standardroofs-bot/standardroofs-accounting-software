import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { toDecimal, Decimal } from "@/lib/decimal";
import { getNextVoucherNumber, postDoubleEntryTransaction } from "@/lib/accounting";
import { requireAuthorizedSession } from "@/lib/rbac";
import { withNoCache } from "@/lib/noCache";
import { VoucherType } from "@prisma/client";

export async function GET() {
  const auth = await requireAuthorizedSession("expenses", "VIEW");
  if (auth.error) return auth.error;
  try {
    const floats = await prisma.pettyCashFloat.findMany({
      orderBy: { date: "desc" },
      take: 100,
    });
    return withNoCache(NextResponse.json({ success: true, floats }));
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const auth = await requireAuthorizedSession("expenses", "CREATE");
  if (auth.error) return auth.error;
  try {
    const body = await request.json();
    const { action } = body;
    const fy = await prisma.financialYear.findFirstOrThrow({ where: { isCurrent: true } });
    const cashAcc = await prisma.account.findUniqueOrThrow({ where: { code: "1010" } });

    let pettyCashAsset = await prisma.account.findUnique({ where: { code: "1015" } });
    if (!pettyCashAsset) {
      pettyCashAsset = await prisma.account.create({
        data: { code: "1015", name: "Petty Cash Float (Employee Imprest)", type: "ASSET", subType: "CASH", isSystem: true },
      });
    }

    if (action === "ISSUE_FLOAT") {
      const { employeeId, issuedAmount: amtStr, notes } = body;
      if (!employeeId || !amtStr) {
        return NextResponse.json({ success: false, error: "Employee and issued amount are required." }, { status: 400 });
      }
      const amt = toDecimal(amtStr);
      const result = await prisma.$transaction(async (tx) => {
        const seq = await getNextVoucherNumber(fy.id, "PETTY_CASH", tx);
        const je = await postDoubleEntryTransaction(
          {
            voucherType: VoucherType.CONTRA,
            financialYearId: fy.id,
            entryNumber: seq.voucherNumber,
            date: new Date(),
            narration: `Petty Cash Float ${seq.voucherNumber} issued`,
            createdById: auth.session.userId,
            lines: [
              { accountId: pettyCashAsset!.id, debit: amt, credit: 0 },
              { accountId: cashAcc.id, debit: 0, credit: amt },
            ],
          },
          tx
        );

        return tx.pettyCashFloat.create({
          data: {
            floatNumber: seq.voucherNumber,
            employeeId,
            issuedAmount: amt.toFixed(2),
            balanceRemaining: amt.toFixed(2),
            notes: notes || null,
            journalEntryId: je.id,
            createdById: auth.session.userId,
          },
        });
      });

      return NextResponse.json({ success: true, float: result });
    }

    if (action === "SETTLE_FLOAT") {
      const { floatId, spentAmount: spentStr, returnedAmount: retStr = 0, expenseAccountId, notes } = body;
      if (!floatId || spentStr === undefined) {
        return NextResponse.json({ success: false, error: "floatId and spentAmount are required." }, { status: 400 });
      }
      const existing = await prisma.pettyCashFloat.findUniqueOrThrow({ where: { id: floatId } });
      const spent = toDecimal(spentStr);
      const returned = toDecimal(retStr || 0);
      const expAcc = expenseAccountId
        ? await prisma.account.findUniqueOrThrow({ where: { id: expenseAccountId } })
        : await prisma.account.findFirstOrThrow({ where: { type: "EXPENSE" } });

      const updated = await prisma.$transaction(async (tx) => {
        const seq = await getNextVoucherNumber(fy.id, "EXPENSE", tx);
        const totalCleared = spent.plus(returned);
        if (totalCleared.greaterThan(0)) {
          const lines: any[] = [];
          if (spent.greaterThan(0)) lines.push({ accountId: expAcc.id, debit: spent, credit: 0, narration: `Petty cash expense (${existing.floatNumber})` });
          if (returned.greaterThan(0)) lines.push({ accountId: cashAcc.id, debit: returned, credit: 0, narration: `Unspent petty cash returned (${existing.floatNumber})` });
          lines.push({ accountId: pettyCashAsset!.id, debit: 0, credit: totalCleared, narration: `Clear petty cash float ${existing.floatNumber}` });

          await postDoubleEntryTransaction(
            {
              voucherType: VoucherType.EXPENSE,
              financialYearId: fy.id,
              entryNumber: seq.voucherNumber,
              date: new Date(),
              narration: `Petty Cash Settlement ${existing.floatNumber}`,
              createdById: auth.session.userId,
              lines,
            },
            tx
          );
        }

        const newSpent = toDecimal(existing.spentAmount).plus(spent);
        const newRet = toDecimal(existing.returnedAmount).plus(returned);
        const remaining = Decimal.max(0, toDecimal(existing.issuedAmount).minus(newSpent).minus(newRet));

        return tx.pettyCashFloat.update({
          where: { id: existing.id },
          data: {
            spentAmount: newSpent.toFixed(2),
            returnedAmount: newRet.toFixed(2),
            balanceRemaining: remaining.toFixed(2),
            status: remaining.isZero() ? "SETTLED" : "OPEN",
            settledAt: remaining.isZero() ? new Date() : null,
            notes: notes || existing.notes,
          },
        });
      });

      return NextResponse.json({ success: true, float: updated });
    }

    return NextResponse.json({ success: false, error: "Invalid action." }, { status: 400 });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
