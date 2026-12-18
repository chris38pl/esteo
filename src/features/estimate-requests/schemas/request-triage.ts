import { z } from "zod";

import { locales } from "@/lib/locale";
import { prismaEntityIdSchema } from "@/lib/schemas/prisma-id";

export const DECLINE_REASON_MAX_LENGTH = 500;

export const requestTargetSchema = z.object({
  requestId: prismaEntityIdSchema,
  workspaceId: prismaEntityIdSchema,
  workspaceSlug: z.string().trim().min(1).max(80),
  locale: z.enum(locales),
});

export const declineRequestSchema = requestTargetSchema.extend({
  /** Optional note for the team; blank text is stored as no reason. */
  reason: z
    .string()
    .trim()
    .max(DECLINE_REASON_MAX_LENGTH)
    .nullable()
    .transform((value) => value || null),
  archive: z.boolean(),
});

export const setRequestArchivedSchema = requestTargetSchema.extend({ archived: z.boolean() });

export type RequestTargetInput = z.infer<typeof requestTargetSchema>;
export type DeclineRequestInput = z.input<typeof declineRequestSchema>;
export type SetRequestArchivedInput = z.infer<typeof setRequestArchivedSchema>;
