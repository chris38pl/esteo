import type { PlatformRole, User, WorkspaceMember } from "@prisma/client";

import { prisma } from "@/db/client";
import { PermissionError } from "@/server/permissions/errors";
import { hasMinimumRole } from "@/server/permissions/roles";
import { createWorkspaceAccessSuspendedError } from "@/server/permissions/workspace-access-suspended-error";

export type WorkspaceContext = {
  user: User;
  membership: WorkspaceMember;
};

export function isPlatformAdmin(user: User): boolean {
  return user.platformRole === ("PLATFORM_ADMIN" satisfies PlatformRole);
}

export function isQaTester(user: User): boolean {
  return user.platformRole === ("QA_TESTER" satisfies PlatformRole);
}

export function hasProductPlatformRole(user: User): boolean {
  return user.platformRole !== ("NONE" satisfies PlatformRole);
}

export function canAccessIssueTriage(user: User): boolean {
  return isPlatformAdmin(user) || isQaTester(user);
}

export async function getWorkspaceMembership(
  userId: string,
  workspaceId: string,
): Promise<WorkspaceMember | null> {
  return prisma.workspaceMember.findFirst({
    where: {
      userId,
      workspaceId,
      deletedAt: null,
      workspace: { deletedAt: null },
    },
  });
}

export async function requireWorkspace(
  user: User,
  workspaceId: string,
): Promise<WorkspaceContext> {
  if (isPlatformAdmin(user)) {
    const workspace = await prisma.workspace.findFirst({
      where: { id: workspaceId, deletedAt: null },
    });

    if (!workspace) {
      throw new PermissionError("Workspace not found.", "workspace_not_found");
    }

    const membership = await getWorkspaceMembership(user.id, workspaceId);

    // A real membership must not downgrade browse access. Platform admins are
    // invited into customer workspaces as MEMBER; that row used to fail
    // requireRole(OWNER) and bounce configuration/settings to estimates.
    if (membership && hasMinimumRole(membership.role, "OWNER")) {
      return { user, membership };
    }

    return {
      user,
      membership: {
        id: "platform-admin",
        workspaceId,
        userId: user.id,
        role: "OWNER",
        state: "ACTIVE",
        suspendedReason: null,
        suspendedAt: null,
        invitedById: null,
        deletedAt: null,
        createdAt: membership?.createdAt ?? new Date(),
        updatedAt: membership?.updatedAt ?? new Date(),
      },
    };
  }

  const workspace = await prisma.workspace.findFirst({
    where: { id: workspaceId, deletedAt: null },
  });

  if (!workspace) {
    throw new PermissionError("Workspace not found.", "workspace_not_found");
  }

  if (workspace.ownerId === user.id) {
    const membership = await getWorkspaceMembership(user.id, workspaceId);

    if (membership) {
      return { user, membership };
    }

    return {
      user,
      membership: {
        id: "workspace-owner",
        workspaceId,
        userId: user.id,
        role: "OWNER",
        state: "ACTIVE",
        suspendedReason: null,
        suspendedAt: null,
        invitedById: null,
        deletedAt: null,
        createdAt: workspace.createdAt,
        updatedAt: workspace.updatedAt,
      },
    };
  }

  const membership = await getWorkspaceMembership(user.id, workspaceId);

  if (!membership) {
    throw new PermissionError("You are not a member of this workspace.", "not_member");
  }

  // Seat overage and unpaid workspaces suspend members (seat-overage.ts); the
  // row stays so they can be reactivated, but they lose access until then.
  // Workspace pages send them to a page that says why (inaccessible-workspace.ts).
  if (membership.state !== "ACTIVE") {
    throw await createWorkspaceAccessSuspendedError({
      workspaceId,
      workspaceLocale: workspace.defaultLocale,
      reason: membership.suspendedReason,
    });
  }

  return { user, membership };
}

export async function requireRole(
  user: User,
  workspaceId: string,
  minimumRole: WorkspaceMember["role"],
): Promise<WorkspaceContext> {
  const context = await requireWorkspace(user, workspaceId);

  if (!hasMinimumRole(context.membership.role, minimumRole)) {
    throw new PermissionError(
      "Insufficient workspace permissions.",
      context.membership.role === "VIEWER" ? "view_only" : "insufficient_role",
    );
  }

  return context;
}

/**
 * True when the user may change workspace content (estimates, requests, payments): MEMBER or
 * higher, the role the write actions require. Owners and platform admins count as OWNER.
 * Pages use it to hide controls a VIEWER cannot use.
 */
export async function canEditWorkspaceContent(user: User, workspaceId: string): Promise<boolean> {
  const { membership } = await requireWorkspace(user, workspaceId);
  return hasMinimumRole(membership.role, "MEMBER");
}

/** Exclude platform admins from workspace member listings shown in UI (owner always shown). */
export function filterWorkspaceMembersForUi<
  T extends { user: { platformRole: PlatformRole }; role: WorkspaceMember["role"] },
>(members: T[]): T[] {
  return members.filter(
    (member) => member.role === "OWNER" || member.user.platformRole !== "PLATFORM_ADMIN",
  );
}
