import type { WorkspaceMemberSuspendedReason } from "@prisma/client";

import { prisma } from "@/db/client";
import { resolveAddonDeltas } from "@/server/billing/addon-catalog";
import { loadWorkspaceEffectiveStatus } from "@/server/billing/effective-status";
import { getSeatUsage } from "@/server/billing/entitlement-service";
import { resolvePlanLimits } from "@/server/billing/plan-catalog";

type SeatLimitContext = {
  seatLimit: number | null;
  used: number;
  reserved: number;
};

type MemberRef = { id: string; userId: string };

async function loadSeatLimitContext(workspaceId: string): Promise<SeatLimitContext | null> {
  const workspace = await prisma.workspace.findUnique({
    where: { id: workspaceId, deletedAt: null },
    select: {
      billingAccount: {
        select: { subscription: { select: { plan: true, planVersion: true } } },
      },
      workspaceAddons: {
        where: { status: "ACTIVE", quantity: { gt: 0 } },
        select: { addonKey: true, quantity: true },
      },
    },
  });

  if (!workspace) {
    return null;
  }

  const sub = workspace.billingAccount?.subscription;
  const plan = sub?.plan ?? "FREE";
  const limits = resolvePlanLimits(plan, sub?.planVersion ?? null);
  // Seat packs count, as they do for invitations (getWorkspaceEntitlements): a paid seat must
  // never suspend a member.
  const seatLimit =
    limits.maxInvitedSeats === null
      ? null
      : limits.maxInvitedSeats + resolveAddonDeltas(plan, workspace.workspaceAddons).extraInvitedSeats;
  const seats = await getSeatUsage(workspaceId);

  return {
    seatLimit,
    used: seats.used,
    reserved: seats.reserved,
  };
}

/**
 * Suspends the given members, one conditional write each inside one transaction. Returns the
 * users this call actually moved from ACTIVE, so a concurrent run never notifies them twice.
 */
async function suspendMembers(
  members: MemberRef[],
  reason: Extract<WorkspaceMemberSuspendedReason, "SEAT_OVERAGE" | "UNPAID">,
  suspendedAt: Date,
): Promise<string[]> {
  if (members.length === 0) {
    return [];
  }

  const results = await prisma.$transaction(
    members.map((member) =>
      prisma.workspaceMember.updateMany({
        where: { id: member.id, state: "ACTIVE", deletedAt: null },
        data: { state: "SUSPENDED", suspendedReason: reason, suspendedAt },
      }),
    ),
  );

  return members.filter((_, index) => results[index]?.count === 1).map((m) => m.userId);
}

/** Reactivates the given members; returns the users this call actually moved from SUSPENDED. */
async function reactivateMembers(members: MemberRef[]): Promise<string[]> {
  if (members.length === 0) {
    return [];
  }

  const results = await prisma.$transaction(
    members.map((member) =>
      prisma.workspaceMember.updateMany({
        where: { id: member.id, state: "SUSPENDED", deletedAt: null },
        data: { state: "ACTIVE", suspendedReason: null, suspendedAt: null },
      }),
    ),
  );

  return members.filter((_, index) => results[index]?.count === 1).map((m) => m.userId);
}

type NotificationHelpers = typeof import("@/features/notifications/server/notification-emit-helpers");

/**
 * Billing must not fail because a notification did. Loaded lazily: the helpers are server-only
 * and this module is also imported by billing scripts.
 */
async function notifyMembershipChange(
  run: (helpers: NotificationHelpers) => Promise<void>,
): Promise<void> {
  try {
    await run(await import("@/features/notifications/server/notification-emit-helpers"));
  } catch (error) {
    console.error("[seat-overage] membership notification failed", error);
  }
}

/**
 * After a plan downgrade or cancellation, suspend the most-recently-added non-owner members (LIFO)
 * until the workspace is within its seat limit. Excess pending invitations move to ON_HOLD.
 */
export async function reconcileSeatsAfterPlanChange(workspaceId: string): Promise<void> {
  const ctx = await loadSeatLimitContext(workspaceId);
  if (!ctx) {
    return;
  }

  const occupied = ctx.used + ctx.reserved;
  if (ctx.seatLimit === null || occupied <= ctx.seatLimit) {
    await reactivateSuspendedMembersWithinLimit(workspaceId, ctx.seatLimit);
    return;
  }

  // An expired workspace suspends every member as UNPAID right after this runs
  // (suspendMembersOnWorkspaceExpired). A seat reason would point them at the wrong fix.
  if ((await loadWorkspaceEffectiveStatus(workspaceId)) === "EXPIRED") {
    await holdExcessPendingInvitations(workspaceId, ctx.seatLimit);
    return;
  }

  const overBy = occupied - ctx.seatLimit;

  const activeMembers = await prisma.workspaceMember.findMany({
    where: {
      workspaceId,
      deletedAt: null,
      state: "ACTIVE",
      role: { not: "OWNER" },
    },
    orderBy: { createdAt: "desc" },
    select: { id: true, userId: true },
  });

  const toSuspend = activeMembers.slice(0, Math.min(overBy, activeMembers.length));
  const suspendedAt = new Date();
  const suspendedUserIds = await suspendMembers(toSuspend, "SEAT_OVERAGE", suspendedAt);

  await notifyMembershipChange((helpers) =>
    helpers.notifyMembersSuspended({
      workspaceId,
      userIds: suspendedUserIds,
      reason: "SEAT_OVERAGE",
      suspendedAt,
    }),
  );

  await holdExcessPendingInvitations(workspaceId, ctx.seatLimit);
}

/**
 * Reactivates suspended members (oldest first) while seats are free: after an upgrade, a bought
 * seat pack or a freed seat. Members suspended because the plan expired (UNPAID) come back only
 * once the workspace is paid again. `seatLimit` null means unlimited seats.
 */
export async function reactivateSuspendedMembersWithinLimit(
  workspaceId: string,
  seatLimit: number | null,
): Promise<void> {
  const [activeNonOwner, pendingInvites, effectiveStatus] = await Promise.all([
    prisma.workspaceMember.count({
      where: {
        workspaceId,
        deletedAt: null,
        state: "ACTIVE",
        role: { not: "OWNER" },
      },
    }),
    prisma.workspaceInvitation.count({
      where: { workspaceId, status: "PENDING" },
    }),
    loadWorkspaceEffectiveStatus(workspaceId),
  ]);

  const slotsLeft =
    seatLimit === null ? null : Math.max(0, seatLimit - activeNonOwner - pendingInvites);
  if (slotsLeft === 0) {
    return;
  }

  const reasons: WorkspaceMemberSuspendedReason[] =
    effectiveStatus === "ACTIVE" ? ["SEAT_OVERAGE", "UNPAID"] : ["SEAT_OVERAGE"];

  const suspended = await prisma.workspaceMember.findMany({
    where: {
      workspaceId,
      deletedAt: null,
      state: "SUSPENDED",
      suspendedReason: { in: reasons },
      role: { not: "OWNER" },
    },
    orderBy: { createdAt: "asc" },
    ...(slotsLeft === null ? {} : { take: slotsLeft }),
    select: { id: true, userId: true },
  });

  const reactivatedUserIds = await reactivateMembers(suspended);

  await notifyMembershipChange((helpers) =>
    helpers.notifyMembersReactivated({
      workspaceId,
      userIds: reactivatedUserIds,
      reactivatedAt: new Date(),
    }),
  );

  if (seatLimit !== null) {
    await releaseOnHoldInvitationsWithinLimit(workspaceId, seatLimit);
  }
}

async function holdExcessPendingInvitations(
  workspaceId: string,
  seatLimit: number,
): Promise<void> {
  const activeNonOwner = await prisma.workspaceMember.count({
    where: {
      workspaceId,
      deletedAt: null,
      state: "ACTIVE",
      role: { not: "OWNER" },
    },
  });

  const slotsForInvites = Math.max(0, seatLimit - activeNonOwner);
  const pending = await prisma.workspaceInvitation.findMany({
    where: { workspaceId, status: "PENDING" },
    orderBy: { createdAt: "asc" },
    select: { id: true },
  });

  const toHold = pending.slice(slotsForInvites);
  if (toHold.length === 0) {
    return;
  }

  await prisma.workspaceInvitation.updateMany({
    where: { id: { in: toHold.map((i) => i.id) } },
    data: { status: "ON_HOLD" },
  });
}

async function releaseOnHoldInvitationsWithinLimit(
  workspaceId: string,
  seatLimit: number,
): Promise<void> {
  const activeNonOwner = await prisma.workspaceMember.count({
    where: {
      workspaceId,
      deletedAt: null,
      state: "ACTIVE",
      role: { not: "OWNER" },
    },
  });

  const pending = await prisma.workspaceInvitation.count({
    where: { workspaceId, status: "PENDING" },
  });

  const slotsLeft = Math.max(0, seatLimit - activeNonOwner - pending);
  if (slotsLeft === 0) {
    return;
  }

  const onHold = await prisma.workspaceInvitation.findMany({
    where: { workspaceId, status: "ON_HOLD" },
    orderBy: { createdAt: "asc" },
    take: slotsLeft,
    select: { id: true },
  });

  if (onHold.length > 0) {
    await prisma.workspaceInvitation.updateMany({
      where: { id: { in: onHold.map((i) => i.id) } },
      data: { status: "PENDING" },
    });
  }
}

/** When a workspace expires, suspend all non-owner members (data retained). */
export async function suspendMembersOnWorkspaceExpired(workspaceId: string): Promise<void> {
  const activeMembers = await prisma.workspaceMember.findMany({
    where: {
      workspaceId,
      deletedAt: null,
      state: "ACTIVE",
      role: { not: "OWNER" },
    },
    select: { id: true, userId: true },
  });

  const suspendedAt = new Date();
  const suspendedUserIds = await suspendMembers(activeMembers, "UNPAID", suspendedAt);

  await prisma.workspaceInvitation.updateMany({
    where: { workspaceId, status: { in: ["PENDING", "ON_HOLD"] } },
    data: { status: "ON_HOLD" },
  });

  await notifyMembershipChange((helpers) =>
    helpers.notifyMembersSuspended({
      workspaceId,
      userIds: suspendedUserIds,
      reason: "UNPAID",
      suspendedAt,
    }),
  );
}

export function isSeatOverLimit(ctx: SeatLimitContext): boolean {
  if (ctx.seatLimit === null) {
    return false;
  }
  return ctx.used + ctx.reserved > ctx.seatLimit;
}

export async function getSeatOverageState(workspaceId: string): Promise<{
  isOverLimit: boolean;
  seatLimit: number | null;
  used: number;
  reserved: number;
}> {
  const ctx = await loadSeatLimitContext(workspaceId);
  if (!ctx) {
    return { isOverLimit: false, seatLimit: null, used: 0, reserved: 0 };
  }

  return {
    isOverLimit: isSeatOverLimit(ctx),
    seatLimit: ctx.seatLimit,
    used: ctx.used,
    reserved: ctx.reserved,
  };
}
