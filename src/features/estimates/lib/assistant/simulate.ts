import { calculateEstimate } from "@/features/estimates/lib/calculate-estimate";

import { applyOperationsToSnapshot } from "./apply-operations";
import type {
  AssistantOperation,
  AssistantSnapshot,
  AssistantTarget,
  ProposalImpact,
  Totals,
} from "./assistant-types";

export function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

export function snapshotTotals(snapshot: AssistantSnapshot): Totals {
  const result = calculateEstimate(
    snapshot.sections.flatMap((section) =>
      section.items.map((item) => ({
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        vatRate: item.vatRate,
      })),
    ),
    snapshot.marginPercent,
    snapshot.discount,
  );
  return { net: roundMoney(result.totalNet), gross: roundMoney(result.totalGross) };
}

export function computeProposalImpact(
  base: AssistantSnapshot,
  operations: AssistantOperation[],
): ProposalImpact {
  const before = snapshotTotals(base);
  const afterSnapshot = applyOperationsToSnapshot(base, operations);
  const after = snapshotTotals(afterSnapshot);

  return {
    before,
    after,
    difference: {
      net: roundMoney(after.net - before.net),
      gross: roundMoney(after.gross - before.gross),
    },
    marginBefore: base.marginPercent,
    marginAfter: afterSnapshot.marginPercent,
    operations: operations.map((operation) => {
      const alone = snapshotTotals(applyOperationsToSnapshot(base, [operation]));
      return {
        grossDelta: roundMoney(alone.gross - before.gross),
        netDelta: roundMoney(alone.net - before.net),
      };
    }),
  };
}

/** Totals for a subset of operations (partial acceptance in the review card). */
export function computeSelectionTotals(
  base: AssistantSnapshot,
  operations: AssistantOperation[],
  selectedIndexes: ReadonlySet<number>,
): { before: Totals; after: Totals; difference: Totals } {
  const before = snapshotTotals(base);
  const selected = operations.filter((_, index) => selectedIndexes.has(index));
  const after = snapshotTotals(applyOperationsToSnapshot(base, selected));
  return {
    before,
    after,
    difference: {
      net: roundMoney(after.net - before.net),
      gross: roundMoney(after.gross - before.gross),
    },
  };
}

export function targetValueFor(totals: Totals, target: AssistantTarget): number {
  return target.kind === "net" ? totals.net : totals.gross;
}

/** Absolute miss in percent of the target value (0 when the target is 0). */
export function targetMissPercent(totals: Totals, target: AssistantTarget): number {
  if (target.value === 0) {
    return 0;
  }
  return Math.abs((targetValueFor(totals, target) - target.value) / target.value) * 100;
}
