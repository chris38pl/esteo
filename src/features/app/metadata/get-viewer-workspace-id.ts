import "server-only";

import { syncUserFromClerk } from "@/server/auth/sync-user";
import { resolveWorkspaceBySlug } from "@/server/workspaces/active-workspace";

/**
 * The workspace id behind a URL slug, or null when the viewer has no access to it.
 *
 * Page titles must use it: generateMetadata runs even when the page itself redirects,
 * so a title read by slug alone would show another company's client name. Both lookups
 * are cached per request, so the page does not pay for them twice.
 */
export async function getViewerWorkspaceId(workspaceSlug: string): Promise<string | null> {
  const user = await syncUserFromClerk();
  if (!user) {
    return null;
  }

  const resolved = await resolveWorkspaceBySlug(workspaceSlug, user.id);
  return resolved?.workspace.id ?? null;
}
