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
  "FAILED",
] as const;

export type RequestProgress = (typeof REQUEST_PROGRESS_VALUES)[number];

export type RequestProgressInput = {
  status: EstimateRequestStatus;
  estimate: {
    deletedAt: Date | null;
    latestVersion: { status: EstimateVersionStatus } | null;
  } | null;
};

export function deriveRequestProgress({ status, estimate }: RequestProgressInput): RequestProgress {
  if (status === "PROCESSING") {
    return "GENERATING";
  }

  if (!estimate || estimate.deletedAt) {
    return status === "FAILED" ? "FAILED" : "NEW";
  }

  // An estimate exists: a failed AI draft still leaves a draft to fill in by hand.
  return estimate.latestVersion?.status ?? "DRAFT";
}
