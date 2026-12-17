import type { KeyboardEvent } from "react";

const FIELD_SELECTOR =
  'input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([disabled]):not([readonly])';

/**
 * Put on a container of single-line fields (`onKeyDown`): Enter moves focus to the next field,
 * and on the last one closes the keyboard. Pair with `enterKeyHint="next"` / `"done"` on the inputs
 * so the on-screen keyboard shows the matching key.
 */
export function focusNextFieldOnEnter(event: KeyboardEvent<HTMLElement>) {
  if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;

  const field = event.target;
  if (!(field instanceof HTMLInputElement)) return;

  const fields = Array.from(event.currentTarget.querySelectorAll<HTMLInputElement>(FIELD_SELECTOR));
  const index = fields.indexOf(field);
  if (index === -1) return;

  event.preventDefault();
  const next = fields[index + 1];
  if (next) {
    next.focus();
  } else {
    field.blur();
  }
}
