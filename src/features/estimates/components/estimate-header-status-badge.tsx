"use client";

import type { EstimateVersionStatus } from "@prisma/client";
import { AlertCircle, Check, CircleDot, Loader2, RefreshCw } from "lucide-react";
import { useTranslations } from "next-intl";

import type { AutoSaveStatus } from "@/features/estimates/hooks/use-estimate-autosave";
import { cn } from "@/lib/utils";
import { EstimateListStatusBadge } from "./estimate-list-status-badge";

/** Version status as the same coloured pill the estimates list uses. */
export function EstimateHeaderStatusBadge({
  versionStatus,
  isArchived = false,
}: {
  versionStatus: EstimateVersionStatus;
  isArchived?: boolean;
}) {
  const t = useTranslations("estimates");
  const status = isArchived ? "ARCHIVED" : versionStatus;

  return (
    <EstimateListStatusBadge
      status={status}
      label={t(`status.${status}`)}
      className="shrink-0 px-2.5 py-1 text-xs"
    />
  );
}

/**
 * Autosave state next to the status pill. It used to replace the status while saving,
 * so "Draft" kept disappearing; now each says one thing.
 */
export function EstimateHeaderAutosaveIndicator({
  autosaveStatus,
  className,
}: {
  autosaveStatus: AutoSaveStatus;
  className?: string;
}) {
  const t = useTranslations("estimates");

  if (autosaveStatus === "idle") {
    return null;
  }

  const autosaveConfig: Record<
    Exclude<AutoSaveStatus, "idle">,
    { label: string; icon: React.ElementType; iconClass: string; textClass: string }
  > = {
    pending: {
      label: t("autosave.pending"),
      icon: CircleDot,
      iconClass: "text-amber-600 dark:text-amber-400",
      textClass: "text-muted-foreground",
    },
    saving: {
      label: t("autosave.saving"),
      icon: Loader2,
      iconClass: "animate-spin text-muted-foreground",
      textClass: "text-muted-foreground",
    },
    saved: {
      label: t("autosave.saved"),
      icon: Check,
      iconClass: "text-green-600 dark:text-green-400",
      textClass: "text-green-700 dark:text-green-400",
    },
    error: {
      label: t("autosave.error"),
      icon: AlertCircle,
      iconClass: "text-destructive",
      textClass: "text-destructive",
    },
    conflict: {
      label: t("autosave.conflict"),
      icon: RefreshCw,
      iconClass: "text-amber-600 dark:text-amber-400",
      textClass: "text-amber-700 dark:text-amber-400",
    },
  };

  const { label, icon: Icon, iconClass, textClass } = autosaveConfig[autosaveStatus];

  return (
    <span
      role="status"
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 text-xs font-medium whitespace-nowrap",
        textClass,
        className,
      )}
    >
      <Icon className={cn("size-3.5 shrink-0", iconClass)} aria-hidden />
      {label}
    </span>
  );
}
