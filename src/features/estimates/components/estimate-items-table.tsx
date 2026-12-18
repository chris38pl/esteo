"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, Plus } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import {
  EMPTY_ESTIMATE_ITEMS_FILTER,
  hasActiveFilters,
  itemIsVisible,
  type EstimateItemsFilterState,
} from "@/features/estimates/lib/estimate-item-filter";
import { cn } from "@/lib/utils";
import { EstimateSectionRow } from "./estimate-section-row";
import { EstimateLineItemRow, type LineItemData } from "./estimate-line-item-row";
import { estimateItemsColumnClassNames } from "./estimate-table-input-styles";

export interface SectionData {
  id: string;
  title: string;
  sortOrder: number;
  items: LineItemData[];
}

export const ESTIMATE_TABLE_TITLE_COLSPAN = { basic: 4, advanced: 5 } as const;

interface EstimateItemsTableProps {
  sections: SectionData[];
  currency?: string;
  advancedMode: boolean;
  onUpdateSection: (sectionId: string, title: string) => void;
  onDeleteSection: (sectionId: string) => void;
  onAddItem: (sectionId: string) => void;
  addingItemSectionIds?: string[];
  onUpdateItem: (itemId: string, data: Partial<Omit<LineItemData, "id" | "sortOrder">>) => void;
  onDeleteItem: (itemId: string) => void;
  onDuplicateItem?: (sectionId: string, itemId: string) => void;
  onMoveItem?: (itemId: string, targetSectionId: string) => void;
  onReorderItems: (sectionId: string, fromIndex: number, toIndex: number) => void;
  onBlur: () => void | Promise<void>;
  tableSearchQuery?: string;
  tableFilter?: EstimateItemsFilterState;
  scrollToSectionId?: string | null;
  onScrollToSectionHandled?: () => void;
  readOnly?: boolean;
}

type DragState = {
  sectionId: string;
  itemIndex: number;
} | null;

export function EstimateItemsTable({
  sections,
  currency = "PLN",
  advancedMode,
  onUpdateSection,
  onDeleteSection,
  onAddItem,
  addingItemSectionIds = [],
  onUpdateItem,
  onDeleteItem,
  onDuplicateItem,
  onMoveItem,
  onReorderItems,
  onBlur,
  tableSearchQuery = "",
  tableFilter,
  scrollToSectionId = null,
  onScrollToSectionHandled,
  readOnly = false,
}: EstimateItemsTableProps) {
  const t = useTranslations("estimates");
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>(
    () => Object.fromEntries(sections.map((s) => [s.id, true])),
  );
  const [dragState, setDragState] = useState<DragState>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);

  const isExpanded = useCallback(
    (sectionId: string) => expandedSections[sectionId] ?? true,
    [expandedSections],
  );

  const toggleSection = (sectionId: string) => {
    setExpandedSections((prev) => ({
      ...prev,
      [sectionId]: !(prev[sectionId] ?? true),
    }));
  };

  useEffect(() => {
    setExpandedSections((prev) => {
      const next = { ...prev };
      let changed = false;
      for (const section of sections) {
        if (!(section.id in next)) {
          next[section.id] = true;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [sections]);

  useEffect(() => {
    if (!scrollToSectionId) return;

    let cancelled = false;
    let attempts = 0;

    const tryScroll = () => {
      if (cancelled) return;

      const row = document.querySelector(
        `[data-estimate-section-id="${scrollToSectionId}"]`,
      );

      if (row) {
        row.scrollIntoView({ behavior: "smooth", block: "center" });
        onScrollToSectionHandled?.();
        return;
      }

      if (attempts < 12) {
        attempts += 1;
        requestAnimationFrame(tryScroll);
        return;
      }

      onScrollToSectionHandled?.();
    };

    requestAnimationFrame(tryScroll);

    return () => {
      cancelled = true;
    };
  }, [scrollToSectionId, sections, onScrollToSectionHandled]);

  const clearDrag = () => {
    setDragState(null);
    setDragOverIndex(null);
  };

  if (sections.length === 0) {
    return (
      <div className="px-4 py-14 text-center text-sm text-muted-foreground">
        {t("editor.noSections")}
      </div>
    );
  }

  const cols = estimateItemsColumnClassNames[advancedMode ? "advanced" : "basic"];

  return (
    // `@container/items`: the columns follow this table's own width (see estimateItemsColumnClassNames).
    <div className="@container/items min-w-0">
      <div className="overflow-x-auto">
        <table className={cn("w-full border-collapse text-sm", cols.table)}>
          <thead>
            <tr className="border-b border-border/60 text-xs font-medium text-muted-foreground">
              <th className="w-9 px-2 py-3" aria-hidden />
              <th className={cn(cols.position, "px-2 py-3 text-left")}>
                {t("editor.columns.no")}
              </th>
              <th className={cn(cols.name, "px-2 py-3 text-left")}>
                {t("editor.columns.name")}
              </th>
              <th className={cn(cols.unit, "px-2 py-3 text-left")}>
                <abbr title={t("editor.columns.unit")} className={cols.unitShortLabel}>
                  {t("editor.columns.unitShort")}
                </abbr>
                <span className={cols.unitFullLabel}>{t("editor.columns.unit")}</span>
              </th>
              <th className={cn(cols.quantity, "px-2 py-3 text-right tabular-nums")}>
                {t("editor.columns.qty")}
              </th>
              {advancedMode ? (
                <th className={cn(cols.price, "px-2 py-3 text-right")}>
                  {t("editor.columns.baseUnitPrice")}
                </th>
              ) : null}
              <th className={cn(cols.price, "px-2 py-3 text-right")}>
                {t("editor.columns.unitPrice")}
              </th>
              <th className={cn(cols.net, "px-2 py-3 text-right")}>{t("editor.columns.net")}</th>
              <th className={cn(cols.vat, "px-2 py-3 text-right")}>{t("editor.columns.vat")}</th>
              <th className={cn(cols.gross, "px-2 py-3 text-right")}>
                {t("editor.columns.gross")}
              </th>
              <th className="w-10 px-2 py-3" aria-hidden />
            </tr>
          </thead>
          <tbody>
            {sections.map((section, sectionIndex) => {
              const sectionNumber = sectionIndex + 1;
              const expanded = isExpanded(section.id);
              const filter = tableFilter ?? EMPTY_ESTIMATE_ITEMS_FILTER;
              const hasActiveSearchOrFilter =
                tableSearchQuery.trim().length > 0 || hasActiveFilters(filter);
              const hasVisibleItems = section.items.some((item) =>
                itemIsVisible(item, {
                  searchQuery: tableSearchQuery,
                  filter,
                }),
              );

              if (hasActiveSearchOrFilter && !hasVisibleItems) {
                return null;
              }

              return (
                <SectionRows
                  key={section.id}
                  section={section}
                  sectionNumber={sectionNumber}
                  expanded={expanded}
                  advancedMode={advancedMode}
                  currency={currency}
                  dragState={dragState}
                  dragOverIndex={dragOverIndex}
                  onToggleExpanded={() => toggleSection(section.id)}
                  onUpdateSection={onUpdateSection}
                  onDeleteSection={onDeleteSection}
                  onAddItem={onAddItem}
                  isAddingItem={addingItemSectionIds.includes(section.id)}
                  onUpdateItem={onUpdateItem}
                  onDeleteItem={onDeleteItem}
                  onDuplicateItem={onDuplicateItem}
                  onMoveItem={onMoveItem}
                  moveTargets={sections
                    .map((target, targetIndex) => ({
                      id: target.id,
                      label: `${targetIndex + 1}. ${target.title.trim() || t("editor.sectionUntitled")}`,
                    }))
                    .filter((target) => target.id !== section.id)}
                  onBlur={onBlur}
                  tableSearchQuery={tableSearchQuery}
                  tableFilter={tableFilter}
                  onDragStart={(itemIndex) =>
                    setDragState({ sectionId: section.id, itemIndex })
                  }
                  onDragOver={(itemIndex) => {
                    if (
                      dragState?.sectionId === section.id &&
                      dragState.itemIndex !== itemIndex
                    ) {
                      setDragOverIndex(itemIndex);
                    }
                  }}
                  onDragLeave={(itemIndex) => {
                    if (dragOverIndex === itemIndex) {
                      setDragOverIndex(null);
                    }
                  }}
                  onDrop={(itemIndex) => {
                    if (
                      dragState?.sectionId === section.id &&
                      dragState.itemIndex !== itemIndex
                    ) {
                      onReorderItems(section.id, dragState.itemIndex, itemIndex);
                    }
                    clearDrag();
                  }}
                  onDragEnd={clearDrag}
                  readOnly={readOnly}
                />
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function SectionRows({
  section,
  sectionNumber,
  expanded,
  advancedMode,
  currency,
  dragState,
  dragOverIndex,
  onToggleExpanded,
  onUpdateSection,
  onDeleteSection,
  onAddItem,
  isAddingItem = false,
  onUpdateItem,
  onDeleteItem,
  onDuplicateItem,
  onMoveItem,
  moveTargets,
  onBlur,
  tableSearchQuery,
  tableFilter,
  onDragStart,
  onDragOver,
  onDragLeave,
  onDrop,
  onDragEnd,
  readOnly = false,
}: {
  section: SectionData;
  sectionNumber: number;
  expanded: boolean;
  advancedMode: boolean;
  currency: string;
  dragState: DragState;
  dragOverIndex: number | null;
  onToggleExpanded: () => void;
  onUpdateSection: (sectionId: string, title: string) => void;
  onDeleteSection: (sectionId: string) => void;
  onAddItem: (sectionId: string) => void;
  isAddingItem?: boolean;
  onUpdateItem: (
    itemId: string,
    data: Partial<Omit<LineItemData, "id" | "sortOrder">>,
  ) => void;
  onDeleteItem: (itemId: string) => void;
  onDuplicateItem?: (sectionId: string, itemId: string) => void;
  onMoveItem?: (itemId: string, targetSectionId: string) => void;
  moveTargets: { id: string; label: string }[];
  onBlur: () => void | Promise<void>;
  tableSearchQuery: string;
  tableFilter?: EstimateItemsFilterState;
  onDragStart: (itemIndex: number) => void;
  onDragOver: (itemIndex: number) => void;
  onDragLeave: (itemIndex: number) => void;
  onDrop: (itemIndex: number) => void;
  onDragEnd: () => void;
  readOnly?: boolean;
}) {
  const t = useTranslations("estimates");
  // After "Add item" below the section, put the cursor in the new row's name.
  const focusNewItemRef = useRef(false);
  const itemCountRef = useRef(section.items.length);
  useEffect(() => {
    const grew = section.items.length > itemCountRef.current;
    itemCountRef.current = section.items.length;
    if (!grew || !focusNewItemRef.current) return;
    focusNewItemRef.current = false;
    const newItemId = section.items[section.items.length - 1]?.id;
    if (!newItemId) return;
    document
      .querySelector<HTMLTextAreaElement>(`tr[data-estimate-item-id="${CSS.escape(newItemId)}"] textarea`)
      ?.focus();
  }, [section.items]);
  const titleColSpan = advancedMode
    ? ESTIMATE_TABLE_TITLE_COLSPAN.advanced
    : ESTIMATE_TABLE_TITLE_COLSPAN.basic;
  // Adding while a search or filter hides rows would put the new row out of sight.
  const showAddItemRow =
    expanded &&
    !readOnly &&
    tableSearchQuery.trim() === "" &&
    !hasActiveFilters(tableFilter ?? EMPTY_ESTIMATE_ITEMS_FILTER);
  const visibleItemEntries = section.items
    .map((item, index) => ({ item, index }))
    .filter(({ item }) =>
      itemIsVisible(item, {
        searchQuery: tableSearchQuery,
        filter: tableFilter ?? EMPTY_ESTIMATE_ITEMS_FILTER,
      }),
    );

  return (
    <>
      <EstimateSectionRow
        id={section.id}
        title={section.title}
        items={section.items}
        sectionNumber={sectionNumber}
        expanded={expanded}
        onToggleExpanded={onToggleExpanded}
        onUpdateSection={onUpdateSection}
        onDeleteSection={onDeleteSection}
        onAddItem={onAddItem}
        isAddingItem={isAddingItem}
        onBlur={onBlur}
        currency={currency}
        titleColSpan={
          advancedMode
            ? ESTIMATE_TABLE_TITLE_COLSPAN.advanced
            : ESTIMATE_TABLE_TITLE_COLSPAN.basic
        }
        advancedMode={advancedMode}
        readOnly={readOnly}
      />
      {expanded
        ? visibleItemEntries.map(({ item, index }) => (
            <EstimateLineItemRow
              key={item.id}
              item={item}
              positionLabel={`${sectionNumber}.${index + 1}`}
              advancedMode={advancedMode}
              readOnly={readOnly}
              onUpdate={onUpdateItem}
              onDelete={onDeleteItem}
              onDuplicate={
                onDuplicateItem ? () => onDuplicateItem(section.id, item.id) : undefined
              }
              moveTargets={moveTargets}
              onMoveToSection={
                onMoveItem ? (targetSectionId) => onMoveItem(item.id, targetSectionId) : undefined
              }
              onBlur={onBlur}
              searchQuery={tableSearchQuery}
              isDragging={
                dragState?.sectionId === section.id && dragState.itemIndex === index
              }
              isDragOver={
                dragState?.sectionId === section.id && dragOverIndex === index
              }
              onDragHandleStart={() => onDragStart(index)}
              onDragHandleEnd={onDragEnd}
              onDragOverRow={() => onDragOver(index)}
              onDragLeaveRow={() => onDragLeave(index)}
              onDropOnRow={() => onDrop(index)}
            />
          ))
        : null}
      {showAddItemRow ? (
        <tr className="border-b border-border/40">
          <td aria-hidden />
          <td aria-hidden />
          <td colSpan={titleColSpan + 4} className="px-1 py-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-8 gap-1.5 px-1.5 text-muted-foreground hover:text-foreground"
              onClick={() => {
                focusNewItemRef.current = true;
                onAddItem(section.id);
              }}
              disabled={isAddingItem}
            >
              {isAddingItem ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Plus className="size-4" />
              )}
              {isAddingItem ? t("editor.addingItem") : t("editor.addItem")}
            </Button>
          </td>
        </tr>
      ) : null}
    </>
  );
}
