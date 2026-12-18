import { TRPCError } from "@trpc/server";
import { z } from "zod";

import { requireRole } from "@/server/permissions/require-workspace";
import { resolveWorkspaceBySlug } from "@/server/workspaces/active-workspace";

/** The signed-in user as the permission layer takes it (Client API may not import Prisma). */
type PermissionUser = Parameters<typeof requireRole>[0];

export const workspaceSlugInput = z.object({
  workspaceSlug: z.string().min(2),
});

/**
 * Resolves a workspace by slug for the caller, or throws NOT_FOUND. Membership
 * is checked by `resolveWorkspaceBySlug` (returns null when the user has no
 * access); any role, VIEWER included, passes. Use it for reads only.
 */
export async function resolveWorkspaceOr404(slug: string, userId: string) {
  const resolved = await resolveWorkspaceBySlug(slug, userId);
  if (!resolved) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Workspace not found." });
  }
  return resolved.workspace;
}

/**
 * Like `resolveWorkspaceOr404`, for mutations: the caller must also hold at
 * least MEMBER, the role the web editor's server actions require. A VIEWER
 * gets FORBIDDEN.
 */
export async function resolveWorkspaceForWriteOr404(slug: string, user: PermissionUser) {
  const workspace = await resolveWorkspaceOr404(slug, user.id);
  await requireRole(user, workspace.id, "MEMBER");
  return workspace;
}
