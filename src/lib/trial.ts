import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export interface CompanyTrialStatus {
  companyId: string;
  planStatus: "ACTIVE" | "TRIAL";
  trialEndsAt: string | null;
  daysLeft: number | null;
  isExpired: boolean;
}

export async function getCompanyTrialStatus(companyId: string): Promise<CompanyTrialStatus> {
  if (!companyId) {
    return {
      companyId: "",
      planStatus: "ACTIVE",
      trialEndsAt: null,
      daysLeft: null,
      isExpired: false,
    };
  }

  const company = await prisma.company.findUnique({
    where: { id: companyId },
    select: { id: true, planStatus: true, trialEndsAt: true },
  });

  if (!company || company.planStatus !== "TRIAL") {
    return {
      companyId,
      planStatus: "ACTIVE",
      trialEndsAt: null,
      daysLeft: null,
      isExpired: false,
    };
  }

  const now = Date.now();
  const endsAtMs = company.trialEndsAt ? company.trialEndsAt.getTime() : now;
  const diffMs = endsAtMs - now;
  const isExpired = diffMs <= 0;
  const daysLeft = isExpired ? 0 : Math.ceil(diffMs / (1000 * 60 * 60 * 24));

  return {
    companyId,
    planStatus: "TRIAL",
    trialEndsAt: company.trialEndsAt ? company.trialEndsAt.toISOString() : null,
    daysLeft,
    isExpired,
  };
}

export async function enforceTrialWriteAccess(companyId: string): Promise<NextResponse | null> {
  const status = await getCompanyTrialStatus(companyId);
  if (status.isExpired) {
    return NextResponse.json(
      {
        success: false,
        error: "TRIAL_EXPIRED",
        message: "Your 7-day free trial has expired. Upgrade to continue creating or modifying records.",
      },
      { status: 402 }
    );
  }
  return null;
}

export async function requireTrialWriteAccess(): Promise<NextResponse | null> {
  const { getActiveTenantContext } = await import("@/lib/tenant");
  const tenant = await getActiveTenantContext();
  if (!tenant.session) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }
  if (!tenant.companyId) {
    return NextResponse.json({ success: false, error: "Forbidden: No active company workspace." }, { status: 403 });
  }
  return enforceTrialWriteAccess(tenant.companyId);
}
