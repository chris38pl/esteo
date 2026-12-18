"use client";

import { Badge } from "@/components/ui/badge";
import type { RequestProgress } from "@/features/estimate-requests/lib/request-progress";
import { cn } from "@/lib/utils";

/** New requests stand out (they wait for the contractor); closed ones fade back. */
export const REQUEST_PROGRESS_STYLES: Record<RequestProgress, string> = {
  NEW: "border-amber-500/20 bg-amber-500/10 text-amber-700 dark:border-amber-400/20 dark:bg-amber-400/10 dark:text-amber-300",
  GENERATING:
    "border-blue-500/20 bg-blue-500/10 text-blue-700 dark:border-blue-400/20 dark:bg-blue-400/10 dark:text-blue-300",
  DRAFT:
    "border-violet-500/20 bg-violet-500/10 text-violet-700 dark:border-violet-400/20 dark:bg-violet-400/10 dark:text-violet-300",
  SENT: "border-sky-500/20 bg-sky-500/10 text-sky-700 dark:border-sky-400/20 dark:bg-sky-400/10 dark:text-sky-300",
  ACCEPTED:
    "border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:border-emerald-400/20 dark:bg-emerald-400/10 dark:text-emerald-300",
  REJECTED: "border-border bg-muted text-muted-foreground",
  DECLINED: "border-border bg-muted text-muted-foreground",
  FAILED:
    "border-red-500/20 bg-red-500/10 text-red-700 dark:border-red-400/20 dark:bg-red-400/10 dark:text-red-300",
};

export function RequestStatusBadge({
  status,
  label,
  className,
}: {
  status: RequestProgress;
  label: string;
  className?: string;
}) {
  return (
    <Badge
      variant="secondary"
      className={cn(
        "rounded-md border px-2 py-0.5 text-[11px] font-medium",
        REQUEST_PROGRESS_STYLES[status],
        className,
      )}
    >
      {label}
    </Badge>
  );
}
