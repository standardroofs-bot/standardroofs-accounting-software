import { NextResponse } from "next/server";
import { UserRole } from "@prisma/client";
import { getCurrentUserSession, hasModulePermission, isEffectiveSuperAdmin, ModuleKey, SessionPayload } from "@/lib/auth";
import { getActiveTenantContext } from "@/lib/tenant";
import { enforceTrialWriteAccess } from "@/lib/trial";

export type RbacAction =
  | "VIEW"
  | "CREATE"
  | "EDIT"
  | "DELETE"
  | "APPROVE"
  | "POST"
  | "REVERSE"
  | "EXPORT"
  | "BACKUP_RESTORE";

function mapActionToModulePerm(action: RbacAction): "view" | "create" | "edit" | "approve" {
  switch (action) {
    case "VIEW":
    case "EXPORT":
      return "view";
    case "CREATE":
      return "create";
    case "EDIT":
    case "DELETE":
      return "edit";
    case "APPROVE":
    case "POST":
    case "REVERSE":
    case "BACKUP_RESTORE":
      return "approve";
  }
}

export async function requireAuthorizedSession(
  module: ModuleKey,
  action: RbacAction
): Promise<{ session: SessionPayload; error?: never } | { session?: never; error: NextResponse }> {
  const session = await getCurrentUserSession();
  if (!session) {
    return {
      error: NextResponse.json(
        { success: false, error: "Authentication required. Please log in." },
        { status: 401 }
      ),
    };
  }

  if (action === "BACKUP_RESTORE" && !isEffectiveSuperAdmin(session.role, session.email)) {
    return {
      error: NextResponse.json(
        { success: false, error: "Forbidden: Full backup & restore is restricted to SUPER_ADMIN." },
        { status: 403 }
      ),
    };
  }

  const permKey = mapActionToModulePerm(action);
  if (!hasModulePermission(session, module, permKey)) {
    return {
      error: NextResponse.json(
        {
          success: false,
          error: `Forbidden: Missing '${action}' permission for module '${module}'.`,
        },
        { status: 403 }
      ),
    };
  }

  if (action !== "VIEW" && action !== "EXPORT") {
    const tenant = await getActiveTenantContext();
    if (!tenant.companyId) {
      return {
        error: NextResponse.json(
          { success: false, error: "Forbidden: No active company workspace." },
          { status: 403 }
        ),
      };
    }
    const trialBlock = await enforceTrialWriteAccess(tenant.companyId);
    if (trialBlock) {
      return { error: trialBlock };
    }
  }

  return { session };
}

export function enforceMakerChecker(
  createdById: string | null | undefined,
  actor: SessionPayload,
  entityLabel = "transaction"
): NextResponse | null {
  if (createdById && createdById === actor.userId && !isEffectiveSuperAdmin(actor.role, actor.email)) {
    return NextResponse.json(
      {
        success: false,
        error: `Maker-Checker Violation: You cannot approve, post, or reverse your own ${entityLabel}.`,
      },
      { status: 403 }
    );
  }
  return null;
}
