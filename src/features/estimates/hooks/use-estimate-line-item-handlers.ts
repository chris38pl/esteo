"use client";

import { useCallback, useRef, useState, type RefObject } from "react";
import { useTranslations } from "next-intl";

import { appToast } from "@/components/ui/app-toast";
import type { LineItemData } from "@/features/estimates/components/estimate-line-item-row";
import type { SectionData } from "@/features/estimates/components/estimate-items-table";
import type { EstimateEditingContext } from "@/features/estimates/hooks/use-estimate-section-handlers";
import { devTime, devTimeEnd } from "@/features/estimates/lib/dev-perf";
import { dominantVatRate } from "@/features/estimates/lib/dominant-vat-rate";
import { unitPriceFromBase } from "@/features/estimates/lib/margin-pricing";
import {
  addLineItemAction,
  deleteLineItemAction,
  patchLineItemAction,
  reorderAction,
} from "@/features/estimates/server/actions";
import type { AutoSaveData } from "@/features/estimates/server/repository";

interface LineItemEditingContext extends EstimateEditingContext {
  advancedMode: boolean;
  marginPercent: number;
  buildAutosavePayload: () => AutoSaveData;
  versionUpdatedAt: string;
  setVersionUpdatedAt: (updatedAt: string) => void;
  isDirtyRef: RefObject<boolean>;
}

/**
 * Adding, editing, copying, moving and deleting line items, and setting VAT on all
 * of them. Changes show at once; autosave or a direct action stores them.
 */
export function useEstimateLineItemHandlers({
  activeVersionId,
  workspaceId,
  locale,
  isVersionReadOnly,
  sectionsRef,
  commitSections,
  markDirty,
  triggerSave,
  advancedMode,
  marginPercent,
  buildAutosavePayload,
  versionUpdatedAt,
  setVersionUpdatedAt,
  isDirtyRef,
}: LineItemEditingContext) {
  const t = useTranslations("estimates");
  const [addingItemSectionIds, setAddingItemSectionIds] = useState<string[]>([]);
  const addingItemSectionIdsRef = useRef(new Set<string>());

  const applyItemPatch = useCallback(
    (
      prev: SectionData[],
      itemId: string,
      data: Partial<Omit<LineItemData, "id" | "sortOrder">>,
    ): SectionData[] =>
      prev.map((s) => ({
        ...s,
        items: s.items.map((li) => {
          if (li.id !== itemId) return li;
          const next = { ...li, ...data };
          if (advancedMode && data.baseUnitPrice !== undefined) {
            next.unitPrice = unitPriceFromBase(next.baseUnitPrice, marginPercent);
          } else if (!advancedMode && data.unitPrice !== undefined) {
            next.baseUnitPrice = next.unitPrice;
          }
          return next;
        }),
      })),
    [advancedMode, marginPercent],
  );

  const handleAddItem = async (sectionId: string) => {
    if (!activeVersionId || isVersionReadOnly) return;
    if (addingItemSectionIdsRef.current.has(sectionId)) return;

    addingItemSectionIdsRef.current.add(sectionId);
    setAddingItemSectionIds((prev) => [...prev, sectionId]);

    try {
      devTime("addItem.total");
      const result = await addLineItemAction({
        sectionId,
        workspaceId: workspaceId,
        locale,
      });
      if (result.success) {
        devTime("addItem.commit");
        // The server creates rows at the workspace rate; follow the rate this estimate mostly uses.
        const newItemVatRate = dominantVatRate(sectionsRef.current, result.data.vatRate);
        commitSections((prev) =>
          prev.map((s) =>
            s.id === sectionId
              ? {
                  ...s,
                  items: [
                    ...s.items,
                    {
                      id: result.data.itemId,
                      name: "",
                      unit: null,
                      quantity: 0,
                      baseUnitPrice: 0,
                      unitPrice: 0,
                      vatRate: newItemVatRate,
                      sortOrder: s.items.length,
                    },
                  ],
                }
              : s,
          ),
        );
        devTimeEnd("addItem.commit");
        if (newItemVatRate !== result.data.vatRate) {
          markDirty();
          triggerSave();
        }
      } else {
        appToast.error(t("editor.addItemError"));
      }
      devTimeEnd("addItem.total");
    } finally {
      addingItemSectionIdsRef.current.delete(sectionId);
      setAddingItemSectionIds((prev) => prev.filter((id) => id !== sectionId));
    }
  };

  const handleUpdateItem = (
    itemId: string,
    data: Partial<Omit<LineItemData, "id" | "sortOrder">>,
  ) => {
    if (isVersionReadOnly) return;
    commitSections((prev) => applyItemPatch(prev, itemId, data));
    markDirty();
    triggerSave();
  };

  const handlePersistItem = useCallback(
    async (
      itemId: string,
      data: Partial<Omit<LineItemData, "id" | "sortOrder">>,
    ) => {
      if (isVersionReadOnly || !activeVersionId) return;
      devTime("persist.total");
      devTime("persist.commit");
      commitSections((prev) => applyItemPatch(prev, itemId, data));
      devTimeEnd("persist.commit");

      const payload = buildAutosavePayload();
      const patchedItem = sectionsRef.current
        .flatMap((s) => s.items)
        .find((li) => li.id === itemId);
      if (!patchedItem || !payload.sections) {
        throw new Error("Line item not found.");
      }

      devTime("persist.autosave");
      const result = await patchLineItemAction({
        versionId: activeVersionId,
        workspaceId: workspaceId,
        itemId,
        data: {
          name: patchedItem.name,
          unit: patchedItem.unit,
          quantity: patchedItem.quantity,
          unitPrice: patchedItem.unitPrice,
          vatRate: patchedItem.vatRate,
        },
        sections: payload.sections,
        expectedUpdatedAt: versionUpdatedAt,
        locale,
      });
      devTimeEnd("persist.autosave");

      if (!result.success) {
        appToast.error(result.error);
        devTimeEnd("persist.total");
        throw new Error(result.error);
      }

      if (result.data.conflict) {
        appToast.error(t("editor.conflictBanner"));
        devTimeEnd("persist.total");
        throw new Error("conflict");
      }

      setVersionUpdatedAt(result.data.updatedAt);
      isDirtyRef.current = false;
      devTimeEnd("persist.total");
    },
    [
      activeVersionId,
      applyItemPatch,
      buildAutosavePayload,
      commitSections,
      isDirtyRef,
      isVersionReadOnly,
      locale,
      sectionsRef,
      setVersionUpdatedAt,
      t,
      versionUpdatedAt,
      workspaceId,
    ],
  );

  const handleDeleteItem = async (itemId: string) => {
    if (isVersionReadOnly) return;
    devTime("deleteItem.total");
    devTime("deleteItem.commit");
    commitSections((prev) =>
      prev.map((s) => ({ ...s, items: s.items.filter((li) => li.id !== itemId) })),
    );
    devTimeEnd("deleteItem.commit");
    await deleteLineItemAction({
      itemId,
      workspaceId: workspaceId,
      locale,
    });
    devTimeEnd("deleteItem.total");
  };

  const handleDuplicateItem = async (sectionId: string, itemId: string) => {
    if (!activeVersionId || isVersionReadOnly) return;
    const sourceSection = sectionsRef.current.find((s) => s.id === sectionId);
    const sourceItem = sourceSection?.items.find((li) => li.id === itemId);
    if (!sourceItem) return;

    const result = await addLineItemAction({
      sectionId,
      workspaceId: workspaceId,
      locale,
    });
    if (!result.success) return;

    const duplicated: LineItemData = {
      id: result.data.itemId,
      name: sourceItem.name,
      unit: sourceItem.unit,
      quantity: sourceItem.quantity,
      baseUnitPrice: sourceItem.baseUnitPrice,
      unitPrice: sourceItem.unitPrice,
      vatRate: sourceItem.vatRate,
      sortOrder: sourceSection!.items.length,
    };

    // The copy goes right under the original; autosave persists the new order.
    commitSections((prev) =>
      prev.map((s) => {
        if (s.id !== sectionId) return s;
        const sourceIndex = s.items.findIndex((li) => li.id === itemId);
        const items = [...s.items];
        items.splice(sourceIndex < 0 ? items.length : sourceIndex + 1, 0, duplicated);
        return { ...s, items: items.map((li, i) => ({ ...li, sortOrder: i })) };
      }),
    );
    markDirty();
    triggerSave();
  };

  const handleSetVatForAll = (vatRate: number) => {
    if (isVersionReadOnly) return;
    const previousRates = new Map(
      sectionsRef.current.flatMap((s) => s.items.map((li) => [li.id, li.vatRate] as const)),
    );
    const changedCount = [...previousRates.values()].filter((rate) => rate !== vatRate).length;
    const ratePercent = Math.round(vatRate * 100);
    if (changedCount === 0) {
      appToast.success(t("editor.vatBulk.unchanged", { rate: ratePercent }));
      return;
    }

    commitSections((prev) =>
      prev.map((s) => ({ ...s, items: s.items.map((li) => ({ ...li, vatRate })) })),
    );
    markDirty();
    triggerSave();
    appToast.success(t("editor.vatBulk.applied", { count: changedCount, rate: ratePercent }), {
      duration: 10_000,
      primaryAction: {
        label: t("editor.vatBulk.undo"),
        onClick: () => {
          commitSections((prev) =>
            prev.map((s) => ({
              ...s,
              items: s.items.map((li) =>
                previousRates.has(li.id) ? { ...li, vatRate: previousRates.get(li.id)! } : li,
              ),
            })),
          );
          markDirty();
          triggerSave();
          appToast.success(t("editor.vatBulk.undone"));
        },
      },
    });
  };

  const handleMoveItem = async (itemId: string, targetSectionId: string) => {
    if (!activeVersionId || isVersionReadOnly) return;
    const sourceSection = sectionsRef.current.find((s) =>
      s.items.some((li) => li.id === itemId),
    );
    const targetSection = sectionsRef.current.find((s) => s.id === targetSectionId);
    if (!sourceSection || !targetSection || sourceSection.id === targetSectionId) return;
    const moving = sourceSection.items.find((li) => li.id === itemId)!;

    const nextSections = commitSections((prev) =>
      prev.map((s) => {
        if (s.id === sourceSection.id) {
          return {
            ...s,
            items: s.items
              .filter((li) => li.id !== itemId)
              .map((li, i) => ({ ...li, sortOrder: i })),
          };
        }
        if (s.id === targetSectionId) {
          return {
            ...s,
            items: [...s.items, moving].map((li, i) => ({ ...li, sortOrder: i })),
          };
        }
        return s;
      }),
    );
    if (!nextSections) return;

    // Autosave stores order but not the section, so the move goes through reorder.
    const result = await reorderAction({
      versionId: activeVersionId,
      workspaceId: workspaceId,
      items: nextSections
        .filter((s) => s.id === sourceSection.id || s.id === targetSectionId)
        .flatMap((s) => s.items.map((li, i) => ({ id: li.id, sectionId: s.id, sortOrder: i }))),
      locale,
    });
    if (!result.success) {
      appToast.error(t("editor.moveItemError"));
      return;
    }
    appToast.success(
      t("editor.itemMoved", {
        section: targetSection.title.trim() || t("editor.sectionUntitled"),
      }),
    );
  };

  const handleReorderItems = useCallback(
    async (sectionId: string, fromIndex: number, toIndex: number) => {
      if (!activeVersionId || isVersionReadOnly || fromIndex === toIndex) return;

      const nextSections = commitSections((prev) =>
        prev.map((s) => {
          if (s.id !== sectionId) return s;
          const items = [...s.items];
          const [moved] = items.splice(fromIndex, 1);
          items.splice(toIndex, 0, moved!);
          return {
            ...s,
            items: items.map((li, i) => ({ ...li, sortOrder: i })),
          };
        }),
      );

      if (!nextSections) return;

      const payload = nextSections.flatMap((s) =>
        s.items.map((li, i) => ({
          id: li.id,
          sectionId: s.id,
          sortOrder: i,
        })),
      );
      await reorderAction({
        versionId: activeVersionId,
        workspaceId: workspaceId,
        items: payload,
        locale,
      });
    },
    [activeVersionId, isVersionReadOnly, workspaceId, locale, commitSections],
  );

  return {
    addingItemSectionIds,
    handleAddItem,
    handleUpdateItem,
    handlePersistItem,
    handleDeleteItem,
    handleDuplicateItem,
    handleSetVatForAll,
    handleMoveItem,
    handleReorderItems,
  };
}
