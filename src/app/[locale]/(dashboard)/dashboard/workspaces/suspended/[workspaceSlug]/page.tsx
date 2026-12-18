import { redirect } from "next/navigation";
import { setRequestLocale } from "next-intl/server";

import { ClientMessages } from "@/components/i18n/client-messages";
import {
  SuspendedWorkspaceAccess,
  type SuspendedWorkspaceAccessView,
} from "@/features/workspaces/components/suspended-workspace-access";
import { getAccessibleWorkspaces } from "@/features/workspaces/server/accessible-workspaces";
import { hasPendingInboxItems } from "@/features/workspaces/server/inbox-state";
import { findSuspendedMembershipBySlug } from "@/features/workspaces/server/suspended-membership";
import { resolveRequestLocale } from "@/i18n/request-locale";
import { dashboardEstimatesHref, dashboardSuspendedAccessHref } from "@/lib/dashboard-routes";
import type { Locale } from "@/lib/locale";
import { requireAuth } from "@/server/auth/require-auth";
import {
  resolveActiveWorkspace,
  resolveWorkspaceBySlug,
} from "@/server/workspaces/active-workspace";
import { incomingInvitationsPath, onboardingPath } from "@/server/workspaces/dashboard-route";

/**
 * Shown instead of a workspace when the member's access there is suspended (seat overage,
 * unpaid plan). Workspace routes and /dashboard send suspended members here, and so do the
 * member_suspended_* notifications.
 */
export default async function SuspendedWorkspaceAccessPage({
  params,
}: {
  params: Promise<{ locale: string; workspaceSlug: string }>;
}) {
  const { locale: localeParam, workspaceSlug } = await params;
  const locale: Locale = await resolveRequestLocale(localeParam);

  setRequestLocale(locale);

  const user = await requireAuth(locale);

  // Access is back (reactivated, or an owner / platform admin): open the workspace.
  const resolved = await resolveWorkspaceBySlug(workspaceSlug, user.id);
  if (resolved) {
    redirect(dashboardEstimatesHref(locale, resolved.canonicalSlug));
  }

  const suspended = await findSuspendedMembershipBySlug(workspaceSlug, user.id);
  if (!suspended) {
    redirect(`/${locale}/dashboard`);
  }

  if (suspended.workspaceSlug !== workspaceSlug) {
    // Old slug (alias) after a rename: show the page under the current one.
    redirect(dashboardSuspendedAccessHref(locale, suspended.workspaceSlug));
  }

  const view: SuspendedWorkspaceAccessView = {
    workspaceName: suspended.workspaceName,
    reason: suspended.reason,
    ownerName: suspended.ownerName,
    ownerEmail: suspended.ownerEmail,
    ...(await resolveNextStep(locale, user.id, user.email)),
  };

  return (
    <ClientMessages locale={locale} scope="suspendedAccess">
      <SuspendedWorkspaceAccess view={view} />
    </ClientMessages>
  );
}

async function resolveNextStep(
  locale: Locale,
  userId: string,
  email: string,
): Promise<Pick<SuspendedWorkspaceAccessView, "nextStep" | "nextHref">> {
  const accessible = await getAccessibleWorkspaces(userId);

  if (accessible.length > 0) {
    const activeId = await resolveActiveWorkspace(userId);
    const target = accessible.find((workspace) => workspace.id === activeId) ?? accessible[0];
    return { nextStep: "workspaces", nextHref: dashboardEstimatesHref(locale, target.slug) };
  }

  if (await hasPendingInboxItems(email)) {
    return { nextStep: "invitations", nextHref: incomingInvitationsPath(locale) };
  }

  return { nextStep: "onboarding", nextHref: onboardingPath(locale) };
}
