import "server-only";

import type { Prisma, User } from "@prisma/client";

import type { AssistantHistoryTurn } from "@/ai/prompts/estimate-assistant";
import {
  runEstimateAssistant,
  type AssistantRunEvent,
} from "@/ai/services/run-estimate-assistant";
import { prisma } from "@/db/client";
import { applyOperationsToSnapshot } from "@/features/estimates/lib/assistant/apply-operations";
import type {
  AssistantErrorCode,
  AssistantMessageClient,
  AssistantSnapshot,
  AssistantUsageClient,
} from "@/features/estimates/lib/assistant/assistant-types";
import { parseBudgetTarget } from "@/features/estimates/lib/assistant/parse-budget-target";
import {
  parseStoredProposal,
  serializeAssistantMessage,
  type AssistantMessageRow,
} from "@/features/estimates/lib/assistant/serialize-assistant-messages";
import { snapshotTotals } from "@/features/estimates/lib/assistant/simulate";
import { findStaleOperations } from "@/features/estimates/lib/assistant/staleness";
import { discountFromColumns } from "@/features/estimates/lib/estimate-discount";
import { syncVersionTotals } from "@/features/estimates/lib/sync-version-totals";
import { resolveStoredConfigurationSnapshot } from "@/features/workspaces/lib/configuration-snapshot";
import { loadEstimateGenerationContext } from "@/features/workspaces/lib/load-estimate-generation-context";
import { isLocale, type Locale } from "@/lib/locale";
import { getWorkspaceEntitlements } from "@/server/billing/entitlement-service";
import {
  assertCanUseAiAssistant,
  getMaxUndoSteps,
  incrementAiAssistantUsage,
} from "@/server/permissions/entitlements";
import { EntitlementError, PermissionError } from "@/server/permissions/errors";
import { requireRole } from "@/server/permissions/require-workspace";
import { checkSlidingWindowRateLimit } from "@/server/rate-limit/memory";

import { ESTIMATE_ACTIVITY_ACTIONS, logEstimateActivity } from "./activity-log";
import {
  appendAiMessage,
  findAssistantMessageForVersion,
  listRecentAiMessages,
  markProposalUndone,
  supersedePendingProposals,
  countRecentUserMessages,
} from "./ai-messages-repository";
import { assertVersionEditable, saveRevision } from "./repository";

const MAX_MESSAGE_LENGTH = 2000;
const HISTORY_MESSAGES = 8;
const USER_RATE_LIMIT = { limit: 8, windowMs: 60_000 };
const WORKSPACE_HOURLY_MESSAGES = 120;

export type AssistantServiceErrorCode =
  | AssistantErrorCode
  | "proposal_not_pending"
  | "invalid_selection";

export class AssistantServiceError extends Error {
  constructor(
    readonly code: AssistantServiceErrorCode,
    message?: string,
    readonly retryAfterMs?: number,
  ) {
    super(message ?? code);
    this.name = "AssistantServiceError";
  }
}

/** Maps any thrown error to a stable code the client can translate. */
export function toAssistantErrorCode(error: unknown): AssistantServiceErrorCode {
  if (error instanceof AssistantServiceError) {
    return error.code;
  }
  if (error instanceof EntitlementError) {
    return "limit_reached";
  }
  if (error instanceof PermissionError) {
    return /cannot be (modified|edited)|sent to the customer|Archived/i.test(error.message)
      ? "not_editable"
      : "forbidden";
  }
  return "unknown";
}

async function requireEditor(user: User, workspaceId: string, versionId: string) {
  await requireRole(user, workspaceId, "MEMBER");
  try {
    await assertVersionEditable(versionId, workspaceId);
  } catch (error) {
    if (error instanceof PermissionError) {
      throw new AssistantServiceError("not_editable", error.message);
    }
    throw error;
  }
}

type VersionTreeRow = Prisma.EstimateVersionGetPayload<{
  include: { sections: { include: { lineItems: true } } };
}>;

function loadVersionTree(
  db: Prisma.TransactionClient,
  versionId: string,
  workspaceId: string,
): Promise<VersionTreeRow | null> {
  return db.estimateVersion.findFirst({
    where: { id: versionId, workspaceId },
    include: {
      sections: {
        where: { deletedAt: null },
        orderBy: { sortOrder: "asc" },
        include: {
          lineItems: { where: { deletedAt: null }, orderBy: { sortOrder: "asc" } },
        },
      },
    },
  });
}

export function versionTreeToAssistantSnapshot(version: VersionTreeRow): AssistantSnapshot {
  return {
    marginPercent: Number(version.marginPercent),
    discount: discountFromColumns(version),
    sections: version.sections.map((section) => ({
      id: section.id,
      title: section.title,
      sortOrder: section.sortOrder,
      items: section.lineItems.map((item) => ({
        id: item.id,
        name: item.name,
        unit: item.unit,
        quantity: Number(item.quantity),
        unitPrice: Number(item.unitPrice),
        vatRate: Number(item.vatRate),
        sortOrder: item.sortOrder,
      })),
    })),
  };
}

function toHistory(rows: AssistantMessageRow[]): AssistantHistoryTurn[] {
  return rows.map((row) => {
    const client = serializeAssistantMessage(row);
    if (client.role === "user") {
      return { role: "user", content: client.content };
    }
    return {
      role: "assistant",
      responseType: client.responseType,
      content: client.content,
      proposal: client.proposal,
      status: client.proposalStatus,
      appliedOperationIndexes: client.appliedOperationIndexes,
    };
  });
}

export async function getAssistantUsage(workspaceId: string): Promise<AssistantUsageClient> {
  const ent = await getWorkspaceEntitlements(workspaceId);
  const max = ent.limits.maxAiAssistantCallsPerMonth;
  return {
    max,
    remaining: max === null ? null : Math.max(0, max - ent.usage.aiCallsThisMonth),
  };
}

function enforceRateLimits(userId: string) {
  const result = checkSlidingWindowRateLimit({
    key: `estimate-assistant:${userId}`,
    ...USER_RATE_LIMIT,
  });
  if (!result.allowed) {
    throw new AssistantServiceError("rate_limited", "Too many requests.", result.retryAfterMs);
  }
}

/**
 * One chat turn: checks access and limits, calls the model, stores both messages.
 * Only patch proposals with at least one change count toward the monthly limit.
 */
export async function runAssistantTurn(input: {
  user: User;
  workspaceId: string;
  versionId: string;
  message: string;
  locale: string;
  abortSignal?: AbortSignal;
  onEvent?: (event: AssistantRunEvent) => void;
}): Promise<{
  userMessage: AssistantMessageClient;
  assistantMessage: AssistantMessageClient;
  usage: AssistantUsageClient;
}> {
  const message = input.message.trim();
  if (!message || message.length > MAX_MESSAGE_LENGTH) {
    throw new AssistantServiceError("invalid_input");
  }

  await requireEditor(input.user, input.workspaceId, input.versionId);
  enforceRateLimits(input.user.id);

  const recent = await countRecentUserMessages({
    workspaceId: input.workspaceId,
    since: new Date(Date.now() - 60 * 60 * 1000),
  });
  if (recent >= WORKSPACE_HOURLY_MESSAGES) {
    throw new AssistantServiceError("rate_limited", "Workspace hourly limit reached.");
  }

  await assertCanUseAiAssistant(input.workspaceId);
  input.onEvent?.({ type: "status", step: "reading" });

  const locale: Locale = isLocale(input.locale) ? input.locale : "pl";

  const [version, estimate, historyRows, usageBefore] = await Promise.all([
    loadVersionTree(prisma, input.versionId, input.workspaceId),
    prisma.estimate.findFirst({
      where: {
        workspaceId: input.workspaceId,
        deletedAt: null,
        versions: { some: { id: input.versionId } },
      },
      select: {
        id: true,
        currency: true,
        aiMetadata: true,
        estimateRequest: { select: { aiMetadata: true } },
      },
    }),
    listRecentAiMessages(input.versionId, input.workspaceId, HISTORY_MESSAGES),
    getAssistantUsage(input.workspaceId),
  ]);

  if (!version || !estimate) {
    throw new AssistantServiceError("forbidden", "Estimate version not found.");
  }

  const configurationSnapshot = resolveStoredConfigurationSnapshot(
    estimate.aiMetadata,
    estimate.estimateRequest?.aiMetadata,
  );
  const context = await loadEstimateGenerationContext(input.workspaceId, locale, {
    ...(configurationSnapshot !== undefined ? { configurationSnapshot } : {}),
  });
  if (!context) {
    throw new AssistantServiceError("forbidden", "Workspace not found.");
  }

  const snapshot: AssistantSnapshot = {
    ...versionTreeToAssistantSnapshot(version),
    defaultVatRate: context.defaultVatRate,
  };
  const currency = estimate.currency || "PLN";

  let run;
  try {
    run = await runEstimateAssistant({
      prompt: {
        locale,
        context,
        snapshot,
        currency,
        history: toHistory(historyRows),
        userMessage: message,
        detectedTarget: parseBudgetTarget(message, snapshotTotals(snapshot)),
        // en-CA formats as YYYY-MM-DD; the app serves Polish companies, so use Polish time.
        today: new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Warsaw" }).format(new Date()),
      },
      cacheKey: `estimate-assistant:${input.workspaceId}`,
      abortSignal: input.abortSignal,
      onEvent: input.onEvent,
    });
  } catch (error) {
    if (input.abortSignal?.aborted) {
      throw error;
    }
    // Metadata only: the error object carries the request body (estimate content).
    const details = error as { name?: string; message?: string; statusCode?: number };
    console.error(
      "[estimate-assistant] model call failed",
      JSON.stringify({ name: details?.name, message: details?.message, statusCode: details?.statusCode }),
    );
    throw new AssistantServiceError("model_error");
  }

  input.onEvent?.({ type: "status", step: "saving" });

  const { turn } = run;
  const metrics = {
    model: run.model,
    promptVersion: run.promptVersion,
    inputTokens: run.usage.inputTokens,
    outputTokens: run.usage.outputTokens,
    latencyMs: run.latencyMs,
    repairAttempts: run.repairAttempts,
  };

  // One structured line per turn (no user or estimate content) for log-based dashboards.
  console.info(
    "[estimate-assistant] turn",
    JSON.stringify({
      workspaceId: input.workspaceId,
      ...metrics,
      cachedInputTokens: run.usage.cachedInputTokens,
      responseType: turn.responseType,
      intent: turn.responseType === "patch" ? turn.proposal.intent : turn.intent,
      operations: turn.responseType === "patch" ? turn.proposal.operations.length : 0,
      dropped: turn.responseType === "patch" ? turn.dropped.length : 0,
      warnings: turn.responseType === "patch" ? turn.proposal.warnings.map((w) => w.code) : [],
    }),
  );

  const [userRow, assistantRow] = await prisma.$transaction(async (tx) => {
    await supersedePendingProposals(tx, input.versionId);
    const userMessage = await appendAiMessage(tx, {
      versionId: input.versionId,
      workspaceId: input.workspaceId,
      userId: input.user.id,
      role: "USER",
      content: message,
    });
    const assistantMessage = await appendAiMessage(tx, {
      versionId: input.versionId,
      workspaceId: input.workspaceId,
      userId: input.user.id,
      role: "ASSISTANT",
      content: turn.message,
      ...(turn.responseType === "patch"
        ? {
            responseType: "PATCH" as const,
            proposalStatus: "PENDING" as const,
            proposalJson: turn.proposal as unknown as Prisma.InputJsonValue,
          }
        : turn.responseType === "clarify"
          ? {
              responseType: "CLARIFY" as const,
              proposalJson: { options: turn.options } as Prisma.InputJsonValue,
            }
          : { responseType: "ANSWER" as const }),
      ...metrics,
    });
    return [userMessage, assistantMessage] as const;
  });

  let usage = usageBefore;
  if (turn.responseType === "patch") {
    await incrementAiAssistantUsage(input.workspaceId, input.user.id);
    usage = {
      max: usageBefore.max,
      remaining: usageBefore.remaining === null ? null : Math.max(0, usageBefore.remaining - 1),
    };
  }

  return {
    userMessage: serializeAssistantMessage(userRow),
    assistantMessage: serializeAssistantMessage(assistantRow),
    usage,
  };
}

// ---------------------------------------------------------------------------
// Apply / reject / rate
// ---------------------------------------------------------------------------

const isTempId = (id: string) => id.startsWith("new-");

/** Writes the difference between two snapshots. Every write is scoped to the workspace and version. */
async function persistSnapshotDiff(
  tx: Prisma.TransactionClient,
  input: {
    versionId: string;
    workspaceId: string;
    current: AssistantSnapshot;
    next: AssistantSnapshot;
  },
): Promise<{ changedItemIds: string[] }> {
  const { versionId, workspaceId, current, next } = input;
  const changedItemIds: string[] = [];
  const now = new Date();

  if (next.marginPercent !== current.marginPercent) {
    await tx.estimateVersion.updateMany({
      where: { id: versionId, workspaceId },
      data: { marginPercent: next.marginPercent },
    });
  }

  const sectionIdMap = new Map<string, string>();
  const currentSections = new Map(current.sections.map((section) => [section.id, section]));
  for (const section of next.sections) {
    if (isTempId(section.id)) {
      const created = await tx.estimateSection.create({
        data: { workspaceId, versionId, title: section.title, sortOrder: section.sortOrder },
        select: { id: true },
      });
      sectionIdMap.set(section.id, created.id);
      continue;
    }
    sectionIdMap.set(section.id, section.id);
    const before = currentSections.get(section.id);
    if (before && before.title !== section.title) {
      await tx.estimateSection.updateMany({
        where: { id: section.id, versionId, workspaceId, deletedAt: null },
        data: { title: section.title },
      });
    }
  }

  const currentItems = new Map<string, { sectionId: string; item: AssistantSnapshot["sections"][number]["items"][number] }>();
  for (const section of current.sections) {
    for (const item of section.items) {
      currentItems.set(item.id, { sectionId: section.id, item });
    }
  }
  const nextItemIds = new Set<string>();

  for (const section of next.sections) {
    const sectionId = sectionIdMap.get(section.id)!;
    for (const item of section.items) {
      if (isTempId(item.id)) {
        const created = await tx.estimateLineItem.create({
          data: {
            workspaceId,
            sectionId,
            name: item.name,
            unit: item.unit,
            quantity: item.quantity,
            unitPrice: item.unitPrice,
            vatRate: item.vatRate,
            sortOrder: item.sortOrder,
          },
          select: { id: true },
        });
        changedItemIds.push(created.id);
        continue;
      }
      nextItemIds.add(item.id);
      const before = currentItems.get(item.id);
      if (!before) {
        continue;
      }
      const changed =
        before.sectionId !== sectionId ||
        before.item.name !== item.name ||
        (before.item.unit ?? null) !== (item.unit ?? null) ||
        before.item.quantity !== item.quantity ||
        before.item.unitPrice !== item.unitPrice ||
        before.item.vatRate !== item.vatRate ||
        before.item.sortOrder !== item.sortOrder;
      if (!changed) {
        continue;
      }
      await tx.estimateLineItem.updateMany({
        where: { id: item.id, workspaceId, deletedAt: null, section: { versionId } },
        data: {
          sectionId,
          name: item.name,
          unit: item.unit,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          vatRate: item.vatRate,
          sortOrder: item.sortOrder,
        },
      });
      changedItemIds.push(item.id);
    }
  }

  const deletedIds = [...currentItems.keys()].filter((id) => !nextItemIds.has(id));
  if (deletedIds.length > 0) {
    await tx.estimateLineItem.updateMany({
      where: { id: { in: deletedIds }, workspaceId, section: { versionId } },
      data: { deletedAt: now },
    });
  }

  return { changedItemIds };
}

export type ApplyAssistantProposalResult =
  | {
      status: "applied";
      message: AssistantMessageClient;
      changedItemIds: string[];
    }
  | { status: "stale"; message: AssistantMessageClient; staleIndexes: number[] };

export async function applyAssistantProposal(input: {
  user: User;
  workspaceId: string;
  versionId: string;
  messageId: string;
  operationIndexes: number[];
}): Promise<ApplyAssistantProposalResult> {
  await requireEditor(input.user, input.workspaceId, input.versionId);

  const row = await findAssistantMessageForVersion({
    messageId: input.messageId,
    versionId: input.versionId,
    workspaceId: input.workspaceId,
  });
  const proposal = row ? parseStoredProposal(row.proposalJson) : null;
  if (!row || !proposal) {
    throw new AssistantServiceError("forbidden", "Proposal not found.");
  }
  if (row.proposalStatus !== "PENDING") {
    throw new AssistantServiceError("proposal_not_pending");
  }

  const indexes = [...new Set(input.operationIndexes)].sort((a, b) => a - b);
  if (
    indexes.length === 0 ||
    indexes.some((index) => !Number.isInteger(index) || index < 0 || index >= proposal.operations.length)
  ) {
    throw new AssistantServiceError("invalid_selection");
  }

  const maxRetainSteps = await getMaxUndoSteps(input.workspaceId);

  const outcome = await prisma.$transaction(
    async (tx) => {
      // Re-check inside the transaction so two tabs cannot apply the same proposal.
      const claimed = await tx.estimateAiMessage.updateMany({
        where: { id: row.id, proposalStatus: "PENDING" },
        data: { resolvedAt: new Date(), resolvedByUserId: input.user.id },
      });
      if (claimed.count === 0) {
        throw new AssistantServiceError("proposal_not_pending");
      }

      const version = await loadVersionTree(tx, input.versionId, input.workspaceId);
      if (!version) {
        throw new AssistantServiceError("forbidden", "Estimate version not found.");
      }
      const current = versionTreeToAssistantSnapshot(version);

      const staleIndexes = findStaleOperations(proposal.base, current, proposal.operations, indexes);
      if (staleIndexes.length > 0) {
        const updated = await tx.estimateAiMessage.update({
          where: { id: row.id },
          data: { proposalStatus: "STALE" },
          select: { id: true },
        });
        return { kind: "stale" as const, staleIndexes, messageId: updated.id };
      }

      const { revisionId } = await saveRevision(
        {
          versionId: input.versionId,
          workspaceId: input.workspaceId,
          userId: input.user.id,
          source: "AI_APPROVED",
          maxRetainSteps,
        },
        tx,
      );

      const selected = indexes.map((index) => proposal.operations[index]);
      const next = applyOperationsToSnapshot(current, selected);
      const { changedItemIds } = await persistSnapshotDiff(tx, {
        versionId: input.versionId,
        workspaceId: input.workspaceId,
        current,
        next,
      });
      await syncVersionTotals(input.versionId, input.workspaceId, tx);

      await tx.estimateAiMessage.update({
        where: { id: row.id },
        data: {
          proposalStatus:
            indexes.length === proposal.operations.length ? "APPLIED" : "PARTIALLY_APPLIED",
          appliedOperationIndexes: indexes,
          appliedRevisionId: revisionId,
        },
      });

      return {
        kind: "applied" as const,
        changedItemIds,
        estimateId: version.estimateId,
        versionNumber: version.versionNumber,
      };
    },
    { maxWait: 10_000, timeout: 30_000 },
  );

  const updatedRow = await findAssistantMessageForVersion({
    messageId: row.id,
    versionId: input.versionId,
    workspaceId: input.workspaceId,
  });
  const message = serializeAssistantMessage(updatedRow ?? row);

  if (outcome.kind === "stale") {
    return { status: "stale", message, staleIndexes: outcome.staleIndexes };
  }

  await logEstimateActivity({
    estimateId: outcome.estimateId,
    workspaceId: input.workspaceId,
    actorType: "USER",
    actorUserId: input.user.id,
    category: "AI",
    action: ESTIMATE_ACTIVITY_ACTIONS.ai_modified,
    metadata: { versionNumber: outcome.versionNumber, source: "ai" },
  });

  return { status: "applied", message, changedItemIds: outcome.changedItemIds };
}

export async function rejectAssistantProposal(input: {
  user: User;
  workspaceId: string;
  versionId: string;
  messageId: string;
}): Promise<AssistantMessageClient> {
  await requireRole(input.user, input.workspaceId, "MEMBER");
  const result = await prisma.estimateAiMessage.updateMany({
    where: {
      id: input.messageId,
      versionId: input.versionId,
      workspaceId: input.workspaceId,
      proposalStatus: "PENDING",
    },
    data: { proposalStatus: "REJECTED", resolvedAt: new Date(), resolvedByUserId: input.user.id },
  });
  const row = await findAssistantMessageForVersion(input);
  if (!row) {
    throw new AssistantServiceError("forbidden", "Proposal not found.");
  }
  if (result.count === 0 && row.proposalStatus !== "REJECTED") {
    throw new AssistantServiceError("proposal_not_pending");
  }
  return serializeAssistantMessage(row);
}

export async function rateAssistantMessage(input: {
  user: User;
  workspaceId: string;
  versionId: string;
  messageId: string;
  feedback: 1 | -1 | null;
}): Promise<void> {
  await requireRole(input.user, input.workspaceId, "MEMBER");
  await prisma.estimateAiMessage.updateMany({
    where: {
      id: input.messageId,
      versionId: input.versionId,
      workspaceId: input.workspaceId,
      role: "ASSISTANT",
    },
    data: { feedback: input.feedback },
  });
}

/** Called after an undo restores a revision: the proposal applied on top of it is undone. */
export async function markAssistantProposalUndone(revisionId: string): Promise<void> {
  await markProposalUndone(prisma, revisionId);
}
