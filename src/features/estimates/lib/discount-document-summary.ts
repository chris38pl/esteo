import type { EstimateCalcResult } from "@/features/estimates/lib/calculate-estimate";
import type { EstimateDiscount } from "@/features/estimates/lib/estimate-discount";
import {
  formatEstimateCurrency,
  formatEstimateDecimal,
} from "@/features/estimates/lib/format-estimate-currency";
import type { Locale } from "@/lib/locale";

export type DiscountDocumentSummary = {
  /** "Rabat 10%" or "Rabat" for an amount. */
  label: string;
  grossBeforeDiscount: string;
  /** With a minus sign. */
  amount: string;
  totalGross: string;
};

/** The discount as the customer reads it in the PDF and the email; null when there is none. */
export function buildDiscountDocumentSummary(input: {
  calc: Pick<EstimateCalcResult, "grossBeforeDiscount" | "discountGross" | "totalGross">;
  discount: EstimateDiscount | null | undefined;
  currency: string;
  locale: Locale;
}): DiscountDocumentSummary | null {
  const { calc, discount, currency, locale } = input;
  if (!discount || calc.discountGross <= 0) return null;

  const name = locale === "pl" ? "Rabat" : "Discount";
  return {
    label:
      discount.type === "PERCENT"
        ? `${name} ${formatEstimateDecimal(discount.value, locale)}%`
        : name,
    grossBeforeDiscount: formatEstimateCurrency(calc.grossBeforeDiscount, currency, locale),
    amount: formatEstimateCurrency(-calc.discountGross, currency, locale),
    totalGross: formatEstimateCurrency(calc.totalGross, currency, locale),
  };
}
