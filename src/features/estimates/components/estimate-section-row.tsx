"use client";

import { useEffect, useState } from "react";
import { Loader2, Minus, MoreHorizontal, Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  calculateEstimate,
  type LineItemCalcInput,
} from "@/features/estimates/lib/calculate-estimate";
import {
  estimateFlatInputClassName,
  estimateItemsColumnClassNames,
  estimateSectionRowClassName,
} from "./estimate-table-input-styles";
import type { LineItemData } from "./estimate-line-item-row";
import { cn } from "@/lib/utils";

interface EstimateSectionRowProps {
  id: string;
  title: string;
  items: LineItemData[];
  sectionNumber: number;
  expanded: boolean;
  onToggleExpanded: () => void;
  onUpdateSection: (id: string, title: string) => void;
  onDeleteSection: (id: string) => void;
  onAddItem: (sectionId: string) => void;
  isAddingItem?: boolean;
  onBlur: () => void | Promise<void>;
  currency?: string;
  titleColSpan: number;
  advancedMode?: boolean;
  readOnly?: boolean;
}

function formatCurrency(value: number, currency: string): string {
  return (
    value.toLocaleString("pl-PL", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }) + " " + currency
  );
}

export function EstimateSectionRow({
  id,
  title,
  items,
  sectionNumber,
  expanded,
  onToggleExpanded,
  onUpdateSection,
  onDeleteSection,
  onAddItem,
  isAddingItem = false,
  onBlur,
  currency = "PLN",
  titleColSpan,
  advancedMode = false,
  readOnly = false,
}: EstimateSectionRowProps) {
  const t = useTranslations("estimates");
  const cols = estimateItemsColumnClassNames[advancedMode ? "advanced" : "basic"];
  const [localTitle, setLocalTitle] = useState(title);

  useEffect(() => {
    setLocalTitle(title);
  }, [title]);

  const calcInputs: LineItemCalcInput[] = items.map((i) => ({
    quantity: i.quantity,
    unitPrice: i.unitPrice,
    vatRate: i.vatRate,
  }));
  const sectionCalc = calculateEstimate(calcInputs, 0);

  return (
    <tr className={estimateSectionRowClassName} data-estimate-section-id={id}>
      <td className="w-9 px-2 py-2.5 align-middle">
        <Button
          variant="ghost"
          size="icon-sm"
          className="size-8 rounded-md text-muted-foreground hover:bg-muted/80"
          onClick={onToggleExpanded}
          aria-label={expanded ? t("editor.collapseSection") : t("editor.expandSection")}
        >
          {expanded ? <Minus className="size-4" /> : <Plus className="size-4" />}
        </Button>
      </td>
      <td
        className={cn(
          cols.position,
          "px-2 py-2.5 align-middle text-xs font-semibold text-muted-foreground",
        )}
      >
        {sectionNumber}
      </td>
      <td colSpan={titleColSpan} className="px-2 py-2.5 align-middle">
        <Input
          value={localTitle}
          onChange={(e) => {
            setLocalTitle(e.target.value);
            onUpdateSection(id, e.target.value);
          }}
          onBlur={onBlur}
          disabled={readOnly}
          className={`${estimateFlatInputClassName} px-0 font-semibold`}
        />
      </td>
      <td className={cn(cols.net, "px-3 py-2.5 text-right text-sm font-semibold tabular-nums")}>
        {formatCurrency(sectionCalc.totalNet, currency)}
      </td>
      <td className="px-2 py-2.5 text-right text-sm font-semibold tabular-nums">
        {formatCurrency(sectionCalc.totalVat, currency)}
      </td>
      <td className="px-2 py-2.5 text-right text-sm font-semibold tabular-nums">
        {formatCurrency(sectionCalc.totalGross, currency)}
      </td>
      <td className="w-10 px-2 py-2.5 align-middle">
        {!readOnly ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                className="size-8 rounded-md text-muted-foreground"
                aria-label={t("editor.mobile.sectionActions")}
              >
                <MoreHorizontal className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem
                onClick={() => onAddItem(id)}
                disabled={isAddingItem}
                className="gap-2"
              >
                {isAddingItem ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Plus className="size-4" />
                )}
                {isAddingItem ? t("editor.addingItem") : t("editor.addItem")}
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => onDeleteSection(id)}
                className="gap-2 text-destructive"
              >
                <Trash2 className="size-4" />
                {t("editor.deleteSection")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </td>
    </tr>
  );
}
