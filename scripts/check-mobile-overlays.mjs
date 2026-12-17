#!/usr/bin/env node
/**
 * Guards the on-screen keyboard handling of sheets and dialogs (see src/lib/virtual-keyboard.ts).
 *
 * The overlay primitives in src/components/ui subtract the keyboard height themselves. Patterns
 * that bypass them put fields under the keyboard on phones again, so this script rejects:
 * - fixed screen heights on <SheetContent>/<DialogContent> (`h-dvh`, `h-[100dvh]`, `inset-0`):
 *   use `side="fullscreen"` (Sheet) or `mobileFullscreen` (Dialog);
 * - `vh` units on them: `vh` ignores the browser bars and the keyboard, use `dvh`;
 * - `max-h-*` on <SheetContent>: set `[--sheet-max-h:92dvh]` so the keyboard is still subtracted;
 * - bare `autoFocus` in files with a sheet: it opens the keyboard while the sheet animates in
 *   (use `autoFocus={!isMobile}` and `onOpenAutoFocus={(event) => event.preventDefault()}`);
 * - `visualViewport` outside src/lib/virtual-keyboard.ts: read the shared state instead.
 *
 * Usage: node scripts/check-mobile-overlays.mjs   (exit code 1 on violations)
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const SRC = path.join(ROOT, "src");
const PRIMITIVES = path.join(SRC, "components", "ui");
const KEYBOARD_MODULE = path.join(SRC, "lib", "virtual-keyboard.ts");

const OVERLAY_TAG = /<(SheetContent|DialogContent)(?=[\s>])/g;

const OVERLAY_RULES = [
  {
    pattern: /(?<![\w-])(?:max-)?h-dvh(?![\w-])|(?:max-)?h-\[100dvh\]|(?<![\w:-])inset-0(?![\w-])/,
    message:
      'fixed screen height: use side="fullscreen" on SheetContent or mobileFullscreen on DialogContent',
  },
  {
    pattern: /\d(?:\.\d+)?vh(?![\w-])/,
    message: "vh unit: use dvh (vh ignores browser bars and the on-screen keyboard)",
  },
  {
    tag: "SheetContent",
    pattern: /(?<![\w-])max-h-/,
    message: "max-h on SheetContent: use [--sheet-max-h:…] so the keyboard height is still subtracted",
  },
];

function listFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return listFiles(full);
    return /\.(tsx?|jsx?)$/.test(entry.name) ? [full] : [];
  });
}

/** Returns the JSX opening tag starting at `start`, skipping `>` inside braces and strings. */
function readOpeningTag(text, start) {
  let depth = 0;
  let quote = null;
  for (let i = start + 1; i < text.length; i += 1) {
    const char = text[i];
    if (quote) {
      if (char === quote && text[i - 1] !== "\\") quote = null;
      continue;
    }
    if (char === '"' || char === "'" || char === "`") quote = char;
    else if (char === "{") depth += 1;
    else if (char === "}") depth -= 1;
    else if (char === ">" && depth === 0) return text.slice(start, i + 1);
  }
  return text.slice(start);
}

function lineOf(text, index) {
  return text.slice(0, index).split("\n").length;
}

const violations = [];

for (const file of listFiles(SRC)) {
  if (file.startsWith(PRIMITIVES)) continue;
  const text = fs.readFileSync(file, "utf8");
  const relative = path.relative(ROOT, file).replaceAll("\\", "/");

  for (const match of text.matchAll(OVERLAY_TAG)) {
    const tag = readOpeningTag(text, match.index);
    for (const rule of OVERLAY_RULES) {
      if (rule.tag && rule.tag !== match[1]) continue;
      if (rule.pattern.test(tag)) {
        violations.push(`${relative}:${lineOf(text, match.index)}  <${match[1]}> ${rule.message}`);
      }
    }
  }

  if (text.includes("<SheetContent")) {
    for (const match of text.matchAll(/\sautoFocus(?=[\s/>])|\sautoFocus=\{true\}/g)) {
      violations.push(
        `${relative}:${lineOf(text, match.index)}  autoFocus in a file with a sheet: use autoFocus={!isMobile}`,
      );
    }
  }

  if (file !== KEYBOARD_MODULE) {
    for (const match of text.matchAll(/visualViewport/g)) {
      violations.push(
        `${relative}:${lineOf(text, match.index)}  visualViewport: use useVirtualKeyboardOpen() or --keyboard-inset from src/lib/virtual-keyboard.ts`,
      );
    }
  }
}

if (violations.length > 0) {
  console.error(`Mobile overlay check: ${violations.length} problem(s)\n`);
  for (const line of violations) console.error(`  ${line}`);
  console.error("\nSee scripts/check-mobile-overlays.mjs for the rules.");
  process.exit(1);
}

console.log("Mobile overlay check: OK");
