import { roundEstimateDecimal } from "@/features/estimates/lib/estimate-decimals";

import type { AssistantOperation, AssistantSnapshot } from "./assistant-types";

export function normalizeTitle(title: string): string {
  return title.trim().toLocaleLowerCase("pl-PL").replace(/\s+/g, " ");
}

export function cloneSnapshot(snapshot: AssistantSnapshot): AssistantSnapshot {
  return {
    marginPercent: snapshot.marginPercent,
    discount: snapshot.discount,
    sections: snapshot.sections.map((section) => ({
      ...section,
      items: section.items.map((item) => ({ ...item })),
    })),
  };
}

/** Customer price that keeps the item's cost when the margin changes (advanced-mode semantics). */
export function repriceForMargin(
  unitPrice: number,
  fromMarginPercent: number,
  toMarginPercent: number,
): number {
  const fromMultiplier = 1 + fromMarginPercent / 100;
  const cost = fromMultiplier !== 0 ? unitPrice / fromMultiplier : unitPrice;
  return roundEstimateDecimal(cost * (1 + toMarginPercent / 100));
}

/**
 * Margin is applied first, then the rest in the model's order. Prices given in
 * add_item / update_item are final customer prices.
 */
export function orderOperationsForApply(
  operations: AssistantOperation[],
): Array<{ operation: AssistantOperation; index: number }> {
  const indexed = operations.map((operation, index) => ({ operation, index }));
  return [
    ...indexed.filter((entry) => entry.operation.op === "set_margin"),
    ...indexed.filter((entry) => entry.operation.op !== "set_margin"),
  ];
}

type MutableSection = AssistantSnapshot["sections"][number];

function findSection(
  snapshot: AssistantSnapshot,
  sectionId: string | null,
  sectionTitle: string,
): MutableSection | undefined {
  if (sectionId) {
    const byId = snapshot.sections.find((section) => section.id === sectionId);
    if (byId) {
      return byId;
    }
  }
  const wanted = normalizeTitle(sectionTitle);
  return snapshot.sections.find((section) => normalizeTitle(section.title) === wanted);
}

function ensureSection(
  snapshot: AssistantSnapshot,
  sectionId: string | null,
  sectionTitle: string,
  tempId: string,
): MutableSection {
  const existing = findSection(snapshot, sectionId, sectionTitle);
  if (existing) {
    return existing;
  }
  const maxOrder = snapshot.sections.reduce((max, s) => Math.max(max, s.sortOrder), -1);
  const created: MutableSection = {
    id: tempId,
    title: sectionTitle.trim(),
    sortOrder: maxOrder + 1,
    items: [],
  };
  snapshot.sections.push(created);
  return created;
}

function locateItem(snapshot: AssistantSnapshot, itemId: string) {
  for (const section of snapshot.sections) {
    const index = section.items.findIndex((item) => item.id === itemId);
    if (index >= 0) {
      return { section, index };
    }
  }
  return null;
}

/** Pure, in-memory application of assistant operations. Unknown ids are skipped. */
export function applyOperationsToSnapshot(
  base: AssistantSnapshot,
  operations: AssistantOperation[],
): AssistantSnapshot {
  const next = cloneSnapshot(base);

  for (const { operation, index } of orderOperationsForApply(operations)) {
    switch (operation.op) {
      case "set_margin": {
        if (operation.mode === "reprice") {
          for (const section of next.sections) {
            for (const item of section.items) {
              item.unitPrice = repriceForMargin(
                item.unitPrice,
                next.marginPercent,
                operation.marginPercent,
              );
            }
          }
        }
        next.marginPercent = operation.marginPercent;
        break;
      }
      case "add_section": {
        ensureSection(next, null, operation.title, `new-section:${index}`);
        break;
      }
      case "rename_section": {
        const section = next.sections.find((s) => s.id === operation.sectionId);
        if (section) {
          section.title = operation.title.trim();
        }
        break;
      }
      case "add_item": {
        const section = ensureSection(
          next,
          operation.sectionId,
          operation.sectionTitle,
          `new-section:${index}`,
        );
        const maxOrder = section.items.reduce((max, item) => Math.max(max, item.sortOrder), -1);
        section.items.push({
          id: `new-item:${index}`,
          name: operation.name,
          unit: operation.unit,
          quantity: operation.quantity,
          unitPrice: operation.unitPrice,
          vatRate: operation.vatRate,
          sortOrder: maxOrder + 1,
        });
        break;
      }
      case "update_item": {
        const found = locateItem(next, operation.itemId);
        if (!found) {
          break;
        }
        const item = found.section.items[found.index];
        Object.assign(item, operation.changes);
        break;
      }
      case "delete_item": {
        const found = locateItem(next, operation.itemId);
        if (found) {
          found.section.items.splice(found.index, 1);
        }
        break;
      }
      case "move_item": {
        const found = locateItem(next, operation.itemId);
        if (!found) {
          break;
        }
        const [item] = found.section.items.splice(found.index, 1);
        const target = ensureSection(
          next,
          operation.sectionId,
          operation.sectionTitle,
          `new-section:${index}`,
        );
        const maxOrder = target.items.reduce((max, i) => Math.max(max, i.sortOrder), -1);
        target.items.push({ ...item, sortOrder: maxOrder + 1 });
        break;
      }
    }
  }

  return next;
}

/** Ids of existing items an operation set reads or writes (for staleness and table preview). */
export function touchedItemIds(operations: AssistantOperation[]): Set<string> {
  const ids = new Set<string>();
  for (const operation of operations) {
    if (
      operation.op === "update_item" ||
      operation.op === "delete_item" ||
      operation.op === "move_item"
    ) {
      ids.add(operation.itemId);
    }
  }
  return ids;
}
