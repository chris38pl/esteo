import type { AssistantSnapshot } from "./assistant-types";

export const FALLBACK_VAT_RATE = 0.23;

function mode(values: number[]): number | null {
  if (values.length === 0) {
    return null;
  }
  const counts = new Map<number, number>();
  for (const value of values) {
    const key = Math.round(value * 10000) / 10000;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  let best: number | null = null;
  let bestCount = 0;
  for (const [value, count] of counts) {
    if (count > bestCount) {
      best = value;
      bestCount = count;
    }
  }
  return best;
}

/** Most common VAT rate in the whole estimate. */
export function dominantEstimateVatRate(snapshot: AssistantSnapshot): number {
  return (
    mode(snapshot.sections.flatMap((section) => section.items.map((item) => item.vatRate))) ??
    snapshot.defaultVatRate ??
    FALLBACK_VAT_RATE
  );
}

/** Most common VAT rate in a section, falling back to the estimate. */
export function dominantSectionVatRate(
  snapshot: AssistantSnapshot,
  sectionId: string | null,
): number {
  const section = sectionId ? snapshot.sections.find((s) => s.id === sectionId) : undefined;
  const fromSection = section ? mode(section.items.map((item) => item.vatRate)) : null;
  return fromSection ?? dominantEstimateVatRate(snapshot);
}

/** Accepts 0.23, 23 or "23%" style values from the model and returns a fraction. */
export function normalizeVatRate(value: number): number | null {
  if (!Number.isFinite(value) || value < 0) {
    return null;
  }
  if (value <= 1) {
    return value;
  }
  if (value <= 100) {
    return Math.round((value / 100) * 10000) / 10000;
  }
  return null;
}
