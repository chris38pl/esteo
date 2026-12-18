"use server";

import "server-only";

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import type { ZodError } from "zod";

import type { AssistantMessageClient } from "@/features/estimates/lib/assistant/assistant-types";
import { computeEstimateDraftRecoveryFlags } from "@/features/estimates/lib/estimate-generation-stale";
import { prisma } from "@/db/client";
import type { Locale } from "@/lib/locale";
import {
  internalEstimateCreateSchema,
  type InternalEstimateCreateInput,
} from "@/features/estimate-requests/schemas/request";
import { requireAuth } from "@/server/auth/require-auth";
import { requireRole, requireWorkspace } from "@/server/permissions/require-workspace";
import { EntitlementError, PermissionError } from "@/server/permissions/errors";
import { actionErrorMessage } from "@/server/permissions/action-error-message";
import {
  serializeVersionWithTree,
  type VersionTreeClient,
} from "@/features/estimates/lib/serialize-estimate";
import { updateEstimateTitleSchema, type UpdateEstimateTitleInput } from "@/features/estimates/schemas/estimate-title";
import {
  archiveEstimateVersion,
  autoSaveVersion,
  createInternalEstimate,
  createNewVersion,
  deleteEstimateVersion,
  retryEstimateDraftGeneration,
  undoLastChange,
  unarchiveEstimateVersion,
  updateEstimateTitle,
} from "./service";
import {
  addSectionToVersion,
  addLineItemToSection,
  deleteLineItem,
  deleteSection,
  getVersionUpdatedAt,
  getVersionWithTree,
  patchLineItem,
  reorderItems,
  type AutoSaveData,
  type PatchLineItemData,
} from "./repository";
import { serverPerfEnd, serverPerfStart } from "@/features/estimates/lib/server-perf";
import { revalidateEstimatePaths } from "./revalidate-estimate-paths";
import {
  applyAssistantProposal,
  rateAssistantMessage,
  rejectAssistantProposal,
  toAssistantErrorCode,
} from "./assistant-service";

// ---------------------------------------------------------------------------
// Action result types
// ---------------------------------------------------------------------------

type ActionResult<T> = { success: true; data: T } | { success: false; error: string };

async function toActionError(error: unknown, locale: Locale): Promise<ActionResult<never>> {
  if (error instanceof EntitlementError) {
    return { success: false, error: error.message };
  }
  if (!(error instanceof PermissionError)) {
    console.error("[estimates action]", error);
  }
  return { success: false, error: await actionErrorMessage(error, locale) };
}

function resolveUpdateEstimateTitleValidationError(
  error: ZodError,
  t: Awaited<ReturnType<typeof getTranslations<"estimates">>>,
): string {
  const fieldErrors = error.flatten().fieldErrors as Partial<
    Record<keyof UpdateEstimateTitleInput, string[]>
  >;

  if (fieldErrors.title?.length) {
    return t("header.rename.errors.invalidTitle");
  }

  console.error("[updateEstimateTitleAction] validation failed", error.flatten());
  return t("header.rename.errors.invalidInput");
}

// ---------------------------------------------------------------------------
// Estimate creation
// ---------------------------------------------------------------------------

export async function createInternalEstimateAction(
  input: { workspaceId: string; locale?: Locale } & InternalEstimateCreateInput,
): Promise<ActionResult<{ estimateId: string }>> {
  try {
    const locale = input.locale ?? "pl";
    const { workspaceId, locale: _locale, ...body } = input;
    const parsed = internalEstimateCreateSchema.safeParse(body);

    if (!parsed.success) {
      return { success: false, error: "Invalid estimate request data." };
    }

    const user = await requireAuth(locale);
    await requireRole(user, workspaceId, "MEMBER");
    const payload = parsed.data;

    const result = await createInternalEstimate({
      userId: user.id,
      workspaceId,
      locale,
      ...payload,
    });

    revalidatePath(`/${locale}/dashboard`);
    revalidatePath(`/${locale}/dashboard`, "layout");
    return { success: true, data: result };
  } catch (error) {
    return toActionError(error, input.locale ?? "pl");
  }
}

// ---------------------------------------------------------------------------
// Version management
// ---------------------------------------------------------------------------

export async function createNewVersionAction(input: {
  estimateId: string;
  workspaceId: string;
  workspaceSlug: string;
  locale?: Locale;
}): Promise<ActionResult<{ versionId: string; versionNumber: number }>> {
  const locale = input.locale ?? "pl";
  try {
    const user = await requireAuth(locale);
    await requireRole(user, input.workspaceId, "MEMBER");
    const result = await createNewVersion({
      estimateId: input.estimateId,
      workspaceId: input.workspaceId,
      userId: user.id,
    });
    revalidateEstimatePaths(locale, input.workspaceSlug, input.estimateId);
    return { success: true, data: result };
  } catch (error) {
    return toActionError(error, input.locale ?? "pl");
  }
}

export async function archiveEstimateVersionAction(input: {
  estimateId: string;
  versionId: string;
  workspaceId: string;
  workspaceSlug: string;
  locale?: Locale;
}): Promise<ActionResult<void>> {
  const locale = input.locale ?? "pl";
  try {
    const user = await requireAuth(locale);
    await requireRole(user, input.workspaceId, "MEMBER");
    await archiveEstimateVersion({
      estimateId: input.estimateId,
      versionId: input.versionId,
      workspaceId: input.workspaceId,
      userId: user.id,
    });
    revalidateEstimatePaths(locale, input.workspaceSlug, input.estimateId);
    return { success: true, data: undefined };
  } catch (error) {
    return toActionError(error, input.locale ?? "pl");
  }
}

export async function unarchiveEstimateVersionAction(input: {
  estimateId: string;
  versionId: string;
  workspaceId: string;
  workspaceSlug: string;
  locale?: Locale;
}): Promise<ActionResult<void>> {
  const locale = input.locale ?? "pl";
  try {
    const user = await requireAuth(locale);
    await requireRole(user, input.workspaceId, "MEMBER");
    await unarchiveEstimateVersion({
      estimateId: input.estimateId,
      versionId: input.versionId,
      workspaceId: input.workspaceId,
      userId: user.id,
    });
    revalidateEstimatePaths(locale, input.workspaceSlug, input.estimateId);
    return { success: true, data: undefined };
  } catch (error) {
    return toActionError(error, input.locale ?? "pl");
  }
}

export async function deleteEstimateVersionAction(input: {
  estimateId: string;
  versionId: string;
  workspaceId: string;
  workspaceSlug: string;
  locale?: Locale;
}): Promise<ActionResult<{ redirectVersionNumber: number }>> {
  const locale = input.locale ?? "pl";
  try {
    const user = await requireAuth(locale);
    await requireRole(user, input.workspaceId, "MEMBER");
    const result = await deleteEstimateVersion({
      estimateId: input.estimateId,
      versionId: input.versionId,
      workspaceId: input.workspaceId,
      userId: user.id,
    });
    revalidateEstimatePaths(locale, input.workspaceSlug, input.estimateId);
    return { success: true, data: result };
  } catch (error) {
    return toActionError(error, input.locale ?? "pl");
  }
}

// ---------------------------------------------------------------------------
// Estimate metadata
// ---------------------------------------------------------------------------

export async function updateEstimateTitleAction(input: {
  estimateId: string;
  workspaceId: string;
  workspaceSlug: string;
  title: string;
  locale?: Locale;
}): Promise<ActionResult<{ title: string | null }>> {
  const locale = input.locale ?? "pl";
  const t = await getTranslations({ locale, namespace: "estimates" });

  try {
    const parsed = updateEstimateTitleSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error: resolveUpdateEstimateTitleValidationError(parsed.error, t),
      };
    }

    const user = await requireAuth(locale);
    await requireRole(user, parsed.data.workspaceId, "MEMBER");
    const result = await updateEstimateTitle(user, {
      estimateId: parsed.data.estimateId,
      workspaceId: parsed.data.workspaceId,
      title: parsed.data.title,
    });

    revalidateEstimatePaths(locale, parsed.data.workspaceSlug, parsed.data.estimateId);
    revalidatePath(`/${locale}/dashboard/${parsed.data.workspaceSlug}`, "layout");

    return { success: true, data: result };
  } catch (error) {
    return toActionError(error, input.locale ?? "pl");
  }
}

// ---------------------------------------------------------------------------
// Autosave
// ---------------------------------------------------------------------------

export async function autoSaveAction(input: {
  versionId: string;
  workspaceId: string;
  data: AutoSaveData;
  expectedUpdatedAt: string;
  locale?: Locale;
}): Promise<ActionResult<{ updatedAt: string; conflict: boolean }>> {
  serverPerfStart("autoSaveAction");
  try {
    serverPerfStart("autoSaveAction.requireAuth");
    const user = await requireAuth(input.locale ?? "pl");
    serverPerfEnd("autoSaveAction.requireAuth");

    serverPerfStart("autoSaveAction.requireRole");
    await requireRole(user, input.workspaceId, "MEMBER");
    serverPerfEnd("autoSaveAction.requireRole");

    serverPerfStart("autoSaveAction.autoSaveVersion");
    const result = await autoSaveVersion({
      versionId: input.versionId,
      workspaceId: input.workspaceId,
      userId: user.id,
      data: input.data,
      expectedUpdatedAt: new Date(input.expectedUpdatedAt),
    });
    serverPerfEnd("autoSaveAction.autoSaveVersion");

    if (result.conflict) {
      return { success: true, data: { conflict: true, updatedAt: "" } };
    }

    return {
      success: true,
      data: {
        conflict: false,
        updatedAt: result.updatedAt!.toISOString(),
      },
    };
  } catch (error) {
    return toActionError(error, input.locale ?? "pl");
  } finally {
    serverPerfEnd("autoSaveAction");
  }
}

export async function patchLineItemAction(input: {
  versionId: string;
  workspaceId: string;
  itemId: string;
  data: PatchLineItemData;
  expectedUpdatedAt: string;
  locale?: Locale;
}): Promise<ActionResult<{ updatedAt: string; conflict: boolean }>> {
  serverPerfStart("patchLineItemAction");
  try {
    serverPerfStart("patchLineItemAction.requireAuth");
    const user = await requireAuth(input.locale ?? "pl");
    serverPerfEnd("patchLineItemAction.requireAuth");

    serverPerfStart("patchLineItemAction.requireRole");
    await requireRole(user, input.workspaceId, "MEMBER");
    serverPerfEnd("patchLineItemAction.requireRole");

    serverPerfStart("patchLineItemAction.patchLineItem");
    const result = await patchLineItem({
      versionId: input.versionId,
      workspaceId: input.workspaceId,
      itemId: input.itemId,
      data: input.data,
      expectedUpdatedAt: new Date(input.expectedUpdatedAt),
    });
    serverPerfEnd("patchLineItemAction.patchLineItem");

    if (result.conflict) {
      return { success: true, data: { conflict: true, updatedAt: "" } };
    }

    return {
      success: true,
      data: {
        conflict: false,
        updatedAt: result.updatedAt!.toISOString(),
      },
    };
  } catch (error) {
    return toActionError(error, input.locale ?? "pl");
  } finally {
    serverPerfEnd("patchLineItemAction");
  }
}

export async function getVersionUpdatedAtAction(input: {
  versionId: string;
  workspaceId: string;
  locale?: Locale;
}): Promise<ActionResult<{ updatedAt: string }>> {
  try {
    const user = await requireAuth(input.locale ?? "pl");
    await requireWorkspace(user, input.workspaceId);
    const updatedAt = await getVersionUpdatedAt(input.versionId, input.workspaceId);
    if (!updatedAt) {
      return { success: false, error: "Version not found." };
    }
    return { success: true, data: { updatedAt } };
  } catch (error) {
    return toActionError(error, input.locale ?? "pl");
  }
}

// ---------------------------------------------------------------------------
// Section / line item CRUD
// ---------------------------------------------------------------------------

export async function addSectionAction(input: {
  versionId: string;
  workspaceId: string;
  title?: string;
  locale?: Locale;
}): Promise<ActionResult<{ sectionId: string }>> {
  try {
    const user = await requireAuth(input.locale ?? "pl");
    await requireRole(user, input.workspaceId, "MEMBER");
    const section = await addSectionToVersion({
      workspaceId: input.workspaceId,
      versionId: input.versionId,
      title: input.title ?? "New section",
    });
    return { success: true, data: { sectionId: section.id } };
  } catch (error) {
    return toActionError(error, input.locale ?? "pl");
  }
}

export async function addLineItemAction(input: {
  sectionId: string;
  workspaceId: string;
  locale?: Locale;
}): Promise<ActionResult<{ itemId: string; vatRate: number }>> {
  serverPerfStart("addLineItemAction");
  try {
    const user = await requireAuth(input.locale ?? "pl");
    await requireRole(user, input.workspaceId, "MEMBER");
    const item = await addLineItemToSection({
      workspaceId: input.workspaceId,
      sectionId: input.sectionId,
    });
    return { success: true, data: { itemId: item.id, vatRate: Number(item.vatRate) } };
  } catch (error) {
    return toActionError(error, input.locale ?? "pl");
  } finally {
    serverPerfEnd("addLineItemAction");
  }
}

export async function deleteLineItemAction(input: {
  itemId: string;
  workspaceId: string;
  locale?: Locale;
}): Promise<ActionResult<void>> {
  serverPerfStart("deleteLineItemAction");
  try {
    const user = await requireAuth(input.locale ?? "pl");
    await requireRole(user, input.workspaceId, "MEMBER");
    await deleteLineItem(input.itemId, input.workspaceId);
    return { success: true, data: undefined };
  } catch (error) {
    return toActionError(error, input.locale ?? "pl");
  } finally {
    serverPerfEnd("deleteLineItemAction");
  }
}

export async function deleteSectionAction(input: {
  sectionId: string;
  workspaceId: string;
  locale?: Locale;
}): Promise<ActionResult<void>> {
  try {
    const user = await requireAuth(input.locale ?? "pl");
    await requireRole(user, input.workspaceId, "MEMBER");
    await deleteSection(input.sectionId, input.workspaceId);
    return { success: true, data: undefined };
  } catch (error) {
    return toActionError(error, input.locale ?? "pl");
  }
}

export async function reorderAction(input: {
  versionId: string;
  workspaceId: string;
  items: Array<{ id: string; sectionId: string; sortOrder: number }>;
  locale?: Locale;
}): Promise<ActionResult<void>> {
  try {
    const user = await requireAuth(input.locale ?? "pl");
    await requireRole(user, input.workspaceId, "MEMBER");
    await reorderItems(input.versionId, input.workspaceId, input.items);
    return { success: true, data: undefined };
  } catch (error) {
    return toActionError(error, input.locale ?? "pl");
  }
}

// ---------------------------------------------------------------------------
// AI assistant
// ---------------------------------------------------------------------------

type AssistantActionResult<T> =
  | { success: true; data: T }
  | { success: false; code: string; error: string };

async function assistantActionError(
  error: unknown,
  locale: Locale,
): Promise<{ success: false; code: string; error: string }> {
  const code = toAssistantErrorCode(error);
  if (code === "unknown") {
    console.error("[estimate assistant action]", error);
  }
  const t = await getTranslations({ locale, namespace: "estimates" });
  return { success: false, code, error: t(`ai.errors.${code}`) };
}

export async function applyAssistantProposalAction(input: {
  versionId: string;
  workspaceId: string;
  workspaceSlug: string;
  estimateId: string;
  messageId: string;
  operationIndexes: number[];
  locale?: Locale;
}): Promise<
  AssistantActionResult<
    | {
        status: "applied";
        message: AssistantMessageClient;
        changedItemIds: string[];
        updatedAt: string;
        versionTree: VersionTreeClient | null;
      }
    | { status: "stale"; message: AssistantMessageClient; staleIndexes: number[] }
  >
> {
  const locale = input.locale ?? "pl";
  try {
    const user = await requireAuth(locale);
    const result = await applyAssistantProposal({
      user,
      workspaceId: input.workspaceId,
      versionId: input.versionId,
      messageId: input.messageId,
      operationIndexes: input.operationIndexes,
    });
    if (result.status === "stale") {
      return { success: true, data: result };
    }
    const rawTree = await getVersionWithTree(input.versionId, input.workspaceId);
    revalidateEstimatePaths(locale, input.workspaceSlug, input.estimateId);
    return {
      success: true,
      data: {
        ...result,
        updatedAt: rawTree?.updatedAt.toISOString() ?? new Date().toISOString(),
        versionTree: rawTree ? serializeVersionWithTree(rawTree) : null,
      },
    };
  } catch (error) {
    return assistantActionError(error, locale);
  }
}

export async function rejectAssistantProposalAction(input: {
  versionId: string;
  workspaceId: string;
  messageId: string;
  locale?: Locale;
}): Promise<AssistantActionResult<AssistantMessageClient>> {
  const locale = input.locale ?? "pl";
  try {
    const user = await requireAuth(locale);
    const message = await rejectAssistantProposal({
      user,
      workspaceId: input.workspaceId,
      versionId: input.versionId,
      messageId: input.messageId,
    });
    return { success: true, data: message };
  } catch (error) {
    return assistantActionError(error, locale);
  }
}

export async function rateAssistantMessageAction(input: {
  versionId: string;
  workspaceId: string;
  messageId: string;
  feedback: 1 | -1 | null;
  locale?: Locale;
}): Promise<AssistantActionResult<void>> {
  const locale = input.locale ?? "pl";
  try {
    const user = await requireAuth(locale);
    const feedback = input.feedback === 1 || input.feedback === -1 ? input.feedback : null;
    await rateAssistantMessage({
      user,
      workspaceId: input.workspaceId,
      versionId: input.versionId,
      messageId: input.messageId,
      feedback,
    });
    return { success: true, data: undefined };
  } catch (error) {
    return assistantActionError(error, locale);
  }
}

export async function undoChangeAction(input: {
  versionId: string;
  workspaceId: string;
  workspaceSlug: string;
  estimateId: string;
  locale?: Locale;
}): Promise<ActionResult<{ updatedAt: string; versionTree: VersionTreeClient | null }>> {
  const locale = input.locale ?? "pl";
  try {
    const user = await requireAuth(locale);
    await requireRole(user, input.workspaceId, "MEMBER");
    await undoLastChange({
      versionId: input.versionId,
      workspaceId: input.workspaceId,
      userId: user.id,
    });
    const rawTree = await getVersionWithTree(input.versionId, input.workspaceId);
    const updatedAt = rawTree?.updatedAt.toISOString() ?? new Date().toISOString();
    revalidateEstimatePaths(locale, input.workspaceSlug, input.estimateId);
    return {
      success: true,
      data: {
        updatedAt,
        versionTree: rawTree ? serializeVersionWithTree(rawTree) : null,
      },
    };
  } catch (error) {
    if (error instanceof Error && error.message === "NO_REVISIONS") {
      const t = await getTranslations({ locale, namespace: "estimates" });
      return { success: false, error: t("ai.noUndoAvailable") };
    }
    return toActionError(error, input.locale ?? "pl");
  }
}

export async function retryEstimateGenerationAction(input: {
  estimateId: string;
  workspaceId: string;
  workspaceSlug: string;
  locale?: Locale;
}): Promise<ActionResult<void>> {
  const locale = input.locale ?? "pl";
  try {
    const user = await requireAuth(locale);
    await requireRole(user, input.workspaceId, "MEMBER");
    await retryEstimateDraftGeneration({
      estimateId: input.estimateId,
      workspaceId: input.workspaceId,
      userId: user.id,
      locale,
    });
    revalidateEstimatePaths(locale, input.workspaceSlug, input.estimateId);
    return { success: true, data: undefined };
  } catch (error) {
    if (error instanceof Error) {
      if (error.message === "GENERATION_NOT_RETRYABLE") {
        return { success: false, error: "Generation cannot be retried in its current state." };
      }
      if (error.message === "GENERATION_HAS_SECTIONS") {
        return {
          success: false,
          error: "Cannot retry AI generation when the estimate already has sections.",
        };
      }
      if (error.message === "GENERATION_ACTIVE") {
        return {
          success: false,
          error: "Generation is still in progress. Wait a moment and try again.",
        };
      }
    }
    return toActionError(error, input.locale ?? "pl");
  }
}

// ---------------------------------------------------------------------------
// Generation status polling
// ---------------------------------------------------------------------------

export async function getGenerationStatusAction(input: {
  estimateId: string;
  workspaceId: string;
  locale?: Locale;
}): Promise<
  ActionResult<{
    requestStatus: string | null;
    sectionCount: number;
    isStale: boolean;
    canManualRetry: boolean;
  }>
> {
  try {
    const user = await requireAuth(input.locale ?? "pl");
    await requireWorkspace(user, input.workspaceId);
    const estimate = await prisma.estimate.findFirst({
      where: { id: input.estimateId, workspaceId: input.workspaceId, deletedAt: null },
      select: {
        latestVersion: {
          select: {
            id: true,
            status: true,
            _count: {
              select: {
                sections: { where: { deletedAt: null } },
              },
            },
          },
        },
        estimateRequest: {
          select: { status: true, updatedAt: true },
        },
      },
    });

    if (!estimate) {
      return { success: true, data: { requestStatus: null, sectionCount: 0, isStale: false, canManualRetry: false } };
    }

    const sectionCount = estimate.latestVersion?._count.sections ?? 0;
    const request = estimate.estimateRequest;
    const requestUpdatedAt = request?.updatedAt ?? new Date(0);

    const recoveryFlags = computeEstimateDraftRecoveryFlags({
      hasEstimateRequest: request != null,
      status: request?.status,
      sectionCount,
      versionStatus: estimate.latestVersion?.status,
      updatedAt: requestUpdatedAt,
    });

    return {
      success: true,
      data: {
        requestStatus: request?.status ?? null,
        sectionCount,
        isStale: recoveryFlags.isStale,
        canManualRetry: recoveryFlags.canManualRetryAiDraft,
      },
    };
  } catch (error) {
    return toActionError(error, input.locale ?? "pl");
  }
}
