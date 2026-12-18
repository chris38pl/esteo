import "server-only";

import { getServerTranslations } from "@/i18n/request-locale";
import type { Locale } from "@/lib/locale";
import { PermissionError } from "@/server/permissions/errors";

/**
 * Text for a failed server action, in the user's language.
 *
 * Workspace access refusals (wrong workspace, not a member, VIEWER trying to edit) come from
 * `requireWorkspace` / `requireRole` with a code and are translated. Other `PermissionError`s
 * keep their message as before; anything else becomes the generic translated error.
 */
export async function actionErrorMessage(error: unknown, locale: Locale): Promise<string> {
  const t = await getServerTranslations(locale, "common");

  if (error instanceof PermissionError) {
    return error.code ? t(`errors.workspaceAccess.${error.code}`) : error.message;
  }

  return t("errors.genericDescription");
}
