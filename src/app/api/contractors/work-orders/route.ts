import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { toDecimal, Decimal } from "@/lib/decimal";
import { getNextVoucherNumber, postDoubleEntryTransaction } from "@/lib/accounting";
import { requireAuthorizedSession } from "@/lib/rbac";
import { withNoCache } from "@/lib/noCache";
import { checkAccountingPeriodLock } from "@/lib/periodLock";
import { VoucherType } from "@prisma/client";

export async function GET(request: Request) {
  const auth = await requireAuthorizedSession("projects", "VIEW");
  if (auth.error) return auth.error;
  try {
    const { searchParams } = new URL(request.url);
    const contractorId = searchParams.get("contractorId");

    const workOrders = await prisma.contractorWorkOrder.findMany({
      where: contractorId ? { contractorId } : {},
      include: {
        contractor: { select: { id: true, code: true, name: true, specialty: true } },
        project: { select: { id: true, code: true, name: true } },
        measurements: { orderBy: { date: "desc" } },
      },
      orderBy: { createdAt: "desc" },
    });

    const summaryByContractor = new Map<string, any>();
    for (const wo of workOrders) {
      const key = wo.contractorId;
      const cur = summaryByContractor.get(key) || {
        contractorId: wo.contractorId,
        contractorName: wo.contractor.name,
        agreedValue: 0,
        completedGross: 0,
        netBilled: 0,
        paid: 0,
        outstanding: 0,
      };
      cur.agreedValue += Number(wo.contractValue);
      for (const m of wo.measurements) {
        cur.completedGross += Number(m.grossBillAmount);
        cur.netBilled += Number(m.netPayable);
        cur.paid += Number(m.amountPaid);
        cur.outstanding += Math.max(0, Number(m.netPayable) - Number(m.amountPaid));
      }
      summaryByContractor.set(key, cur);
    }

    return withNoCache(
      NextResponse.json({
        success: true,
        workOrders,
        contractorSummaries: Array.from(summaryByContractor.values()),
      })
    );
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const auth = await requireAuthorizedSession("projects", "CREATE");
  if (auth.error) return auth.error;
  try {
    const body = await request.json();
    const { action } = body;
    const fy = await prisma.financialYear.findFirstOrThrow({ where: { isCurrent: true } });

    if (action === "CREATE_WORK_ORDER") {
      const { contractorId, projectId, rateBasis = "SQFT", agreedQty = 1, rate = 0, notes } = body;
      if (!contractorId || !projectId) {
        return NextResponse.json({ success: false, error: "Contractor and Project are required." }, { status: 400 });
      }
      const qtyDec = toDecimal(agreedQty);
      const rateDec = toDecimal(rate);
      const contractValue = rateBasis === "LUMP_SUM" ? rateDec : qtyDec.times(rateDec);

      const wo = await prisma.$transaction(async (tx) => {
        const seq = await getNextVoucherNumber(fy.id, "CONTRACTOR_WO", tx);
        return tx.contractorWorkOrder.create({
          data: {
            workOrderNumber: seq.voucherNumber,
            contractorId,
            projectId,
            rateBasis,
            agreedQty: qtyDec.toFixed(2),
            rate: rateDec.toFixed(2),
            contractValue: contractValue.toFixed(2),
            notes: notes || null,
            createdById: auth.session.userId,
          },
          include: {
            contractor: { select: { id: true, name: true } },
            project: { select: { id: true, code: true, name: true } },
          },
        });
      });

      return NextResponse.json({ success: true, workOrder: wo });
    }

    if (action === "RECORD_MEASUREMENT") {
      const {
        workOrderId,
        date,
        completedQty,
        appliedRate,
        advanceRecovery = 0,
        materialDeduction = 0,
        penaltyDeduction = 0,
        otherDeduction = 0,
        tdsAmount = 0,
        remarks,
      } = body;

      if (!workOrderId || completedQty === undefined) {
        return NextResponse.json({ success: false, error: "Work Order and completed quantity are required." }, { status: 400 });
      }

      const txDate = date ? new Date(date) : new Date();
      const lockError = await checkAccountingPeriodLock(txDate);
      if (lockError) return NextResponse.json({ success: false, error: lockError }, { status: 423 });

      const wo = await prisma.contractorWorkOrder.findUniqueOrThrow({ where: { id: workOrderId } });
      const qtyDec = toDecimal(completedQty);
      const rateDec = toDecimal(appliedRate ?? wo.rate);
      const gross = wo.rateBasis === "LUMP_SUM" ? rateDec : qtyDec.times(rateDec);

      const advDed = toDecimal(advanceRecovery);
      const matDed = toDecimal(materialDeduction);
      const penDed = toDecimal(penaltyDeduction);
      const othDed = toDecimal(otherDeduction);
      const tdsDec = toDecimal(tdsAmount);
      const totalDeductions = advDed.plus(matDed).plus(penDed).plus(othDed).plus(tdsDec);
      const netPayable = Decimal.max(0, gross.minus(totalDeductions));

      let contractorExpAcc = await prisma.account.findUnique({ where: { code: "5025" } });
      if (!contractorExpAcc) {
        contractorExpAcc = await prisma.account.create({
          data: { code: "5025", name: "Sub-Contractor Work Expense", type: "EXPENSE", subType: "DIRECT_EXPENSE", isSystem: true },
        });
      }
      const apAcc = await prisma.account.findUniqueOrThrow({ where: { code: "2010" } });

      const measurement = await prisma.$transaction(async (tx) => {
        const seq = await getNextVoucherNumber(fy.id, "CONTRACTOR_BILL", tx);
        const je = await postDoubleEntryTransaction(
          {
            voucherType: VoucherType.PURCHASE,
            financialYearId: fy.id,
            entryNumber: seq.voucherNumber,
            date: txDate,
            narration: `Contractor Work Bill ${seq.voucherNumber} (${wo.workOrderNumber})`,
            createdById: auth.session.userId,
            lines: [
              { accountId: contractorExpAcc!.id, debit: netPayable, credit: 0, projectId: wo.projectId, contractorId: wo.contractorId },
              { accountId: apAcc.id, debit: 0, credit: netPayable, projectId: wo.projectId, contractorId: wo.contractorId },
            ],
          },
          tx
        );

        return tx.contractorWorkMeasurement.create({
          data: {
            workOrderId: wo.id,
            billNumber: seq.voucherNumber,
            date: txDate,
            completedQty: qtyDec.toFixed(2),
            appliedRate: rateDec.toFixed(2),
            grossBillAmount: gross.toFixed(2),
            advanceRecovery: advDed.toFixed(2),
            materialDeduction: matDed.toFixed(2),
            penaltyDeduction: penDed.toFixed(2),
            otherDeduction: othDed.toFixed(2),
            tdsAmount: tdsDec.toFixed(2),
            netPayable: netPayable.toFixed(2),
            remarks: remarks || null,
            journalEntryId: je.id,
            createdById: auth.session.userId,
          },
        });
      });

      return NextResponse.json({ success: true, measurement });
    }

    return NextResponse.json({ success: false, error: "Invalid action." }, { status: 400 });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

/**
 * Post-save edits to rate, quantity, measurement, or project allocation
 * MUST go through Owner Approval (AccountChangeRequest).
 */
export async function PATCH(request: Request) {
  const auth = await requireAuthorizedSession("projects", "EDIT");
  if (auth.error) return auth.error;
  try {
    const body = await request.json();
    const { entityType = "ContractorWorkOrder", id, reason, proposedValues } = body;
    if (!id || !reason?.trim() || !proposedValues) {
      return NextResponse.json(
        { success: false, error: "id, reason, and proposedValues are required for Owner approval." },
        { status: 400 }
      );
    }

    const oldRow =
      entityType === "ContractorWorkMeasurement"
        ? await prisma.contractorWorkMeasurement.findUniqueOrThrow({ where: { id } })
        : await prisma.contractorWorkOrder.findUniqueOrThrow({ where: { id } });

    const reqRow = await prisma.accountChangeRequest.create({
      data: {
        companyId: "standard-roofs",
        entityType,
        entityId: id,
        requestType: "EDIT",
        reason: String(reason).trim(),
        oldValues: oldRow as any,
        proposedValues,
        status: "PENDING",
        requestedById: auth.session.userId,
      },
    });

    await prisma.auditLog.create({
      data: {
        action: "CHANGE_REQUEST_EDIT",
        entityType,
        entityId: id,
        oldValues: JSON.stringify(oldRow),
        newValues: JSON.stringify({ requestId: reqRow.id, reason, proposedValues }),
        performedById: auth.session.userId,
      },
    });

    return NextResponse.json({
      success: true,
      message: "Edit submitted for Owner Approval in /approvals.",
      changeRequest: reqRow,
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
