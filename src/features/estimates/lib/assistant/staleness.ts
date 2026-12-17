import type { AssistantOperation, AssistantSnapshot } from "./assistant-types";

type Item = AssistantSnapshot["sections"][number]["items"][number];

function itemMap(snapshot: AssistantSnapshot): Map<string, Item> {
  return new Map(
    snapshot.sections.flatMap((section) => section.items.map((item) => [item.id, item] as const)),
  );
}

function sameItem(a: Item, b: Item): boolean {
  return (
    a.name === b.name &&
    (a.unit ?? null) === (b.unit ?? null) &&
    a.quantity === b.quantity &&
    a.unitPrice === b.unitPrice &&
    a.vatRate === b.vatRate
  );
}

/**
 * Indexes of operations whose inputs changed since the proposal was made.
 * Unrelated edits elsewhere in the estimate do not make a proposal stale.
 */
export function findStaleOperations(
  base: AssistantSnapshot,
  current: AssistantSnapshot,
  operations: AssistantOperation[],
  selectedIndexes: number[],
): number[] {
  const baseItems = itemMap(base);
  const currentItems = itemMap(current);
  const currentSectionIds = new Set(current.sections.map((section) => section.id));
  const stale: number[] = [];

  for (const index of selectedIndexes) {
    const operation = operations[index];
    if (!operation) {
      stale.push(index);
      continue;
    }
    switch (operation.op) {
      case "update_item":
      case "delete_item":
      case "move_item": {
        const before = baseItems.get(operation.itemId);
        const now = currentItems.get(operation.itemId);
        if (!before || !now || !sameItem(before, now)) {
          stale.push(index);
        }
        break;
      }
      case "rename_section": {
        if (!currentSectionIds.has(operation.sectionId)) {
          stale.push(index);
        }
        break;
      }
      case "add_item": {
        if (operation.sectionId && !currentSectionIds.has(operation.sectionId)) {
          stale.push(index);
        }
        break;
      }
      case "set_margin": {
        if (current.marginPercent !== base.marginPercent) {
          stale.push(index);
        }
        break;
      }
      case "add_section":
        break;
    }
  }

  return stale;
}
