import { NextResponse } from "next/server";
import { getCurrentUserSession } from "@/lib/auth";
import { getActiveTenantContext } from "@/lib/tenant";
import { getCompanyTrialStatus } from "@/lib/trial";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getCurrentUserSession();
  if (!session) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }
  const tenant = await getActiveTenantContext();
  if (!tenant.companyId) {
    return NextResponse.json({ success: false, error: "Forbidden: No active company workspace." }, { status: 403 });
  }
  const status = await getCompanyTrialStatus(tenant.companyId);
  return NextResponse.json({ success: true, ...status });
}
