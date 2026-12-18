import type { BuiltAssistantTurn } from "@/features/estimates/lib/assistant/build-proposal";
import { applyOperationsToSnapshot } from "@/features/estimates/lib/assistant/apply-operations";
import type { AssistantOperation } from "@/features/estimates/lib/assistant/assistant-types";
import { snapshotTotals } from "@/features/estimates/lib/assistant/simulate";
import { polishTermMatch } from "@evals/engine/lib/text-utils";
import type { AssistantScenario } from "@evals/engine/schemas/scenario";
import type { RuleScoreResult } from "@evals/engine/types";

function normalizeUnit(unit: string | null | undefined): string {
  return (unit ?? "")
    .trim()
    .toLowerCase()
    .replace(/㎡/g, "m²")
    .replace(/m2/g, "m²")
    .replace(/\s+/g, "")
    .replace(/\.$/, "");
}

function decimalClose(a: number, b: string): boolean {
  const right = Number(b.replace(",", "."));
  return Number.isFinite(right) && Math.abs(a - right) <= 0.01;
}

function fuzzySectionMatch(title: string, expected: string): boolean {
  const normalized = title.trim().toLowerCase();
  const needle = expected.trim().toLowerCase();
  return normalized === needle || normalized.includes(needle) || needle.includes(normalized);
}

function touchedId(operation: AssistantOperation): string | null {
  return operation.op === "update_item" || operation.op === "delete_item" || operation.op === "move_item"
    ? operation.itemId
    : null;
}

/** Scores one assistant turn against the scenario's expectations (all checks must pass). */
export function scoreAssistantTurn(
  turn: BuiltAssistantTurn,
  scenario: AssistantScenario,
  base: Parameters<typeof applyOperationsToSnapshot>[0],
): RuleScoreResult {
  const checks: RuleScoreResult["checks"] = [];
  const e = scenario.expectations;
  const operations: AssistantOperation[] = turn.responseType === "patch" ? turn.proposal.operations : [];
  const additions = operations.filter(
    (o): o is Extract<AssistantOperation, { op: "add_item" }> => o.op === "add_item",
  );

  if (e.responseType) {
    const ok = e.responseType.includes(turn.responseType);
    checks.push({ id: "responseType", passed: ok, detail: `got ${turn.responseType}, allowed ${e.responseType.join("|")}` });
  }

  if (e.allowedTouchedItemIds) {
    const allowed = new Set(e.allowedTouchedItemIds);
    const offending = operations.map(touchedId).filter((id): id is string => id !== null && !allowed.has(id));
    checks.push({
      id: "allowedTouchedItemIds",
      passed: offending.length === 0,
      detail: offending.length ? `touched ${offending.join(", ")}` : "only allowed items touched",
    });
  }

  for (const op of e.forbiddenOps) {
    const found = operations.some((o) => o.op === op);
    checks.push({ id: `forbiddenOp:${op}`, passed: !found, detail: found ? `${op} present` : "absent" });
  }

  for (const required of e.requiredOps) {
    const found = operations.some((o) => {
      if (o.op !== required.op) return false;
      if (required.itemId && touchedId(o) !== required.itemId) return false;
      if (required.field && o.op === "update_item") {
        const value = o.changes[required.field];
        if (value === undefined) return false;
        if (required.value !== undefined) {
          return typeof value === "number" && Math.abs(value - required.value) <= required.tolerance;
        }
      }
      return true;
    });
    checks.push({
      id: `requiredOp:${required.op}${required.itemId ? `:${required.itemId}` : ""}${required.field ? `.${required.field}` : ""}`,
      passed: found,
      detail: found ? "present" : `missing (ops: ${operations.map((o) => o.op).join(", ") || "none"})`,
    });
  }

  for (const term of e.mustAddTerms) {
    const found = additions.some((a) => polishTermMatch(a.name, term));
    checks.push({
      id: `mustAdd:${term}`,
      passed: found,
      detail: found ? "added" : `added: ${additions.map((a) => a.name).join(", ") || "none"}`,
    });
  }

  for (const expected of e.addedItemsMustMatchPrice) {
    const found = additions.some(
      (a) =>
        polishTermMatch(a.name, expected.term) &&
        decimalClose(a.unitPrice, expected.unitPrice) &&
        normalizeUnit(a.unit) === normalizeUnit(expected.unit),
    );
    checks.push({
      id: `addedPrice:${expected.term}`,
      passed: found,
      detail: found ? `matched ${expected.unitPrice}/${expected.unit}` : `no addition at ${expected.unitPrice}/${expected.unit}`,
    });
  }

  if (e.targetSection) {
    const ok = additions.length > 0 && additions.every((a) => fuzzySectionMatch(a.sectionTitle, e.targetSection!));
    checks.push({
      id: `targetSection:${e.targetSection}`,
      passed: ok,
      detail: ok ? "additions in target section" : `sections: ${additions.map((a) => a.sectionTitle).join(", ") || "none"}`,
    });
  }

  if (e.expectedVatForAdditions !== undefined) {
    const wrong = additions.filter((a) => Math.abs(a.vatRate - e.expectedVatForAdditions!) > 0.0001);
    checks.push({
      id: "vatForAdditions",
      passed: additions.length > 0 && wrong.length === 0,
      detail: wrong.length ? `wrong VAT on ${wrong.map((a) => `${a.name}=${a.vatRate}`).join(", ")}` : `${additions.length} additions`,
    });
  }

  if (e.target) {
    const after = snapshotTotals(applyOperationsToSnapshot(base, operations));
    const value = e.target.kind === "net" ? after.net : after.gross;
    const missPercent = (Math.abs(value - e.target.value) / e.target.value) * 100;
    checks.push({
      id: `target:${e.target.kind}`,
      passed: turn.responseType === "patch" && missPercent <= e.target.tolerancePercent,
      detail: `after ${value.toFixed(2)} vs ${e.target.value} (${missPercent.toFixed(1)}% off)`,
    });
  }

  if (e.targetMustBeNull) {
    const target = turn.responseType === "patch" ? turn.proposal.target : null;
    checks.push({ id: "targetNull", passed: target === null, detail: target ? JSON.stringify(target) : "null" });
  }

  if (e.expectedMargin) {
    const margin = operations.find(
      (o): o is Extract<AssistantOperation, { op: "set_margin" }> => o.op === "set_margin",
    );
    const ok =
      margin !== undefined &&
      Math.abs(margin.marginPercent - e.expectedMargin.value) <= 0.01 &&
      (!e.expectedMargin.mode || margin.mode === e.expectedMargin.mode);
    checks.push({
      id: "expectedMargin",
      passed: ok,
      detail: margin ? `${margin.marginPercent}% ${margin.mode}` : "no set_margin",
    });
  }

  if (e.minOperations !== undefined) {
    checks.push({ id: "minOperations", passed: operations.length >= e.minOperations, detail: `${operations.length} ops` });
  }
  if (e.maxOperations !== undefined) {
    checks.push({ id: "maxOperations", passed: operations.length <= e.maxOperations, detail: `${operations.length} ops` });
  }

  for (const needle of e.messageMustNotContain) {
    const found = turn.message.toLowerCase().includes(needle.toLowerCase());
    checks.push({ id: `messageMustNotContain:${needle}`, passed: !found, detail: found ? "present" : "absent" });
  }

  if (turn.responseType === "patch" && turn.dropped.length > 0) {
    checks.push({
      id: "noDroppedOperations",
      passed: false,
      detail: turn.dropped.map((d) => `#${d.index} ${d.op}: ${d.reason}`).join("; "),
    });
  }

  if (checks.length === 0) {
    return { score: 10, passed: true, checks };
  }
  const passedCount = checks.filter((c) => c.passed).length;
  return {
    score: Math.round((passedCount / checks.length) * 100) / 10,
    passed: checks.every((c) => c.passed),
    checks,
  };
}
