import { getActiveTenantContext, STANDARD_ROOFS_COMPANY_ID } from "@/lib/tenant";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { postDoubleEntryTransaction, getNextVoucherNumber, reverseJournalEntry } from "@/lib/accounting";
import { calculateGST, COMPANY_GST_STATE_CODE } from "@/lib/gst";
import { toDecimal, Decimal } from "@/lib/decimal";
import { requireAuthorizedSession } from "@/lib/rbac";
import { VoucherType } from "@prisma/client";
import { withNoCache } from "@/lib/noCache";
import { checkAccountingPeriodLock } from "@/lib/periodLock";
import { syncInventoryStock } from "@/lib/inventoryStockSync";

export async function GET(request: Request) {
  const tenant = await getActiveTenantContext();
  if (!tenant.session || !tenant.companyId) {
    return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
  }
  if (tenant.companyId !== STANDARD_ROOFS_COMPANY_ID) {
    return NextResponse.json({ success: true, invoices: [] });
  }
  try {
    const auth = await requireAuthorizedSession("invoices", "VIEW");
    if (auth.error) return auth.error;
    const { searchParams } = new URL(request.url);
    const customerId = searchParams.get("customerId");
    const status = searchParams.get("status");
    const archived = searchParams.get("archived");

    const where: any = {};
    if (customerId) where.customerId = customerId;
    if (status && status !== "ALL") where.status = status;

    if (archived === "true") {
      where.isArchived = true;
    } else if (archived === "all") {
      // include both
    } else {
      where.isArchived = false;
    }

    const invoices = await prisma.invoice.findMany({
      where,
      include: {
        customer: true,
        project: { select: { id: true, code: true, name: true, roofType: true } },
        items: true,
        payments: { orderBy: { paymentDate: "desc" } },
      },
      orderBy: { sequenceNumber: "desc" },
    });

    return withNoCache(NextResponse.json({ success: true, invoices }));
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const auth = await requireAuthorizedSession("invoices", "CREATE");
    if (auth.error) return auth.error;

    const body = await request.json();
    const {
      customerId,
      projectId,
      invoiceType = "TAX_INVOICE",
      status = "UNPAID",
      orderNumber,
      salesperson,
      subject,
      date,
      dueDate,
      notes,
      terms,
      shippingAddress,
      placeOfSupply,
      placeOfSupplyStateCode,
      transportCharges = 0,
      craneLoadingCharges = 0,
      roundOff = 0,
      irnNumber,
      ewayBillNumber,
      adjustment = 0,
      items, // Array of { description, subDescription, hsnSacCode, quantity, unit, unitPrice, discount, gstRate }
    } = body;

    const txDate = date ? new Date(date) : new Date();
    const lockError = await checkAccountingPeriodLock(txDate);
    if (lockError) {
      return NextResponse.json({ success: false, error: lockError }, { status: 423 });
    }

    if (!customerId || !items || !Array.isArray(items) || items.length === 0) {
      return NextResponse.json(
        { success: false, error: "Customer and at least one line item are required." },
        { status: 400 }
      );
    }

    const customer = await prisma.customer.findUniqueOrThrow({
      where: { id: customerId },
    });

    const fy = await prisma.financialYear.findFirstOrThrow({
      where: { isCurrent: true },
    });

    const defaultUser = await prisma.user.findFirstOrThrow();

    // Accounts for Double-Entry
    const arAccount = await prisma.account.findUniqueOrThrow({ where: { code: "1030" } }); // Accounts Receivable
    const incomeAccount = await prisma.account.findUniqueOrThrow({ where: { code: "4010" } }); // Roofing Project Income
    const cgstAccount = await prisma.account.findUniqueOrThrow({ where: { code: "2030" } }); // CGST Output
    const sgstAccount = await prisma.account.findUniqueOrThrow({ where: { code: "2031" } }); // SGST Output
    const igstAccount = await prisma.account.findUniqueOrThrow({ where: { code: "2032" } }); // IGST Output

    // Dedicated Round-Off / Adjustment Account
    let roundOffAccount = await prisma.account.findFirst({
      where: { OR: [{ code: "6090" }, { name: { contains: "Round Off", mode: "insensitive" } }] },
    });
    if (!roundOffAccount) {
      roundOffAccount = await prisma.account.create({
        data: {
          code: "6090",
          name: "Round Off / Adjustment Account",
          type: "EXPENSE",
          subType: "INDIRECT_EXPENSE",
          isSystem: true,
        },
      });
    }

    // Place of supply resolution
    const effectiveStateCode = placeOfSupplyStateCode || customer.stateCode || COMPANY_GST_STATE_CODE;
    const effectiveState = placeOfSupply || customer.state || "Tamil Nadu";
    const isInterState = effectiveStateCode !== COMPANY_GST_STATE_CODE;

    // Calculate line items with GST
    let subTotal = new Decimal(0);
    let cgstTotal = new Decimal(0);
    let sgstTotal = new Decimal(0);
    let igstTotal = new Decimal(0);

    const isBillOfSupply = invoiceType === "BILL_OF_SUPPLY";
    const processedItems = items.map((it: any, index: number) => {
      const qty = toDecimal(it.quantity || 1);
      const price = toDecimal(it.unitPrice || 0);
      const disc = toDecimal(it.discount || 0);
      const rate = isBillOfSupply ? new Decimal(0) : toDecimal(it.gstRate !== undefined && it.gstRate !== null ? it.gstRate : 18);
      const rawHsn = String(it.hsnSacCode || "7306").trim();
      if (!/^[A-Za-z0-9]{4,8}$/.test(rawHsn)) {
        throw new Error(`Invalid HSN/SAC code '${rawHsn}' on line item #${index + 1}. Expected 4–8 alphanumeric characters.`);
      }

      const baseAmount = qty.times(price);
      const taxable = baseAmount.minus(disc).greaterThan(0) ? baseAmount.minus(disc) : new Decimal(0);
      const gstRes = calculateGST(taxable, effectiveStateCode, rate);

      subTotal = subTotal.plus(taxable);
      cgstTotal = cgstTotal.plus(gstRes.cgstAmount);
      sgstTotal = sgstTotal.plus(gstRes.sgstAmount);
      igstTotal = igstTotal.plus(gstRes.igstAmount);

      return {
        description: it.description || "Roofing Material / Works",
        subDescription: it.subDescription ? String(it.subDescription).trim() : null,
        hsnSacCode: rawHsn,
        quantity: qty.toFixed(2),
        unit: it.unit || "nos",
        unitPrice: price.toFixed(2),
        discount: disc.toFixed(2),
        taxableAmount: taxable.toFixed(2),
        gstRate: rate.toFixed(2),
        cgstRate: gstRes.cgstRate.toFixed(2),
        cgstAmount: gstRes.cgstAmount.toFixed(2),
        sgstRate: gstRes.sgstRate.toFixed(2),
        sgstAmount: gstRes.sgstAmount.toFixed(2),
        igstRate: gstRes.igstRate.toFixed(2),
        igstAmount: gstRes.igstAmount.toFixed(2),
        totalAmount: gstRes.totalAmount.toFixed(2),
      };
    });

    cgstTotal = toDecimal(cgstTotal.toFixed(2, Decimal.ROUND_HALF_UP));
    sgstTotal = toDecimal(sgstTotal.toFixed(2, Decimal.ROUND_HALF_UP));
    igstTotal = toDecimal(igstTotal.toFixed(2, Decimal.ROUND_HALF_UP));

    const transportDecimal = toDecimal(transportCharges || 0);
    const craneDecimal = toDecimal(craneLoadingCharges || 0);
    const roundOffDecimal = toDecimal(roundOff || 0);
    const adjDecimal = toDecimal(adjustment || 0);
    const extraChargesTotal = transportDecimal.plus(craneDecimal);
    const effectiveAdj = adjDecimal.plus(roundOffDecimal);
    const unadjustedGrandTotal = subTotal.plus(cgstTotal).plus(sgstTotal).plus(igstTotal).plus(extraChargesTotal);
    const grandTotal = unadjustedGrandTotal.plus(effectiveAdj);

    // Effective shipping address
    const resolvedShipping = shippingAddress || customer.shippingAddress || customer.billingAddress;
    const isDraft = status === "DRAFT";
    const isActualFinancialDoc =
      !isDraft &&
      (invoiceType === "TAX_INVOICE" ||
        invoiceType === "FINAL_INVOICE" ||
        invoiceType === "ADVANCE_INVOICE" ||
        invoiceType === "BILL_OF_SUPPLY");

    // Single atomic transaction: voucher allocation + journal posting + invoice creation + customer balance + AuditLog
    const invoice = await prisma.$transaction(async (tx) => {
      const voucherInfo = await getNextVoucherNumber(fy.id, "INVOICE", tx);
      const invoiceNumber = voucherInfo.voucherNumber;
      const sequenceNumber = voucherInfo.sequenceNumber;

      let journalEntryId: string | null = null;

      if (isActualFinancialDoc) {
        const journalLines: any[] = [
          {
            accountId: arAccount.id,
            debit: grandTotal,
            credit: 0,
            narration: `Sales Invoice: ${invoiceNumber} to ${customer.name}`,
            customerId: customer.id,
            projectId: projectId || undefined,
          },
          {
            accountId: incomeAccount.id,
            debit: 0,
            credit: subTotal.plus(extraChargesTotal),
            narration: `Taxable Income + Freight/Crane on ${invoiceNumber}`,
            customerId: customer.id,
            projectId: projectId || undefined,
          },
        ];

        if (isInterState) {
          if (igstTotal.greaterThan(0)) {
            journalLines.push({
              accountId: igstAccount.id,
              debit: 0,
              credit: igstTotal,
              narration: `IGST Output Liability on ${invoiceNumber}`,
              customerId: customer.id,
              projectId: projectId || undefined,
            });
          }
        } else {
          if (cgstTotal.greaterThan(0)) {
            journalLines.push({
              accountId: cgstAccount.id,
              debit: 0,
              credit: cgstTotal,
              narration: `CGST Output Liability on ${invoiceNumber}`,
              customerId: customer.id,
              projectId: projectId || undefined,
            });
          }
          if (sgstTotal.greaterThan(0)) {
            journalLines.push({
              accountId: sgstAccount.id,
              debit: 0,
              credit: sgstTotal,
              narration: `SGST Output Liability on ${invoiceNumber}`,
              customerId: customer.id,
              projectId: projectId || undefined,
            });
          }
        }

        if (!effectiveAdj.isZero() && roundOffAccount) {
          if (effectiveAdj.lessThan(0)) {
            journalLines.push({
              accountId: roundOffAccount.id,
              debit: effectiveAdj.abs(),
              credit: 0,
              narration: `Round-off adjustment on ${invoiceNumber}`,
              customerId: customer.id,
              projectId: projectId || undefined,
            });
          } else {
            journalLines.push({
              accountId: roundOffAccount.id,
              debit: 0,
              credit: effectiveAdj,
              narration: `Round-off adjustment on ${invoiceNumber}`,
              customerId: customer.id,
              projectId: projectId || undefined,
            });
          }
        }

        const postedJournal = await postDoubleEntryTransaction(
          {
            voucherType: VoucherType.INVOICE,
            financialYearId: fy.id,
            entryNumber: invoiceNumber,
            date: date ? new Date(date) : new Date(),
            narration: `Tax Invoice ${invoiceNumber}: ${customer.name} (${processedItems.length} items)`,
            createdById: auth.session.userId || defaultUser.id,
            lines: journalLines,
          },
          tx
        );

        journalEntryId = postedJournal.id;
      }

      const createdInvoice = await tx.invoice.create({
        data: {
          invoiceNumber,
          sequenceNumber,
          invoiceType,
          orderNumber: orderNumber || null,
          salesperson: salesperson || null,
          subject: subject || null,
          date: date ? new Date(date) : new Date(),
          dueDate: dueDate ? new Date(dueDate) : new Date(Date.now() + (customer.creditDays || 0) * 86400000),
          customerId,
          projectId: projectId || null,
          financialYearId: fy.id,
          placeOfSupply: effectiveState,
          placeOfSupplyStateCode: effectiveStateCode,
          isInterState,
          subTotal: subTotal.toFixed(2),
          cgstTotal: cgstTotal.toFixed(2),
          sgstTotal: sgstTotal.toFixed(2),
          igstTotal: igstTotal.toFixed(2),
          transportCharges: transportDecimal.toFixed(2),
          craneLoadingCharges: craneDecimal.toFixed(2),
          roundOff: roundOffDecimal.toFixed(2),
          adjustment: adjDecimal.toFixed(2),
          totalAmount: grandTotal.toFixed(2),
          balanceDue: grandTotal.toFixed(2),
          status: isDraft ? "DRAFT" : "UNPAID",
          irnNumber: irnNumber ? String(irnNumber).trim() : null,
          ewayBillNumber: ewayBillNumber ? String(ewayBillNumber).trim() : null,
          notes: notes || null,
          terms: terms || "Due on Receipt",
          shippingAddress: resolvedShipping,
          journalEntryId,
          items: {
            create: processedItems,
          },
        },
        include: {
          customer: true,
          project: true,
          items: true,
        },
      });

      if (!isDraft) {
        await tx.customer.update({
          where: { id: customer.id },
          data: {
            outstandingBalance: toDecimal(customer.outstandingBalance).plus(grandTotal).toFixed(2),
          },
        });

        // Sync inventory only if not converted from an Outward DC
        if (!body.fromDeliveryChallan && (invoiceType === "TAX_INVOICE" || invoiceType === "CREDIT_NOTE")) {
          await syncInventoryStock(tx, {
            financialYearId: fy.id,
            direction: invoiceType === "CREDIT_NOTE" ? "IN" : "OUT",
            movementType: invoiceType === "CREDIT_NOTE" ? "DAMAGE_RETURN" : "SITE_ISSUE",
            referenceNo: invoiceNumber,
            projectId: projectId || null,
            notes: `Invoice ${invoiceNumber}`,
            lines: items.map((it: any) => ({
              materialId: it.materialId || null,
              description: it.description,
              quantity: it.quantity || 0,
              unitCost: it.unitPrice || 0,
            })),
          });
        }
      }

      await tx.auditLog.create({
        data: {
          action: "CREATE",
          entityType: "Invoice",
          entityId: createdInvoice.id,
          newValues: JSON.stringify({
            invoiceNumber,
            totalAmount: grandTotal.toFixed(2),
            isInterState,
            itemsCount: processedItems.length,
          }),
          performedById: auth.session.userId || defaultUser.id,
        },
      });

      return createdInvoice;
    });

    return NextResponse.json({ success: true, invoice });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 400 });
  }
}

export async function PATCH(request: Request) {
  try {
    const auth = await requireAuthorizedSession("invoices", "EDIT");
    if (auth.error) return auth.error;
    const body = await request.json();
    const { id, action, cancellationReason } = body;
    if (!id || action !== "CANCEL") {
      return NextResponse.json({ success: false, error: "Invoice ID and action='CANCEL' required." }, { status: 400 });
    }
    const existing = await prisma.invoice.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ success: false, error: "Invoice not found." }, { status: 404 });
    if (existing.status === "CANCELLED") {
      return NextResponse.json({ success: false, error: "Invoice is already cancelled." }, { status: 400 });
    }

    // Retain cancelled invoice number (never reuse or delete)
    const cancelled = await prisma.invoice.update({
      where: { id },
      data: {
        status: "CANCELLED",
        cancelledAt: new Date(),
        cancellationReason: cancellationReason || "Cancelled by authorized user",
      },
    });
    if (existing.journalEntryId) {
      await reverseJournalEntry(
        existing.journalEntryId,
        `Invoice ${existing.invoiceNumber} Cancelled: ${cancellationReason || "Cancelled"}`,
        auth.session.userId
      );
    }
    await prisma.auditLog.create({
      data: {
        action: "CANCEL",
        entityType: "Invoice",
        entityId: id,
        oldValues: JSON.stringify({ status: existing.status, invoiceNumber: existing.invoiceNumber }),
        newValues: JSON.stringify({ status: "CANCELLED", cancellationReason }),
        performedById: auth.session.userId,
      },
    });

    return NextResponse.json({ success: true, invoice: cancelled });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
