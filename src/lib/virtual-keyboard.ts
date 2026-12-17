"use client";

import { useSyncExternalStore } from "react";

/**
 * Shared state of the on-screen keyboard on touch devices.
 *
 * The root layout sets `interactive-widget=resizes-content`, so on Android Chrome the
 * keyboard shrinks the layout viewport and `dvh`: overlays move above it on their own,
 * and `inset` stays 0. Browsers that ignore that setting (iOS Safari, some WebViews)
 * only shrink the visual viewport; there `inset` is the height hidden under the
 * keyboard, and the overlay primitives subtract it through `--keyboard-inset`.
 *
 * The observer publishes the state as:
 * - `--keyboard-inset` on `<html>` (CSS length),
 * - `data-keyboard-open` on `<html>` (drives the Tailwind `keyboard-open:` variant),
 * - `useVirtualKeyboardOpen()` for components that need it in JS.
 */
export interface VirtualKeyboardState {
  open: boolean;
  inset: number;
}

/** A viewport shorter than its keyboard-free height by more than this is a keyboard, not a URL bar. */
const KEYBOARD_MIN_HEIGHT_PX = 120;

const NON_TEXT_INPUT_TYPES = new Set([
  "button",
  "checkbox",
  "color",
  "date",
  "datetime-local",
  "file",
  "hidden",
  "image",
  "month",
  "radio",
  "range",
  "reset",
  "submit",
  "time",
  "week",
]);

const CLOSED: VirtualKeyboardState = { open: false, inset: 0 };

let state: VirtualKeyboardState = CLOSED;
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** True while a text field has focus and the on-screen keyboard covers part of the screen. */
export function useVirtualKeyboardOpen(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => state.open,
    () => false,
  );
}

export function isTextEntryElement(element: Element | null): element is HTMLElement {
  if (!(element instanceof HTMLElement)) return false;
  if (element.isContentEditable) return true;
  if (element instanceof HTMLTextAreaElement) {
    return !element.readOnly && !element.disabled;
  }
  if (element instanceof HTMLInputElement) {
    return (
      !element.readOnly &&
      !element.disabled &&
      !NON_TEXT_INPUT_TYPES.has(element.type)
    );
  }
  return false;
}

function revealFocusedField() {
  requestAnimationFrame(() => {
    const element = document.activeElement;
    if (isTextEntryElement(element)) {
      element.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  });
}

function publish(next: VirtualKeyboardState) {
  if (next.open === state.open && next.inset === state.inset) return;

  const root = document.documentElement;
  if (next.inset !== state.inset) {
    root.style.setProperty("--keyboard-inset", `${next.inset}px`);
  }
  if (next.open !== state.open) {
    root.toggleAttribute("data-keyboard-open", next.open);
  }

  const opened = next.open && !state.open;
  const resized = next.open && state.open && next.inset !== state.inset;
  state = next;
  listeners.forEach((listener) => listener());

  if (opened || resized) revealFocusedField();
}

/** Starts tracking the keyboard. Returns a cleanup function. Call once, from the root providers. */
export function startVirtualKeyboardObserver(): () => void {
  const coarsePointer = window.matchMedia("(pointer: coarse)");
  /** Keyboard-free viewport height per viewport width (width changes on rotation, not with the keyboard). */
  const keyboardFreeHeight = new Map<number, number>();
  let frame = 0;

  function measure() {
    frame = 0;
    const viewport = window.visualViewport;
    const width = Math.round(window.innerWidth);
    const height = viewport?.height ?? window.innerHeight;
    const zoomed = (viewport?.scale ?? 1) > 1.05;
    const focused = isTextEntryElement(document.activeElement);
    const known = keyboardFreeHeight.get(width);

    // Without a focused field there is no keyboard; while a field has focus, only a taller
    // viewport (keyboard hidden with the back button, URL bar collapsed) moves the reference.
    if (!zoomed && (!focused || (known !== undefined && height > known))) {
      keyboardFreeHeight.set(width, height);
    }

    const shrunk =
      known === undefined || zoomed
        ? focused
        : known - height > KEYBOARD_MIN_HEIGHT_PX;
    const open = coarsePointer.matches && focused && shrunk;

    const inset =
      open && viewport && !zoomed
        ? Math.max(0, Math.round(window.innerHeight - viewport.height - viewport.offsetTop))
        : 0;

    publish({ open, inset });
  }

  function schedule() {
    if (frame === 0) frame = requestAnimationFrame(measure);
  }

  function onFocusIn() {
    schedule();
    if (state.open) revealFocusedField();
  }

  const viewport = window.visualViewport;
  viewport?.addEventListener("resize", schedule);
  viewport?.addEventListener("scroll", schedule);
  window.addEventListener("resize", schedule);
  document.addEventListener("focusin", onFocusIn);
  document.addEventListener("focusout", schedule);
  coarsePointer.addEventListener("change", schedule);
  measure();

  return () => {
    if (frame !== 0) cancelAnimationFrame(frame);
    viewport?.removeEventListener("resize", schedule);
    viewport?.removeEventListener("scroll", schedule);
    window.removeEventListener("resize", schedule);
    document.removeEventListener("focusin", onFocusIn);
    document.removeEventListener("focusout", schedule);
    coarsePointer.removeEventListener("change", schedule);
    publish(CLOSED);
  };
}
