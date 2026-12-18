/**
 * Deterministic tests for the estimate assistant domain layer (no model calls).
 * Run: npm run test:assistant
 */
import assert from "node:assert/strict";

import type { RawAssistantOperation } from "@/ai/schemas/estimate-assistant-turn";
import {
  buildEstimateAssistantMessages,
  formatEstimateState,
} from "@/ai/prompts/estimate-assistant";

import { applyOperationsToSnapshot, repriceForMargin } from "./apply-operations";
import type { AssistantOperation, AssistantSnapshot } from "./assistant-types";
import { buildAssistantTurn } from "./build-proposal";
import { calibrateOperationsToTarget } from "./calibrate-to-target";
import { normalizeAssistantOperations } from "./normalize-operations";
import { parseBudgetTarget } from "./parse-budget-target";
import { parseStoredProposal } from "./serialize-assistant-messages";
import { computeProposalImpact, computeSelectionTotals, snapshotTotals } from "./simulate";
import { findStaleOperations } from "./staleness";
import { validateAssistantProposal } from "./validate-proposal";
import { dominantEstimateVatRate, normalizeVatRate } from "./vat";

let failures = 0;
let passed = 0;

function test(name: string, fn: () => void) {
  try {
    fn();
    passed += 1;
  } catch (error) {
    failures += 1;
    console.error(`FAIL ${name}`);
    console.error(error instanceof Error ? error.message : error);
  }
}

const base: AssistantSnapshot = {
  marginPercent: 20,
  sections: [
    {
      id: "sec_bath",
      title: "Łazienka",
      sortOrder: 0,
      items: [
        { id: "it_tiles", name: "Układanie płytek", unit: "m2", quantity: 20, unitPrice: 150, vatRate: 0.08, sortOrder: 0 },
        { id: "it_wc", name: "Montaż WC", unit: "szt.", quantity: 1, unitPrice: 400, vatRate: 0.08, sortOrder: 1 },
      ],
    },
    {
      id: "sec_elec",
      title: "Elektryka",
      sortOrder: 1,
      items: [
        { id: "it_sockets", name: "Gniazdka", unit: "szt.", quantity: 10, unitPrice: 90, vatRate: 0.23, sortOrder: 0 },
        { id: "it_cable", name: "Okablowanie", unit: "mb", quantity: 100, unitPrice: 25, vatRate: 0.23, sortOrder: 1 },
      ],
    },
  ],
};

function raw(partial: Partial<RawAssistantOperation> & Pick<RawAssistantOperation, "op">): RawAssistantOperation {
  return {
    itemId: null,
    sectionId: null,
    sectionTitle: null,
    name: null,
    unit: null,
    quantity: null,
    unitPrice: null,
    vatRate: null,
    marginPercent: null,
    marginMode: null,
    reason: "test",
    ...partial,
  };
}

// ---------------------------------------------------------------------------
// Budget target parsing (regressions from the 2026-12-17 audit)
// ---------------------------------------------------------------------------

const totals = { gross: 48_000, net: 39_024 };
const targetCases: Array<[string, { kind: "gross" | "net"; value: number } | null]> = [
  ["obniż o 15%", { kind: "gross", value: 40_800 }],
  ["Obniż wycenę o 10%", { kind: "gross", value: 43_200 }],
  ["taniej o 15%", { kind: "gross", value: 40_800 }],
  ["podnieś o 10%", { kind: "gross", value: 52_800 }],
  ["Zwiększ narzut do 25%", null],
  ["podnieś marżę o 5%", null],
  ["ustaw cenę płytek na 120 zł", null],
  ["zmień ilość płytek na 25 m2", null],
  ["zmniejsz do 40 000 zł", { kind: "gross", value: 40_000 }],
  ["zrób z tego 35 tysięcy brutto", { kind: "gross", value: 35_000 }],
  ["zmieść się w 45 tys. netto", { kind: "net", value: 45_000 }],
  ["Zmieść się w 45 000 zł brutto", { kind: "gross", value: 45_000 }],
  ["make it 45k gross", { kind: "gross", value: 45_000 }],
  ["reduce the total by 8%", { kind: "gross", value: 44_160 }],
  ["dodaj 2 gniazdka", null],
  ["dodaj montaż bidetu za 300 zł", null],
];
for (const [message, expected] of targetCases) {
  test(`parseBudgetTarget: ${message}`, () => {
    assert.deepEqual(parseBudgetTarget(message, totals), expected);
  });
}

// ---------------------------------------------------------------------------
// VAT normalisation
// ---------------------------------------------------------------------------

test("an estimate without items follows the company's default VAT rate", () => {
  const empty = { marginPercent: 0, sections: [] };
  assert.equal(dominantEstimateVatRate(empty), 0.23);
  assert.equal(dominantEstimateVatRate({ ...empty, defaultVatRate: null }), 0.23);
  assert.equal(dominantEstimateVatRate({ ...empty, defaultVatRate: 0.08 }), 0.08);
  assert.equal(dominantEstimateVatRate({ ...empty, defaultVatRate: 0 }), 0);
});

test("normalizeVatRate accepts fractions and percents", () => {
  assert.equal(normalizeVatRate(0.23), 0.23);
  assert.equal(normalizeVatRate(23), 0.23);
  assert.equal(normalizeVatRate(8), 0.08);
  assert.equal(normalizeVatRate(0), 0);
  assert.equal(normalizeVatRate(-1), null);
});

// ---------------------------------------------------------------------------
// Normalisation of model output
// ---------------------------------------------------------------------------

test("unknown ids and no-op updates are dropped", () => {
  const { operations, dropped } = normalizeAssistantOperations(
    [
      raw({ op: "update_item", itemId: "it_missing", unitPrice: 10 }),
      raw({ op: "update_item", itemId: "it_wc", unitPrice: 400 }),
      raw({ op: "delete_item", itemId: "other_workspace_item" }),
      raw({ op: "update_item", itemId: "it_tiles", unitPrice: 140 }),
    ],
    base,
  );
  assert.equal(operations.length, 1);
  assert.deepEqual(
    dropped.map((d) => d.reason),
    ["unknown_item", "no_changes", "unknown_item"],
  );
});

test("delete wins over update of the same item", () => {
  const { operations, dropped } = normalizeAssistantOperations(
    [
      raw({ op: "update_item", itemId: "it_wc", unitPrice: 300 }),
      raw({ op: "delete_item", itemId: "it_wc" }),
    ],
    base,
  );
  assert.deepEqual(operations.map((o) => o.op), ["delete_item"]);
  assert.equal(dropped[0].reason, "conflicts_with_delete");
});

test("add_item takes the section's VAT when the model gives none, and matches section by title", () => {
  const { operations } = normalizeAssistantOperations(
    [raw({ op: "add_item", sectionTitle: "elektryka", name: "Włącznik", unit: "szt.", quantity: 2, unitPrice: 60 })],
    base,
  );
  const op = operations[0] as Extract<AssistantOperation, { op: "add_item" }>;
  assert.equal(op.sectionId, "sec_elec");
  assert.equal(op.vatRate, 0.23);
});

test("add_item VAT given as 8 becomes 0.08", () => {
  const { operations } = normalizeAssistantOperations(
    [raw({ op: "add_item", sectionId: "sec_bath", name: "Bidet", unit: "szt.", quantity: 1, unitPrice: 320, vatRate: 8 })],
    base,
  );
  assert.equal((operations[0] as Extract<AssistantOperation, { op: "add_item" }>).vatRate, 0.08);
});

test("margin above 100 is dropped, unchanged margin is a no-op", () => {
  const { operations, dropped } = normalizeAssistantOperations(
    [raw({ op: "set_margin", marginPercent: 150 }), raw({ op: "set_margin", marginPercent: 20 })],
    base,
  );
  assert.equal(operations.length, 0);
  assert.deepEqual(dropped.map((d) => d.reason), ["invalid_number", "no_changes"]);
});

// ---------------------------------------------------------------------------
// Applying operations and simulation
// ---------------------------------------------------------------------------

test("set_margin reprice keeps cost and scales prices", () => {
  const next = applyOperationsToSnapshot(base, [
    { op: "set_margin", marginPercent: 25, mode: "reprice", reason: "" },
  ]);
  const tiles = next.sections[0].items[0];
  assert.equal(tiles.unitPrice, repriceForMargin(150, 20, 25));
  assert.equal(Math.round((tiles.unitPrice / 1.25) * 100) / 100, 125);
  assert.equal(next.marginPercent, 25);
});

test("set_margin keep_prices leaves prices alone", () => {
  const next = applyOperationsToSnapshot(base, [
    { op: "set_margin", marginPercent: 30, mode: "keep_prices", reason: "" },
  ]);
  assert.equal(next.sections[0].items[0].unitPrice, 150);
  assert.equal(snapshotTotals(next).gross, snapshotTotals(base).gross);
});

test("add_item into a new section creates it once", () => {
  const next = applyOperationsToSnapshot(base, [
    { op: "add_item", sectionId: null, sectionTitle: "Malowanie", name: "Gruntowanie", unit: "m2", quantity: 40, unitPrice: 8, vatRate: 0.08, reason: "" },
    { op: "add_item", sectionId: null, sectionTitle: "malowanie", name: "Malowanie 2x", unit: "m2", quantity: 40, unitPrice: 18, vatRate: 0.08, reason: "" },
  ]);
  assert.equal(next.sections.length, 3);
  assert.equal(next.sections[2].items.length, 2);
  assert.ok(next.sections[2].id.startsWith("new-section:"));
});

test("move_item moves an item between sections", () => {
  const next = applyOperationsToSnapshot(base, [
    { op: "move_item", itemId: "it_cable", sectionId: "sec_bath", sectionTitle: "Łazienka", reason: "" },
  ]);
  assert.equal(next.sections[0].items.length, 3);
  assert.equal(next.sections[1].items.length, 1);
});

test("impact: per-operation deltas and selection totals are consistent", () => {
  const ops: AssistantOperation[] = [
    { op: "update_item", itemId: "it_tiles", changes: { unitPrice: 130 }, reason: "" },
    { op: "delete_item", itemId: "it_wc", reason: "" },
  ];
  const impact = computeProposalImpact(base, ops);
  assert.equal(impact.operations[0].grossDelta, -432);
  assert.equal(impact.operations[1].grossDelta, -432);
  assert.equal(impact.difference.gross, -864);
  const onlyFirst = computeSelectionTotals(base, ops, new Set([0]));
  assert.equal(onlyFirst.difference.gross, -432);
});

// ---------------------------------------------------------------------------
// Staleness
// ---------------------------------------------------------------------------

test("an unrelated edit does not make the proposal stale", () => {
  const ops: AssistantOperation[] = [
    { op: "update_item", itemId: "it_tiles", changes: { unitPrice: 130 }, reason: "" },
  ];
  const current = applyOperationsToSnapshot(base, [
    { op: "update_item", itemId: "it_cable", changes: { quantity: 120 }, reason: "" },
  ]);
  assert.deepEqual(findStaleOperations(base, current, ops, [0]), []);
});

test("an edit to a touched item makes that operation stale", () => {
  const ops: AssistantOperation[] = [
    { op: "update_item", itemId: "it_tiles", changes: { unitPrice: 130 }, reason: "" },
    { op: "delete_item", itemId: "it_wc", reason: "" },
  ];
  const current = applyOperationsToSnapshot(base, [
    { op: "update_item", itemId: "it_tiles", changes: { quantity: 22 }, reason: "" },
  ]);
  assert.deepEqual(findStaleOperations(base, current, ops, [0, 1]), [0]);
});

test("ids recreated by an undo make operations stale", () => {
  const ops: AssistantOperation[] = [{ op: "delete_item", itemId: "it_wc", reason: "" }];
  const current: AssistantSnapshot = {
    ...base,
    sections: base.sections.map((s) => ({ ...s, items: s.items.map((i) => ({ ...i, id: `${i.id}_new` })) })),
  };
  assert.deepEqual(findStaleOperations(base, current, ops, [0]), [0]);
});

test("a margin change makes set_margin stale", () => {
  const ops: AssistantOperation[] = [{ op: "set_margin", marginPercent: 25, mode: "reprice", reason: "" }];
  assert.deepEqual(findStaleOperations(base, { ...base, marginPercent: 22 }, ops, [0]), [0]);
});

// ---------------------------------------------------------------------------
// Validation and turn building
// ---------------------------------------------------------------------------

test("validation flags a missed target, a large deletion and a big price jump", () => {
  const ops: AssistantOperation[] = [
    { op: "update_item", itemId: "it_sockets", changes: { unitPrice: 200 }, reason: "" },
    { op: "delete_item", itemId: "it_tiles", reason: "" },
  ];
  const impact = computeProposalImpact(base, ops);
  const warnings = validateAssistantProposal({
    base,
    operations: ops,
    impact,
    intent: "budget_target",
    target: { kind: "gross", value: 1_000 },
    dropped: [],
  });
  const codes = warnings.map((w) => w.code).sort();
  assert.deepEqual(codes, ["large_value_deleted", "target_missed", "unit_price_change_exceeds_limit"]);
  assert.equal(warnings.find((w) => w.code === "unit_price_change_exceeds_limit")?.operationIndex, 0);
});

test("a patch whose operations are all invalid becomes an answer", () => {
  const turn = buildAssistantTurn({
    output: {
      responseType: "patch",
      intent: "edit_items",
      target: null,
      plan: "",
      message: "Nie znalazłem tej pozycji.",
      operations: [raw({ op: "delete_item", itemId: "nope" })],
      assumptions: [],
      options: [],
    },
    base,
    currency: "PLN",
    fallbackTarget: null,
  });
  assert.equal(turn.responseType, "answer");
});

test("a margin request never carries a budget target", () => {
  const turn = buildAssistantTurn({
    output: {
      responseType: "patch",
      intent: "margin",
      target: { kind: "gross", value: 60_000 },
      plan: "",
      message: "Narzut 25%.",
      operations: [raw({ op: "set_margin", marginPercent: 25, marginMode: "reprice" })],
      assumptions: [],
      options: [],
    },
    base,
    currency: "PLN",
    fallbackTarget: null,
  });
  assert.equal(turn.responseType, "patch");
  if (turn.responseType === "patch") {
    assert.equal(turn.proposal.target, null);
    assert.equal(turn.proposal.impact.marginAfter, 25);
  }
});

test("clarify keeps at most four non-empty options", () => {
  const turn = buildAssistantTurn({
    output: {
      responseType: "clarify",
      intent: "edit_items",
      target: null,
      plan: "",
      message: "Którą pozycję?",
      operations: [],
      assumptions: [],
      options: ["A", " ", "B", "C", "D", "E"],
    },
    base,
    currency: "PLN",
    fallbackTarget: null,
  });
  assert.equal(turn.responseType, "clarify");
  if (turn.responseType === "clarify") assert.deepEqual(turn.options, ["A", "B", "C", "D"]);
});

test("legacy v1 proposals are not actionable", () => {
  assert.equal(parseStoredProposal({ patch: {}, guidance: {} }), null);
  assert.equal(parseStoredProposal(null), null);
});

// ---------------------------------------------------------------------------
// Prompt layout
// ---------------------------------------------------------------------------

test("estimate state lists ids, VAT and section shares", () => {
  const text = formatEstimateState(base, "PLN");
  assert.match(text, /\[it_tiles\] Układanie płytek \| 20 m2 \| 150\.00 \| 8% /);
  assert.match(text, /## \[sec_elec\] Elektryka/);
  assert.match(text, /Biggest cost drivers: \[it_tiles\] Układanie płytek 41%; \[it_cable\]/);
});

test("messages keep the request last and history before it", () => {
  const { system, messages } = buildEstimateAssistantMessages({
    locale: "pl",
    context: {
      industry: "RENOVATION",
      industryOtherText: null,
      locale: "pl",
      companyDescription: null,
      aiInstructions: null,
      estimateSections: [],
      allowedSections: [],
      sectionStructureMode: "ai_dynamic",
      rules: [],
    } as never,
    snapshot: base,
    currency: "PLN",
    history: [
      { role: "user", content: "Dodaj bidet" },
      {
        role: "assistant",
        responseType: "answer",
        content: "Brak sekcji",
        proposal: null,
        status: null,
        appliedOperationIndexes: null,
      },
    ],
    userMessage: "Obniż o 10%",
    detectedTarget: { kind: "gross", value: 43_200 },
  });
  assert.match(system, /Write every user-visible string .* in Polish/);
  const last = messages[messages.length - 1];
  assert.equal(last.role, "user");
  assert.match(String(last.content), /# Request\nObniż o 10%/);
  assert.match(String(last.content), /possible target in the request: gross 43200\.00 PLN/);
  assert.equal(messages[2].content, "Dodaj bidet");
});

test("a patch with no operations but answer options becomes a clarifying question", () => {
  const turn = buildAssistantTurn({
    output: {
      responseType: "patch",
      intent: "edit_items",
      target: null,
      plan: "",
      message: "Które gniazdko?",
      operations: [],
      assumptions: [],
      options: ["Gniazdo pojedyncze", "Gniazdo podwójne"],
    },
    base,
    currency: "PLN",
    fallbackTarget: null,
  });
  assert.equal(turn.responseType, "clarify");
});

// Base: net 6800, gross 7854.
function priceOf(operations: AssistantOperation[], itemId: string): number | undefined {
  const operation = operations.find((o) => o.op === "update_item" && o.itemId === itemId);
  return operation?.op === "update_item" ? operation.changes.unitPrice : undefined;
}
function grossAfter(operations: AssistantOperation[]): number {
  return snapshotTotals(applyOperationsToSnapshot(base, operations)).gross;
}
const cut = (itemId: string, unitPrice: number): AssistantOperation => ({
  op: "update_item",
  itemId,
  changes: { unitPrice },
  reason: "x",
});

test("calibration deepens cuts that fall short of the target", () => {
  const target = { kind: "gross" as const, value: 7068.6 };
  const result = calibrateOperationsToTarget(base, [cut("it_tiles", 140), cut("it_cable", 24)], target);
  assert.equal(result.calibrated, true);
  const after = grossAfter(result.operations);
  assert.ok(Math.abs(after - target.value) / target.value < 0.01, `after ${after}`);
  assert.ok(priceOf(result.operations, "it_tiles")! < 140);
  assert.ok(Number.isInteger(priceOf(result.operations, "it_tiles")));
});

test("calibration softens cuts that overshoot the target", () => {
  const target = { kind: "gross" as const, value: 7500 };
  const result = calibrateOperationsToTarget(base, [cut("it_tiles", 100), cut("it_cable", 15)], target);
  assert.equal(result.calibrated, true);
  assert.ok(Math.abs(grossAfter(result.operations) - 7500) / 7500 < 0.01);
  assert.ok(priceOf(result.operations, "it_tiles")! > 100);
});

test("calibration never cuts a price below half and keeps the miss visible", () => {
  const target = { kind: "gross" as const, value: 3000 };
  const result = calibrateOperationsToTarget(base, [cut("it_tiles", 140)], target);
  assert.equal(priceOf(result.operations, "it_tiles"), 75);
  const turn = buildAssistantTurn({
    output: {
      responseType: "patch",
      intent: "budget_target",
      target,
      plan: "",
      message: "m",
      operations: [raw({ op: "update_item", itemId: "it_tiles", unitPrice: 140, reason: "x" })],
      assumptions: [],
      options: [],
    },
    base,
    currency: "PLN",
    fallbackTarget: null,
  });
  assert.equal(turn.responseType, "patch");
  if (turn.responseType === "patch") {
    assert.ok(turn.proposal.warnings.some((w) => w.code === "target_missed"));
  }
});

test("calibration solves the margin when only a repricing margin change is proposed", () => {
  const target = { kind: "gross" as const, value: 7461.3 };
  const result = calibrateOperationsToTarget(
    base,
    [{ op: "set_margin", marginPercent: 10, mode: "reprice", reason: "x" }],
    target,
  );
  assert.equal(result.calibrated, true);
  assert.ok(Math.abs(grossAfter(result.operations) - target.value) / target.value < 0.005);
});

test("calibration leaves non-budget proposals and opposite-direction changes alone", () => {
  const operations = [cut("it_tiles", 140), cut("it_wc", 450)];
  assert.equal(calibrateOperationsToTarget(base, operations, null).calibrated, false);
  const result = calibrateOperationsToTarget(base, operations, { kind: "gross", value: 7000 });
  assert.equal(priceOf(result.operations, "it_wc"), 450);
});

test("the parsed target wins over the model's arithmetic", () => {
  const turn = buildAssistantTurn({
    output: {
      responseType: "patch",
      intent: "budget_adjustment",
      target: { kind: "gross", value: 7500 },
      plan: "",
      message: "m",
      operations: [raw({ op: "update_item", itemId: "it_tiles", unitPrice: 140, reason: "x" })],
      assumptions: [],
      options: [],
    },
    base,
    currency: "PLN",
    fallbackTarget: { kind: "gross", value: 7068.6 },
  });
  assert.equal(turn.responseType, "patch");
  if (turn.responseType === "patch") {
    assert.equal(turn.proposal.target?.value, 7068.6);
    assert.ok(Math.abs(turn.proposal.impact.after.gross - 7068.6) / 7068.6 < 0.01);
  }
});

console.log(`assistant tests: ${passed} passed, ${failures} failed`);
if (failures > 0) {
  process.exit(1);
}
