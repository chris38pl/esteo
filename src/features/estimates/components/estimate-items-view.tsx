"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";

import type { SectionData } from "./estimate-items-table";
import type { LineItemData } from "./estimate-line-item-row";
import { EstimateItemsTable } from "./estimate-items-table";
import { EstimateItemsMobileList } from "./estimate-items-mobile-list";
import { EstimateItemsToolbar } from "./estimate-items-toolbar";
import { EstimateItemsFilterSheet } from "./estimate-items-filter-sheet";
import { EstimateMobileToolbar } from "./estimate-mobile-toolbar";
import {
  EMPTY_ESTIMATE_ITEMS_FILTER,
  hasActiveFilters,
  sanitizeFilterForMode,
  type EstimateItemsFilterState,
} from "@/features/estimates/lib/estimate-item-filter";
import type { AutoSaveStatus } from "@/features/estimates/hooks/use-estimate-autosave";
import { calculateEstimate } from "@/features/estimates/lib/calculate-estimate";
import type { EstimateDiscount } from "@/features/estimates/lib/estimate-discount";
import {
  formatEstimateCurrency,
  formatEstimateDecimal,
} from "@/features/estimates/lib/format-estimate-currency";
import {
  estimateItemsDesktopClass,
  estimateItemsMobileClass,
} from "@/features/estimates/lib/estimate-layout-config";

interface EstimateItemsViewProps {
  sections: SectionData[];
  currency: string;
  discount: EstimateDiscount | null;
  onEditDiscount: () => void;
  advancedMode: boolean;
  marginPercent: number;
  tableSearchQuery: string;
  onAdvancedModeChange: (value: boolean) => void;
  onMarginChange: (value: number) => void;
  onMarginBlur: (value: number) => void;
  onAddSection: () => void | Promise<string | undefined>;
  isAddingSection?: boolean;
  addingItemSectionIds?: string[];
  autosaveStatus?: AutoSaveStatus;
  showAiPanel: boolean;
  onToggleAiPanel: () => void;
  aiUsesSideLayout?: boolean;
  onTableSearchQueryChange: (query: string) => void;
  onUpdateSection: (sectionId: string, title: string) => void;
  onDeleteSection: (sectionId: string) => void;
  onAddItem: (sectionId: string) => void;
  onUpdateItem: (itemId: string, data: Partial<Omit<LineItemData, "id" | "sortOrder">>) => void;
  onPersistItem: (
    itemId: string,
    data: Partial<Omit<LineItemData, "id" | "sortOrder">>,
  ) => Promise<void>;
  onDeleteItem: (itemId: string) => void;
  onDuplicateItem: (sectionId: string, itemId: string) => void;
  onMoveItem: (itemId: string, targetSectionId: string) => void;
  onSetVatForAll: (vatRate: number) => void;
  onReorderItems: (sectionId: string, fromIndex: number, toIndex: number) => void;
  onBlur: () => void | Promise<void>;
  topPanelHidden: boolean;
  onToggleTopPanel: () => void;
  onMobilePositionSheetOpenChange?: (open: boolean) => void;
  readOnly?: boolean;
}

export function EstimateItemsView({
  sections,
  currency,
  discount,
  onEditDiscount,
  advancedMode,
  marginPercent,
  tableSearchQuery,
  onAdvancedModeChange,
  onMarginChange,
  onMarginBlur,
  onAddSection,
  isAddingSection = false,
  addingItemSectionIds = [],
  autosaveStatus = "idle",
  showAiPanel,
  onToggleAiPanel,
  aiUsesSideLayout = false,
  onTableSearchQueryChange,
  onUpdateSection,
  onDeleteSection,
  onAddItem,
  onUpdateItem,
  onPersistItem,
  onDeleteItem,
  onDuplicateItem,
  onMoveItem,
  onSetVatForAll,
  onReorderItems,
  onBlur,
  topPanelHidden,
  onToggleTopPanel,
  onMobilePositionSheetOpenChange,
  readOnly = false,
}: EstimateItemsViewProps) {
  const [tableFilter, setTableFilter] = useState<EstimateItemsFilterState>(
    EMPTY_ESTIMATE_ITEMS_FILTER,
  );
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [scrollToSectionId, setScrollToSectionId] = useState<string | null>(null);
  const filterActive = hasActiveFilters(tableFilter);

  const handleDesktopAddSection = async () => {
    const sectionId = await onAddSection();
    if (sectionId) {
      setScrollToSectionId(sectionId);
    }
  };

  useEffect(() => {
    setTableFilter((prev) => sanitizeFilterForMode(prev, advancedMode));
  }, [advancedMode]);

  const applyTableFilter = (filter: EstimateItemsFilterState) => {
    setTableFilter(sanitizeFilterForMode(filter, advancedMode));
  };

  return (
    <>
      <div className={estimateItemsDesktopClass}>
        <EstimateItemsToolbar
          advancedMode={advancedMode}
          onAdvancedModeChange={onAdvancedModeChange}
          marginPercent={marginPercent}
          onMarginChange={onMarginChange}
          onMarginBlur={onMarginBlur}
          onAddSection={handleDesktopAddSection}
          isAddingSection={isAddingSection}
          readOnly={readOnly}
          showAiPanel={showAiPanel}
          onToggleAiPanel={onToggleAiPanel}
          aiUsesSideLayout={aiUsesSideLayout}
          tableSearchQuery={tableSearchQuery}
          onTableSearchQueryChange={onTableSearchQueryChange}
          filterActive={filterActive}
          onOpenFilter={() => setFilterSheetOpen(true)}
          onClearFilter={() => setTableFilter(EMPTY_ESTIMATE_ITEMS_FILTER)}
          onSetVatForAll={onSetVatForAll}
          onEditDiscount={onEditDiscount}
        />
        <EstimateItemsTable
          sections={sections}
          currency={currency}
          advancedMode={advancedMode}
          readOnly={readOnly}
          onUpdateSection={onUpdateSection}
          onDeleteSection={onDeleteSection}
          onAddItem={onAddItem}
          addingItemSectionIds={addingItemSectionIds}
          onUpdateItem={onUpdateItem}
          onDeleteItem={onDeleteItem}
          onDuplicateItem={onDuplicateItem}
          onMoveItem={onMoveItem}
          onReorderItems={onReorderItems}
          onBlur={onBlur}
          tableSearchQuery={tableSearchQuery}
          tableFilter={tableFilter}
          scrollToSectionId={scrollToSectionId}
          onScrollToSectionHandled={() => setScrollToSectionId(null)}
        />
        {sections.length > 0 ? (
          <EstimateItemsStickyTotal sections={sections} discount={discount} currency={currency} />
        ) : null}
      </div>

      <div className={estimateItemsMobileClass}>
        <EstimateMobileToolbar
          sections={sections}
          advancedMode={advancedMode}
          onAdvancedModeChange={onAdvancedModeChange}
          marginPercent={marginPercent}
          onMarginChange={onMarginChange}
          onMarginBlur={onMarginBlur}
          readOnly={readOnly}
          topPanelHidden={topPanelHidden}
          onToggleTopPanel={onToggleTopPanel}
          tableSearchQuery={tableSearchQuery}
          onTableSearchQueryChange={onTableSearchQueryChange}
          filterActive={filterActive}
          onOpenFilter={() => setFilterSheetOpen(true)}
          onClearFilter={() => setTableFilter(EMPTY_ESTIMATE_ITEMS_FILTER)}
          onSetVatForAll={onSetVatForAll}
          onEditDiscount={onEditDiscount}
        />
        <EstimateItemsMobileList
          sections={sections}
          currency={currency}
          advancedMode={advancedMode}
          marginPercent={marginPercent}
          tableSearchQuery={tableSearchQuery}
          tableFilter={tableFilter}
          readOnly={readOnly}
          onAddSection={onAddSection}
          isAddingSection={isAddingSection}
          addingItemSectionIds={addingItemSectionIds}
          autosaveStatus={autosaveStatus}
          onUpdateSection={onUpdateSection}
          onDeleteSection={onDeleteSection}
          onAddItem={onAddItem}
          onUpdateItem={onUpdateItem}
          onPersistItem={onPersistItem}
          onDeleteItem={onDeleteItem}
          onDuplicateItem={onDuplicateItem}
          onBlur={onBlur}
          onPositionSheetOpenChange={onMobilePositionSheetOpenChange}
        />
      </div>

      <EstimateItemsFilterSheet
        open={filterSheetOpen}
        onOpenChange={setFilterSheetOpen}
        sections={sections}
        advancedMode={advancedMode}
        searchQuery={tableSearchQuery}
        appliedFilter={tableFilter}
        onApply={applyTableFilter}
      />
    </>
  );
}

/**
 * Totals that stay at the bottom of the screen while a long table scrolls, so the summary
 * card at the top is not the only place to see what the estimate adds up to.
 */
function EstimateItemsStickyTotal({
  sections,
  discount,
  currency,
}: {
  sections: SectionData[];
  discount: EstimateDiscount | null;
  currency: string;
}) {
  const t = useTranslations("estimates");
  const locale = useLocale();
  const totals = calculateEstimate(
    sections.flatMap((section) =>
      section.items.map((item) => ({
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        vatRate: item.vatRate,
      })),
    ),
    0,
    discount,
  );

  return (
    <div className="sticky bottom-0 z-10 flex flex-wrap items-center justify-end gap-x-6 gap-y-1 border-t border-border/60 bg-card/95 py-2.5 pr-20 pl-4 text-sm backdrop-blur supports-[backdrop-filter]:bg-card/80">
      {discount ? (
        <span className="text-muted-foreground">
          {discount.type === "PERCENT"
            ? t("discount.labelPercent", {
                percent: `${formatEstimateDecimal(discount.value, locale)}%`,
              })
            : t("discount.label")}{" "}
          <span className="font-medium tabular-nums text-foreground">
            {formatEstimateCurrency(-totals.discountGross, currency, locale)}
          </span>
        </span>
      ) : null}
      <span className="text-muted-foreground">
        {t("summary.net")}{" "}
        <span className="font-medium tabular-nums text-foreground">
          {formatEstimateCurrency(totals.totalNet, currency, locale)}
        </span>
      </span>
      <span className="text-muted-foreground">
        {t("summary.vat")}{" "}
        <span className="font-medium tabular-nums text-foreground">
          {formatEstimateCurrency(totals.totalVat, currency, locale)}
        </span>
      </span>
      <span className="text-muted-foreground">
        {t("summary.gross")}{" "}
        <span className="font-semibold tabular-nums text-primary">
          {formatEstimateCurrency(totals.totalGross, currency, locale)}
        </span>
      </span>
    </div>
  );
}
