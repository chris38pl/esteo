import { setRequestLocale } from "next-intl/server";

import type { Locale } from "@/lib/locale";
import { isLocale } from "@/lib/locale";
import { requireAuth } from "@/server/auth/require-auth";
import { canEditWorkspaceContent } from "@/server/permissions/require-workspace";
import { timed } from "@/server/request-timing";
import { inaccessibleWorkspaceHref } from "@/server/workspaces/inaccessible-workspace";
import { resolveWorkspaceBySlug } from "@/server/workspaces/active-workspace";
import { redirect } from "next/navigation";
import { loadEstimatesForListPage } from "@/features/estimates/server/list-estimates-page-data";
import { EstimatesListPanel } from "@/features/estimates/components/estimates-list-panel";
import { getEstimateRequestFormDataForWorkspace } from "@/features/estimate-requests/server/public-service";
import { getActivationProgress } from "@/features/activation/server/activation-progress";
import { dashboardBillingHref } from "@/lib/dashboard-routes";
import {
  deriveEstimateProcessingGate,
  getWorkspaceEntitlements,
} from "@/server/billing/entitlement-service";

export default async function EstimatesPage({
  params,
}: {
  params: Promise<{ locale: string; workspaceSlug: string }>;
}) {
  const { locale, workspaceSlug } = await params;
  const resolvedLocale: Locale = isLocale(locale) ? locale : "pl";

  setRequestLocale(resolvedLocale);

  const user = await requireAuth(resolvedLocale);
  const resolved = await resolveWorkspaceBySlug(workspaceSlug, user.id);

  if (!resolved) {
    redirect(await inaccessibleWorkspaceHref(resolvedLocale, workspaceSlug, user.id));
  }

  const workspaceId = resolved.workspace.id;

  const isOwner = resolved.workspace.ownerId === user.id;

  const [estimates, createFormData, entitlements, activationProgress, canEdit] = await timed("page.data", () => Promise.all([
    loadEstimatesForListPage(workspaceId, resolvedLocale),
    getEstimateRequestFormDataForWorkspace({
      workspaceId,
      locale: resolvedLocale,
    }),
    getWorkspaceEntitlements(workspaceId),
    isOwner
      ? getActivationProgress({
          workspaceId,
          ownerId: resolved.workspace.ownerId,
          userId: user.id,
          industry: resolved.workspace.industry,
        })
      : Promise.resolve(null),
    // VIEWERs cannot create estimates (the server requires MEMBER).
    canEditWorkspaceContent(user, workspaceId),
  ]));

  const processingGate = deriveEstimateProcessingGate(entitlements);
  const createEstimateGate = {
    allowed: processingGate.allowed,
    reason: processingGate.allowed ? undefined : processingGate.reason,
    estimatesThisMonth: entitlements.usage.estimatesThisMonth,
    maxEstimatesPerMonth: entitlements.limits.maxEstimatesPerMonth,
  };
  const billingHref = isOwner ? dashboardBillingHref(resolvedLocale, workspaceSlug) : null;

  if (!createFormData) {
    redirect(`/${resolvedLocale}/dashboard`);
  }

  return (
    <EstimatesListPanel
      estimates={estimates}
      createFormData={createFormData}
      createEstimateGate={createEstimateGate}
      billingHref={billingHref}
      workspaceId={resolved.workspace.id}
      workspaceSlug={workspaceSlug}
      locale={resolvedLocale}
      activationProgress={activationProgress}
      canEdit={canEdit}
    />
  );
}
