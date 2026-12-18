import { findSuspendedMembershipBySlug } from "@/features/workspaces/server/suspended-membership";
import { dashboardSuspendedAccessHref } from "@/lib/dashboard-routes";
import type { Locale } from "@/lib/locale";

/**
 * Where to send a user who opened a workspace URL they cannot access.
 *
 * A suspended member goes to the page that says why (seat overage, unpaid plan) and who can
 * restore access. Anyone else goes to /dashboard, which picks one of their own workspaces.
 *
 * Every layout and page under /dashboard/[workspaceSlug] that redirects on a missing workspace
 * must use this: layouts and pages render in parallel, so whichever redirect runs first wins.
 */
export async function inaccessibleWorkspaceHref(
  locale: Locale,
  workspaceSlug: string,
  userId: string,
): Promise<string> {
  const suspended = await findSuspendedMembershipBySlug(workspaceSlug, userId);

  if (suspended) {
    return dashboardSuspendedAccessHref(locale, suspended.workspaceSlug);
  }

  return `/${locale}/dashboard`;
}
