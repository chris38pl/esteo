"use server";

import "server-only";

import { revalidatePath } from "next/cache";

import {
  ConvertRequestToEstimateError,
  convertRequestToEstimate,
} from "@/features/estimate-requests/server/convert-request-to-estimate";
import { prisma } from "@/db/client";
import { canDeclineRequest, deriveRequestProgress } from "@/features/estimate-requests/lib/request-progress";
import {
  declineRequestSchema,
  requestTargetSchema,
  setRequestArchivedSchema,
  type DeclineRequestInput,
  type RequestTargetInput,
  type SetRequestArchivedInput,
} from "@/features/estimate-requests/schemas/request-triage";
import type { Locale } from "@/lib/locale";
import { requireAuth } from "@/server/auth/require-auth";
import { EntitlementError, PermissionError } from "@/server/permissions/errors";
import { actionErrorMessage } from "@/server/permissions/action-error-message";
import { requireRole, requireWorkspace } from "@/server/permissions/require-workspace";

type ActionResult<T> = { success: true; data: T } | { success: false; error: string };

async function toActionError(error: unknown, locale: Locale): Promise<ActionResult<never>> {
  if (error instanceof EntitlementError) {
    return { success: false, error: error.message };
  }

  if (error instanceof PermissionError) {
    return { success: false, error: await actionErrorMessage(error, locale) };
  }

  if (error instanceof ConvertRequestToEstimateError) {
    if (error.code === "NOT_FOUND") {
      return { success: false, error: "Request not found." };
    }
    if (error.code === "ALREADY_LINKED") {
      return { success: false, error: "This request already has a linked estimate." };
    }
    if (error.code === "ENTITLEMENT") {
      return { success: false, error: error.message };
    }
  }

  console.error("[workspace-request action]", error);
  return { success: false, error: await actionErrorMessage(error, locale) };
}

export async function convertRequestToEstimateAction(input: {
  workspaceId: string;
  workspaceSlug: string;
  requestId: string;
  locale: Locale;
  templateId?: string | null;
}): Promise<ActionResult<{ estimateId: string }>> {
  try {
    const user = await requireAuth(input.locale);
    await requireWorkspace(user, input.workspaceId);
    await requireRole(user, input.workspaceId, "MEMBER");

    const result = await convertRequestToEstimate({
      requestId: input.requestId,
      workspaceId: input.workspaceId,
      userId: user.id,
      locale: input.locale,
      templateId: input.templateId,
    });

    revalidatePath(`/${input.locale}/dashboard/${input.workspaceSlug}/requests`);
    revalidatePath(
      `/${input.locale}/dashboard/${input.workspaceSlug}/requests/${input.requestId}`,
    );
    revalidatePath(`/${input.locale}/dashboard/${input.workspaceSlug}/estimates`);
    revalidatePath(`/${input.locale}/dashboard/${input.workspaceSlug}/billing`);

    return { success: true, data: { estimateId: result.estimateId } };
  } catch (error) {
    return toActionError(error, input.locale);
  }
}

export async function deleteLinkedEstimateFromRequestAction(input: {
  workspaceId: string;
  workspaceSlug: string;
  requestId: string;
  estimateId: string;
  locale: Locale;
}): Promise<ActionResult<void>> {
  try {
    const user = await requireAuth(input.locale);
    await requireWorkspace(user, input.workspaceId);
    await requireRole(user, input.workspaceId, "MEMBER");

    const request = await prisma.estimateRequest.findFirst({
      where: {
        id: input.requestId,
        workspaceId: input.workspaceId,
        estimateId: input.estimateId,
        deletedAt: null,
      },
      select: { id: true, estimateId: true },
    });

    if (!request?.estimateId) {
      return { success: false, error: "Linked estimate not found." };
    }

    await prisma.$transaction(async (tx) => {
      await tx.estimate.update({
        where: { id: input.estimateId },
        data: { deletedAt: new Date() },
      });
      await tx.estimateRequest.update({
        where: { id: input.requestId },
        data: { estimateId: null },
      });
    });

    revalidatePath(`/${input.locale}/dashboard/${input.workspaceSlug}/requests`);
    revalidatePath(
      `/${input.locale}/dashboard/${input.workspaceSlug}/requests/${input.requestId}`,
    );
    revalidatePath(`/${input.locale}/dashboard/${input.workspaceSlug}/estimates`);

    return { success: true, data: undefined };
  } catch (error) {
    return toActionError(error, input.locale);
  }
}

/** The client translates the code, so a refusal reads in the contractor's language. */
export type RequestTriageErrorCode = "NOT_FOUND" | "NOT_ALLOWED" | "FORBIDDEN" | "UNKNOWN";
export type RequestTriageResult = { success: true } | { success: false; code: RequestTriageErrorCode };

async function runRequestTriage<T extends RequestTargetInput>(
  input: T,
  change: (target: T) => Promise<RequestTriageErrorCode | null>,
): Promise<RequestTriageResult> {
  try {
    const user = await requireAuth(input.locale);
    await requireRole(user, input.workspaceId, "MEMBER");

    const failure = await change(input);
    if (failure) {
      return { success: false, code: failure };
    }

    const listPath = `/${input.locale}/dashboard/${input.workspaceSlug}/requests`;
    revalidatePath(listPath);
    revalidatePath(`${listPath}/${input.requestId}`);

    return { success: true };
  } catch (error) {
    if (error instanceof PermissionError) {
      return { success: false, code: "FORBIDDEN" };
    }
    console.error("[workspace-request triage]", error);
    return { success: false, code: "UNKNOWN" };
  }
}

async function updateOpenRequest(
  target: RequestTargetInput,
  data: { declinedAt?: Date | null; declineReason?: string | null; archivedAt?: Date | null },
): Promise<RequestTriageErrorCode | null> {
  const { count } = await prisma.estimateRequest.updateMany({
    where: { id: target.requestId, workspaceId: target.workspaceId, deletedAt: null },
    data,
  });
  return count === 0 ? "NOT_FOUND" : null;
}

/** Marks a request as "not taking it on". The customer is not told. */
export async function declineRequestAction(
  input: DeclineRequestInput,
): Promise<RequestTriageResult> {
  const parsed = declineRequestSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, code: "UNKNOWN" };
  }

  return runRequestTriage(parsed.data, async (target) => {
    const request = await prisma.estimateRequest.findFirst({
      where: { id: target.requestId, workspaceId: target.workspaceId, deletedAt: null },
      select: {
        status: true,
        declinedAt: true,
        estimate: {
          select: { deletedAt: true, latestVersion: { select: { status: true } } },
        },
      },
    });

    if (!request) {
      return "NOT_FOUND";
    }
    if (!canDeclineRequest(deriveRequestProgress(request))) {
      return "NOT_ALLOWED";
    }

    const now = new Date();
    return updateOpenRequest(target, {
      declinedAt: now,
      declineReason: target.reason,
      ...(target.archive ? { archivedAt: now } : {}),
    });
  });
}

/** Takes a declined request back: it returns to the default list with its earlier status. */
export async function restoreRequestAction(
  input: RequestTargetInput,
): Promise<RequestTriageResult> {
  const parsed = requestTargetSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, code: "UNKNOWN" };
  }

  return runRequestTriage(parsed.data, (target) =>
    updateOpenRequest(target, { declinedAt: null, declineReason: null, archivedAt: null }),
  );
}

export async function setRequestArchivedAction(
  input: SetRequestArchivedInput,
): Promise<RequestTriageResult> {
  const parsed = setRequestArchivedSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, code: "UNKNOWN" };
  }

  return runRequestTriage(parsed.data, (target) =>
    updateOpenRequest(target, { archivedAt: target.archived ? new Date() : null }),
  );
}
