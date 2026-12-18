import type { PaymentInstallmentStatus } from "@/features/estimates/lib/payment-installment-status";
import type { PaymentListPageItem } from "@/features/payments/server/list-payments-page-data";

export type PaymentsCsvLabels = {
  headers: {
    requestNumber: string;
    client: string;
    estimate: string;
    payment: string;
    dueDate: string;
    amount: string;
    received: string;
    remaining: string;
    currency: string;
    status: string;
    daysOverdue: string;
  };
  status: Record<PaymentInstallmentStatus, string>;
  estimateFallback: string;
};

/**
 * Receivables as a CSV that opens straight in Excel: UTF-8 with a BOM, and in
 * Polish a semicolon separator with comma decimals (what Polish Excel expects).
 */
export function buildPaymentsCsv(
  rows: ReadonlyArray<PaymentListPageItem>,
  labels: PaymentsCsvLabels,
  locale: "pl" | "en",
): string {
  const separator = locale === "pl" ? ";" : ",";
  const number = (value: number) => {
    const fixed = (Math.round(value * 100) / 100).toFixed(2);
    return locale === "pl" ? fixed.replace(".", ",") : fixed;
  };
  const text = (value: string | null | undefined) => escapeCsvText(value ?? "", separator);

  const h = labels.headers;
  const lines = [
    [
      h.requestNumber,
      h.client,
      h.estimate,
      h.payment,
      h.dueDate,
      h.amount,
      h.received,
      h.remaining,
      h.currency,
      h.status,
      h.daysOverdue,
    ].map(text),
  ];

  for (const row of rows) {
    const { installment, estimate, listContext } = row;
    const daysOverdue =
      row.daysUntilDue != null && row.daysUntilDue < 0 && row.remainingAmount > 0
        ? String(-row.daysUntilDue)
        : "";
    lines.push([
      text(estimate.requestNumber),
      text(listContext.customerName),
      text(estimate.title?.trim() || labels.estimateFallback),
      text(installment.name),
      text(installment.dueDate),
      number(installment.amount),
      number(installment.paidAmount),
      number(row.remainingAmount),
      text(estimate.currency),
      text(labels.status[row.status]),
      daysOverdue,
    ]);
  }

  return `\uFEFF${lines.map((cells) => cells.join(separator)).join("\r\n")}\r\n`;
}

/**
 * Quotes a cell when needed and defuses spreadsheet formulas: names come from
 * the public request form, so a value like "=HYPERLINK(...)" must stay text.
 */
export function escapeCsvText(value: string, separator: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return safe.includes(separator) || /["\r\n]/.test(safe)
    ? `"${safe.replace(/"/g, '""')}"`
    : safe;
}

export function paymentsCsvFileName(prefix: string, today: Date = new Date()): string {
  const date = [
    today.getFullYear(),
    String(today.getMonth() + 1).padStart(2, "0"),
    String(today.getDate()).padStart(2, "0"),
  ].join("-");
  return `${prefix}-${date}.csv`;
}
