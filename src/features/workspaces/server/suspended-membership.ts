import { cache } from "react";
import type { Prisma, WorkspaceMemberSuspendedReason } from "@prisma/client";

import { prisma } from "@/db/client";

/**
 * A membership that still exists but is locked (seat overage, unpaid workspace). The member keeps
 * the row so the owner can restore access; until then requireWorkspace refuses them.
 */
export type SuspendedWorkspaceMembership = {
  workspaceId: string;
  workspaceName: string;
  workspaceSlug: string;
  reason: WorkspaceMemberSuspendedReason | null;
  suspendedAt: Date | null;
  ownerName: string | null;
  ownerEmail: string | null;
};

const suspendedMembershipSelect = {
  suspendedReason: true,
  suspendedAt: true,
  workspace: {
    select: {
      id: true,
      name: true,
      slug: true,
      owner: { select: { name: true, email: true, deletedAt: true } },
    },
  },
} satisfies Prisma.WorkspaceMemberSelect;

type SuspendedMembershipRow = Prisma.WorkspaceMemberGetPayload<{
  select: typeof suspendedMembershipSelect;
}>;

function toSuspendedMembership(row: SuspendedMembershipRow): SuspendedWorkspaceMembership {
  const owner = row.workspace.owner;
  const ownerActive = owner && !owner.deletedAt;

  return {
    workspaceId: row.workspace.id,
    workspaceName: row.workspace.name,
    workspaceSlug: row.workspace.slug,
    reason: row.suspendedReason,
    suspendedAt: row.suspendedAt,
    ownerName: ownerActive ? owner.name?.trim() || null : null,
    ownerEmail: ownerActive ? owner.email : null,
  };
}

function suspendedMembershipWhere(userId: string): Prisma.WorkspaceMemberWhereInput {
  return {
    userId,
    deletedAt: null,
    state: "SUSPENDED",
    role: { not: "OWNER" },
    workspace: { deletedAt: null },
  };
}

/**
 * The user's suspended membership in the workspace a URL slug points to (its current slug or an
 * old alias). Null when the user is not suspended there. Memoized per request: layouts and pages
 * of the same workspace route share one query.
 */
export const findSuspendedMembershipBySlug = cache(
  async (slug: string, userId: string): Promise<SuspendedWorkspaceMembership | null> => {
    const row = await prisma.workspaceMember.findFirst({
      where: {
        ...suspendedMembershipWhere(userId),
        workspace: {
          deletedAt: null,
          OR: [{ slug }, { slugAliases: { some: { slug } } }],
        },
      },
      select: suspendedMembershipSelect,
    });

    return row ? toSuspendedMembership(row) : null;
  },
);

/** The user's most recently suspended membership, for users who have no workspace they can open. */
export const findLatestSuspendedMembership = cache(
  async (userId: string): Promise<SuspendedWorkspaceMembership | null> => {
    const row = await prisma.workspaceMember.findFirst({
      where: suspendedMembershipWhere(userId),
      orderBy: [{ suspendedAt: { sort: "desc", nulls: "last" } }, { updatedAt: "desc" }],
      select: suspendedMembershipSelect,
    });

    return row ? toSuspendedMembership(row) : null;
  },
);
