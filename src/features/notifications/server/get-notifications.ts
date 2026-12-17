import "server-only";

import { cache } from "react";

import {
  countNotificationsForUser,
  listNotificationsForUser,
  markNotificationReadForUser,
} from "@/features/notifications/server/notification-repository";
import { reconcileStaleInvitationNotifications } from "@/features/notifications/server/reconcile-invitation-notifications";
import { runAfterResponse } from "@/server/after-response";

/**
 * Counts only. Stale invitation notifications are reconciled when the panel opens
 * (`fetchNotificationPanelAction`) and after a dashboard response
 * (`reconcileInvitationNotificationsAfterResponse`).
 */
export const getNotificationCounts = cache(async (userId: string) => {
  return countNotificationsForUser(userId);
});

/** Resolves notifications for invitations that are no longer pending, without delaying the page. */
export function reconcileInvitationNotificationsAfterResponse(userId: string): void {
  runAfterResponse("reconcileStaleInvitationNotifications", () =>
    reconcileStaleInvitationNotifications(userId),
  );
}

export async function getNotificationsList(input: {
  userId: string;
  actionRequiredOnly?: boolean;
  cursor?: string;
  limit?: number;
}) {
  return listNotificationsForUser(input);
}

export async function markNotificationAsRead(userId: string, notificationId: string) {
  return markNotificationReadForUser(userId, notificationId);
}
