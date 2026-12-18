"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";

import type { PendingProposal } from "@/features/estimates/hooks/use-estimate-assistant";

export type AssistantRowPreview =
  | { kind: "update"; fields: string[] }
  | { kind: "delete" }
  | { kind: "move"; sectionTitle: string };

type AssistantRowStateValue = {
  previews: ReadonlyMap<string, AssistantRowPreview>;
  highlighted: ReadonlySet<string>;
  askAboutItem: ((itemName: string) => void) | null;
};

const EMPTY: AssistantRowStateValue = {
  previews: new Map(),
  highlighted: new Set(),
  askAboutItem: null,
};

const AssistantRowStateContext = createContext<AssistantRowStateValue>(EMPTY);

export function AssistantRowStateProvider({
  pending,
  selectedIndexes,
  highlighted,
  askAboutItem,
  children,
}: {
  pending: PendingProposal | null;
  selectedIndexes: number[];
  highlighted: ReadonlySet<string>;
  askAboutItem: ((itemName: string) => void) | null;
  children: ReactNode;
}) {
  const previews = useMemo(() => {
    const map = new Map<string, AssistantRowPreview>();
    if (!pending) return map;
    const selected = new Set(selectedIndexes);
    pending.proposal.operations.forEach((operation, index) => {
      if (!selected.has(index)) return;
      if (operation.op === "update_item") {
        map.set(operation.itemId, { kind: "update", fields: Object.keys(operation.changes) });
      } else if (operation.op === "delete_item") {
        map.set(operation.itemId, { kind: "delete" });
      } else if (operation.op === "move_item") {
        map.set(operation.itemId, { kind: "move", sectionTitle: operation.sectionTitle });
      }
    });
    return map;
  }, [pending, selectedIndexes]);

  const value = useMemo(
    () => ({ previews, highlighted, askAboutItem }),
    [askAboutItem, highlighted, previews],
  );

  return (
    <AssistantRowStateContext.Provider value={value}>{children}</AssistantRowStateContext.Provider>
  );
}

export function useAssistantRowState(itemId: string) {
  const context = useContext(AssistantRowStateContext);
  return {
    preview: context.previews.get(itemId) ?? null,
    highlighted: context.highlighted.has(itemId),
    askAboutItem: context.askAboutItem,
  };
}

/** Row classes shared by the desktop table and the mobile cards. */
export function assistantRowClassName(
  preview: AssistantRowPreview | null,
  highlighted: boolean,
): string | undefined {
  if (preview?.kind === "delete") {
    return "bg-rose-50/70 shadow-[inset_3px_0_0_var(--color-rose-400)] dark:bg-rose-950/20 [&_input]:line-through";
  }
  if (preview) {
    return "bg-amber-50/70 shadow-[inset_3px_0_0_var(--color-amber-400)] dark:bg-amber-950/20";
  }
  if (highlighted) {
    return "bg-emerald-50 shadow-[inset_3px_0_0_var(--color-emerald-500)] transition-colors duration-700 dark:bg-emerald-950/30";
  }
  return undefined;
}
