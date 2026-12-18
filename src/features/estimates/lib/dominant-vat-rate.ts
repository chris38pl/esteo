export const DEFAULT_VAT_RATE = 0.23;

/** VAT rates a contractor in Poland picks from, as fractions. */
export const COMMON_VAT_RATES = [0.23, 0.08, 0.05, 0] as const;

/**
 * The VAT rate most items of an estimate already use, so a new row follows the
 * estimate (8% for a flat renovation) instead of always starting at 23%.
 * Ties go to the rate seen first; an estimate with no items gets `fallback`,
 * the workspace's default rate.
 */
export function dominantVatRate(
  sections: ReadonlyArray<{ items: ReadonlyArray<{ vatRate: number }> }>,
  fallback: number = DEFAULT_VAT_RATE,
): number {
  const counts = new Map<number, number>();
  for (const section of sections) {
    for (const item of section.items) {
      if (!Number.isFinite(item.vatRate)) continue;
      counts.set(item.vatRate, (counts.get(item.vatRate) ?? 0) + 1);
    }
  }

  let best = fallback;
  let bestCount = 0;
  for (const [rate, count] of counts) {
    if (count > bestCount) {
      best = rate;
      bestCount = count;
    }
  }
  return best;
}
