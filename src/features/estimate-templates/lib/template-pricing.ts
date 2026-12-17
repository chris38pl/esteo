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

export function isTemplateDecimalValue(value: string | null | undefined, required: boolean): boolean {
  const normalized = normalizeTemplateDecimalInput(value);
  if (!normalized) {
    return !required;
  }
  return TEMPLATE_DECIMAL_PATTERN.test(normalized);
}
