import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import {
  buildEstimateAssistantMessages,
  type AssistantHistoryTurn,
  type EstimateAssistantPromptInput,
} from "@/ai/prompts/estimate-assistant";
import {
  resolveEstimateAssistantModel,
  runEstimateAssistant,
} from "@/ai/services/run-estimate-assistant";
import type { AssistantSnapshot } from "@/features/estimates/lib/assistant/assistant-types";
import { parseBudgetTarget } from "@/features/estimates/lib/assistant/parse-budget-target";
import { snapshotTotals } from "@/features/estimates/lib/assistant/simulate";
import { buildAssistantEvalContext } from "@evals/engine/build-eval-context";
import { estimateCostUsd } from "@evals/engine/cost/cost-tracker";
import { loadAssistantScenarios } from "@evals/engine/load-scenarios";
import { scoreAssistantTurn } from "@evals/engine/scorers/assistant-scorer";
import type { AssistantScenario } from "@evals/engine/schemas/scenario";
import type { RuleScoreResult } from "@evals/engine/types";

export type RunAssistantEngineOptions = {
  repoRoot: string;
  mode?: "quick" | "all";
  id?: string;
  /** Models to compare; defaults to the production model. */
  models?: string[];
  /** Parallel scenario runs per model. */
  concurrency?: number;
};

type ScenarioRun = {
  scenario: AssistantScenario;
  model: string;
  passed: boolean;
  score: RuleScoreResult | null;
  promptChecks: RuleScoreResult["checks"];
  error: string | null;
  latencyMs: number;
  repairAttempts: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  output: unknown;
};

function formatRunId(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
}

export function toAssistantSnapshot(scenario: AssistantScenario): AssistantSnapshot {
  return {
    marginPercent: scenario.estimateSnapshot.marginPercent,
    sections: scenario.estimateSnapshot.sections.map((section) => ({
      id: section.id,
      title: section.title,
      sortOrder: section.sortOrder,
      items: section.items.map((item) => ({
        id: item.id,
        name: item.name,
        unit: item.unit ?? null,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        vatRate: item.vatRate,
        sortOrder: item.sortOrder,
      })),
    })),
  };
}

function toPromptInput(scenario: AssistantScenario): EstimateAssistantPromptInput {
  const snapshot = toAssistantSnapshot(scenario);
  const history: AssistantHistoryTurn[] = scenario.history.map((turn) =>
    turn.role === "user"
      ? { role: "user", content: turn.content }
      : {
          role: "assistant",
          responseType: "answer",
          content: turn.content,
          proposal: null,
          status: null,
          appliedOperationIndexes: null,
        },
  );
  return {
    locale: scenario.locale,
    context: buildAssistantEvalContext(scenario),
    snapshot,
    currency: scenario.currency,
    history,
    userMessage: scenario.userMessage,
    detectedTarget: parseBudgetTarget(scenario.userMessage, snapshotTotals(snapshot)),
  };
}

function promptText(input: EstimateAssistantPromptInput): string {
  const { system, messages } = buildEstimateAssistantMessages(input);
  return [system, ...messages.map((m) => `--- ${m.role}\n${String(m.content)}`)].join("\n\n");
}

async function runScenario(scenario: AssistantScenario, model: string): Promise<ScenarioRun> {
  const prompt = toPromptInput(scenario);
  const text = promptText(prompt);
  const promptChecks = scenario.expectations.promptMustContain.map((needle) => ({
    id: `promptMustContain:${needle}`,
    passed: text.includes(needle),
    detail: text.includes(needle) ? "present" : "missing",
  }));

  try {
    const result = await runEstimateAssistant({ prompt, modelId: model });
    const score = scoreAssistantTurn(result.turn, scenario, prompt.snapshot);
    const passed = score.passed && promptChecks.every((c) => c.passed);
    return {
      scenario,
      model,
      passed,
      score,
      promptChecks,
      error: null,
      latencyMs: result.latencyMs,
      repairAttempts: result.repairAttempts,
      inputTokens: result.usage.inputTokens,
      outputTokens: result.usage.outputTokens,
      costUsd: estimateCostUsd(model, result.usage.inputTokens, result.usage.outputTokens),
      output: result.output,
    };
  } catch (error) {
    return {
      scenario,
      model,
      passed: false,
      score: null,
      promptChecks,
      error: error instanceof Error ? error.message : String(error),
      latencyMs: 0,
      repairAttempts: 0,
      inputTokens: 0,
      outputTokens: 0,
      costUsd: 0,
      output: null,
    };
  }
}

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index]);
    }
  });
  await Promise.all(workers);
  return results;
}

function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))];
}

export async function runAssistantEngine(options: RunAssistantEngineOptions): Promise<number> {
  const runId = formatRunId(new Date());
  const models = options.models?.length ? options.models : [resolveEstimateAssistantModel()];

  let quickIds: string[] = [];
  try {
    quickIds = (
      JSON.parse(
        readFileSync(join(options.repoRoot, "evals", "manifests", "assistant-quick-mode.json"), "utf8"),
      ) as { scenarioIds: string[] }
    ).scenarioIds;
  } catch {
    // optional
  }

  let scenarios = loadAssistantScenarios(options.repoRoot);
  if (options.id) {
    scenarios = scenarios.filter((s) => s.id === options.id);
  } else if (options.mode === "quick" && quickIds.length > 0) {
    const set = new Set(quickIds);
    scenarios = scenarios.filter((s) => set.has(s.id));
  }

  if (scenarios.length === 0) {
    console.error("No assistant scenarios matched filters.");
    return 1;
  }

  const resultsDir = join(options.repoRoot, "evals", "results", `assistant-${runId}`);
  mkdirSync(resultsDir, { recursive: true });
  console.log(`\nAssistant evaluation - ${scenarios.length} scenario(s) × ${models.length} model(s)\n`);

  const summary: Array<Record<string, string | number>> = [];
  let allCriticalPassed = true;

  for (const model of models) {
    console.log(`== ${model}`);
    const runs = await mapWithConcurrency(scenarios, options.concurrency ?? 4, async (scenario) => {
      const run = await runScenario(scenario, model);
      const status = run.passed ? "PASS" : "FAIL";
      const failed = [...(run.score?.checks ?? []), ...run.promptChecks].filter((c) => !c.passed);
      console.log(
        `  ${status} ${scenario.id} (${(run.latencyMs / 1000).toFixed(1)}s${run.repairAttempts ? `, repair ${run.repairAttempts}` : ""})${
          run.error ? ` error: ${run.error}` : ""
        }${failed.length ? `\n      ${failed.map((c) => `${c.id}: ${c.detail}`).join("\n      ")}` : ""}`,
      );
      const dir = join(resultsDir, model, scenario.id);
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, "prompt.txt"), promptText(toPromptInput(scenario)), "utf8");
      writeFileSync(join(dir, "output.json"), JSON.stringify(run.output, null, 2), "utf8");
      writeFileSync(
        join(dir, "scores.json"),
        JSON.stringify(
          {
            passed: run.passed,
            error: run.error,
            score: run.score,
            promptChecks: run.promptChecks,
            latencyMs: run.latencyMs,
            repairAttempts: run.repairAttempts,
            inputTokens: run.inputTokens,
            outputTokens: run.outputTokens,
            costUsd: run.costUsd,
          },
          null,
          2,
        ),
        "utf8",
      );
      return run;
    });

    const passed = runs.filter((r) => r.passed).length;
    const critical = runs.filter((r) => r.scenario.critical);
    const criticalPassed = critical.filter((r) => r.passed).length;
    if (criticalPassed < critical.length) allCriticalPassed = false;
    const latencies = runs.filter((r) => !r.error).map((r) => r.latencyMs);
    const cost = runs.reduce((sum, r) => sum + r.costUsd, 0);
    summary.push({
      model,
      passed: `${passed}/${runs.length}`,
      passRate: `${Math.round((passed / runs.length) * 100)}%`,
      critical: `${criticalPassed}/${critical.length}`,
      p50s: (percentile(latencies, 50) / 1000).toFixed(1),
      p95s: (percentile(latencies, 95) / 1000).toFixed(1),
      repairs: runs.reduce((sum, r) => sum + r.repairAttempts, 0),
      costPer100: `$${((cost / runs.length) * 100).toFixed(2)}`,
    });
  }

  console.log("\nSummary");
  console.table(summary);
  writeFileSync(join(resultsDir, "summary.json"), JSON.stringify(summary, null, 2), "utf8");
  console.log(`Artifacts: ${resultsDir}`);

  return allCriticalPassed ? 0 : 1;
}
