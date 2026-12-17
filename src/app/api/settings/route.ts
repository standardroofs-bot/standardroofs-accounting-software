import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getActiveTenantContext, STANDARD_ROOFS_COMPANY_ID } from "@/lib/tenant";
import { withNoCache } from "@/lib/noCache";
import { ensurePhase1AccountsSeeded } from "@/lib/phase1AccountsSeed";

export async function GET() {
  try {
    const tenant = await getActiveTenantContext();
    await ensurePhase1AccountsSeeded();
    const isPrimary = !tenant.companyId || tenant.companyId === STANDARD_ROOFS_COMPANY_ID;
    const configId = isPrimary ? "sr_company_config" : `config_${tenant.companyId}`;

    let settings = await prisma.companySettings.findUnique({
      where: { id: configId },
    });

    if (!settings) {
      settings = await prisma.companySettings.create({
        data: isPrimary
          ? {
              id: "sr_company_config",
              companyName: "Standard Roofs",
              orgId: "60069196862",
              portalName: "standardroofs1",
              contactPerson: "Prabhakaran T",
              tagline: "Roofing & PEB Structure Specialists",
              gstin: "33AEWFS5187G1ZD",
              pan: "AEWFS5187G",
              state: "Tamil Nadu",
              stateCode: "33",
              address: "144/A, Vellakkal Medu, Villarasampatti, Nasiyanur (Post), Erode, Tamil Nadu, India – 638107",
              phone: "+91 8608475767",
              email: "info@standardroofs.in",
              website: "https://www.standardroofs.in/",
              bankName: "ICICI Bank",
              bankAccountName: "Standard Roofs (ICICI, xxxx3161)",
              bankBranch: "Kagam, Erode",
              bankAccountNo: "155205003161",
              bankIfsc: "ICIC0001552",
              invoiceFormat: "PREFIX",
              invoiceNextNo: 33,
            }
          : {
              id: configId,
              companyName: tenant.companyName || "My Workspace",
              tagline: tenant.companyTagline || "",
              invoiceFormat: "PREFIX",
              invoiceNextNo: 1,
            },
      });
    }

    const [invoiceSeq, expenseCodes, voucherSequences, periodLocks] = await Promise.all([
      prisma.voucherSequence.findFirst({ where: { voucherType: "INVOICE" } }),
      prisma.expenseCode.findMany({ orderBy: { sortOrder: "asc" } }),
      prisma.voucherSequence.findMany({ orderBy: { voucherType: "asc" } }),
      prisma.accountingPeriodLock.findMany({
        where: { companyId: tenant.companyId || STANDARD_ROOFS_COMPANY_ID },
        orderBy: [{ year: "desc" }, { month: "desc" }],
      }),
    ]);

    return withNoCache(NextResponse.json({
      success: true,
      settings,
      invoiceSequence: invoiceSeq,
      expenseCodes,
      voucherSequences,
      periodLocks,
    }));
  } catch (error: any) {
    console.error("GET /api/settings error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const tenant = await getActiveTenantContext();
    const isPrimary = !tenant.companyId || tenant.companyId === STANDARD_ROOFS_COMPANY_ID;
    const configId = isPrimary ? "sr_company_config" : `config_${tenant.companyId}`;

    const body = await req.json();

    if (body.action === "UPSERT_EXPENSE_CODE") {
      const { code, name, category = "SITE_MISC", costCentre = "SITE", isAuditorCompliance = false, isActive = true } = body;
      if (!code || !name) {
        return NextResponse.json({ success: false, error: "Code and Name are required." }, { status: 400 });
      }
      const saved = await prisma.expenseCode.upsert({
        where: { code: String(code).trim().toUpperCase() },
        update: { name: String(name).trim(), category, costCentre, isAuditorCompliance: Boolean(isAuditorCompliance), isActive: Boolean(isActive) },
        create: { code: String(code).trim().toUpperCase(), name: String(name).trim(), category, costCentre, isAuditorCompliance: Boolean(isAuditorCompliance), isActive: Boolean(isActive) },
      });
      return NextResponse.json({ success: true, expenseCode: saved });
    }

    if (body.action === "UPDATE_SEQUENCE") {
      const { id, prefix, nextNumber } = body;
      if (!id) return NextResponse.json({ success: false, error: "Sequence ID required." }, { status: 400 });
      const updatedSeq = await prisma.voucherSequence.update({
        where: { id },
        data: {
          ...(prefix !== undefined && { prefix: String(prefix) }),
          ...(nextNumber !== undefined && { nextNumber: Number(nextNumber) || 1 }),
        },
      });
      return NextResponse.json({ success: true, sequence: updatedSeq });
    }

    const {
      companyName,
      tagline,
      gstin,
      pan,
      address,
      phone,
      email,
      bankName,
      bankBranch,
      bankAccountNo,
      bankIfsc,
      invoiceFormat,
      invoiceNextNo,
    } = body;

    const updated = await prisma.companySettings.upsert({
      where: { id: configId },
      update: {
        companyName,
        tagline,
        gstin,
        pan,
        address,
        phone,
        email,
        bankName,
        bankBranch,
        bankAccountNo,
        bankIfsc,
        invoiceFormat,
        invoiceNextNo: parseInt(invoiceNextNo) || 33,
      },
      create: {
        id: configId,
        companyName,
        tagline,
        gstin,
        pan,
        address,
        phone,
        email,
        bankName,
        bankBranch,
        bankAccountNo,
        bankIfsc,
        invoiceFormat,
        invoiceNextNo: parseInt(invoiceNextNo) || 33,
      },
    });

    // Update VoucherSequence nextNumber if provided
    if (invoiceNextNo) {
      const num = parseInt(invoiceNextNo);
      const seq = await prisma.voucherSequence.findFirst({
        where: { voucherType: "INVOICE" },
      });
      if (seq) {
        await prisma.voucherSequence.update({
          where: { id: seq.id },
          data: { nextNumber: num },
        });
      }
    }

    return NextResponse.json({ success: true, settings: updated });
  } catch (error: any) {
    console.error("POST /api/settings error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
