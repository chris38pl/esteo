import type { EstimateAssistantTurnOutput } from "@/ai/schemas/estimate-assistant-turn";

import type {
  AssistantIntent,
  AssistantProposal,
  AssistantSnapshot,
  AssistantTarget,
} from "./assistant-types";
import { calibrateOperationsToTarget } from "./calibrate-to-target";
import { normalizeAssistantOperations, type DroppedOperation } from "./normalize-operations";
import { computeProposalImpact } from "./simulate";
import { validateAssistantProposal } from "./validate-proposal";

export type BuiltAssistantTurn =
  | {
      responseType: "answer";
      message: string;
      intent: AssistantIntent;
    }
  | {
      responseType: "clarify";
      message: string;
      options: string[];
      intent: AssistantIntent;
    }
  | {
      responseType: "patch";
      message: string;
      proposal: AssistantProposal;
      dropped: DroppedOperation[];
    };

function resolveTarget(
  output: EstimateAssistantTurnOutput,
  fallbackTarget: AssistantTarget | null,
): AssistantTarget | null {
  const budgetIntent = output.intent === "budget_target" || output.intent === "budget_adjustment";
  if (!budgetIntent) return null;
  // The parsed target is exact arithmetic; the model's is a fallback for wording the parser misses.
  if (fallbackTarget) return fallbackTarget;
  if (output.target && Number.isFinite(output.target.value) && output.target.value > 0) {
    return output.target;
  }
  return null;
}

/**
 * Turns raw model output into what the UI and storage use. A patch without valid operations
 * becomes an answer, so the user never sees an empty review card.
 */
export function buildAssistantTurn(input: {
  output: EstimateAssistantTurnOutput;
  base: AssistantSnapshot;
  currency: string;
  fallbackTarget: AssistantTarget | null;
}): BuiltAssistantTurn {
  const { output, base } = input;
  const message = output.message.trim();

  const options = output.options.map((option) => option.trim()).filter(Boolean).slice(0, 4);
  const normalized = normalizeAssistantOperations(output.operations, base);

  // Options without valid operations are a question, whatever responseType the model chose.
  if (
    output.responseType === "clarify" ||
    (normalized.operations.length === 0 && options.length >= 2)
  ) {
    return { responseType: "clarify", message, options, intent: output.intent };
  }

  const { dropped } = normalized;

  if (output.responseType === "answer" || normalized.operations.length === 0) {
    return { responseType: "answer", message, intent: output.intent };
  }

  const target = resolveTarget(output, input.fallbackTarget);
  // The model picks which prices to change; the exact amounts are solved here.
  const { operations } = calibrateOperationsToTarget(base, normalized.operations, target);
  const impact = computeProposalImpact(base, operations);
  const warnings = validateAssistantProposal({
    base,
    operations,
    impact,
    intent: output.intent,
    target,
    dropped,
  });

  return {
    responseType: "patch",
    message,
    dropped,
    proposal: {
      schema: 2,
      summary: message,
      assumptions: output.assumptions.map((a) => a.trim()).filter(Boolean).slice(0, 5),
      intent: output.intent,
      target,
      operations,
      base,
      currency: input.currency,
      impact,
      warnings,
    },
  };
}
