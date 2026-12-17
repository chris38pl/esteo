import type {
  EstimateAiMessageRole,
  EstimateAiProposalStatus,
  EstimateAiResponseType,
  Prisma,
} from "@prisma/client";

import { prisma } from "@/db/client";
import type { AssistantMessageRow } from "@/features/estimates/lib/assistant/serialize-assistant-messages";

const messageSelect = {
  id: true,
  role: true,
  content: true,
  proposalJson: true,
  responseType: true,
  proposalStatus: true,
  appliedOperationIndexes: true,
  feedback: true,
  createdAt: true,
} satisfies Prisma.EstimateAiMessageSelect;

export async function listAiMessagesByVersionId(
  versionId: string,
  workspaceId: string,
): Promise<AssistantMessageRow[]> {
  return prisma.estimateAiMessage.findMany({
    where: { versionId, OR: [{ workspaceId }, { workspaceId: null }] },
    orderBy: { createdAt: "asc" },
    select: messageSelect,
  });
}

/** Latest turns for the model's conversation history (oldest first). */
export async function listRecentAiMessages(
  versionId: string,
  workspaceId: string,
  take: number,
): Promise<AssistantMessageRow[]> {
  const rows = await prisma.estimateAiMessage.findMany({
    where: { versionId, OR: [{ workspaceId }, { workspaceId: null }] },
    orderBy: { createdAt: "desc" },
    take,
    select: messageSelect,
  });
  return rows.reverse();
}

export async function findAssistantMessageForVersion(input: {
  messageId: string;
  versionId: string;
  workspaceId: string;
}) {
  return prisma.estimateAiMessage.findFirst({
    where: {
      id: input.messageId,
      versionId: input.versionId,
      workspaceId: input.workspaceId,
      role: "ASSISTANT",
    },
    select: { ...messageSelect, appliedRevisionId: true },
  });
}

export async function appendAiMessage(
  tx: Prisma.TransactionClient,
  input: {
    versionId: string;
    workspaceId: string;
    userId: string;
    role: EstimateAiMessageRole;
    content: string;
    proposalJson?: Prisma.InputJsonValue;
    responseType?: EstimateAiResponseType;
    proposalStatus?: EstimateAiProposalStatus;
    model?: string;
    promptVersion?: string;
    inputTokens?: number;
    outputTokens?: number;
    latencyMs?: number;
    repairAttempts?: number;
  },
): Promise<AssistantMessageRow> {
  return tx.estimateAiMessage.create({
    data: {
      versionId: input.versionId,
      workspaceId: input.workspaceId,
      userId: input.userId,
      role: input.role,
      content: input.content,
      proposalJson: input.proposalJson ?? undefined,
      responseType: input.responseType,
      proposalStatus: input.proposalStatus,
      model: input.model,
      promptVersion: input.promptVersion,
      inputTokens: input.inputTokens,
      outputTokens: input.outputTokens,
      latencyMs: input.latencyMs,
      repairAttempts: input.repairAttempts,
    },
    select: messageSelect,
  });
}

/** A new proposal replaces any proposal still waiting for a decision on this version. */
export async function supersedePendingProposals(
  tx: Prisma.TransactionClient,
  versionId: string,
): Promise<void> {
  await tx.estimateAiMessage.updateMany({
    where: { versionId, proposalStatus: "PENDING" },
    data: { proposalStatus: "SUPERSEDED", resolvedAt: new Date() },
  });
}

export async function countRecentUserMessages(input: {
  workspaceId: string;
  since: Date;
}): Promise<number> {
  return prisma.estimateAiMessage.count({
    where: { workspaceId: input.workspaceId, role: "USER", createdAt: { gte: input.since } },
  });
}

export async function markProposalUndone(
  tx: Prisma.TransactionClient,
  revisionId: string,
): Promise<void> {
  await tx.estimateAiMessage.updateMany({
    where: { appliedRevisionId: revisionId },
    data: { proposalStatus: "UNDONE" },
  });
}
