"use server";

import "server-only";

import { prisma } from "@/db/client";
import { parseRequestAttachmentRecords } from "@/features/attachments/lib/request-attachment-metadata";
import { getStorageProvider } from "@/features/attachments/server/storage";
import type { Locale } from "@/lib/locale";
import { requireAuth } from "@/server/auth/require-auth";
import { PermissionError } from "@/server/permissions/errors";
import { requireRole } from "@/server/permissions/require-workspace";

type ActionResult<T> = { success: true; data: T } | { success: false; error: string };

const SIGNED_URL_TTL_SECONDS = 15 * 60;

/**
 * Short-lived links to the files the customer sent with a request, so they can be
 * looked at before an estimate is created (creating one uses up the plan limit).
 * Files that no longer exist in storage are left out rather than failing the rest.
 */
export async function getRequestAttachmentUrlsAction(input: {
  requestId: string;
  workspaceId: string;
  locale: Locale;
}): Promise<ActionResult<{ urls: Record<string, string> }>> {
  try {
    const user = await requireAuth(input.locale);
    await requireRole(user, input.workspaceId, "VIEWER");

    const row = await prisma.estimateRequest.findFirst({
      where: { id: input.requestId, workspaceId: input.workspaceId, deletedAt: null },
      select: { attachments: true },
    });

    if (!row) {
      return { success: false, error: "Request not found." };
    }

    const storage = getStorageProvider();
    const stored = parseRequestAttachmentRecords(row.attachments).filter(
      (record) => record.status === "stored",
    );

    const entries = await Promise.all(
      stored.map(async (record) => {
        const url = await storage
          .getSignedUrl(record.storageKey, { expiresInSeconds: SIGNED_URL_TTL_SECONDS })
          .catch(() => null);
        return url ? ([record.id, url] as const) : null;
      }),
    );

    return {
      success: true,
      data: { urls: Object.fromEntries(entries.filter((entry) => entry !== null)) },
    };
  } catch (error) {
    if (error instanceof PermissionError) {
      return { success: false, error: error.message };
    }
    console.error("[request attachment urls]", error);
    return { success: false, error: "Something went wrong." };
  }
}
