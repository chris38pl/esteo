import { z } from "zod/v3";

import { nullableNumber, nullableString } from "@/ai/schemas/structured-output";

/**
 * Flat operation shape for OpenAI strict structured outputs (every key required, null when unused).
 * `normalizeAssistantOperations` converts it into the typed `AssistantOperation` union.
 */
export const rawAssistantOperationSchema = z.object({
  op: z.enum([
    "add_item",
    "update_item",
    "delete_item",
    "add_section",
    "rename_section",
    "move_item",
    "set_margin",
  ]),
  itemId: nullableString(),
  sectionId: nullableString(),
  sectionTitle: nullableString(),
  name: nullableString(),
  unit: nullableString(),
  quantity: nullableNumber(),
  unitPrice: nullableNumber(),
  vatRate: nullableNumber(),
  marginPercent: nullableNumber(),
  marginMode: z.union([z.enum(["reprice", "keep_prices"]), z.null()]),
  reason: z.string(),
});

export const estimateAssistantTurnSchema = z.object({
  responseType: z.enum(["patch", "answer", "clarify"]),
  intent: z.enum([
    "add_scope",
    "remove_scope",
    "edit_items",
    "budget_target",
    "budget_adjustment",
    "margin",
    "question",
    "other",
  ]),
  /** Absolute total the user asked for (percent requests converted to an amount). */
  target: z.union([
    z.object({ kind: z.enum(["gross", "net"]), value: z.number() }),
    z.null(),
  ]),
  /** Short private plan. Not shown to the user. */
  plan: z.string(),
  /** patch: one-sentence summary; answer: the answer; clarify: the question. */
  message: z.string(),
  operations: z.array(rawAssistantOperationSchema),
  assumptions: z.array(z.string()),
  /** clarify: 2-4 short answers the user can tap. */
  options: z.array(z.string()),
});

export type RawAssistantOperation = z.infer<typeof rawAssistantOperationSchema>;
export type EstimateAssistantTurnOutput = z.infer<typeof estimateAssistantTurnSchema>;
