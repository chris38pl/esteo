import type { WorkspaceLocale, WorkspaceMemberSuspendedReason } from "@prisma/client";

import { isLocale, type Locale } from "@/lib/locale";
import { workspaceLocaleToAppLocale } from "@/lib/workspace-locale";
import enWorkspaces from "@/messages/en/workspaces.json";
import plWorkspaces from "@/messages/pl/workspaces.json";
import { PermissionError } from "@/server/permissions/errors";

const ACCESS_SUSPENDED_MESSAGES = {
  pl: plWorkspaces.errors.accessSuspended,
  en: enWorkspaces.errors.accessSuspended,
} satisfies Record<Locale, string>;

/**
 * Thrown by requireWorkspace for a member whose access is suspended (seat overage, unpaid plan).
 * It is a PermissionError, so every existing handler still treats it as "no access"; actions
 * return `error.message` to the UI, so the message is already translated.
 */
export class WorkspaceAccessSuspendedError extends PermissionError {
  readonly code = "WORKSPACE_ACCESS_SUSPENDED";
  readonly workspaceId: string;
  readonly reason: WorkspaceMemberSuspendedReason | null;

  constructor(message: string, workspaceId: string, reason: WorkspaceMemberSuspendedReason | null) {
    super(message);
    this.name = "WorkspaceAccessSuspendedError";
    this.workspaceId = workspaceId;
    this.reason = reason;
  }
}

/**
 * Locale of the page the request came from. The middleware copies the path into `x-pathname`
 * for page requests, server actions included; API routes and jobs have none.
 */
async function readRequestPathLocale(): Promise<Locale | null> {
  try {
    const { headers } = await import("next/headers");
    const segment = (await headers()).get("x-pathname")?.split("/")[1];
    return segment && isLocale(segment) ? segment : null;
  } catch {
    // Outside a request (background jobs, scripts).
    return null;
  }
}

export async function createWorkspaceAccessSuspendedError(input: {
  workspaceId: string;
  workspaceLocale: WorkspaceLocale;
  reason: WorkspaceMemberSuspendedReason | null;
}): Promise<WorkspaceAccessSuspendedError> {
  const locale =
    (await readRequestPathLocale()) ?? workspaceLocaleToAppLocale(input.workspaceLocale);

  return new WorkspaceAccessSuspendedError(
    ACCESS_SUSPENDED_MESSAGES[locale],
    input.workspaceId,
    input.reason,
  );
}
