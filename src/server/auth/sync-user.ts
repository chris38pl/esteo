import { auth, clerkClient, currentUser } from "@clerk/nextjs/server";
import { isClerkAPIResponseError } from "@clerk/nextjs/errors";
import type { AvatarSource, User } from "@prisma/client";
import { cache } from "react";

import { prisma } from "@/db/client";
import { isAvatarPreset, pickDefaultAvatarPreset } from "@/lib/avatars/user-avatar-presets";
import { isUniqueConstraintError } from "@/lib/database/is-unique-constraint-error";
import { resolveUserDisplayName } from "@/server/auth/resolve-user-display-name";
import { runAfterResponse } from "@/server/after-response";
import { throwIfDatabaseUnavailable } from "@/server/db/log-database-unavailable";

function getPrimaryEmail(
  clerkUser: NonNullable<Awaited<ReturnType<typeof currentUser>>>,
): string {
  const primary = clerkUser.emailAddresses.find(
    (entry) => entry.id === clerkUser.primaryEmailAddressId,
  );

  return primary?.emailAddress ?? clerkUser.emailAddresses[0]?.emailAddress ?? "";
}

function resolveAvatarFields(
  clerkUser: NonNullable<Awaited<ReturnType<typeof currentUser>>>,
  existing: {
    avatarPreset: string | null | undefined;
    avatarSource: AvatarSource | undefined;
  } | null,
): {
  avatarUrl: string | null;
  avatarPreset: string | null;
  avatarSource: AvatarSource;
} {
  const existingPreset = isAvatarPreset(existing?.avatarPreset) ? existing.avatarPreset : null;
  const existingSource = existing?.avatarSource;

  if (existingSource === "PRESET" && existingPreset) {
    return {
      avatarUrl: null,
      avatarPreset: existingPreset,
      avatarSource: "PRESET",
    };
  }

  if (clerkUser.hasImage) {
    return {
      avatarUrl: clerkUser.imageUrl ?? null,
      avatarPreset: null,
      avatarSource: "CLERK",
    };
  }

  const preset = existingPreset ?? pickDefaultAvatarPreset(clerkUser.id);

  return {
    avatarUrl: null,
    avatarPreset: preset,
    avatarSource: "PRESET",
  };
}

async function syncUserRecord(input: {
  clerkUser: NonNullable<Awaited<ReturnType<typeof currentUser>>>;
  email: string;
  name: string | null;
}): Promise<User | null> {
  const { clerkUser, email, name } = input;

  const existingByClerkId = await prisma.user.findUnique({
    where: { clerkId: clerkUser.id },
    select: { id: true, avatarPreset: true, avatarSource: true, deletedAt: true },
  });

  if (existingByClerkId?.deletedAt) {
    return null;
  }

  const avatarFields = resolveAvatarFields(clerkUser, existingByClerkId);

  if (existingByClerkId) {
    return prisma.user.update({
      where: { id: existingByClerkId.id },
      data: {
        email,
        name,
        ...avatarFields,
      },
    });
  }

  const existingByEmail = await prisma.user.findUnique({
    where: { email },
    select: { id: true, avatarPreset: true, avatarSource: true, deletedAt: true },
  });

  if (existingByEmail) {
    if (existingByEmail.deletedAt) {
      return null;
    }

    // Same email, new Clerk user id — re-link after dev re-registration or auth path change.
    const relinkAvatarFields = resolveAvatarFields(clerkUser, existingByEmail);
    return prisma.user.update({
      where: { id: existingByEmail.id },
      data: {
        clerkId: clerkUser.id,
        name,
        ...relinkAvatarFields,
      },
    });
  }

  try {
    return await prisma.user.create({
      data: {
        clerkId: clerkUser.id,
        email,
        name,
        ...avatarFields,
      },
    });
  } catch (error) {
    if (!isUniqueConstraintError(error)) {
      throw error;
    }

    const racedUser = await prisma.user.findFirst({
      where: {
        OR: [{ clerkId: clerkUser.id }, { email }],
      },
      select: { id: true, avatarPreset: true, avatarSource: true, deletedAt: true },
    });

    if (!racedUser || racedUser.deletedAt) {
      throw error;
    }

    const racedAvatarFields = resolveAvatarFields(clerkUser, racedUser);
    return prisma.user.update({
      where: { id: racedUser.id },
      data: {
        clerkId: clerkUser.id,
        email,
        name,
        ...racedAvatarFields,
      },
    });
  }
}

type ClerkUser = NonNullable<Awaited<ReturnType<typeof currentUser>>>;

/** How often one server instance re-reads a signed-in user's profile from Clerk. */
const PROFILE_REFRESH_INTERVAL_MS = 60_000;
const MAX_TRACKED_PROFILE_REFRESHES = 5_000;
const lastProfileRefreshAt = new Map<string, number>();

function isClerkUserNotFound(error: unknown): boolean {
  return (
    isClerkAPIResponseError(error) &&
    (error.status === 404 || error.errors?.[0]?.code === "resource_not_found")
  );
}

async function linkPendingTransfers(userId: string, email: string): Promise<void> {
  const { linkPendingTransfersToUser } = await import(
    "@/features/workspaces/server/ownership-transfer"
  );
  await linkPendingTransfersToUser(userId, email);
}

/**
 * First visit, or a Clerk id the database does not know yet: read the user from Clerk,
 * then create the row or relink it by email.
 */
async function createOrRelinkFromClerk(): Promise<User | null> {
  let clerkUser: Awaited<ReturnType<typeof currentUser>>;
  try {
    clerkUser = await currentUser();
  } catch (error) {
    if (isClerkUserNotFound(error)) {
      return null;
    }
    throw error;
  }

  if (!clerkUser) {
    return null;
  }

  const email = getPrimaryEmail(clerkUser);

  if (!email) {
    throw new Error("Clerk user is missing a primary email address.");
  }

  const name = resolveUserDisplayName(clerkUser);

  try {
    const user = await syncUserRecord({ clerkUser, email, name });

    if (!user) {
      return null;
    }

    await linkPendingTransfers(user.id, email);

    // Billing is provisioned per workspace at creation time, not per user at login.
    return user;
  } catch (error) {
    throwIfDatabaseUnavailable(error, "syncUserFromClerk");
  }
}

/**
 * Brings email, name and avatar in line with Clerk, writing only when something differs.
 * Runs after the response, so a profile change shows from the next request on.
 */
async function refreshUserFromClerk(user: User, clerkId: string): Promise<void> {
  const client = await clerkClient();

  let clerkUser: ClerkUser;
  try {
    clerkUser = await client.users.getUser(clerkId);
  } catch (error) {
    if (isClerkUserNotFound(error)) {
      return;
    }
    throw error;
  }

  const email = getPrimaryEmail(clerkUser);
  if (!email) {
    return;
  }

  const name = resolveUserDisplayName(clerkUser);
  const avatarFields = resolveAvatarFields(clerkUser, user);
  const changed =
    user.email !== email ||
    user.name !== name ||
    user.avatarUrl !== avatarFields.avatarUrl ||
    user.avatarPreset !== avatarFields.avatarPreset ||
    user.avatarSource !== avatarFields.avatarSource;

  if (changed) {
    await prisma.user.update({
      where: { id: user.id },
      data: { email, name, ...avatarFields },
    });
  }

  await linkPendingTransfers(user.id, email);
}

function scheduleProfileRefresh(user: User, clerkId: string): void {
  const now = Date.now();
  const last = lastProfileRefreshAt.get(clerkId);
  if (last !== undefined && now - last < PROFILE_REFRESH_INTERVAL_MS) {
    return;
  }

  if (lastProfileRefreshAt.size >= MAX_TRACKED_PROFILE_REFRESHES) {
    lastProfileRefreshAt.clear();
  }
  lastProfileRefreshAt.set(clerkId, now);

  runAfterResponse("refreshUserFromClerk", () => refreshUserFromClerk(user, clerkId));
}

/**
 * Resolves the signed-in user from the session token, without calling the Clerk API.
 * Clerk is read only for a user the database does not know yet; known users are
 * refreshed from Clerk after the response.
 */
export const syncUserFromClerk = cache(async (): Promise<User | null> => {
  const { userId: clerkId } = await auth();

  if (!clerkId) {
    return null;
  }

  let user: User | null;
  try {
    user = await prisma.user.findUnique({ where: { clerkId } });
  } catch (error) {
    throwIfDatabaseUnavailable(error, "syncUserFromClerk");
  }

  if (!user) {
    return createOrRelinkFromClerk();
  }

  if (user.deletedAt) {
    return null;
  }

  scheduleProfileRefresh(user, clerkId);
  return user;
});
