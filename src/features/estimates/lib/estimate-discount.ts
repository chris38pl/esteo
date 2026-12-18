/**
 * A discount on the whole estimate version.
 * AMOUNT is taken off the gross total, because that is the price the customer pays
 * and what the installments add up to.
 */
export type EstimateDiscount = { type: "PERCENT" | "AMOUNT"; value: number };

/** The largest value the discountValue column (DECIMAL(12,2)) can hold. */
export const MAX_DISCOUNT_AMOUNT = 9_999_999_999.99;

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

/** A discount as it may be stored: in range, two decimals; null when it takes nothing off. */
export function normalizeDiscount(
  discount: EstimateDiscount | null | undefined,
): EstimateDiscount | null {
  if (!discount || (discount.type !== "PERCENT" && discount.type !== "AMOUNT")) {
    return null;
  }
  const value = Number(discount.value);
  if (!Number.isFinite(value)) return null;

  const max = discount.type === "PERCENT" ? 100 : MAX_DISCOUNT_AMOUNT;
  const rounded = Math.min(max, roundMoney(value));
  return rounded > 0 ? { type: discount.type, value: rounded } : null;
}

/** Money the discount takes off a gross total, in whole cents and never more than the total. */
export function discountGrossAmount(
  discount: EstimateDiscount | null | undefined,
  grossBeforeDiscount: number,
): number {
  const valid = normalizeDiscount(discount);
  if (!valid || grossBeforeDiscount <= 0) return 0;

  const amount =
    valid.type === "PERCENT"
      ? roundMoney((grossBeforeDiscount * valid.value) / 100)
      : valid.value;
  return Math.min(grossBeforeDiscount, amount);
}

type DiscountColumns = {
  discountType: EstimateDiscount["type"] | null;
  /** A Prisma Decimal or a number. */
  discountValue: { toString(): string } | number | null;
};

export function discountFromColumns(columns: DiscountColumns): EstimateDiscount | null {
  if (!columns.discountType || columns.discountValue === null) return null;
  return normalizeDiscount({
    type: columns.discountType,
    value: Number(columns.discountValue),
  });
}

export function discountToColumns(discount: EstimateDiscount | null | undefined): {
  discountType: EstimateDiscount["type"] | null;
  discountValue: number | null;
} {
  const valid = normalizeDiscount(discount);
  return { discountType: valid?.type ?? null, discountValue: valid?.value ?? null };
}

export function isSameDiscount(
  a: EstimateDiscount | null | undefined,
  b: EstimateDiscount | null | undefined,
): boolean {
  const left = normalizeDiscount(a);
  const right = normalizeDiscount(b);
  return left?.type === right?.type && left?.value === right?.value;
}
