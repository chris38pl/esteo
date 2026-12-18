/**
 * Stable reasons for workspace access refusals, so callers can show a translated message
 * instead of the English text below.
 */
export type PermissionErrorCode =
  | "workspace_not_found"
  | "not_member"
  /** A VIEWER tried something that needs MEMBER or higher. */
  | "view_only"
  /** Any other role that is below the required one. */
  | "insufficient_role"
  /** The membership is suspended (seat overage, unpaid plan). */
  | "access_suspended";

export class PermissionError extends Error {
  readonly code?: PermissionErrorCode;

  constructor(message = "Permission denied", code?: PermissionErrorCode) {
    super(message);
    this.name = "PermissionError";
    this.code = code;
  }
}

export class EntitlementError extends Error {
  code?: string;

  constructor(message = "Plan limit reached", code?: string) {
    super(message);
    this.name = "EntitlementError";
    this.code = code;
  }
}

export class WorkspaceError extends Error {
  constructor(message = "Workspace error") {
    super(message);
    this.name = "WorkspaceError";
  }
}
