import type { PaymentInstallmentClient } from "@/features/estimates/lib/serialize-payment-installments";
import {
  getInstallmentRemainingAmount,
  isInstallmentFullyPaid,
} from "@/features/estimates/lib/payment-installment-status";
import type { PaymentListPageItem } from "@/features/payments/server/list-payments-page-data";

/**
 * Shows the installments an action on this page just changed without reloading the
 * whole list. A copy from the server that is as new or newer wins. Overdue is read
 * from the server's day count, so the status keeps the server's "today".
 */
export function applyInstallmentUpdates(
  items: PaymentListPageItem[],
  updates: ReadonlyMap<string, PaymentInstallmentClient>,
): PaymentListPageItem[] {
  if (updates.size === 0) return items;

  return items.map((item) => {
    const updated = updates.get(item.installment.id);
    if (!updated || updated.updatedAt <= item.installment.updatedAt) {
      return item;
    }

    const overdue = item.daysUntilDue !== null && item.daysUntilDue < 0;
    const status = isInstallmentFullyPaid(updated)
      ? "PAID"
      : overdue
        ? "OVERDUE"
        : updated.paidAmount > 0
          ? "PARTIAL"
          : "PENDING";

    return {
      ...item,
      installment: updated,
      status,
      remainingAmount: getInstallmentRemainingAmount(updated),
    };
  });
}
