type MessageTree = { [key: string]: unknown };

function isMessageTree(value: unknown): value is MessageTree {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Drops paths already covered by a shorter one (`a` covers `a.b`), so picking never writes into shared objects. */
function coverPaths(paths: readonly string[]): string[] {
  const sorted = [...new Set(paths)].sort((a, b) => a.split(".").length - b.split(".").length);
  const kept: string[] = [];
  for (const path of sorted) {
    if (!kept.some((prefix) => path === prefix || path.startsWith(`${prefix}.`))) {
      kept.push(path);
    }
  }
  return kept;
}

/**
 * Copies only the given dotted message paths (`"workspaces.settings"`) out of `messages`.
 * `"*"` keeps everything. Leaves are shared with `messages`, never mutated.
 */
export function pickMessages(messages: MessageTree, paths: readonly string[]): MessageTree {
  if (paths.includes("*")) {
    return messages;
  }

  const picked: MessageTree = {};
  for (const path of coverPaths(paths)) {
    const segments = path.split(".");
    let source: unknown = messages;
    for (const segment of segments) {
      source = isMessageTree(source) ? source[segment] : undefined;
    }
    if (source === undefined) {
      continue;
    }

    let target = picked;
    for (const segment of segments.slice(0, -1)) {
      const next = target[segment];
      if (isMessageTree(next)) {
        target = next;
      } else {
        const created: MessageTree = {};
        target[segment] = created;
        target = created;
      }
    }
    target[segments[segments.length - 1]] = source;
  }
  return picked;
}

/** Deep-merges message trees; `extra` wins where both define the same leaf. */
export function mergeMessages(base: MessageTree, extra: MessageTree): MessageTree {
  const merged: MessageTree = { ...base };
  for (const [key, value] of Object.entries(extra)) {
    const existing = merged[key];
    merged[key] =
      isMessageTree(existing) && isMessageTree(value) ? mergeMessages(existing, value) : value;
  }
  return merged;
}
