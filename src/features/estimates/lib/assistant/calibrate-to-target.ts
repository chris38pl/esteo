import { applyOperationsToSnapshot } from "./apply-operations";
import type { AssistantOperation, AssistantSnapshot, AssistantTarget } from "./assistant-types";
import { ASSISTANT_EDIT_LIMITS } from "./assistant-types";
import { roundMoney, snapshotTotals, targetValueFor } from "./simulate";

/** A calibrated price never drops below this share of the original price. */
const MAX_CALIBRATED_CUT = 0.5;
/** Already within this percent: leave the model's numbers alone. */
const CALIBRATION_SKIP_PERCENT = 0.5;
const SEARCH_STEPS = 48;

type PriceOperation = Extract<AssistantOperation, { op: "update_item" }> & {
  changes: { unitPrice: number };
};

export type CalibrationResult = {
  operations: AssistantOperation[];
  /** True when at least one price or the margin was changed to hit the target. */
  calibrated: boolean;
};

function findItemPrice(base: AssistantSnapshot, itemId: string): number | null {
  for (const section of base.sections) {
    const item = section.items.find((candidate) => candidate.id === itemId);
    if (item) return item.unitPrice;
  }
  return null;
}

function valueFor(base: AssistantSnapshot, operations: AssistantOperation[], target: AssistantTarget) {
  return targetValueFor(snapshotTotals(applyOperationsToSnapshot(base, operations)), target);
}

/**
 * Searches s in [low, high] so that value(s) lands closest to the target. value must move
 * monotonically with s; direction says whether it grows (1) or falls (-1).
 */
function searchScale(
  evaluate: (s: number) => number,
  targetValue: number,
  low: number,
  high: number,
  direction: 1 | -1,
): number {
  let lo = low;
  let hi = high;
  for (let step = 0; step < SEARCH_STEPS; step += 1) {
    const mid = (lo + hi) / 2;
    const value = evaluate(mid);
    if ((value - targetValue) * direction < 0) lo = mid;
    else hi = mid;
  }
  const candidates = [lo, hi];
  return candidates.reduce((best, s) =>
    Math.abs(evaluate(s) - targetValue) < Math.abs(evaluate(best) - targetValue) ? s : best,
  );
}

/** Keeps whole-number prices whole when the model and the estimate both used them. */
function roundPrice(oldPrice: number, proposed: number, next: number): number {
  const wholeNumbers = Number.isInteger(oldPrice) && Number.isInteger(proposed) && oldPrice >= 20;
  const rounded = wholeNumbers ? Math.round(next) : roundMoney(next);
  return Math.max(0.01, rounded);
}

/**
 * The model chooses which prices to change for a budget request; this fixes how much, so the
 * total lands on the target. Each price change is scaled by the same factor, capped so that no
 * price falls by more than half or rises past the single-line warning limit. When there are no
 * price changes but a repricing margin change, the margin is solved instead.
 */
export function calibrateOperationsToTarget(
  base: AssistantSnapshot,
  operations: AssistantOperation[],
  target: AssistantTarget | null,
): CalibrationResult {
  const unchanged = { operations, calibrated: false };
  if (!target || target.value <= 0 || operations.length === 0) return unchanged;

  const currentValue = valueFor(base, operations, target);
  const missPercent = (Math.abs(currentValue - target.value) / target.value) * 100;
  if (missPercent <= CALIBRATION_SKIP_PERCENT) return unchanged;

  const beforeValue = targetValueFor(snapshotTotals(base), target);
  const direction: 1 | -1 = target.value >= beforeValue ? 1 : -1;
  const deletedIds = new Set(
    operations.flatMap((operation) => (operation.op === "delete_item" ? [operation.itemId] : [])),
  );

  const adjustable = new Map<number, { oldPrice: number; proposed: number }>();
  operations.forEach((operation, index) => {
    if (operation.op !== "update_item" || operation.changes.unitPrice === undefined) return;
    if (deletedIds.has(operation.itemId)) return;
    const oldPrice = findItemPrice(base, operation.itemId);
    if (oldPrice === null || oldPrice <= 0) return;
    const delta = operation.changes.unitPrice - oldPrice;
    if (delta !== 0 && Math.sign(delta) === direction) {
      adjustable.set(index, { oldPrice, proposed: operation.changes.unitPrice });
    }
  });

  if (adjustable.size > 0) {
    const priceAt = (index: number, s: number) => {
      const { oldPrice, proposed } = adjustable.get(index)!;
      const next = oldPrice + s * (proposed - oldPrice);
      const floor = oldPrice * (1 - MAX_CALIBRATED_CUT);
      const ceiling = oldPrice * (1 + ASSISTANT_EDIT_LIMITS.maxSingleLinePriceIncreasePercent / 100);
      return Math.min(ceiling, Math.max(floor, next));
    };
    const withScale = (s: number, round: boolean): AssistantOperation[] =>
      operations.map((operation, index) => {
        const entry = adjustable.get(index);
        if (!entry || operation.op !== "update_item") return operation;
        const price = priceAt(index, s);
        return {
          ...operation,
          changes: {
            ...operation.changes,
            unitPrice: round ? roundPrice(entry.oldPrice, entry.proposed, price) : price,
          },
        } satisfies PriceOperation;
      });

    // A larger s moves prices further in the requested direction.
    const s = searchScale((scale) => valueFor(base, withScale(scale, false), target), target.value, 0, 25, direction);
    const calibrated = withScale(s, true).filter((operation, index) => {
      // A change scaled down to nothing is dropped, unless it also changes another field.
      const entry = adjustable.get(index);
      if (!entry || operation.op !== "update_item") return true;
      const otherChanges = Object.keys(operation.changes).some((key) => key !== "unitPrice");
      return otherChanges || operation.changes.unitPrice !== entry.oldPrice;
    });
    const calibratedMiss = Math.abs(valueFor(base, calibrated, target) - target.value);
    return calibratedMiss < Math.abs(currentValue - target.value)
      ? { operations: calibrated, calibrated: true }
      : unchanged;
  }

  const marginIndex = operations.findIndex(
    (operation) => operation.op === "set_margin" && operation.mode === "reprice",
  );
  if (marginIndex === -1) return unchanged;

  const withMargin = (marginPercent: number): AssistantOperation[] =>
    operations.map((operation, index) =>
      index === marginIndex && operation.op === "set_margin" ? { ...operation, marginPercent } : operation,
    );
  // A higher margin raises every repriced price.
  const margin = Math.round(
    searchScale((m) => valueFor(base, withMargin(m), target), target.value, 0, 100, 1) * 10,
  ) / 10;
  const calibrated = withMargin(margin);
  const calibratedMiss = Math.abs(valueFor(base, calibrated, target) - target.value);
  return calibratedMiss < Math.abs(currentValue - target.value)
    ? { operations: calibrated, calibrated: true }
    : unchanged;
}
