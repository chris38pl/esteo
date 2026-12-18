import { EstimateVersionStatus, type Prisma } from "@prisma/client";

/**
 * Estimates whose payment installments count as receivables.
 *
 * An installment is money the client owes only once the work is real:
 * - some version was sent to the client or accepted, or
 * - a payment was already recorded on the estimate (a draft whose PDF went out
 *   outside the app, and the client paid a deposit).
 *
 * A draft nobody has seen, a rejected estimate and an archived one are not
 * receivables, so their installments never show up as "overdue".
 */
export function receivableEstimateWhere(workspaceId: string): Prisma.EstimateWhereInput {
  return {
    workspaceId,
    deletedAt: null,
    latestVersion: {
      is: {
        archivedAt: null,
        status: { not: EstimateVersionStatus.REJECTED },
      },
    },
    OR: [
      {
        versions: {
          some: {
            status: { in: [EstimateVersionStatus.SENT, EstimateVersionStatus.ACCEPTED] },
          },
        },
      },
      {
        paymentInstallments: {
          some: { paidAmount: { gt: 0 } },
        },
      },
    ],
  };
}
