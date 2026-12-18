import type { useTranslations } from "next-intl";
import type { ZodError } from "zod";

type CreateFormTranslator = ReturnType<typeof useTranslations<"workspaces.createForm">>;
type WorkspaceErrorsTranslator = ReturnType<typeof useTranslations<"workspaces.errors">>;

export function resolveCreateWorkspaceZodError(
  error: ZodError,
  tForm: CreateFormTranslator,
  tErrors: WorkspaceErrorsTranslator,
): string {
  const issue = error.issues[0];
  if (!issue) {
    return tErrors("generic");
  }

  const field = issue.path[0];

  if (field === "name") {
    if (issue.code === "too_small") {
      return tForm("errors.nameMin");
    }
    if (issue.code === "too_big") {
      return tForm("errors.nameMax");
    }
  }

  if (field === "industryOtherText") {
    if (issue.code === "too_small" || issue.code === "custom") {
      return tForm("errors.industryOtherMin");
    }
    if (issue.code === "too_big") {
      return tForm("errors.industryOtherMax");
    }
  }

  if (field === "industry" && issue.code === "custom") {
    return tForm("errors.industryNotAvailable");
  }

  if (field === "companyDescription" && issue.code === "too_big") {
    return tForm("errors.descriptionMax");
  }

  return tErrors("generic");
}

export function resolveCreateWorkspaceActionError(
  result: { error: string; code?: string },
  tForm: CreateFormTranslator,
  tErrors: WorkspaceErrorsTranslator,
  options: { freeSlotCooldownDays: number; freeSlotDeleteLimit: number },
): string {
  if (result.code === "FREE_SLOT_COOLDOWN") {
    return tForm("errors.freeSlotCooldown", {
      days: options.freeSlotCooldownDays,
      limit: options.freeSlotDeleteLimit,
    });
  }

  if (result.code === "FREE_SLOT_ACTIVE" || result.code === "FREE_SLOT_TAKEN") {
    return tForm("freeTaken");
  }

  if (result.code === "GENERIC" || result.error === "Something went wrong.") {
    return tErrors("generic");
  }

  return result.error;
}
