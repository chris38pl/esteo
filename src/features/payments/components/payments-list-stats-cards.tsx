"use client";

import { AlertCircle, Banknote, CircleDollarSign, Clock } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useMemo } from "react";
import { useTranslations } from "next-intl";

import type { PaymentListPageItem } from "@/features/payments/server/list-payments-page-data";
import { formatCurrency, type Currency } from "@/i18n/formatters";
import type { Locale } from "@/lib/locale";
import { cn } from "@/lib/utils";

interface PaymentsListStatsCardsProps {
  payments: PaymentListPageItem[];
  locale: Locale;
}

type CurrencyTotals = {
  totalGross: number;
  totalPaid: number;
  totalRemaining: number;
  overdueAmount: number;
};

const CURRENCY_ORDER: Currency[] = ["PLN", "EUR"];

function toCurrency(code: string): Currency {
  return code === "EUR" ? "EUR" : "PLN";
}

function StatCard({
  icon: Icon,
  label,
  values,
  iconClassName,
  className,
}: {
  icon: LucideIcon;
  label: string;
  /** One line per currency. The first line is the main figure. */
  values: string[];
  iconClassName?: string;
  className?: string;
}) {
  const [primary, ...rest] = values;

  // The amount size follows the card's own width, so a narrow card shows a
  // smaller figure instead of cutting it off.
  return (
    <div
      className={cn(
        "surface-card @container/stat flex min-w-0 items-center gap-4 p-3 @min-[15rem]/stat:p-5",
        className,
      )}
    >
      <span
        className={cn(
          "hidden size-11 shrink-0 items-center justify-center rounded-xl ring-1 @min-[15rem]/stat:flex",
          iconClassName,
        )}
      >
        <Icon className="size-5" strokeWidth={2} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground @min-[15rem]/stat:text-sm">
          <Icon
            className={cn("size-3.5 shrink-0 @min-[15rem]/stat:hidden", iconClassName, "bg-transparent ring-0")}
            aria-hidden
          />
          <span className="truncate">{label}</span>
        </p>
        <p
          className="mt-0.5 truncate text-lg font-semibold tracking-tight tabular-nums text-foreground @min-[13rem]/stat:text-xl @min-[18rem]/stat:text-2xl"
          title={primary}
        >
          {primary}
        </p>
        {rest.map((value) => (
          <p
            key={value}
            className="truncate text-sm font-semibold tracking-tight tabular-nums text-foreground @min-[18rem]/stat:text-base"
            title={value}
          >
            + {value}
          </p>
        ))}
      </div>
    </div>
  );
}

export function PaymentsListStatsCards({ payments, locale }: PaymentsListStatsCardsProps) {
  const t = useTranslations("payments");

  const stats = useMemo(() => {
    // Never add PLN and EUR together: keep one set of totals per currency.
    const byCurrency = new Map<Currency, CurrencyTotals>();

    for (const item of payments) {
      const currency = toCurrency(item.estimate.currency);
      const totals = byCurrency.get(currency) ?? {
        totalGross: 0,
        totalPaid: 0,
        totalRemaining: 0,
        overdueAmount: 0,
      };

      totals.totalGross += item.installment.amount;
      totals.totalPaid += item.installment.paidAmount;
      totals.totalRemaining += item.remainingAmount;

      if (item.status === "OVERDUE") {
        totals.overdueAmount += item.remainingAmount;
      }

      byCurrency.set(currency, totals);
    }

    const currencies = CURRENCY_ORDER.filter((currency) => byCurrency.has(currency));
    if (currencies.length === 0) {
      currencies.push("PLN");
    }

    const format = (pick: (totals: CurrencyTotals) => number) =>
      currencies.map((currency) =>
        formatCurrency(pick(byCurrency.get(currency) ?? emptyTotals()), locale, currency),
      );

    return {
      totalGross: format((totals) => totals.totalGross),
      totalPaid: format((totals) => totals.totalPaid),
      totalRemaining: format((totals) => totals.totalRemaining),
      overdueAmount: format((totals) => totals.overdueAmount),
    };
  }, [payments, locale]);

  return (
    // Columns follow the width of the page area, not the window (the sidebar takes part of it).
    // The number of payments is on the "All" tab, so it needs no card.
    <div className="@container/stats">
      <div className="grid grid-cols-2 gap-3 @min-[56rem]/stats:grid-cols-4 @min-[56rem]/stats:gap-4">
        <StatCard
          icon={CircleDollarSign}
          label={t("list.stats.totalGross")}
          values={stats.totalGross}
          iconClassName="bg-blue-500/10 text-blue-600 ring-blue-500/15 dark:text-blue-400"
        />
        <StatCard
          icon={Banknote}
          label={t("list.stats.received")}
          values={stats.totalPaid}
          iconClassName="bg-emerald-500/10 text-emerald-600 ring-emerald-500/15 dark:text-emerald-400"
        />
        <StatCard
          icon={Clock}
          label={t("list.stats.remaining")}
          values={stats.totalRemaining}
          iconClassName="bg-amber-500/10 text-amber-600 ring-amber-500/15 dark:text-amber-400"
        />
        <StatCard
          icon={AlertCircle}
          label={t("list.stats.overdue")}
          values={stats.overdueAmount}
          iconClassName="bg-red-500/10 text-red-600 ring-red-500/15 dark:text-red-400"
        />
      </div>
    </div>
  );
}

function emptyTotals(): CurrencyTotals {
  return { totalGross: 0, totalPaid: 0, totalRemaining: 0, overdueAmount: 0 };
}
