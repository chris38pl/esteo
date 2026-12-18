import type { AssistantTarget, Totals } from "./assistant-types";

/**
 * Conservative fallback for budget targets when the model returns none.
 * Returns null whenever the request may be about a single item, the margin, or quantities.
 *
 * `\b` in JS regexes is ASCII-only, so Polish letters (ż, ł, ś…) break it. Word edges here use
 * Unicode letter lookarounds instead.
 */

const L = "\\p{L}\\p{N}";
const word = (body: string) => new RegExp(`(?<![${L}])(?:${body})`, "iu");

const MARGIN = word("marż|marz[aey]|narzut|margin|markup");
const ITEM_LEVEL = word(
  "cen[aęeyą]\\s+(?:za|jednostk|pozycj)|cenę\\s+\\p{L}|cene\\s+\\p{L}|ilość|ilosc|quantity|unit price|price of|za\\s+(?:m2|m²|mb|szt|h|godz)|/\\s*(?:m2|m²|mb|szt|h)|stawk",
);
const DECREASE = word(
  "obniż|obniz|zmniejsz|zredukuj|redukuj|zetnij|obetnij|taniej|mniej|tańsz|tansz|lower|reduce|decrease|cut|cheaper|less",
);
const INCREASE = word("podnieś|podnies|zwiększ|zwieksz|drożej|drozej|więcej|wiecej|raise|increase|more|higher");
const TOTAL_CONTEXT = word(
  "wycen|kosztorys|całość|calosc|całkow|calkow|budżet|budzet|łącznie|lacznie|razem|w sumie|suma|brutto|netto|zmieść|zmiesc|zmieś|max|maksymalnie|total|budget|estimate|overall|gross|net|fit|within|make it|zrób z tego|zrob z tego",
);
const NET = word("netto|bez vat|net(?![\\p{L}])");
const GROSS = word("brutto|gross|z vat");

function parseNumber(raw: string): number | null {
  const cleaned = raw.replace(/[\s ]/g, "").replace(",", ".");
  const value = Number.parseFloat(cleaned);
  return Number.isFinite(value) ? value : null;
}

function parseAbsoluteAmount(text: string): number | null {
  const thousands = text.match(
    /(\d+(?:[.,]\d+)?)\s*(?:tys(?:\.|ięcy|iecy|iące|iace|iąc|iac)?|tyś|k)(?![\p{L}])/iu,
  );
  if (thousands) {
    const base = parseNumber(thousands[1]);
    return base != null ? Math.round(base * 1000) : null;
  }

  const withCurrency = text.match(
    /(\d{1,3}(?:[\s ]\d{3})+|\d+)(?:[.,]\d{1,2})?\s*(?:zł|zl|pln|eur|€)(?![\p{L}])/iu,
  );
  if (withCurrency) {
    return parseNumber(withCurrency[1]);
  }

  const grouped = text.match(/(?<![\d.,])(\d{1,3}(?:[\s ]\d{3})+|\d{4,})(?![\d.,])/u);
  if (grouped) {
    return parseNumber(grouped[1]);
  }

  return null;
}

export function parseBudgetTarget(message: string, current: Totals): AssistantTarget | null {
  const text = message.trim();
  if (!text || MARGIN.test(text) || ITEM_LEVEL.test(text)) {
    return null;
  }

  const kind: AssistantTarget["kind"] = NET.test(text) && !GROSS.test(text) ? "net" : "gross";
  const currentValue = kind === "net" ? current.net : current.gross;

  const percent = text.match(/(\d+(?:[.,]\d+)?)\s*%/u);
  if (percent) {
    const pct = parseNumber(percent[1]);
    const decrease = DECREASE.test(text);
    const increase = INCREASE.test(text);
    if (pct == null || pct <= 0 || decrease === increase) {
      return null;
    }
    const factor = decrease ? 1 - pct / 100 : 1 + pct / 100;
    return { kind, value: Math.round(currentValue * factor * 100) / 100 };
  }

  const amount = parseAbsoluteAmount(text);
  const verbWithAmount =
    (DECREASE.test(text) || INCREASE.test(text)) && /(?<![\p{L}])(?:do|to)\s+\d/iu.test(text);
  if (amount == null || !(TOTAL_CONTEXT.test(text) || verbWithAmount)) {
    return null;
  }
  // "120 zł" against a 48 000 zł estimate is about one item, not the total.
  if (currentValue > 0 && amount < currentValue * 0.25) {
    return null;
  }
  return { kind, value: amount };
}
