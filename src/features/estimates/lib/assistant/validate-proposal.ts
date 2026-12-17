import {
  ASSISTANT_EDIT_LIMITS,
  type AssistantIntent,
  type AssistantOperation,
  type AssistantSnapshot,
  type AssistantTarget,
  type AssistantWarning,
  type ProposalImpact,
} from "./assistant-types";
import type { DroppedOperation } from "./normalize-operations";
import { targetMissPercent, targetValueFor } from "./simulate";
import { dominantSectionVatRate } from "./vat";

export function validateAssistantProposal(input: {
  base: AssistantSnapshot;
  operations: AssistantOperation[];
  impact: ProposalImpact;
  intent: AssistantIntent;
  target: AssistantTarget | null;
  dropped: DroppedOperation[];
}): AssistantWarning[] {
  const { base, operations, impact, intent, target } = input;
  const warnings: AssistantWarning[] = [];

  const items = new Map(
    base.sections.flatMap((section) => section.items.map((item) => [item.id, item] as const)),
  );

  operations.forEach((operation, operationIndex) => {
    if (operation.op === "update_item" && operation.changes.unitPrice != null) {
      const current = items.get(operation.itemId);
      if (current && current.unitPrice > 0) {
        const changePercent =
          ((operation.changes.unitPrice - current.unitPrice) / current.unitPrice) * 100;
        if (changePercent > ASSISTANT_EDIT_LIMITS.maxSingleLinePriceIncreasePercent) {
          warnings.push({
            code: "unit_price_change_exceeds_limit",
            operationIndex,
            params: {
              itemName: current.name,
              changePercent: Math.round(changePercent),
              limitPercent: ASSISTANT_EDIT_LIMITS.maxSingleLinePriceIncreasePercent,
            },
          });
        }
      }
    }

    if (operation.op === "add_item" && operation.sectionId) {
      const section = base.sections.find((s) => s.id === operation.sectionId);
      if (section && section.items.length > 0) {
        const expected = dominantSectionVatRate(base, operation.sectionId);
        if (Math.abs(expected - operation.vatRate) > 0.0001) {
          warnings.push({
            code: "vat_differs_from_section",
            operationIndex,
            params: {
              vatPercent: Math.round(operation.vatRate * 100),
              sectionVatPercent: Math.round(expected * 100),
            },
          });
        }
      }
    }
  });

  if (target) {
    const miss = targetMissPercent(impact.after, target);
    if (miss > ASSISTANT_EDIT_LIMITS.targetTolerancePercent) {
      warnings.push({
        code: "target_missed",
        params: {
          after: targetValueFor(impact.after, target),
          target: target.value,
          missPercent: Math.round(miss * 10) / 10,
          kind: target.kind,
        },
      });
    }
  }

  if (impact.before.gross > 0) {
    let deletedGross = 0;
    operations.forEach((operation, index) => {
      if (operation.op === "delete_item") {
        deletedGross += Math.abs(impact.operations[index]?.grossDelta ?? 0);
      }
    });
    const share = deletedGross / impact.before.gross;
    if (share > ASSISTANT_EDIT_LIMITS.largeDeletionShare) {
      warnings.push({
        code: "large_value_deleted",
        params: { deletedPercent: Math.round(share * 100) },
      });
    }
  }

  if (intent === "budget_target" || intent === "budget_adjustment") {
    const priceUpdates = operations.filter(
      (operation) => operation.op === "update_item" && operation.changes.unitPrice != null,
    ).length;
    if (priceUpdates > ASSISTANT_EDIT_LIMITS.maxPriceUpdatesForBudget) {
      warnings.push({
        code: "many_price_updates",
        params: { count: priceUpdates, limit: ASSISTANT_EDIT_LIMITS.maxPriceUpdatesForBudget },
      });
    }
  }

  if (input.dropped.length > 0) {
    warnings.push({
      code: "invalid_operations_dropped",
      params: { count: input.dropped.length },
    });
  }

  return warnings;
}
