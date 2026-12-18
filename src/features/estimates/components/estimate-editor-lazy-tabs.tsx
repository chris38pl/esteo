"use client";

import dynamic from "next/dynamic";

/**
 * Tabs other than "Items" are loaded when first opened, so the editor's first
 * load ships only the items table. Each tab is still server-rendered when a
 * link opens the editor on it.
 */
function TabLoading() {
  return (
    <div className="space-y-3 p-4 sm:p-6" aria-busy="true">
      <div className="h-5 w-40 animate-pulse rounded bg-muted" />
      <div className="h-24 animate-pulse rounded-lg bg-muted/70" />
      <div className="h-24 animate-pulse rounded-lg bg-muted/50" />
    </div>
  );
}

export const EstimateHistoryPanel = dynamic(
  () => import("./estimate-history-panel").then((m) => m.EstimateHistoryPanel),
  { loading: TabLoading },
);

export const EstimateNotesPanel = dynamic(
  () => import("./estimate-notes-panel").then((m) => m.EstimateNotesPanel),
  { loading: TabLoading },
);

export const EstimatePaymentsPanel = dynamic(
  () => import("./estimate-payments-panel").then((m) => m.EstimatePaymentsPanel),
  { loading: TabLoading },
);

export const EstimateAttachmentsPanel = dynamic(
  () =>
    import("@/features/attachments/components/estimate-attachments-panel").then(
      (m) => m.EstimateAttachmentsPanel,
    ),
  { loading: TabLoading },
);

export const EstimatePdfDocumentsSection = dynamic(
  () => import("./estimate-pdf-documents-section").then((m) => m.EstimatePdfDocumentsSection),
  { loading: TabLoading },
);

export const EstimateSummaryPanel = dynamic(
  () => import("./summary/estimate-summary-panel").then((m) => m.EstimateSummaryPanel),
  { loading: TabLoading },
);
