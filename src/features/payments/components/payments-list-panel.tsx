"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";

import { PaginationControls } from "@/components/shared/pagination-controls";
import { appToast } from "@/components/ui/app-toast";
import {
  EstimatePaymentRecordDialog,
  type PaymentRecordFormValues,
} from "@/features/estimates/components/estimate-payment-record-dialog";
import {
  markPaymentInstallmentPaidAction,
  markPaymentInstallmentUnpaidAction,
  recordPaymentInstallmentAction,
} from "@/features/estimates/server/payment-installments-actions";
import { EstimateEditorLayoutStyles } from "@/features/estimates/components/estimate-editor-layout-styles";
import { estimateEditorMaxWidthClass } from "@/features/estimates/lib/estimate-layout-config";
import {
  EMPTY_PAYMENT_LIST_DATE_RANGE,
  paymentIsVisible,
  type PaymentListStatusTab,
} from "@/features/payments/lib/payment-list-filter";
import {
  buildPaymentsCsv,
  paymentsCsvFileName,
} from "@/features/payments/lib/payments-csv";
import type { PaymentInstallmentClient } from "@/features/estimates/lib/serialize-payment-installments";
import { applyInstallmentUpdates } from "@/features/payments/lib/apply-installment-updates";
import type { PaymentListPageItem } from "@/features/payments/server/list-payments-page-data";
import { sendPaymentReminderAction } from "@/features/payments/server/payment-reminder-actions";
import { formatCurrency } from "@/i18n/formatters";
import type { Locale } from "@/lib/locale";
import { cn } from "@/lib/utils";
import type { PaymentListRowActions } from "./payment-list-row";
import { PaymentReminderDialog } from "./payment-reminder-dialog";
import { PaymentsListStatsCards } from "./payments-list-stats-cards";
import { PaymentsListStatusTabs } from "./payments-list-status-tabs";
import { PaymentsListTable } from "./payments-list-table";
import { PaymentsListToolbar } from "./payments-list-toolbar";

interface PaymentsListPanelProps {
  payments: PaymentListPageItem[];
  workspaceSlug: string;
  locale: Locale;
}

const DEFAULT_PAGE_SIZE = 10;

/**
 * Default order: overdue first (longest overdue on top), then open payments by the
 * nearest due date, open payments without a date, and settled ones last, newest first.
 */
function paymentListRank(item: PaymentListPageItem): number {
  if (item.status === "OVERDUE") return 0;
  if (item.status === "PAID") return 3;
  return item.installment.dueDate ? 1 : 2;
}

function comparePaymentsForList(a: PaymentListPageItem, b: PaymentListPageItem): number {
  const rankDiff = paymentListRank(a) - paymentListRank(b);
  if (rankDiff !== 0) return rankDiff;
  const aDate = a.installment.dueDate ?? a.installment.createdAt;
  const bDate = b.installment.dueDate ?? b.installment.createdAt;
  return a.status === "PAID" ? bDate.localeCompare(aDate) : aDate.localeCompare(bDate);
}

function toCurrency(code: string) {
  return code === "EUR" ? "EUR" : "PLN";
}

export function PaymentsListPanel({
  payments: serverPayments,
  workspaceSlug,
  locale,
}: PaymentsListPanelProps) {
  const t = useTranslations("payments");
  const tRecord = useTranslations("payments.list.recordPayment");
  // Installments changed here are shown from the action's result instead of
  // reloading every payment of the workspace after each click.
  const [installmentUpdates, setInstallmentUpdates] = useState<
    ReadonlyMap<string, PaymentInstallmentClient>
  >(() => new Map());
  const payments = useMemo(
    () => applyInstallmentUpdates(serverPayments, installmentUpdates),
    [serverPayments, installmentUpdates],
  );
  const showUpdatedInstallment = useCallback((installment: PaymentInstallmentClient) => {
    setInstallmentUpdates((current) => new Map(current).set(installment.id, installment));
  }, []);
  const [recordTarget, setRecordTarget] = useState<PaymentListPageItem | null>(null);
  const [pendingInstallmentId, setPendingInstallmentId] = useState<string | null>(null);
  const [reminderTarget, setReminderTarget] = useState<PaymentListPageItem | null>(null);
  const [reminderPending, setReminderPending] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusTab, setStatusTab] = useState<PaymentListStatusTab>("ALL");
  const [dateRange, setDateRange] = useState(EMPTY_PAYMENT_LIST_DATE_RANGE);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);

  const statusCounts = useMemo(() => {
    const counts: Record<PaymentListStatusTab, number> = {
      ALL: payments.length,
      PAID: 0,
      PARTIAL: 0,
      PENDING: 0,
      OVERDUE: 0,
    };

    for (const item of payments) {
      counts[item.status] += 1;
    }

    return counts;
  }, [payments]);

  const filteredPayments = useMemo(() => {
    const list = payments.filter((item) =>
      paymentIsVisible(item, {
        searchQuery,
        statusTab,
        dateRange,
      }),
    );

    list.sort(comparePaymentsForList);

    return list;
  }, [payments, searchQuery, statusTab, dateRange]);

  const totalCount = filteredPayments.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagePayments = filteredPayments.slice(
    (safePage - 1) * pageSize,
    safePage * pageSize,
  );

  const hasActiveQuery =
    searchQuery.trim().length > 0 ||
    statusTab !== "ALL" ||
    dateRange.from !== null ||
    dateRange.to !== null;

  useEffect(() => {
    setPage(1);
  }, [searchQuery, statusTab, dateRange]);

  useEffect(() => {
    if (page !== safePage) {
      setPage(safePage);
    }
  }, [page, safePage]);

  const actionContext = useCallback(
    (item: PaymentListPageItem) => ({
      estimateId: item.estimate.id,
      workspaceId: item.estimate.workspaceId,
      workspaceSlug,
      locale,
      installmentId: item.installment.id,
    }),
    [workspaceSlug, locale],
  );

  const handleMarkPaid = useCallback(
    async (item: PaymentListPageItem) => {
      const context = actionContext(item);
      setPendingInstallmentId(item.installment.id);
      const result = await markPaymentInstallmentPaidAction(context);
      setPendingInstallmentId(null);

      if (!result.success) {
        appToast.error(t("list.toast.actionError"));
        return;
      }

      showUpdatedInstallment(result.data.installment);
      appToast.success(t("list.toast.markedPaid", { name: item.installment.name }), {
        // Long enough to reach the undo button after a mis-click.
        duration: 10_000,
        primaryAction: {
          label: t("list.toast.undo"),
          onClick: async () => {
            const undo = await markPaymentInstallmentUnpaidAction(context);
            if (!undo.success) {
              appToast.error(t("list.toast.actionError"));
              return;
            }
            showUpdatedInstallment(undo.data.installment);
            appToast.info(t("list.toast.undone"));
          },
        },
      });
    },
    [actionContext, showUpdatedInstallment, t],
  );

  const handleRecordSubmit = useCallback(
    async (values: PaymentRecordFormValues) => {
      if (!recordTarget) return false;

      const paymentAmount = Number(values.paymentAmount);
      if (!Number.isFinite(paymentAmount) || paymentAmount <= 0) {
        return false;
      }

      setPendingInstallmentId(recordTarget.installment.id);
      const result = await recordPaymentInstallmentAction({
        ...actionContext(recordTarget),
        paymentAmount,
        note: values.note.trim() || undefined,
      });
      setPendingInstallmentId(null);

      if (!result.success) {
        appToast.error(t("list.toast.actionError"));
        return false;
      }

      showUpdatedInstallment(result.data.installment);
      appToast.success(
        t("list.toast.paymentRecorded", {
          amount: formatCurrency(paymentAmount, locale, toCurrency(recordTarget.estimate.currency)),
        }),
      );
      return true;
    },
    [actionContext, locale, recordTarget, showUpdatedInstallment, t],
  );

  const handleSendReminder = async () => {
    if (!reminderTarget) return;
    setReminderPending(true);
    const result = await sendPaymentReminderAction(actionContext(reminderTarget));
    setReminderPending(false);
    setReminderTarget(null);

    if (!result.success) {
      appToast.error(t(`list.reminder.error.${result.error}`));
      return;
    }
    appToast.success(t("list.reminder.sent", { email: result.data.email }));
  };

  const rowActions: PaymentListRowActions = useMemo(
    () => ({
      onRecordPayment: setRecordTarget,
      onMarkPaid: (item) => void handleMarkPaid(item),
      onSendReminder: setReminderTarget,
      pendingInstallmentId,
    }),
    [handleMarkPaid, pendingInstallmentId],
  );

  const hasPayments = payments.length > 0;
  const hasFilteredResults = filteredPayments.length > 0;

  const handleExportCsv = () => {
    const csv = buildPaymentsCsv(
      filteredPayments,
      {
        headers: {
          requestNumber: t("list.csv.requestNumber"),
          client: t("list.columns.client"),
          estimate: t("list.columns.estimate"),
          payment: t("list.columns.payment"),
          dueDate: t("list.csv.dueDate"),
          amount: t("list.csv.amount"),
          received: t("list.columns.received"),
          remaining: t("list.columns.remaining"),
          currency: t("list.csv.currency"),
          status: t("list.columns.status"),
          daysOverdue: t("list.csv.daysOverdue"),
        },
        status: {
          PAID: t("list.status.PAID"),
          PARTIAL: t("list.status.PARTIAL"),
          PENDING: t("list.status.PENDING"),
          OVERDUE: t("list.status.OVERDUE"),
        },
        estimateFallback: t("list.estimateFallback"),
      },
      locale === "en" ? "en" : "pl",
    );
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = paymentsCsvFileName(t("list.csv.fileName"));
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className={cn("mx-auto min-w-0 w-full space-y-6", estimateEditorMaxWidthClass)}>
      <EstimateEditorLayoutStyles />

      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight">{t("page.title")}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{t("page.subtitle")}</p>
        </div>
      </div>

      <PaymentsListStatsCards payments={payments} locale={locale} />

      <div className="surface-card overflow-hidden p-0">
        <PaymentsListStatusTabs
          activeTab={statusTab}
          onTabChange={setStatusTab}
          counts={statusCounts}
        />

        <PaymentsListToolbar
          locale={locale}
          searchQuery={searchQuery}
          onSearchQueryChange={setSearchQuery}
          dateRange={dateRange}
          onDateRangeChange={setDateRange}
          onExportCsv={hasPayments ? handleExportCsv : undefined}
          exportDisabled={!hasFilteredResults}
        />

        {!hasPayments ? (
          <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
            <p className="text-sm text-muted-foreground">{t("page.empty")}</p>
          </div>
        ) : !hasFilteredResults ? (
          <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
            <p className="text-sm text-muted-foreground">
              {hasActiveQuery ? t("list.noSearchResults") : t("page.empty")}
            </p>
          </div>
        ) : (
          <PaymentsListTable
            payments={pagePayments}
            workspaceSlug={workspaceSlug}
            locale={locale}
            actions={rowActions}
            footer={
              <PaginationControls
                className="px-4 pb-4"
                page={safePage}
                pageSize={pageSize}
                totalCount={totalCount}
                totalPages={totalPages}
                hasPreviousPage={safePage > 1}
                hasNextPage={safePage < totalPages}
                onPageChange={setPage}
                onPageSizeChange={setPageSize}
              />
            }
          />
        )}
      </div>

      <PaymentReminderDialog
        target={
          reminderTarget?.listContext.customerEmail
            ? {
                email: reminderTarget.listContext.customerEmail,
                installmentName: reminderTarget.installment.name,
                amountDue: formatCurrency(
                  reminderTarget.remainingAmount,
                  locale,
                  toCurrency(reminderTarget.estimate.currency),
                ),
              }
            : null
        }
        isPending={reminderPending}
        onOpenChange={(open) => {
          if (!open) setReminderTarget(null);
        }}
        onConfirm={() => void handleSendReminder()}
      />

      <EstimatePaymentRecordDialog
        open={recordTarget !== null}
        onOpenChange={(open) => {
          if (!open) setRecordTarget(null);
        }}
        installment={recordTarget?.installment ?? null}
        locale={locale}
        currency={toCurrency(recordTarget?.estimate.currency ?? "PLN")}
        onSubmit={handleRecordSubmit}
        translate={(key, values) => tRecord(key, values)}
      />
    </div>
  );
}
