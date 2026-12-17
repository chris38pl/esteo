import type { RawAssistantOperation } from "@/ai/schemas/estimate-assistant-turn";

import { normalizeTitle } from "./apply-operations";
import type { AssistantOperation, AssistantSnapshot } from "./assistant-types";
import { dominantSectionVatRate, normalizeVatRate } from "./vat";

export type DroppedOperation = {
  index: number;
  op: string;
  reason:
    | "unknown_item"
    | "unknown_section"
    | "missing_fields"
    | "invalid_number"
    | "no_changes"
    | "duplicate"
    | "conflicts_with_delete";
};

export type NormalizedOperations = {
  operations: AssistantOperation[];
  dropped: DroppedOperation[];
};

function cleanString(value: string | null | undefined): string | null {
  if (value == null) {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function validNumber(value: number | null | undefined): number | null {
  if (value == null || !Number.isFinite(value) || value < 0) {
    return null;
  }
  return value;
}

/**
 * Validates model output against the snapshot it was planned on.
 * Operations that reference unknown ids or miss required fields are dropped and reported.
 */
export function normalizeAssistantOperations(
  raw: RawAssistantOperation[],
  base: AssistantSnapshot,
): NormalizedOperations {
  const itemSection = new Map<string, string>();
  const items = new Map<string, AssistantSnapshot["sections"][number]["items"][number]>();
  for (const section of base.sections) {
    for (const item of section.items) {
      itemSection.set(item.id, section.id);
      items.set(item.id, item);
    }
  }
  const sectionIds = new Set(base.sections.map((section) => section.id));

  const deletedIds = new Set(
    raw.filter((r) => r.op === "delete_item" && r.itemId && items.has(r.itemId)).map((r) => r.itemId!),
  );

  const operations: AssistantOperation[] = [];
  const dropped: DroppedOperation[] = [];
  const seenDeletes = new Set<string>();
  const seenUpdates = new Set<string>();
  let marginSeen = false;

  const resolveSection = (sectionId: string | null, sectionTitle: string | null) => {
    if (sectionId && sectionIds.has(sectionId)) {
      const title = base.sections.find((s) => s.id === sectionId)!.title;
      return { sectionId, sectionTitle: title };
    }
    if (sectionTitle) {
      const wanted = normalizeTitle(sectionTitle);
      const byTitle = base.sections.find((s) => normalizeTitle(s.title) === wanted);
      if (byTitle) {
        return { sectionId: byTitle.id, sectionTitle: byTitle.title };
      }
      return { sectionId: null, sectionTitle };
    }
    return null;
  };

  raw.forEach((entry, index) => {
    const reason = entry.reason?.trim() ?? "";
    const drop = (why: DroppedOperation["reason"]) =>
      dropped.push({ index, op: entry.op, reason: why });

    switch (entry.op) {
      case "add_item": {
        const name = cleanString(entry.name);
        const quantity = validNumber(entry.quantity);
        const unitPrice = validNumber(entry.unitPrice);
        const section = resolveSection(cleanString(entry.sectionId), cleanString(entry.sectionTitle));
        if (!name || quantity == null || unitPrice == null || !section) {
          drop("missing_fields");
          return;
        }
        const vatRate =
          entry.vatRate != null
            ? normalizeVatRate(entry.vatRate)
            : dominantSectionVatRate(base, section.sectionId);
        if (vatRate == null) {
          drop("invalid_number");
          return;
        }
        operations.push({
          op: "add_item",
          sectionId: section.sectionId,
          sectionTitle: section.sectionTitle,
          name,
          unit: cleanString(entry.unit),
          quantity,
          unitPrice,
          vatRate,
          reason,
        });
        return;
      }
      case "update_item": {
        const itemId = cleanString(entry.itemId);
        const current = itemId ? items.get(itemId) : undefined;
        if (!itemId || !current) {
          drop("unknown_item");
          return;
        }
        if (deletedIds.has(itemId)) {
          drop("conflicts_with_delete");
          return;
        }
        if (seenUpdates.has(itemId)) {
          drop("duplicate");
          return;
        }
        const changes: Extract<AssistantOperation, { op: "update_item" }>["changes"] = {};
        const name = cleanString(entry.name);
        if (name && name !== current.name) changes.name = name;
        const unit = cleanString(entry.unit);
        if (unit && unit !== current.unit) changes.unit = unit;
        if (entry.quantity != null) {
          const quantity = validNumber(entry.quantity);
          if (quantity == null) {
            drop("invalid_number");
            return;
          }
          if (quantity !== current.quantity) changes.quantity = quantity;
        }
        if (entry.unitPrice != null) {
          const unitPrice = validNumber(entry.unitPrice);
          if (unitPrice == null) {
            drop("invalid_number");
            return;
          }
          if (unitPrice !== current.unitPrice) changes.unitPrice = unitPrice;
        }
        if (entry.vatRate != null) {
          const vatRate = normalizeVatRate(entry.vatRate);
          if (vatRate == null) {
            drop("invalid_number");
            return;
          }
          if (vatRate !== current.vatRate) changes.vatRate = vatRate;
        }
        if (Object.keys(changes).length === 0) {
          drop("no_changes");
          return;
        }
        seenUpdates.add(itemId);
        operations.push({ op: "update_item", itemId, changes, reason });
        return;
      }
      case "delete_item": {
        const itemId = cleanString(entry.itemId);
        if (!itemId || !items.has(itemId)) {
          drop("unknown_item");
          return;
        }
        if (seenDeletes.has(itemId)) {
          drop("duplicate");
          return;
        }
        seenDeletes.add(itemId);
        operations.push({ op: "delete_item", itemId, reason });
        return;
      }
      case "add_section": {
        const title = cleanString(entry.sectionTitle) ?? cleanString(entry.name);
        if (!title) {
          drop("missing_fields");
          return;
        }
        if (base.sections.some((s) => normalizeTitle(s.title) === normalizeTitle(title))) {
          drop("duplicate");
          return;
        }
        operations.push({ op: "add_section", title, reason });
        return;
      }
      case "rename_section": {
        const sectionId = cleanString(entry.sectionId);
        const title = cleanString(entry.sectionTitle) ?? cleanString(entry.name);
        if (!sectionId || !sectionIds.has(sectionId)) {
          drop("unknown_section");
          return;
        }
        if (!title) {
          drop("missing_fields");
          return;
        }
        const current = base.sections.find((s) => s.id === sectionId)!;
        if (current.title === title) {
          drop("no_changes");
          return;
        }
        operations.push({ op: "rename_section", sectionId, title, reason });
        return;
      }
      case "move_item": {
        const itemId = cleanString(entry.itemId);
        if (!itemId || !items.has(itemId)) {
          drop("unknown_item");
          return;
        }
        if (deletedIds.has(itemId)) {
          drop("conflicts_with_delete");
          return;
        }
        const section = resolveSection(cleanString(entry.sectionId), cleanString(entry.sectionTitle));
        if (!section) {
          drop("missing_fields");
          return;
        }
        if (section.sectionId && section.sectionId === itemSection.get(itemId)) {
          drop("no_changes");
          return;
        }
        operations.push({
          op: "move_item",
          itemId,
          sectionId: section.sectionId,
          sectionTitle: section.sectionTitle,
          reason,
        });
        return;
      }
      case "set_margin": {
        const marginPercent = validNumber(entry.marginPercent);
        if (marginPercent == null || marginPercent > 100) {
          drop("invalid_number");
          return;
        }
        if (marginSeen) {
          drop("duplicate");
          return;
        }
        if (marginPercent === base.marginPercent) {
          drop("no_changes");
          return;
        }
        marginSeen = true;
        operations.push({
          op: "set_margin",
          marginPercent,
          mode: entry.marginMode ?? "reprice",
          reason,
        });
        return;
      }
    }
  });

  return { operations, dropped };
}
