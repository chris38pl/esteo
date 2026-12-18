import { openai, type OpenAIResponsesProviderOptions } from "@ai-sdk/openai";
import { Output, streamText, type ModelMessage } from "ai";

import {
  buildEstimateAssistantMessages,
  buildRepairMessage,
  ESTIMATE_ASSISTANT_PROMPT_VERSION,
  type EstimateAssistantPromptInput,
} from "@/ai/prompts/estimate-assistant";
import {
  estimateAssistantTurnSchema,
  type EstimateAssistantTurnOutput,
} from "@/ai/schemas/estimate-assistant-turn";
import {
  ASSISTANT_EDIT_LIMITS,
  type AssistantStreamEvent,
} from "@/features/estimates/lib/assistant/assistant-types";
import {
  buildAssistantTurn,
  type BuiltAssistantTurn,
} from "@/features/estimates/lib/assistant/build-proposal";
import { targetMissPercent, targetValueFor } from "@/features/estimates/lib/assistant/simulate";

/** Default chosen from `npm run eval:assistant -- --models=...` (see docs/architecture/estimate-ai.md). */
export const DEFAULT_ESTIMATE_ASSISTANT_MODEL = "gpt-4.1";

export type AssistantRunEvent = Extract<AssistantStreamEvent, { type: "status" | "partial" }>;

export type AssistantRunResult = {
  turn: BuiltAssistantTurn;
  output: EstimateAssistantTurnOutput;
  model: string;
  promptVersion: string;
  usage: { inputTokens: number; outputTokens: number; cachedInputTokens: number };
  latencyMs: number;
  repairAttempts: number;
};

export function resolveEstimateAssistantModel(override?: string | null): string {
  return override?.trim() || process.env.ESTIMATE_ASSISTANT_MODEL?.trim() || DEFAULT_ESTIMATE_ASSISTANT_MODEL;
}

function isReasoningModel(modelId: string): boolean {
  return /^(gpt-5|o\d)/.test(modelId);
}

function providerOptionsFor(modelId: string, cacheKey?: string): OpenAIResponsesProviderOptions {
  const options: OpenAIResponsesProviderOptions = {
    strictJsonSchema: true,
    ...(cacheKey ? { promptCacheKey: cacheKey } : {}),
  };
  if (isReasoningModel(modelId)) {
    const effort = process.env.ESTIMATE_ASSISTANT_REASONING_EFFORT?.trim();
    options.reasoningEffort = (effort as OpenAIResponsesProviderOptions["reasoningEffort"]) || "low";
  }
  return options;
}

type PartialOutput = {
  responseType?: string;
  message?: string;
  operations?: Array<{ op?: string | null; name?: string | null; reason?: string | null } | undefined>;
};

async function runOnce(input: {
  modelId: string;
  system: string;
  messages: ModelMessage[];
  cacheKey?: string;
  abortSignal?: AbortSignal;
  onEvent?: (event: AssistantRunEvent) => void;
}) {
  // streamText logs the full error object by default; keep the cause and rethrow it instead.
  let streamError: unknown = null;
  const result = streamText({
    model: openai(input.modelId),
    system: input.system,
    messages: input.messages,
    output: Output.object({
      schema: estimateAssistantTurnSchema,
      name: "EstimateAssistantTurn",
      description: "The assistant's response: a patch, an answer, or a clarifying question.",
    }),
    providerOptions: { openai: providerOptionsFor(input.modelId, input.cacheKey) },
    abortSignal: input.abortSignal,
    maxRetries: 1,
    onError: ({ error }) => {
      streamError ??= error;
    },
    experimental_telemetry: {
      isEnabled: true,
      functionId: "estimate-assistant",
      recordInputs: false,
      recordOutputs: false,
      metadata: { promptVersion: ESTIMATE_ASSISTANT_PROMPT_VERSION, model: input.modelId },
    },
  });

  if (input.onEvent) {
    let lastSent = 0;
    for await (const partial of result.partialOutputStream as AsyncIterable<PartialOutput>) {
      const now = Date.now();
      if (now - lastSent < 120) {
        continue;
      }
      lastSent = now;
      input.onEvent({
        type: "partial",
        responseType:
          partial.responseType === "patch" ||
          partial.responseType === "answer" ||
          partial.responseType === "clarify"
            ? partial.responseType
            : null,
        message: partial.message ?? "",
        operations: (partial.operations ?? [])
          .filter((operation): operation is NonNullable<typeof operation> => Boolean(operation))
          .map((operation) => ({
            op: operation.op ?? null,
            name: operation.name ?? null,
            reason: operation.reason ?? null,
          })),
      });
    }
  }

  let output: EstimateAssistantTurnOutput;
  try {
    output = (await result.output) as EstimateAssistantTurnOutput;
  } catch (error) {
    throw streamError ?? error;
  }
  const usage = await result.totalUsage;
  return {
    output,
    usage: {
      inputTokens: usage.inputTokens ?? 0,
      outputTokens: usage.outputTokens ?? 0,
      cachedInputTokens: usage.inputTokenDetails?.cacheReadTokens ?? 0,
    },
  };
}

function findProblems(turn: BuiltAssistantTurn, currency: string): string[] {
  if (turn.responseType !== "patch") {
    return [];
  }
  const problems: string[] = [];
  for (const dropped of turn.dropped) {
    problems.push(
      `Operation #${dropped.index + 1} (${dropped.op}) was ignored: ${dropped.reason.replaceAll("_", " ")}. Use only ids listed in the estimate and fill the required fields.`,
    );
  }
  const { target, impact } = turn.proposal;
  if (target) {
    const miss = targetMissPercent(impact.after, target);
    if (miss > ASSISTANT_EDIT_LIMITS.repairWhenTargetMissedPercent) {
      problems.push(
        `After your operations the ${target.kind} total is ${targetValueFor(impact.after, target).toFixed(2)} ${currency}, but the target is ${target.value.toFixed(2)} ${currency} (off by ${miss.toFixed(1)}%). Adjust the operations to land within ±${ASSISTANT_EDIT_LIMITS.targetTolerancePercent}%.`,
      );
    }
  }
  return problems;
}

function score(turn: BuiltAssistantTurn): number {
  if (turn.responseType !== "patch") {
    return 0;
  }
  const { target, impact } = turn.proposal;
  const miss = target ? targetMissPercent(impact.after, target) : 0;
  return miss + turn.dropped.length * 10;
}

/**
 * One assistant turn: stream the model output, validate it against the estimate,
 * and ask the model once to fix unknown ids or a missed budget target.
 */
export async function runEstimateAssistant(input: {
  prompt: EstimateAssistantPromptInput;
  modelId?: string | null;
  cacheKey?: string;
  abortSignal?: AbortSignal;
  onEvent?: (event: AssistantRunEvent) => void;
  maxRepairs?: number;
}): Promise<AssistantRunResult> {
  const startedAt = Date.now();
  const modelId = resolveEstimateAssistantModel(input.modelId);
  const { system, messages } = buildEstimateAssistantMessages(input.prompt);

  input.onEvent?.({ type: "status", step: "planning" });
  const first = await runOnce({
    modelId,
    system,
    messages,
    cacheKey: input.cacheKey,
    abortSignal: input.abortSignal,
    onEvent: input.onEvent,
  });

  input.onEvent?.({ type: "status", step: "checking" });
  let output = first.output;
  let usage = first.usage;
  let turn = buildAssistantTurn({
    output,
    base: input.prompt.snapshot,
    currency: input.prompt.currency,
    fallbackTarget: input.prompt.detectedTarget,
  });

  let repairAttempts = 0;
  const maxRepairs = input.maxRepairs ?? 1;
  while (repairAttempts < maxRepairs) {
    const problems = findProblems(turn, input.prompt.currency);
    if (problems.length === 0) {
      break;
    }
    repairAttempts += 1;
    input.onEvent?.({ type: "status", step: "repairing" });
    const repaired = await runOnce({
      modelId,
      system,
      messages: [
        ...messages,
        { role: "assistant", content: JSON.stringify(output) },
        { role: "user", content: buildRepairMessage(problems) },
      ],
      cacheKey: input.cacheKey,
      abortSignal: input.abortSignal,
    });
    usage = {
      inputTokens: usage.inputTokens + repaired.usage.inputTokens,
      outputTokens: usage.outputTokens + repaired.usage.outputTokens,
      cachedInputTokens: usage.cachedInputTokens + repaired.usage.cachedInputTokens,
    };
    const repairedTurn = buildAssistantTurn({
      output: repaired.output,
      base: input.prompt.snapshot,
      currency: input.prompt.currency,
      fallbackTarget: input.prompt.detectedTarget,
    });
    if (repairedTurn.responseType === "patch" && score(repairedTurn) <= score(turn)) {
      turn = repairedTurn;
      output = repaired.output;
    }
  }

  return {
    turn,
    output,
    model: modelId,
    promptVersion: ESTIMATE_ASSISTANT_PROMPT_VERSION,
    usage,
    latencyMs: Date.now() - startedAt,
    repairAttempts,
  };
}
