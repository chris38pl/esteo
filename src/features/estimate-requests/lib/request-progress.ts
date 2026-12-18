import type { EstimateRequestStatus, EstimateVersionStatus } from "@prisma/client";

/**
 * Where a request stands for the contractor, read from the request and its
 * estimate. The stored request status only tracks the AI draft (pending,
 * processing, completed, failed), so a request whose estimate was sent and
 * accepted would otherwise still read "Pending".
 */
export const REQUEST_PROGRESS_VALUES = [
  "NEW",
  "GENERATING",
  "DRAFT",
  "SENT",
  "ACCEPTED",
  "REJECTED",
  "DECLINED",
  "FAILED",
] as const;

export type RequestProgress = (typeof REQUEST_PROGRESS_VALUES)[number];

export type RequestProgressInput = {
  status: EstimateRequestStatus;
  /** Set when the contractor marked the request as "not taking it on". */
  declinedAt: Date | null;
  estimate: {
    deletedAt: Date | null;
    latestVersion: { status: EstimateVersionStatus } | null;
  } | null;
};

export function deriveRequestProgress({
  status,
  declinedAt,
  estimate,
}: RequestProgressInput): RequestProgress {
  const estimateStatus =
    estimate && !estimate.deletedAt ? (estimate.latestVersion?.status ?? "DRAFT") : null;

  // Declining says nothing more once the customer accepted the estimate after all.
  if (declinedAt && estimateStatus !== "ACCEPTED") {
    return "DECLINED";
  }

  if (status === "PROCESSING") {
    return "GENERATING";
  }

  if (estimateStatus === null) {
    return status === "FAILED" ? "FAILED" : "NEW";
  }

  // An estimate exists: a failed AI draft still leaves a draft to fill in by hand.
  return estimateStatus;
}

/**
 * A request can be declined until it has an outcome: not while the AI writes the
 * estimate, and not after the customer accepted or rejected it.
 */
export function canDeclineRequest(progress: RequestProgress): boolean {
  return (
    progress === "NEW" || progress === "FAILED" || progress === "DRAFT" || progress === "SENT"
  );
}
