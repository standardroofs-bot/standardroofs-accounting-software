import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { postDoubleEntryTransaction, getNextVoucherNumber, reverseJournalEntry } from "@/lib/accounting";
import { toDecimal } from "@/lib/decimal";
import { VoucherType } from "@prisma/client";
import { getActiveTenantContext, isSharedLegacyTableBlockedForTenant } from "@/lib/tenant";
import { withNoCache } from "@/lib/noCache";
import { getCurrentUserSession, isEffectiveSuperAdmin } from "@/lib/auth";
import { enforceMakerChecker } from "@/lib/rbac";

function isOwnerOrAdmin(role: string, email: string): boolean {
  const e = (email || "").toLowerCase();
  return (
    isEffectiveSuperAdmin(role as any, email) ||
    role === "MANAGING_DIRECTOR" ||
    e === "info@standardroofs.in" ||
    e === "superadmin@standardroofs.in" ||
    e === "technical@standardroofs.in"
  );
}

export async function GET() {
  try {
    const tenant = await getActiveTenantContext();
    if (await isSharedLegacyTableBlockedForTenant(tenant)) {
      return withNoCache(NextResponse.json({
        success: true,
        pendingExpenses: [],
        pendingMilestones: [],
        pendingReversals: [],
        pendingChangeRequests: [],
        pendingQuoteRevisions: [],
        periodLocks: [],
        totalPending: 0,
      }));
    }
    const [
      pendingExpenses,
      pendingMilestones,
      pendingReversals,
      pendingChangeRequests,
      pendingQuoteRevisions,
      periodLocks,
    ] = await Promise.all([
      prisma.expenseClaim.findMany({
        where: { status: "PENDING" },
        include: {
          account: { select: { id: true, code: true, name: true } },
          project: { select: { id: true, code: true, name: true } },
          employee: { select: { id: true, name: true, employeeCode: true } },
          supplier: { select: { id: true, name: true } },
        },
        orderBy: { createdAt: "desc" },
      }),
      prisma.contractorMilestone.findMany({
        where: { status: "PENDING" },
        include: {
          contractor: { select: { id: true, name: true, specialty: true } },
          project: { select: { id: true, code: true, name: true } },
        },
        orderBy: { createdAt: "desc" },
      }),
      prisma.journalEntry.findMany({
        where: { status: "DRAFT" },
        include: {
          lines: {
            include: {
              account: { select: { id: true, code: true, name: true } },
            },
          },
        },
        orderBy: { createdAt: "desc" },
      }),
      prisma.accountChangeRequest.findMany({
        where: { companyId: tenant.companyId, status: "PENDING" },
        include: {
          requestedBy: { select: { id: true, name: true, email: true } },
        },
        orderBy: { createdAt: "desc" },
      }),
      prisma.projectQuoteRevision.findMany({
        where: { status: "PENDING" },
        include: {
          project: { select: { id: true, code: true, name: true } },
          requestedBy: { select: { id: true, name: true, email: true } },
        },
        orderBy: { createdAt: "desc" },
      }),
      prisma.accountingPeriodLock.findMany({
        where: { companyId: tenant.companyId },
        include: {
          lockedBy: { select: { id: true, name: true } },
          unlockedBy: { select: { id: true, name: true } },
        },
        orderBy: [{ year: "desc" }, { month: "desc" }],
      }),
    ]);

    return withNoCache(NextResponse.json({
      success: true,
      pendingExpenses,
      pendingMilestones,
      pendingReversals,
      pendingChangeRequests,
      pendingQuoteRevisions,
      periodLocks,
      totalPending:
        pendingExpenses.length +
        pendingMilestones.length +
        pendingReversals.length +
        pendingChangeRequests.length +
        pendingQuoteRevisions.length,
    }));
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const session = await getCurrentUserSession();
    if (!session) {
      return NextResponse.json({ success: false, error: "Authentication required." }, { status: 401 });
    }
    const tenant = await getActiveTenantContext();
    const companyId = tenant.companyId || "standard-roofs";

    const body = await request.json();
    const { type, id, action, rejectionReason } = body;

    if (!type) {
      return NextResponse.json(
        { success: false, error: "Missing required field (type)." },
        { status: 400 }
      );
    }

    const fy = await prisma.financialYear.findFirstOrThrow({ where: { isCurrent: true } });

    // 1. Accountant submits an Edit / Cancel request (no self-approval)
    if (type === "SUBMIT_CHANGE_REQUEST") {
      const { entityType, entityId, requestType, reason, oldValues, proposedValues } = body;
      if (!entityType || !entityId || !requestType || !reason?.trim()) {
        return NextResponse.json(
          { success: false, error: "entityType, entityId, requestType, and reason are required." },
          { status: 400 }
        );
      }
      const reqRow = await prisma.accountChangeRequest.create({
        data: {
          companyId,
          entityType,
          entityId,
          requestType,
          reason: String(reason).trim(),
          oldValues: oldValues || {},
          proposedValues: proposedValues || null,
          status: "PENDING",
          requestedById: session.userId,
        },
      });
      await prisma.auditLog.create({
        data: {
          action: `CHANGE_REQUEST_${requestType}`,
          entityType,
          entityId,
          oldValues: JSON.stringify(oldValues || {}),
          newValues: JSON.stringify({ requestId: reqRow.id, reason, proposedValues }),
          performedById: session.userId,
        },
      });
      return NextResponse.json({ success: true, changeRequest: reqRow });
    }

    // 2. Owner/Admin approves or rejects AccountChangeRequest
    if (type === "CHANGE_REQUEST") {
      if (!isOwnerOrAdmin(session.role, session.email)) {
        return NextResponse.json(
          { success: false, error: "Only Owner / Super Admin can approve or reject change requests." },
          { status: 403 }
        );
      }
      const reqRow = await prisma.accountChangeRequest.findUniqueOrThrow({ where: { id } });
      if (reqRow.status !== "PENDING") {
        return NextResponse.json({ success: false, error: `Request is already ${reqRow.status}.` }, { status: 400 });
      }
      const makerBlock = enforceMakerChecker(reqRow.requestedById, session, "change request");
      if (makerBlock) return makerBlock;

      const nextStatus = action === "REJECT" ? "REJECTED" : "APPROVED";
      const updated = await prisma.accountChangeRequest.update({
        where: { id },
        data: {
          status: nextStatus,
          reviewedById: session.userId,
          reviewedAt: new Date(),
          reviewNotes: rejectionReason || null,
        },
      });

      if (nextStatus === "APPROVED" && reqRow.requestType === "CANCEL" && reqRow.entityType === "ExpenseClaim") {
        const exp = await prisma.expenseClaim.findUnique({ where: { id: reqRow.entityId } });
        if (exp) {
          await prisma.expenseClaim.update({
            where: { id: exp.id },
            data: { isCancelled: true, cancelledAt: new Date(), status: "CANCELLED" },
          });
          if (exp.journalEntryId) {
            await reverseJournalEntry(exp.journalEntryId, `Cancelled via Owner Approval: ${reqRow.reason}`, session.userId);
          }
        }
      }

      await prisma.auditLog.create({
        data: {
          action: `CHANGE_REQUEST_${nextStatus}`,
          entityType: reqRow.entityType,
          entityId: reqRow.entityId,
          oldValues: JSON.stringify(reqRow.oldValues),
          newValues: JSON.stringify({ status: nextStatus, reason: reqRow.reason, reviewedBy: session.email, proposedValues: reqRow.proposedValues }),
          performedById: session.userId,
        },
      });
      return NextResponse.json({ success: true, message: `Change request ${nextStatus.toLowerCase()}.`, changeRequest: updated });
    }

    // 3. Owner/Admin approves or rejects ProjectQuoteRevision
    if (type === "QUOTE_REVISION") {
      if (!isOwnerOrAdmin(session.role, session.email)) {
        return NextResponse.json(
          { success: false, error: "Only Owner / Super Admin can approve or reject quote revisions." },
          { status: 403 }
        );
      }
      const rev = await prisma.projectQuoteRevision.findUniqueOrThrow({ where: { id } });
      if (rev.status !== "PENDING") {
        return NextResponse.json({ success: false, error: `Revision is already ${rev.status}.` }, { status: 400 });
      }
      const makerBlock = enforceMakerChecker(rev.requestedById, session, "quote revision");
      if (makerBlock) return makerBlock;

      const nextStatus = action === "REJECT" ? "REJECTED" : "APPROVED";
      await prisma.$transaction(async (tx) => {
        await tx.projectQuoteRevision.update({
          where: { id },
          data: {
            status: nextStatus,
            reviewedById: session.userId,
            reviewedAt: new Date(),
            reviewNotes: rejectionReason || null,
          },
        });
        if (nextStatus === "APPROVED") {
          await tx.project.update({
            where: { id: rev.projectId },
            data: {
              contractValue: rev.newValue,
              ...(rev.zohoCrmRef ? { zohoCrmRef: rev.zohoCrmRef } : {}),
            },
          });
        }
        await tx.auditLog.create({
          data: {
            action: `QUOTE_REVISION_${nextStatus}`,
            entityType: "Project",
            entityId: rev.projectId,
            oldValues: JSON.stringify({ contractValue: rev.previousValue.toString() }),
            newValues: JSON.stringify({ contractValue: rev.newValue.toString(), reason: rev.reason, reviewedBy: session.email }),
            performedById: session.userId,
          },
        });
      });
      return NextResponse.json({ success: true, message: `Quote revision ${nextStatus.toLowerCase()}.` });
    }

    // 4. Owner/Admin locks or unlocks monthly period
    if (type === "PERIOD_LOCK") {
      if (!isOwnerOrAdmin(session.role, session.email)) {
        return NextResponse.json(
          { success: false, error: "Only Owner / Super Admin can lock or unlock monthly accounting periods." },
          { status: 403 }
        );
      }
      const year = Number(body.year);
      const month = Number(body.month);
      const shouldLock = action !== "UNLOCK";
      const lock = await prisma.accountingPeriodLock.upsert({
        where: {
          companyId_financialYearId_year_month: {
            companyId,
            financialYearId: fy.id,
            year,
            month,
          },
        },
        update: {
          isLocked: shouldLock,
          reason: body.reason || null,
          ...(shouldLock
            ? { lockedById: session.userId, lockedAt: new Date() }
            : { unlockedById: session.userId, unlockedAt: new Date() }),
        },
        create: {
          companyId,
          financialYearId: fy.id,
          year,
          month,
          isLocked: shouldLock,
          reason: body.reason || null,
          lockedById: shouldLock ? session.userId : null,
          lockedAt: shouldLock ? new Date() : null,
        },
      });
      await prisma.auditLog.create({
        data: {
          action: shouldLock ? "PERIOD_LOCK" : "PERIOD_UNLOCK",
          entityType: "AccountingPeriodLock",
          entityId: lock.id,
          newValues: JSON.stringify({ year, month, isLocked: shouldLock, reason: body.reason || null }),
          performedById: session.userId,
        },
      });
      return NextResponse.json({ success: true, message: `Period ${month}/${year} ${shouldLock ? "locked" : "unlocked"}.`, periodLock: lock });
    }

    if (!id || !action) {
      return NextResponse.json(
        { success: false, error: "Missing required fields (type, id, action)." },
        { status: 400 }
      );
    }

    if (!isOwnerOrAdmin(session.role, session.email)) {
      return NextResponse.json(
        { success: false, error: "Forbidden: Accountant cannot self-approve entries." },
        { status: 403 }
      );
    }

    const defaultUser = { id: session.userId, name: session.name || session.email };

    if (type === "EXPENSE") {
      const claim = await prisma.expenseClaim.findUniqueOrThrow({
        where: { id },
        include: { account: true },
      });

      if (claim.status !== "PENDING") {
        return NextResponse.json(
          { success: false, error: `Expense claim is already ${claim.status}.` },
          { status: 400 }
        );
      }

      if (action === "REJECT") {
        await prisma.expenseClaim.update({
          where: { id },
          data: { status: "REJECTED" },
        });
        return NextResponse.json({ success: true, message: "Expense claim rejected successfully." });
      }

      // Action is APPROVE -> Post double-entry voucher
      const cashAccount = await prisma.account.findUniqueOrThrow({ where: { code: "1010" } });
      let creditAccountId = cashAccount.id;

      if (claim.paymentMode === "BANK" && claim.bankAccountId) {
        const bank = await prisma.bankAccount.findUnique({ where: { id: claim.bankAccountId } });
        if (bank) creditAccountId = bank.accountId;
      }

      const voucherInfo = await getNextVoucherNumber(fy.id, "EXPENSE");
      const journalEntry = await postDoubleEntryTransaction({
        voucherType: VoucherType.EXPENSE,
        financialYearId: fy.id,
        entryNumber: voucherInfo.voucherNumber,
        date: new Date(),
        narration: `Approved Expense [${claim.account.name}]: ${claim.purpose} (Paid via ${claim.paymentMode})`,
        createdById: defaultUser.id,
        lines: [
          {
            accountId: claim.accountId,
            debit: claim.amount,
            credit: 0,
            narration: claim.purpose,
            projectId: claim.projectId || undefined,
            supplierId: claim.supplierId || undefined,
          },
          {
            accountId: creditAccountId,
            debit: 0,
            credit: claim.amount,
            narration: `Fund payout for ${claim.purpose}`,
            projectId: claim.projectId || undefined,
            supplierId: claim.supplierId || undefined,
          },
        ],
      });

      await prisma.expenseClaim.update({
        where: { id },
        data: {
          status: "APPROVED",
          approvedById: defaultUser.id,
          approvedAt: new Date(),
          journalEntryId: journalEntry.id,
        },
      });

      return NextResponse.json({
        success: true,
        message: "Expense claim approved and journal entry posted successfully.",
        journalEntryId: journalEntry.id,
      });
    }

    if (type === "MILESTONE") {
      const milestone = await prisma.contractorMilestone.findUniqueOrThrow({
        where: { id },
        include: { contractor: true, project: true },
      });

      if (milestone.status !== "PENDING") {
        return NextResponse.json(
          { success: false, error: `Milestone is already ${milestone.status}.` },
          { status: 400 }
        );
      }

      if (action === "REJECT") {
        await prisma.contractorMilestone.update({
          where: { id },
          data: { status: "REJECTED" },
        });
        return NextResponse.json({ success: true, message: "Milestone rejected successfully." });
      }

      // Action is APPROVE -> Post double-entry voucher
      const labourExpenseAccount = await prisma.account.findUniqueOrThrow({ where: { code: "5030" } });
      const tdsPayableAccount = await prisma.account.findUniqueOrThrow({ where: { code: "2040" } });
      const contractorRetentionAccount = await prisma.account.findUniqueOrThrow({ where: { code: "2020" } });

      const voucherInfo = await getNextVoucherNumber(fy.id, "JOURNAL_VOUCHER");

      const journalLines: any[] = [
        {
          accountId: labourExpenseAccount.id,
          debit: milestone.milestoneAmount,
          credit: 0,
          narration: `Contractor Milestone (${milestone.milestoneType}): ${milestone.contractor.name} on ${milestone.project.code}`,
          contractorId: milestone.contractorId,
          projectId: milestone.projectId,
        },
      ];

      if (toDecimal(milestone.tdsAmount).greaterThan(0)) {
        journalLines.push({
          accountId: tdsPayableAccount.id,
          debit: 0,
          credit: milestone.tdsAmount,
          narration: `TDS @ ${milestone.tdsRate}% u/s 194C on ${milestone.contractor.name} Milestone`,
          contractorId: milestone.contractorId,
          projectId: milestone.projectId,
        });
      }

      journalLines.push({
        accountId: contractorRetentionAccount.id,
        debit: 0,
        credit: milestone.netPayable,
        narration: `Net payable to contractor ${milestone.contractor.name} for ${milestone.milestoneType}`,
        contractorId: milestone.contractorId,
        projectId: milestone.projectId,
      });

      const journalEntry = await postDoubleEntryTransaction({
        voucherType: VoucherType.JOURNAL_VOUCHER,
        financialYearId: fy.id,
        entryNumber: voucherInfo.voucherNumber,
        date: new Date(),
        narration: `Approved Contractor Work Stage: ${milestone.contractor.name} on ${milestone.project.name} (${milestone.milestoneType})`,
        createdById: defaultUser.id,
        lines: journalLines,
      });

      await prisma.contractorMilestone.update({
        where: { id },
        data: {
          status: "APPROVED",
          certifiedBy: defaultUser.name,
          approvedDate: new Date(),
          journalEntryId: journalEntry.id,
        },
      });

      return NextResponse.json({
        success: true,
        message: "Contractor milestone approved and posted successfully.",
        journalEntryId: journalEntry.id,
      });
    }

    if (type === "REVERSAL") {
      if (action === "REJECT") {
        await prisma.journalEntry.update({
          where: { id },
          data: { status: "REVERSED" }, // or keep as draft
        });
        return NextResponse.json({ success: true, message: "Reversal draft rejected." });
      }

      // Execute reversal
      const reversed = await reverseJournalEntry(
        id,
        defaultUser.id,
        rejectionReason || "Approved by Managing Director"
      );

      return NextResponse.json({
        success: true,
        message: "Journal reversal posted successfully.",
        entryNumber: reversed.entryNumber,
      });
    }

    return NextResponse.json({ success: false, error: "Invalid type specified." }, { status: 400 });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
