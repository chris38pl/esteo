/**
 * Checks that every client component receives the translation messages it uses.
 *
 * The browser gets only the message paths listed in src/i18n/client-message-scopes.ts:
 * the root layout sends the `root` scope, and layouts or pages add scopes with
 * `<ClientMessages scope="...">` (src/components/i18n/client-messages.tsx).
 *
 * For every route entry (page, layout, loading, error, not-found, template, default) this
 * script collects the client modules it can render, following static and dynamic imports from
 * server components into "use client" modules, reads the translation keys those modules use,
 * and fails when a key is not covered by a scope that the entry or one of its layouts provides.
 *
 * A `const t = useTranslations("ns")` binding counts key by key when every use of `t` is a call
 * with a literal key (`t("a.b")`, `t.rich("a")`, `t(\`status.${s}\`)` counts as `status`);
 * any other use of `t` (passed as a value, a computed key) needs the whole namespace.
 *
 * Every route is checked twice: with the issue tracker on, and off as in production. With it
 * off, scopes chosen by `isIssueTrackerEnabled() ? [...] : [...]` count only when both branches
 * send them, the issue report dialog is never rendered, and issue-tracker-only routes redirect.
 *
 * Usage: node --experimental-strip-types scripts/check-client-messages.ts [--report]
 *   --report  print, per route entry, the message paths it needs beyond its parent layouts
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";

type MessageTree = { [key: string]: unknown };

interface ProvidedScope {
  name: string;
  /** Sent in only one branch of a `condition ? [...] : [...]` scope list. */
  conditional: boolean;
}

interface ModuleInfo {
  file: string;
  isClient: boolean;
  isServerActions: boolean;
  imports: string[];
  /** Message paths the module reads through useTranslations. */
  messagePaths: string[];
  /** Scopes the module provides through ClientMessages / getClientMessages. */
  providedScopes: ProvidedScope[];
  problems: string[];
}

const root = resolve(process.cwd());
const srcDir = join(root, "src");
const appDir = join(srcDir, "app");
const scopesFile = join(srcDir, "i18n", "client-message-scopes.ts");
const providerFile = join(srcDir, "components", "i18n", "client-messages-provider.tsx");
const extensions = [".tsx", ".ts", ".jsx", ".js", ".mjs"];
const reportMode = process.argv.includes("--report");

/** Rendered only when isIssueTrackerEnabled(), which is false in production. */
const ISSUE_TRACKER_ONLY_MODULES = new Set(
  ["src/features/issues/components/report-issue-dialog.tsx"].map((file) => join(root, file)),
);
/** Route folders whose layout or pages redirect away when the issue tracker is off. */
const ISSUE_TRACKER_ONLY_ROUTES = ["/(dashboard)/dashboard/qa/", "/(dashboard)/dashboard/admin/issues/"];

const scopesModule = (await import(pathToFileURL(scopesFile).href)) as {
  CLIENT_MESSAGE_SCOPES: Record<string, readonly string[]>;
};
const SCOPES = scopesModule.CLIENT_MESSAGE_SCOPES;

function rel(file: string): string {
  return relative(root, file).replaceAll("\\", "/");
}

function isTree(value: unknown): value is MessageTree {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readMessages(locale: string): MessageTree {
  const dir = join(srcDir, "messages", locale);
  const tree: MessageTree = {};
  for (const name of readdirSync(dir)) {
    if (name.endsWith(".json")) {
      tree[name.slice(0, -".json".length)] = JSON.parse(readFileSync(join(dir, name), "utf8"));
    }
  }
  return tree;
}

function hasPath(tree: MessageTree, path: string): boolean {
  let node: unknown = tree;
  for (const segment of path.split(".")) {
    if (!isTree(node) || !(segment in node)) {
      return false;
    }
    node = node[segment];
  }
  return true;
}

function resolveImport(fromFile: string, spec: string): string | null {
  let base: string;
  if (spec.startsWith("@/")) {
    base = join(srcDir, spec.slice(2));
  } else if (spec.startsWith(".")) {
    base = resolve(dirname(fromFile), spec);
  } else {
    return null;
  }
  if (existsSync(base) && statSync(base).isFile()) {
    return /\.(tsx?|jsx?|mjs)$/.test(base) ? base : null;
  }
  for (const ext of extensions) {
    if (existsSync(base + ext)) {
      return base + ext;
    }
  }
  for (const ext of extensions) {
    const index = join(base, `index${ext}`);
    if (existsSync(index)) {
      return index;
    }
  }
  return null;
}

const directive = (name: string) =>
  new RegExp(`^\\s*(?:\\/\\/[^\\n]*\\n\\s*|\\/\\*[\\s\\S]*?\\*\\/\\s*)*["']${name}["']`);

/**
 * Namespace from a `useTranslations(...)` argument. `partial` when only a prefix is static
 * (`\`voiceIntake.byIndustry.${segment}\`` gives `voiceIntake.byIndustry`); null when computed.
 */
function namespaceFromArgument(argument: string): { namespace: string; partial: boolean } | null {
  const arg = argument.trim();
  if (arg === "") {
    return { namespace: "", partial: false };
  }
  const literal = /^(["'])([^"'`]*)\1$/.exec(arg) ?? /^`([^`$]*)`$/.exec(arg);
  if (literal) {
    return { namespace: literal[literal.length - 1], partial: false };
  }
  const template = /^`([^`$]*)\$\{[^`]*`$/.exec(arg);
  if (template && template[1].includes(".")) {
    return { namespace: template[1].slice(0, template[1].lastIndexOf(".")), partial: true };
  }
  return null;
}

/** Key path read by a translation call whose argument starts at `text`; null when computed. */
function keyFromCallArgument(text: string): string | null {
  const quoted = /^\s*(["'])([^"'\n]*)\1/.exec(text);
  if (quoted) {
    return quoted[2];
  }
  const template = /^\s*`([^`]*)`/.exec(text);
  if (template) {
    const body = template[1];
    const dynamicAt = body.indexOf("${");
    if (dynamicAt === -1) {
      return body;
    }
    const staticPart = body.slice(0, dynamicAt);
    const lastDot = staticPart.lastIndexOf(".");
    return lastDot === -1 ? null : staticPart.slice(0, lastDot);
  }
  return null;
}

function joinPath(namespace: string, key: string | null): string {
  if (key === null || key === "") {
    return namespace === "" ? "*" : namespace;
  }
  return namespace === "" ? key : `${namespace}.${key}`;
}

function translationPaths(code: string, file: string, problems: string[]): string[] {
  const paths: string[] = [];
  const bindings = new Map<string, { namespaces: Set<string>; declarationEnds: number[] }>();
  const callRe = /useTranslations\(([^)]*)\)/g;
  let match: RegExpExecArray | null;

  while ((match = callRe.exec(code))) {
    const parsed = namespaceFromArgument(match[1]);
    if (parsed === null) {
      problems.push(`${rel(file)}: useTranslations(${match[1].trim()}) has a computed namespace`);
      continue;
    }
    const { namespace, partial } = parsed;
    if (partial) {
      paths.push(joinPath(namespace, null));
      continue;
    }
    const before = code.slice(Math.max(0, match.index - 80), match.index);
    const declaration = /(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*$/.exec(before);
    if (!declaration) {
      paths.push(joinPath(namespace, null));
      continue;
    }
    const name = declaration[1];
    const binding = bindings.get(name) ?? { namespaces: new Set<string>(), declarationEnds: [] };
    binding.namespaces.add(namespace);
    binding.declarationEnds.push(match.index);
    bindings.set(name, binding);
  }

  for (const [name, binding] of bindings) {
    const namespaces = [...binding.namespaces];
    if (namespaces.length > 1) {
      // The same name bound to different namespaces in one file: do not guess which is which.
      paths.push(...namespaces.map((namespace) => joinPath(namespace, null)));
      continue;
    }
    const namespace = namespaces[0];
    const keys: string[] = [];
    let needsWholeNamespace = false;
    const useRe = new RegExp(`(?<![\\w$.])${name.replace(/\$/g, "\\$")}(?![\\w$])`, "g");
    let use: RegExpExecArray | null;
    while ((use = useRe.exec(code))) {
      const after = code.slice(use.index + name.length);
      if (/^\s*=\s*useTranslations\(/.test(after)) {
        continue;
      }
      const call = /^(?:\.(?:rich|markup|raw|has))?\(/.exec(after);
      const key = call ? keyFromCallArgument(after.slice(call[0].length)) : null;
      if (key === null) {
        needsWholeNamespace = true;
        break;
      }
      keys.push(key);
    }
    if (needsWholeNamespace) {
      paths.push(joinPath(namespace, null));
    } else {
      paths.push(...keys.map((key) => joinPath(namespace, key)));
    }
  }
  return paths;
}

function scopeNames(source: string, file: string, problems: string[]): string[] {
  const names: string[] = [];
  for (const m of source.matchAll(/["']([\w-]+)["']/g)) {
    if (m[1] in SCOPES) {
      names.push(m[1]);
    } else {
      problems.push(`${rel(file)}: unknown message scope "${m[1]}"`);
    }
  }
  return names;
}

function providedScopes(code: string, file: string, problems: string[]): ProvidedScope[] {
  if (!/\b(?:ClientMessages|getClientMessages)\b/.test(code)) {
    return [];
  }
  const sources: string[] = [];
  for (const m of code.matchAll(/\bscope=(["'])([\w-]+)\1/g)) sources.push(`"${m[2]}"`);
  for (const m of code.matchAll(/\bscope=\{([^}]*)\}/g)) sources.push(m[1]);
  for (const m of code.matchAll(/\bgetClientMessages\(\s*[^,()]+,\s*(\[[^\]]*\]|["'][\w-]+["'])/g)) {
    sources.push(m[1]);
  }
  const found: ProvidedScope[] = [];
  for (const source of sources) {
    const ternary = /^([^?]*)\?([^:]*):([\s\S]*)$/.exec(source);
    if (!ternary) {
      found.push(...scopeNames(source, file, problems).map((name) => ({ name, conditional: false })));
      continue;
    }
    const whenTrue = scopeNames(ternary[2], file, problems);
    const whenFalse = scopeNames(ternary[3], file, problems);
    for (const name of new Set([...whenTrue, ...whenFalse])) {
      found.push({ name, conditional: !(whenTrue.includes(name) && whenFalse.includes(name)) });
    }
  }
  return found;
}

const moduleCache = new Map<string, ModuleInfo>();

function parseModule(file: string): ModuleInfo {
  const cached = moduleCache.get(file);
  if (cached) {
    return cached;
  }
  const code = readFileSync(file, "utf8");
  const problems: string[] = [];
  const specs: string[] = [];
  for (const m of code.matchAll(/(?:^|\n)\s*(?:import|export)\s+(type\s+)?([\s\S]*?)\s+from\s+["']([^"']+)["']/g)) {
    if (m[1]) continue;
    const clause = m[2].trim();
    if (/^\{[\s\S]*\}$/.test(clause)) {
      const parts = clause.slice(1, -1).split(",").map((part) => part.trim()).filter(Boolean);
      if (parts.length > 0 && parts.every((part) => part.startsWith("type "))) continue;
    }
    specs.push(m[3]);
  }
  for (const m of code.matchAll(/(?:^|\n)\s*import\s+["']([^"']+)["']/g)) specs.push(m[1]);
  for (const m of code.matchAll(/import\(\s*["']([^"']+)["']\s*\)/g)) specs.push(m[1]);

  const info: ModuleInfo = {
    file,
    isClient: directive("use client").test(code),
    isServerActions: directive("use server").test(code),
    imports: specs
      .map((spec) => resolveImport(file, spec))
      .filter((resolved): resolved is string => resolved !== null),
    messagePaths: translationPaths(code, file, problems),
    providedScopes: providedScopes(code, file, problems),
    problems,
  };
  if (info.isClient && file !== providerFile && /\buseMessages\(/.test(code)) {
    problems.push(`${rel(file)}: useMessages() only sees the scopes sent to this subtree`);
  }
  moduleCache.set(file, info);
  return info;
}

/** Client modules an entry can render: server imports are followed until "use client". */
function clientModules(entry: string, skip: ReadonlySet<string>): Set<string> {
  const seenServer = new Set<string>();
  const seenClient = new Set<string>();
  const stack: { file: string; client: boolean }[] = [{ file: entry, client: false }];
  while (stack.length > 0) {
    const { file, client } = stack.pop()!;
    if (skip.has(file)) continue;
    const info = parseModule(file);
    const isClient = client || info.isClient;
    if (isClient && info.isServerActions) continue;
    const seen = isClient ? seenClient : seenServer;
    if (seen.has(file)) continue;
    seen.add(file);
    for (const imported of info.imports) stack.push({ file: imported, client: isClient });
  }
  return seenClient;
}

/** Scopes provided by server modules reachable from `file` before any client boundary. */
function serverScopes(file: string, includeConditional: boolean): Set<string> {
  const scopes = new Set<string>();
  const seen = new Set<string>();
  const stack = [file];
  while (stack.length > 0) {
    const current = stack.pop()!;
    if (seen.has(current)) continue;
    seen.add(current);
    const info = parseModule(current);
    if (info.isClient) continue;
    for (const scope of info.providedScopes) {
      if (includeConditional || !scope.conditional) scopes.add(scope.name);
    }
    stack.push(...info.imports);
  }
  return scopes;
}

function layoutChain(entry: string): string[] {
  const chain: string[] = [];
  let dir = dirname(entry);
  while (dir.startsWith(appDir)) {
    for (const ext of extensions) {
      const layout = join(dir, `layout${ext}`);
      if (existsSync(layout)) chain.unshift(layout);
    }
    if (dir === appDir) break;
    dir = dirname(dir);
  }
  return chain;
}

function covers(provided: readonly string[], path: string): boolean {
  return provided.some((prefix) => prefix === "*" || path === prefix || path.startsWith(`${prefix}.`));
}

function minimalCover(paths: Iterable<string>): string[] {
  const sorted = [...new Set(paths)].sort(
    (a, b) => a.split(".").length - b.split(".").length || a.localeCompare(b),
  );
  const kept: string[] = [];
  for (const path of sorted) if (!covers(kept, path)) kept.push(path);
  return kept.sort();
}

const entries: string[] = [];
(function walk(dir: string) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (/^(page|layout|loading|error|not-found|template|default|global-error)\.(tsx|ts|jsx|js)$/.test(entry.name)) {
      entries.push(full);
    }
  }
})(appDir);
entries.sort();

const problems = new Set<string>();
const messagesByLocale = { pl: readMessages("pl"), en: readMessages("en") };
for (const [scope, paths] of Object.entries(SCOPES)) {
  for (const path of paths) {
    for (const [locale, messages] of Object.entries(messagesByLocale)) {
      if (path !== "*" && !hasPath(messages, path)) {
        problems.add(`scope "${scope}": "${path}" does not exist in ${locale} messages`);
      }
    }
  }
}

const modes = [
  { label: "issue tracker on", trackerOn: true },
  { label: "issue tracker off", trackerOn: false },
];

for (const { label, trackerOn } of modes) {
  const skip: ReadonlySet<string> = trackerOn ? new Set() : ISSUE_TRACKER_ONLY_MODULES;
  for (const entry of entries) {
    const entryPath = rel(entry);
    if (!trackerOn && ISSUE_TRACKER_ONLY_ROUTES.some((route) => entryPath.includes(route))) continue;
    const chain = layoutChain(entry);
    const providers = basename(entry).startsWith("layout.") ? chain : [...chain, entry];
    const names = new Set<string>();
    for (const provider of providers) for (const scope of serverScopes(provider, trackerOn)) names.add(scope);
    const provided = [...names].flatMap((scope) => SCOPES[scope] ?? []);

    const usedBy = new Map<string, Set<string>>();
    for (const file of clientModules(entry, skip)) {
      const info = parseModule(file);
      for (const problem of info.problems) problems.add(problem);
      for (const path of info.messagePaths) {
        if (!usedBy.has(path)) usedBy.set(path, new Set());
        usedBy.get(path)!.add(rel(file));
      }
    }

    if (reportMode && trackerOn) {
      const parentScopes = new Set<string>();
      for (const layout of chain.filter((layout) => layout !== entry)) {
        for (const scope of serverScopes(layout, true)) parentScopes.add(scope);
      }
      const fromParents = [...parentScopes].flatMap((scope) => SCOPES[scope] ?? []);
      const extra = minimalCover([...usedBy.keys()].filter((path) => !covers(fromParents, path)));
      console.log(`${entryPath}\n  scopes: ${[...names].join(", ") || "-"}\n  needs beyond parents: ${extra.join(", ") || "-"}`);
    }

    for (const [path, files] of usedBy) {
      if (!covers(provided, path)) {
        problems.add(
          `${entryPath} (${label}): "${path}" is not sent to the client (used in ${[...files].join(", ")})`,
        );
      }
    }
  }
}

if (problems.size > 0) {
  console.error(`Client message scopes: ${problems.size} problem(s)`);
  for (const problem of [...problems].sort()) console.error(`  - ${problem}`);
  console.error(
    "\nAdd the missing paths to a scope in src/i18n/client-message-scopes.ts that the route's layout sends.",
  );
  process.exit(1);
}

console.log(
  `Client message scopes OK: ${entries.length} route entries, ${moduleCache.size} modules checked.`,
);
