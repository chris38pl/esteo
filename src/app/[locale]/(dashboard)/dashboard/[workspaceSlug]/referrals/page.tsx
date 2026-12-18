import { redirect } from "next/navigation";
import { setRequestLocale } from "next-intl/server";

import { PartnerProgramPanel } from "@/features/referrals/components/partner-program-panel";
import { getPartnerProgramPageData } from "@/features/referrals/server/get-partner-program-page-data";
import { dashboardEstimatesHref } from "@/lib/dashboard-routes";
import { dashboardPageNarrowClass } from "@/lib/dashboard-page-layout";
import type { Locale } from "@/lib/locale";
import { isLocale } from "@/lib/locale";
import { requireAuth } from "@/server/auth/require-auth";
import { inaccessibleWorkspaceHref } from "@/server/workspaces/inaccessible-workspace";
import { isPlatformAdmin } from "@/server/permissions/require-workspace";
import { resolveWorkspaceBySlug } from "@/server/workspaces/active-workspace";

export default async function PartnerProgramPage({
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

  const isOwner = resolved.workspace.ownerId === user.id || isPlatformAdmin(user);
  if (!isOwner) {
    redirect(dashboardEstimatesHref(resolvedLocale, resolved.canonicalSlug));
  }

  const data = await getPartnerProgramPageData({
    ownerUserId: user.id,
    contextWorkspaceId: resolved.workspace.id,
  });

  return (
    <div className={dashboardPageNarrowClass}>
      <PartnerProgramPanel
        locale={resolvedLocale}
        workspaceId={resolved.workspace.id}
        workspaceSlug={resolved.canonicalSlug}
        data={data}
      />
    </div>
  );
}
