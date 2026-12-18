"use client";

import { Download, Search } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PaymentsListDateRangePicker } from "./payments-list-date-range-picker";
import type { PaymentListDateRange } from "@/features/payments/lib/payment-list-filter";
import type { Locale } from "@/lib/locale";

interface PaymentsListToolbarProps {
  locale: Locale;
  searchQuery: string;
  onSearchQueryChange: (query: string) => void;
  dateRange: PaymentListDateRange;
  onDateRangeChange: (range: PaymentListDateRange) => void;
  /** Exports every row the filters leave (all pages); disabled when there are none. */
  onExportCsv?: () => void;
  exportDisabled?: boolean;
}

export function PaymentsListToolbar({
  locale,
  searchQuery,
  onSearchQueryChange,
  dateRange,
  onDateRangeChange,
  onExportCsv,
  exportDisabled = false,
}: PaymentsListToolbarProps) {
  const t = useTranslations("payments");

  return (
    <div className="flex flex-col gap-3 border-b border-border/60 p-4 sm:flex-row sm:items-center">
      <div className="relative min-w-0 flex-1">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          type="search"
          value={searchQuery}
          onChange={(e) => onSearchQueryChange(e.target.value)}
          placeholder={t("list.searchPlaceholder")}
          className="h-10 w-full rounded-lg border-border/70 bg-background pl-9 shadow-xs"
        />
      </div>
      <div className="flex items-center gap-2">
        <PaymentsListDateRangePicker
          locale={locale}
          value={dateRange}
          onChange={onDateRangeChange}
        />
        {onExportCsv ? (
          <Button
            type="button"
            variant="outline"
            className="h-10 shrink-0 rounded-lg"
            onClick={onExportCsv}
            disabled={exportDisabled}
            title={t("list.exportCsvHint")}
          >
            <Download className="size-4" />
            {t("list.exportCsv")}
          </Button>
        ) : null}
      </div>
    </div>
  );
}
