/**
 * Estimate assistant v2 - shared domain types (server, client, evals).
 *
 * The model returns a flat operation list (see `src/ai/schemas/estimate-assistant-turn.ts`);
 * `normalizeAssistantOperations` turns it into the typed union below and drops invalid entries.
 */

import type { EstimateDiscount } from "@/features/estimates/lib/estimate-discount";

export type AssistantResponseType = "patch" | "answer" | "clarify";

export type AssistantIntent =
  | "add_scope"
  | "remove_scope"
  | "edit_items"
  | "budget_target"
  | "budget_adjustment"
  | "margin"
  | "question"
  | "other";

export type AssistantTarget = {
  kind: "gross" | "net";
  value: number;
};

export type MarginMode = "reprice" | "keep_prices";

export type AssistantOperation =
  | {
      op: "add_item";
      sectionId: string | null;
      sectionTitle: string;
      name: string;
      unit: string | null;
      quantity: number;
      unitPrice: number;
      vatRate: number;
      reason: string;
    }
  | {
      op: "update_item";
      itemId: string;
      changes: {
        name?: string;
        unit?: string;
        quantity?: number;
        unitPrice?: number;
        vatRate?: number;
      };
      reason: string;
    }
  | { op: "delete_item"; itemId: string; reason: string }
  | { op: "add_section"; title: string; reason: string }
  | { op: "rename_section"; sectionId: string; title: string; reason: string }
  | { op: "move_item"; itemId: string; sectionId: string | null; sectionTitle: string; reason: string }
  | { op: "set_margin"; marginPercent: number; mode: MarginMode; reason: string };

export type AssistantOperationKind = AssistantOperation["op"];

/** Minimal estimate state used for simulation (server and client). */
export type AssistantSnapshot = {
  marginPercent: number;
  /** Missing in proposals stored before discounts existed. */
  discount?: EstimateDiscount | null;
  /** The company's default VAT rate, for an estimate that has no items to follow yet. */
  defaultVatRate?: number | null;
  sections: Array<{
    id: string;
    title: string;
    sortOrder: number;
    items: Array<{
      id: string;
      name: string;
      unit: string | null;
      quantity: number;
      unitPrice: number;
      vatRate: number;
      sortOrder: number;
    }>;
  }>;
};

/** What the customer pays: totals after the estimate discount. */
export type Totals = { net: number; gross: number };

export type OperationImpact = {
  /** Gross delta when only this operation is applied to the base snapshot. */
  grossDelta: number;
  netDelta: number;
};

export type AssistantWarningCode =
  | "unit_price_change_exceeds_limit"
  | "target_missed"
  | "large_value_deleted"
  | "many_price_updates"
  | "vat_differs_from_section"
  | "invalid_operations_dropped";

export type AssistantWarning = {
  code: AssistantWarningCode;
  /** Operation index the warning belongs to, if any. */
  operationIndex?: number;
  params?: Record<string, string | number>;
};

export type ProposalImpact = {
  before: Totals;
  after: Totals;
  difference: Totals;
  marginBefore: number;
  marginAfter: number;
  operations: OperationImpact[];
};

export type AssistantProposal = {
  /** Version of this payload shape. */
  schema: 2;
  summary: string;
  assumptions: string[];
  intent: AssistantIntent;
  target: AssistantTarget | null;
  operations: AssistantOperation[];
  /** State the operations were planned against. Used for partial re-simulation and staleness. */
  base: AssistantSnapshot;
  currency: string;
  impact: ProposalImpact;
  warnings: AssistantWarning[];
};

export type ProposalStatusClient =
  | "pending"
  | "applied"
  | "partially_applied"
  | "rejected"
  | "superseded"
  | "stale"
  | "undone";

export type AssistantMessageClient = {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: string;
  responseType: AssistantResponseType | null;
  /** Clarify chips. */
  options: string[];
  proposal: AssistantProposal | null;
  proposalStatus: ProposalStatusClient | null;
  appliedOperationIndexes: number[] | null;
  feedback: 1 | -1 | null;
};

export type AssistantUsageClient = {
  remaining: number | null;
  max: number | null;
};

/** Events streamed from the assistant route (NDJSON, one per line). */
export type AssistantStreamEvent =
  | { type: "status"; step: "reading" | "planning" | "checking" | "repairing" | "saving" }
  | {
      type: "partial";
      responseType: AssistantResponseType | null;
      message: string;
      operations: Array<{ op: string | null; name: string | null; reason: string | null }>;
    }
  | {
      type: "final";
      userMessage: AssistantMessageClient;
      assistantMessage: AssistantMessageClient;
      usage: AssistantUsageClient;
    }
  | { type: "error"; code: AssistantErrorCode; message: string };

export type AssistantErrorCode =
  | "unauthorized"
  | "forbidden"
  | "not_editable"
  | "limit_reached"
  | "rate_limited"
  | "invalid_input"
  | "model_error"
  | "unknown";

export const ASSISTANT_EDIT_LIMITS = {
  /** Warn when a single unit price rises by more than this percent. */
  maxSingleLinePriceIncreasePercent: 40,
  /** Warn when more prices than this are changed for a budget request. */
  maxPriceUpdatesForBudget: 6,
  /** Target counts as hit within this percent. */
  targetTolerancePercent: 2,
  /** Ask the model to repair when the target is missed by more than this percent. */
  repairWhenTargetMissedPercent: 5,
  /** Warn when deletions remove more than this share of gross. */
  largeDeletionShare: 0.2,
} as const;
