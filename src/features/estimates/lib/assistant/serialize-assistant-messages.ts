import type {
  EstimateAiProposalStatus,
  EstimateAiResponseType,
  EstimateAiMessageRole,
  Prisma,
} from "@prisma/client";

import type {
  AssistantMessageClient,
  AssistantProposal,
  AssistantResponseType,
  ProposalStatusClient,
} from "./assistant-types";

export type AssistantMessageRow = {
  id: string;
  role: EstimateAiMessageRole;
  content: string;
  proposalJson: Prisma.JsonValue | null;
  responseType: EstimateAiResponseType | null;
  proposalStatus: EstimateAiProposalStatus | null;
  appliedOperationIndexes: Prisma.JsonValue | null;
  feedback: number | null;
  createdAt: Date;
};

const RESPONSE_TYPES: Record<EstimateAiResponseType, AssistantResponseType> = {
  PATCH: "patch",
  ANSWER: "answer",
  CLARIFY: "clarify",
};

const STATUSES: Record<EstimateAiProposalStatus, ProposalStatusClient> = {
  PENDING: "pending",
  APPLIED: "applied",
  PARTIALLY_APPLIED: "partially_applied",
  REJECTED: "rejected",
  SUPERSEDED: "superseded",
  STALE: "stale",
  UNDONE: "undone",
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Only v2 proposals are actionable; legacy v1 payloads render as plain text. */
export function parseStoredProposal(value: Prisma.JsonValue | null): AssistantProposal | null {
  if (!isRecord(value) || value.schema !== 2) {
    return null;
  }
  if (!Array.isArray(value.operations) || !isRecord(value.base) || !isRecord(value.impact)) {
    return null;
  }
  return value as unknown as AssistantProposal;
}

function parseOptions(value: Prisma.JsonValue | null): string[] {
  if (!isRecord(value) || !Array.isArray(value.options)) {
    return [];
  }
  return value.options.filter((option): option is string => typeof option === "string");
}

function parseIndexes(value: Prisma.JsonValue | null): number[] | null {
  if (!Array.isArray(value)) {
    return null;
  }
  return value.filter((entry): entry is number => typeof entry === "number");
}

export function serializeAssistantMessage(row: AssistantMessageRow): AssistantMessageClient {
  const responseType = row.responseType ? RESPONSE_TYPES[row.responseType] : null;
  return {
    id: row.id,
    role: row.role === "USER" ? "user" : "assistant",
    content: row.content,
    createdAt: row.createdAt.toISOString(),
    responseType,
    options: responseType === "clarify" ? parseOptions(row.proposalJson) : [],
    proposal: responseType === "patch" ? parseStoredProposal(row.proposalJson) : null,
    proposalStatus: row.proposalStatus ? STATUSES[row.proposalStatus] : null,
    appliedOperationIndexes: parseIndexes(row.appliedOperationIndexes),
    feedback: row.feedback === 1 ? 1 : row.feedback === -1 ? -1 : null,
  };
}

export function serializeAssistantMessages(rows: AssistantMessageRow[]): AssistantMessageClient[] {
  return rows.map(serializeAssistantMessage);
}
