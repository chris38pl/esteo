export type PaymentInstallmentStatus = "PAID" | "PARTIAL" | "OVERDUE" | "PENDING";

export type PaymentInstallmentStatusInput = {
  amount: number;
  paidAmount: number;
  dueDate: string | null;
};

function startOfToday(): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

/**
 * Whole days from today to the due date: negative once the date has passed, null
 * without a date. Counted on calendar dates, so the time of day does not matter.
 */
export function getDaysUntilDue(dueDate: string | null, today: Date = startOfToday()): number | null {
  if (!dueDate) {
    return null;
  }

  const [year, month, day] = dueDate.slice(0, 10).split("-").map(Number);
  if (!year || !month || !day) {
    return null;
  }

  const due = Date.UTC(year, month - 1, day);
  const base = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((due - base) / 86_400_000);
}

export function isInstallmentFullyPaid(installment: PaymentInstallmentStatusInput): boolean {
  return installment.paidAmount >= installment.amount;
}

export function getInstallmentRemainingAmount(installment: PaymentInstallmentStatusInput): number {
  return Math.max(0, installment.amount - installment.paidAmount);
}

export function isInstallmentOverdue(installment: PaymentInstallmentStatusInput): boolean {
  if (isInstallmentFullyPaid(installment)) {
    return false;
  }

  if (installment.dueDate == null) {
    return false;
  }

  const due = new Date(installment.dueDate);
  return due < startOfToday();
}

/**
 * Overdue wins over partial: an installment past its due date with money still owed
 * is overdue even if part of it was paid. The overdue tab, the overdue amount and the
 * overdue banner all count the same installments this way.
 */
export function getInstallmentStatus(
  installment: PaymentInstallmentStatusInput,
): PaymentInstallmentStatus {
  if (isInstallmentFullyPaid(installment)) {
    return "PAID";
  }

  if (isInstallmentOverdue(installment)) {
    return "OVERDUE";
  }

  if (installment.paidAmount > 0) {
    return "PARTIAL";
  }

  return "PENDING";
}
