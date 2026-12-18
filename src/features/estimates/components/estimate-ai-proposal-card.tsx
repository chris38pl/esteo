"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, ArrowRight, Check, ChevronDown, Minus, PencilLine, Plus, RefreshCw, X } from "lucide-react";
import { useTranslations } from "next-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { applyOperationsToSnapshot } from "@/features/estimates/lib/assistant/apply-operations";
import type {
  AssistantOperation,
  AssistantProposal,
  AssistantWarning,
  ProposalStatusClient,
} from "@/features/estimates/lib/assistant/assistant-types";
import { computeSelectionTotals, targetMissPercent, targetValueFor } from "@/features/estimates/lib/assistant/simulate";
import { ASSISTANT_EDIT_LIMITS } from "@/features/estimates/lib/assistant/assistant-types";
import { formatCurrency, type Currency } from "@/i18n/formatters";
import type { Locale } from "@/lib/locale";
import { cn } from "@/lib/utils";

type Group = "added" | "changed" | "removed";

type Row = {
  index: number;
  group: Group;
  title: string;
  details: Array<{ label?: string; from?: string; to: string }>;
  badge?: string;
  reason: string;
  grossDelta: number;
  warnings: AssistantWarning[];
};

export type EstimateAiProposalCardProps = {
  messageId: string;
  proposal: AssistantProposal;
  status: ProposalStatusClient | null;
  appliedOperationIndexes: number[] | null;
  locale: Locale;
  readOnly: boolean;
  isApplying: boolean;
  selectedIndexes: number[];
  onSelectionChange: (indexes: number[]) => void;
  onApply: (indexes: number[]) => void;
  onReject: () => void;
  onRefine: () => void;
  onRetry?: () => void;
};

function toCurrency(value: string): Currency {
  return value === "EUR" ? "EUR" : "PLN";
}

function formatPercent(fraction: number, locale: Locale): string {
  return new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 1 }).format(fraction);
}

function formatNumber(value: number, locale: Locale): string {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 3 }).format(value);
}

function groupOf(operation: AssistantOperation): Group {
  switch (operation.op) {
    case "add_item":
    case "add_section":
      return "added";
    case "delete_item":
      return "removed";
    default:
      return "changed";
  }
}

const GROUP_ORDER: Group[] = ["added", "changed", "removed"];

export function EstimateAiProposalCard({
  messageId,
  proposal,
  status,
  appliedOperationIndexes,
  locale,
  readOnly,
  isApplying,
  selectedIndexes,
  onSelectionChange,
  onApply,
  onReject,
  onRefine,
  onRetry,
}: EstimateAiProposalCardProps) {
  const t = useTranslations("estimates.ai");
  const currency = toCurrency(proposal.currency);
  const money = (value: number) => formatCurrency(value, locale, currency);
  const signedMoney = (value: number) =>
    formatCurrency(value, locale, currency, { signDisplay: "exceptZero" });

  const isPending = status === "pending";
  const [expanded, setExpanded] = useState(isPending);
  const showDetails = isPending || expanded;

  const items = useMemo(() => {
    const map = new Map<string, { name: string; unit: string | null; quantity: number; unitPrice: number; vatRate: number; sectionTitle: string }>();
    for (const section of proposal.base.sections) {
      for (const item of section.items) {
        map.set(item.id, { ...item, sectionTitle: section.title });
      }
    }
    return map;
  }, [proposal.base]);

  const sectionTitles = useMemo(
    () => new Map(proposal.base.sections.map((section) => [section.id, section.title])),
    [proposal.base],
  );

  const formatWarning = (warning: AssistantWarning): string => {
    const params = { ...(warning.params ?? {}) } as Record<string, string | number>;
    if (warning.code === "target_missed") {
      params.after = money(Number(params.after));
      params.target = money(Number(params.target));
    }
    return t(`warningsV2.${warning.code}`, params);
  };

  const rows = useMemo<Row[]>(() => {
    const unitPrice = (value: number) => money(value);
    return proposal.operations.map((operation, index) => {
      const base = {
        index,
        group: groupOf(operation),
        reason: operation.reason,
        grossDelta: proposal.impact.operations[index]?.grossDelta ?? 0,
        warnings: proposal.warnings.filter((w) => w.operationIndex === index),
      };
      switch (operation.op) {
        case "add_item":
          return {
            ...base,
            title: operation.name,
            badge: operation.sectionId ? undefined : t("card.newSection"),
            details: [
              {
                to: `${formatNumber(operation.quantity, locale)} ${operation.unit ?? ""} × ${unitPrice(operation.unitPrice)} · ${t("fields.vat")} ${formatPercent(operation.vatRate, locale)}`,
              },
              { label: t("fields.section"), to: operation.sectionTitle },
            ],
          };
        case "add_section":
          return { ...base, title: t("card.addSection", { title: operation.title }), details: [] };
        case "delete_item": {
          const item = items.get(operation.itemId);
          return {
            ...base,
            title: item?.name ?? operation.itemId,
            details: item
              ? [{ to: `${formatNumber(item.quantity, locale)} ${item.unit ?? ""} × ${unitPrice(item.unitPrice)}` }]
              : [],
          };
        }
        case "update_item": {
          const item = items.get(operation.itemId);
          const details: Row["details"] = [];
          const { changes } = operation;
          if (changes.name != null) details.push({ label: t("fields.name"), from: item?.name, to: changes.name });
          if (changes.quantity != null)
            details.push({
              label: t("fields.quantity"),
              from: item ? `${formatNumber(item.quantity, locale)} ${item.unit ?? ""}` : undefined,
              to: `${formatNumber(changes.quantity, locale)} ${changes.unit ?? item?.unit ?? ""}`,
            });
          if (changes.unit != null && changes.quantity == null)
            details.push({ label: t("fields.unit"), from: item?.unit ?? "—", to: changes.unit });
          if (changes.unitPrice != null)
            details.push({
              label: t("fields.unitPrice"),
              from: item ? unitPrice(item.unitPrice) : undefined,
              to: unitPrice(changes.unitPrice),
            });
          if (changes.vatRate != null)
            details.push({
              label: t("fields.vat"),
              from: item ? formatPercent(item.vatRate, locale) : undefined,
              to: formatPercent(changes.vatRate, locale),
            });
          return { ...base, title: item?.name ?? operation.itemId, details };
        }
        case "rename_section":
          return {
            ...base,
            title: t("card.renameSection"),
            details: [{ from: sectionTitles.get(operation.sectionId), to: operation.title }],
          };
        case "move_item": {
          const item = items.get(operation.itemId);
          return {
            ...base,
            title: item?.name ?? operation.itemId,
            details: [{ label: t("fields.section"), from: item?.sectionTitle, to: operation.sectionTitle }],
          };
        }
        case "set_margin":
          return {
            ...base,
            title: t("card.margin"),
            details: [
              {
                from: `${formatNumber(proposal.base.marginPercent, locale)}%`,
                to: `${formatNumber(operation.marginPercent, locale)}%`,
              },
              {
                to: operation.mode === "reprice" ? t("card.marginReprice") : t("card.marginKeepPrices"),
              },
            ],
          };
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [proposal, items, sectionTitles, locale, currency, t]);

  const selectedSet = useMemo(() => new Set(selectedIndexes), [selectedIndexes]);
  const appliedSet = useMemo(() => new Set(appliedOperationIndexes ?? []), [appliedOperationIndexes]);
  const allSelected = selectedIndexes.length === proposal.operations.length;

  const totals = useMemo(() => {
    if (!isPending || allSelected) {
      return {
        before: proposal.impact.before,
        after: proposal.impact.after,
        difference: proposal.impact.difference,
        marginAfter: proposal.impact.marginAfter,
      };
    }
    const selection = computeSelectionTotals(proposal.base, proposal.operations, selectedSet);
    const marginAfter = applyOperationsToSnapshot(
      proposal.base,
      proposal.operations.filter((_, index) => selectedSet.has(index)),
    ).marginPercent;
    return { ...selection, marginAfter };
  }, [allSelected, isPending, proposal, selectedSet]);

  const kind = proposal.target?.kind ?? "gross";
  const before = kind === "net" ? totals.before.net : totals.before.gross;
  const after = kind === "net" ? totals.after.net : totals.after.gross;
  const difference = kind === "net" ? totals.difference.net : totals.difference.gross;
  const targetHit =
    proposal.target != null &&
    targetMissPercent(totals.after, proposal.target) <= ASSISTANT_EDIT_LIMITS.targetTolerancePercent;
  const globalWarnings = proposal.warnings.filter(
    (warning) => warning.operationIndex == null && warning.code !== "target_missed",
  );

  const toggle = (index: number, checked: boolean) => {
    const next = new Set(selectedSet);
    if (checked) next.add(index);
    else next.delete(index);
    onSelectionChange([...next]);
  };

  const statusLabel = (() => {
    switch (status) {
      case "pending":
        return t("status.pending");
      case "applied":
        return t("status.applied");
      case "partially_applied":
        return t("status.partially_applied", {
          applied: appliedSet.size,
          total: proposal.operations.length,
        });
      case "rejected":
        return t("status.rejected");
      case "superseded":
        return t("status.superseded");
      case "stale":
        return t("status.stale");
      case "undone":
        return t("status.undone");
      default:
        return null;
    }
  })();

  return (
    <div
      className={cn(
        "estimate-ai-proposal-card w-full rounded-xl border bg-background text-xs shadow-sm max-sm:text-[13px]",
        isPending ? "border-primary/40" : "border-border opacity-90",
      )}
      data-status={status ?? undefined}
    >
      <div className="flex items-start justify-between gap-2 border-b px-3 py-2">
        <div className="min-w-0">
          <p className="font-semibold">{t("card.title")}</p>
          <p className="mt-0.5 text-muted-foreground">{proposal.summary}</p>
        </div>
        {statusLabel ? (
          <Badge
            variant={isPending ? "default" : "outline"}
            className={cn(
              "shrink-0 text-[10px]",
              status === "applied" && "border-emerald-300 text-emerald-700 dark:border-emerald-800 dark:text-emerald-300",
              status === "stale" && "border-amber-300 text-amber-700 dark:border-amber-800 dark:text-amber-300",
            )}
          >
            {statusLabel}
          </Badge>
        ) : null}
      </div>

      <div className="grid grid-cols-3 gap-2 border-b px-3 py-2 tabular-nums" aria-live="polite">
        <div>
          <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
            {t("card.before")} {kind === "net" ? t("card.net") : t("card.gross")}
          </p>
          <p className="font-medium">{money(before)}</p>
        </div>
        <div>
          <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
            {t("card.after")} {kind === "net" ? t("card.net") : t("card.gross")}
          </p>
          <p className="font-semibold">{money(after)}</p>
        </div>
        <div>
          <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{t("card.difference")}</p>
          <p className="font-medium">{signedMoney(difference)}</p>
        </div>
        {proposal.target ? (
          <p
            className={cn(
              "col-span-3 flex items-center gap-1",
              targetHit ? "text-emerald-700 dark:text-emerald-300" : "text-amber-700 dark:text-amber-300",
            )}
          >
            {targetHit ? <Check className="size-3" /> : <AlertTriangle className="size-3" />}
            {targetHit
              ? t("card.targetHit", { target: money(proposal.target.value) })
              : t("card.targetMissed", {
                  target: money(proposal.target.value),
                  gap: signedMoney(targetValueFor(totals.after, proposal.target) - proposal.target.value),
                })}
          </p>
        ) : null}
        {totals.marginAfter !== proposal.impact.marginBefore ? (
          <p className="col-span-3 text-muted-foreground">
            {t("card.marginLine", {
              from: formatNumber(proposal.impact.marginBefore, locale),
              to: formatNumber(totals.marginAfter, locale),
            })}
          </p>
        ) : null}
      </div>

      {!isPending ? (
        <button
          type="button"
          className="flex w-full items-center justify-between px-3 py-1.5 text-muted-foreground hover:text-foreground max-sm:py-2.5"
          onClick={() => setExpanded((value) => !value)}
          aria-expanded={expanded}
        >
          {t("card.showChanges", { count: proposal.operations.length })}
          <ChevronDown className={cn("size-3 transition-transform", expanded && "rotate-180")} />
        </button>
      ) : null}

      {showDetails ? (
        <div className="px-3 py-2 sm:max-h-[min(22rem,45dvh)] sm:overflow-y-auto">
          {isPending && !readOnly && proposal.operations.length > 1 ? (
            <div className="mb-1 flex justify-end">
              <button
                type="button"
                className="rounded px-1 py-0.5 text-[11px] text-primary underline-offset-2 hover:underline max-sm:py-1.5 max-sm:text-[13px]"
                onClick={() =>
                  onSelectionChange(allSelected ? [] : proposal.operations.map((_, index) => index))
                }
              >
                {allSelected ? t("card.selectNone") : t("card.selectAll")}
              </button>
            </div>
          ) : null}
          {GROUP_ORDER.map((group) => {
            const groupRows = rows.filter((row) => row.group === group);
            if (groupRows.length === 0) return null;
            const Icon = group === "added" ? Plus : group === "removed" ? Minus : PencilLine;
            return (
              <section key={group} className="mb-2 last:mb-0">
                <h4 className="mb-1 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                  <Icon className="size-3" />
                  {t(`card.groups.${group}`)} ({groupRows.length})
                </h4>
                <ul className="flex flex-col gap-1">
                  {groupRows.map((row) => {
                    const checked = isPending ? selectedSet.has(row.index) : appliedSet.has(row.index);
                    const dimmed =
                      (isPending && !checked) ||
                      (status === "partially_applied" && !appliedSet.has(row.index));
                    const inputId = `ai-op-${messageId}-${row.index}`;
                    return (
                      <li
                        key={row.index}
                        className={cn(
                          "rounded-lg border px-2 py-1.5 transition-opacity",
                          group === "removed" && "border-rose-200 bg-rose-50/60 dark:border-rose-900 dark:bg-rose-950/20",
                          group === "added" && "border-emerald-200 bg-emerald-50/60 dark:border-emerald-900 dark:bg-emerald-950/20",
                          group === "changed" && "border-border bg-muted/30",
                          dimmed && "opacity-50",
                        )}
                      >
                        <div className="flex items-start gap-2">
                          {isPending && !readOnly ? (
                            <Checkbox
                              id={inputId}
                              checked={checked}
                              onCheckedChange={(value) => toggle(row.index, value === true)}
                              className="mt-0.5 max-sm:size-5"
                              aria-label={row.title}
                            />
                          ) : null}
                          <div className="min-w-0 flex-1">
                            <div className="flex items-start justify-between gap-2">
                              <label
                                htmlFor={isPending && !readOnly ? inputId : undefined}
                                className={cn(
                                  "min-w-0 break-words font-medium",
                                  group === "removed" && "line-through decoration-rose-400",
                                )}
                              >
                                {row.title}
                                {row.badge ? (
                                  <Badge variant="outline" className="ml-1 px-1 py-0 text-[10px]">
                                    {row.badge}
                                  </Badge>
                                ) : null}
                              </label>
                              {row.grossDelta !== 0 ? (
                                <span className="shrink-0 tabular-nums text-muted-foreground">
                                  {signedMoney(row.grossDelta)}
                                </span>
                              ) : null}
                            </div>
                            {row.details.map((detail, detailIndex) => (
                              <p key={detailIndex} className="flex flex-wrap items-center gap-1 text-muted-foreground">
                                {detail.label ? <span>{detail.label}:</span> : null}
                                {detail.from != null ? (
                                  <>
                                    <span className="line-through">{detail.from}</span>
                                    <ArrowRight className="size-3 shrink-0" />
                                  </>
                                ) : null}
                                <span className={cn(detail.from != null && "font-medium text-foreground")}>{detail.to}</span>
                              </p>
                            ))}
                            {row.reason ? <p className="mt-0.5 italic text-muted-foreground">{row.reason}</p> : null}
                            {row.warnings.map((warning, warningIndex) => (
                              <p
                                key={warningIndex}
                                className="mt-0.5 flex items-start gap-1 text-amber-700 dark:text-amber-300"
                              >
                                <AlertTriangle className="mt-px size-3 shrink-0" />
                                {formatWarning(warning)}
                              </p>
                            ))}
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}

          {proposal.assumptions.length > 0 ? (
            <div className="mt-2 text-muted-foreground">
              <p className="font-medium">{t("card.assumptions")}</p>
              <ul className="list-disc pl-4">
                {proposal.assumptions.map((assumption, index) => (
                  <li key={index}>{assumption}</li>
                ))}
              </ul>
            </div>
          ) : null}

          {globalWarnings.length > 0 ? (
            <ul className="mt-2 flex flex-col gap-1 rounded-lg border border-amber-200 bg-amber-50 p-2 text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
              {globalWarnings.map((warning, index) => (
                <li key={index} className="flex items-start gap-1">
                  <AlertTriangle className="mt-px size-3 shrink-0" />
                  {formatWarning(warning)}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      {isPending && !readOnly ? (
        <div className="sticky bottom-0 z-10 grid grid-cols-2 gap-2 rounded-b-xl border-t bg-background px-3 py-2 keyboard-open:static">
          <Button
            size="sm"
            className="col-span-2 h-9 gap-1.5 rounded-lg max-sm:h-11 max-sm:text-sm"
            disabled={isApplying || selectedIndexes.length === 0}
            onClick={() => onApply(selectedIndexes)}
            title={t("card.shortcut")}
          >
            <Check className="size-3.5" />
            {allSelected ? t("card.applyAll", { count: selectedIndexes.length }) : t("card.applySelected", { count: selectedIndexes.length })}
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="h-8 gap-1 rounded-lg max-sm:h-10 max-sm:text-sm"
            onClick={onRefine}
            disabled={isApplying}
          >
            <PencilLine className="size-3.5" />
            {t("card.refine")}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="h-8 gap-1 rounded-lg max-sm:h-10 max-sm:text-sm"
            onClick={onReject}
            disabled={isApplying}
          >
            <X className="size-3.5" />
            {t("reject")}
          </Button>
        </div>
      ) : null}

      {status === "stale" && onRetry && !readOnly ? (
        <div className="border-t px-3 py-2">
          <Button size="sm" variant="outline" className="h-8 w-full gap-1.5 rounded-lg max-sm:h-10 max-sm:text-sm" onClick={onRetry}>
            <RefreshCw className="size-3" />
            {t("card.retry")}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
