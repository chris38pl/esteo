"use client";

import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { PaymentListRow, type PaymentListRowActions } from "./payment-list-row";
import type { PaymentListPageItem } from "@/features/payments/server/list-payments-page-data";
import type { Locale } from "@/lib/locale";

interface PaymentsListTableProps {
  payments: PaymentListPageItem[];
  workspaceSlug: string;
  locale: Locale;
  footer?: ReactNode;
  actions: PaymentListRowActions;
}

const thClassName =
  "px-3 py-3 text-left text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground";

export function PaymentsListTable({
  payments,
  workspaceSlug,
  locale,
  footer,
  actions,
}: PaymentsListTableProps) {
  const t = useTranslations("payments");

  return (
    // Columns follow the width of this card, not the window: the sidebar and the
    // page padding take a different share of the window at each size.
    <div className="@container/payments">
      <div className="space-y-3 p-3 @min-[40rem]/payments:hidden">
        {payments.map((item) => (
          <PaymentListRow
            key={item.installment.id}
            item={item}
            workspaceSlug={workspaceSlug}
            locale={locale}
            layout="list"
            actions={actions}
          />
        ))}
      </div>

      <div className="hidden overflow-x-auto @min-[40rem]/payments:block">
        <table className="w-full text-sm">
          <thead className="border-b border-border/60 bg-muted/30">
            <tr>
              <th className={thClassName}>{t("list.columns.payment")}</th>
              <th className={thClassName}>{t("list.columns.client")}</th>
              <th className={`${thClassName} hidden @min-[72rem]/payments:table-cell`}>
                {t("list.columns.estimate")}
              </th>
              <th className={`${thClassName} text-right`}>{t("list.columns.grossValue")}</th>
              <th className={`${thClassName} hidden text-right @min-[64rem]/payments:table-cell`}>
                {t("list.columns.received")}
              </th>
              <th className={`${thClassName} hidden text-right @min-[50rem]/payments:table-cell`}>
                {t("list.columns.remaining")}
              </th>
              <th className={thClassName}>{t("list.columns.status")}</th>
              <th className="w-10 px-2 py-3" aria-hidden />
            </tr>
          </thead>
          <tbody>
            {payments.map((item) => (
              <PaymentListRow
                key={item.installment.id}
                item={item}
                workspaceSlug={workspaceSlug}
                locale={locale}
                layout="table"
                actions={actions}
              />
            ))}
          </tbody>
        </table>
      </div>
      {footer}
    </div>
  );
}
