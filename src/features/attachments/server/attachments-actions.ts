"use server";

import "server-only";

import { AttachmentThumbnailStatus } from "@prisma/client";

import { ESTIMATE_ACTIVITY_ACTIONS } from "@/features/estimates/lib/estimate-activity-types";
import { logEstimateActivity } from "@/features/estimates/server/activity-log";
import { revalidateEstimatePaths } from "@/features/estimates/server/revalidate-estimate-paths";
import { assertEstimateInWorkspace } from "@/features/estimates/server/notes-repository";
import {
  getAttachmentById,
  listAttachmentsByEstimateId,
} from "@/features/attachments/server/attachments-repository";
import { deleteEstimateAttachment } from "@/features/attachments/server/cleanup-service";
import {
  serializeEstimateAttachment,
  serializeEstimateAttachments,
  type EstimateAttachmentClient,
} from "@/features/attachments/lib/serialize-attachments";
import { getStorageProvider } from "@/features/attachments/server/storage";
import type { Locale } from "@/lib/locale";
import { requireAuth } from "@/server/auth/require-auth";
import { PermissionError } from "@/server/permissions/errors";
import { actionErrorMessage } from "@/server/permissions/action-error-message";
import { requireRole } from "@/server/permissions/require-workspace";

type ActionResult<T> = { success: true; data: T } | { success: false; error: string };

async function toActionError(error: unknown, locale: Locale): Promise<ActionResult<never>> {
  if (!(error instanceof PermissionError)) {
    console.error("[attachments action]", error);
  }
  return { success: false, error: await actionErrorMessage(error, locale) };
}

export async function deleteEstimateAttachmentAction(input: {
  attachmentId: string;
  estimateId: string;
  workspaceId: string;
  workspaceSlug: string;
  locale: Locale;
}): Promise<ActionResult<{ ok: true }>> {
  try {
    const user = await requireAuth(input.locale);
    await requireRole(user, input.workspaceId, "MEMBER");
    await assertEstimateInWorkspace(input.estimateId, input.workspaceId);

    const attachment = await getAttachmentById(input.attachmentId, input.workspaceId);

    if (!attachment || attachment.estimateId !== input.estimateId) {
      return { success: false, error: "Attachment not found." };
    }

    await deleteEstimateAttachment({
      attachmentId: input.attachmentId,
      workspaceId: input.workspaceId,
    });

    await logEstimateActivity({
      estimateId: input.estimateId,
      workspaceId: input.workspaceId,
      actorType: "USER",
      actorUserId: user.id,
      category: "ESTIMATE",
      action: ESTIMATE_ACTIVITY_ACTIONS.attachment_deleted,
      metadata: { fileName: attachment.originalFileName },
    });

    revalidateEstimatePaths(input.locale, input.workspaceSlug, input.estimateId);

    return { success: true, data: { ok: true } };
  } catch (error) {
    return toActionError(error, input.locale);
  }
}

export async function getAttachmentSignedUrlAction(input: {
  attachmentId: string;
  estimateId: string;
  workspaceId: string;
  locale: Locale;
  variant?: "original" | "thumbnail";
}): Promise<ActionResult<{ url: string }>> {
  try {
    const user = await requireAuth(input.locale);
    await requireRole(user, input.workspaceId, "VIEWER");
    await assertEstimateInWorkspace(input.estimateId, input.workspaceId);

    const attachment = await getAttachmentById(input.attachmentId, input.workspaceId);

    if (!attachment || attachment.estimateId !== input.estimateId) {
      return { success: false, error: "Attachment not found." };
    }

    const variant = input.variant ?? "original";

    if (variant === "thumbnail" && attachment.thumbnailStatus !== AttachmentThumbnailStatus.GENERATED) {
      return { success: false, error: "Thumbnail not available." };
    }

    const key =
      variant === "thumbnail" && attachment.thumbnailStorageKey
        ? attachment.thumbnailStorageKey
        : attachment.storageKey;

    const url = await getStorageProvider().getSignedUrl(key, { expiresInSeconds: 15 * 60 });

    return { success: true, data: { url } };
  } catch (error) {
    return toActionError(error, input.locale);
  }
}

export async function listEstimateAttachmentsAction(input: {
  estimateId: string;
  workspaceId: string;
  locale: Locale;
}): Promise<ActionResult<{ attachments: EstimateAttachmentClient[] }>> {
  try {
    const user = await requireAuth(input.locale);
    await requireRole(user, input.workspaceId, "VIEWER");
    await assertEstimateInWorkspace(input.estimateId, input.workspaceId);

    const rows = await listAttachmentsByEstimateId(input.estimateId, input.workspaceId);

    return {
      success: true,
      data: { attachments: serializeEstimateAttachments(rows) },
    };
  } catch (error) {
    return toActionError(error, input.locale);
  }
}

export { serializeEstimateAttachment };
