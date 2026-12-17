export const TEMPLATE_CURRENCY_LENGTH = 3;
export const ESTIMATE_TEMPLATE_ITEM_NOTE_MAX_LENGTH = 300;

/** Matches server-side Zod decimalStringSchema - used to gate autosave while typing. */
export const TEMPLATE_DECIMAL_PATTERN = /^\d+(\.\d{1,4})?$/;

const NULL_TOKEN_PATTERN = /^(null|undefined)$/i;

export function isTemplateNullToken(value: string | null | undefined): boolean {
  return value != null && NULL_TOKEN_PATTERN.test(value.trim());
}

/** Empty, JSON null, and the literal tokens "null" / "undefined" are all "no value". */
export function normalizeTemplateDecimalInput(value: string | null | undefined): string {
  if (value == null || isTemplateNullToken(value)) {
    return "";
  }
  return value.trim().replace(",", ".");
}

export function normalizeTemplateTextInput(value: string | null | undefined): string {
  if (value == null || isTemplateNullToken(value)) {
    return "";
  }
  return value.trim();
}

const CURRENCY_TOKEN = /(?:zł|zl|pln|eur|euro|usd|gbp|€|\$)/gi;

/**
 * Accepts a typed or model-produced amount, including "50", "50,00", "50 zł", "1 200,50" and "8%".
 * Returns "" when the text is not a decimal. Zero stays "0".
 */
export function coerceTemplateDecimal(value: string | number | null | undefined): string {
  if (typeof value === "number") {
    if (!Number.isFinite(value) || value < 0) {
      return "";
    }
    const text = Number.isInteger(value)
      ? String(value)
      : value.toFixed(4).replace(/\.?0+$/, "");
    return TEMPLATE_DECIMAL_PATTERN.test(text) ? text : "";
  }

  if (value == null || isTemplateNullToken(value)) {
    return "";
  }

  let text = value.replace(/\u00a0/g, " ").trim().replace(/%/g, "");
  text = text.replace(CURRENCY_TOKEN, "");
  const slash = text.indexOf("/");
  if (slash >= 0) {
    text = text.slice(0, slash);
  }
  text = text.replace(/\s+/g, "").replace(",", ".");
  if (text.endsWith(".")) {
    text = text.slice(0, -1);
  }
  if (!text || !TEMPLATE_DECIMAL_PATTERN.test(text)) {
    return "";
  }
  return text;
}

function canonicalMeasure(value: string): string {
  const unit = value.trim().replace(/^\/\s*/, "").replace(/^(?:zł|zl|pln|eur|euro|usd|gbp|€|\$)\s*/i, "").trim();
  if (/^m2$/i.test(unit)) return "m²";
  if (/^m3$/i.test(unit)) return "m³";
  return unit;
}

/** Pulls an amount out of a rate label ("45 zł/m²", "zł/mb") and leaves the measure as the unit. */
export function splitPricedUnit(value: string | null | undefined): { amount: string; unit: string } {
  const raw = normalizeTemplateTextInput(value).replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
  if (!raw) {
    return { amount: "", unit: "" };
  }

  const compact = raw.replace(/\s+/g, "").replace(",", ".");
  if (TEMPLATE_DECIMAL_PATTERN.test(compact)) {
    return { amount: coerceTemplateDecimal(raw), unit: "" };
  }

  const withCurrency = raw.match(
    /^(?:(\d[\d\s]*(?:[.,]\d{1,4})?)\s*)?(?:zł|zl|pln|eur|euro|usd|gbp|€|\$)\s*(?:\/\s*|\s+)?(.*)$/i,
  );
  if (withCurrency) {
    return {
      amount: coerceTemplateDecimal(withCurrency[1] ?? ""),
      unit: canonicalMeasure(withCurrency[2] ?? ""),
    };
  }

  const withSlash = raw.match(/^(\d[\d\s]*(?:[.,]\d{1,4})?)\s*\/\s*(.+)$/);
  if (withSlash) {
    return {
      amount: coerceTemplateDecimal(withSlash[1] ?? ""),
      unit: canonicalMeasure(withSlash[2] ?? ""),
    };
  }

  return { amount: "", unit: canonicalMeasure(raw) };
}

/** Decimal 0 is an object and must stay "0" / "0.00", not null. */
export function formatPersistedDecimal(
  value: { toFixed(digits: number): string; toString(): string } | null | undefined,
  style: "fixed" | "plain" = "plain",
): string | null {
  if (value == null) {
    return null;
  }
  return style === "fixed" ? value.toFixed(2) : value.toString();
}

export function isTemplateDecimalValue(value: string | null | undefined, required: boolean): boolean {
  const normalized = normalizeTemplateDecimalInput(value);
  if (!normalized) {
    return !required;
  }
  return TEMPLATE_DECIMAL_PATTERN.test(normalized);
}
