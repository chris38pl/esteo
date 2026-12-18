import type { LineItemData } from "@/features/estimates/components/estimate-line-item-row";
import type { SectionData } from "@/features/estimates/components/estimate-items-table";
import {
  baseUnitPriceFromUnitPrice,
  unitPriceFromBase,
} from "@/features/estimates/lib/margin-pricing";
import type { VersionTreeClient } from "@/features/estimates/lib/serialize-estimate";

function lineItemFromServer(
  li: VersionTreeClient["sections"][number]["lineItems"][number],
  marginPercent: number,
): LineItemData {
  const baseUnitPrice = baseUnitPriceFromUnitPrice(li.unitPrice, marginPercent);
  return {
    id: li.id,
    name: li.name,
    unit: li.unit,
    quantity: li.quantity,
    baseUnitPrice,
    unitPrice: li.unitPrice,
    vatRate: li.vatRate,
    sortOrder: li.sortOrder,
  };
}

export function versionTreeToSections(tree: VersionTreeClient | null): SectionData[] {
  if (!tree) return [];
  const marginPercent = tree.marginPercent ?? 0;
  return tree.sections.map((s) => ({
    id: s.id,
    title: s.title,
    sortOrder: s.sortOrder,
    items: s.lineItems.map((li) => lineItemFromServer(li, marginPercent)),
  }));
}

export function applyMarginToSections(
  sections: SectionData[],
  marginPercent: number,
): SectionData[] {
  return sections.map((s) => ({
    ...s,
    items: s.items.map((li) => ({
      ...li,
      unitPrice: unitPriceFromBase(li.baseUnitPrice, marginPercent),
    })),
  }));
}
