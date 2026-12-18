import type { EstimateVersionStatus } from "@prisma/client";

/**
 * Client-side twin of `receivableEstimateWhere` (server/receivable-estimates.ts):
 * keep both rules the same.
 *
 * Installments are receivables once some version was sent or accepted, or a payment
 * was recorded. Never for a rejected or archived estimate.
 */
export function isEstimateReceivable(input: {
  latestVersionId: string | null;
  versions: Array<{ id: string; status: EstimateVersionStatus; archivedAt: string | null }>;
  installments: Array<{ paidAmount: number }>;
}): boolean {
  const latest = input.versions.find((version) => version.id === input.latestVersionId);
  if (!latest || latest.archivedAt != null || latest.status === "REJECTED") {
    return false;
  }

  const wasSentOrAccepted = input.versions.some(
    (version) => version.status === "SENT" || version.status === "ACCEPTED",
  );
  const hasPayment = input.installments.some((installment) => installment.paidAmount > 0);

  return wasSentOrAccepted || hasPayment;
}
