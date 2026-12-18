"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { appToast } from "@/components/ui/app-toast";
import {
  useEstimateAutosave,
} from "@/features/estimates/hooks/use-estimate-autosave";
import { useEstimatePdfExport } from "@/features/estimates/hooks/use-estimate-pdf-export";
import { useEstimatePdfBeforeExport } from "@/features/estimates/hooks/use-estimate-pdf-before-export";
import { useEstimatePdfPreview } from "@/features/estimates/hooks/use-estimate-pdf-preview";
import { useEstimateMobileLayout } from "@/features/estimates/hooks/use-estimate-mobile-layout";
import { useEstimateAdvancedMode } from "@/features/estimates/hooks/use-estimate-advanced-mode";
import { useEstimateFocusMode } from "@/features/estimates/hooks/use-estimate-focus-mode";
import { useEstimateLineItemHandlers } from "@/features/estimates/hooks/use-estimate-line-item-handlers";
import { useEstimateSectionHandlers } from "@/features/estimates/hooks/use-estimate-section-handlers";
import {
  applyMarginToSections,
  versionTreeToSections,
} from "@/features/estimates/lib/estimate-editor-sections";
import type { EstimateDiscount } from "@/features/estimates/lib/estimate-discount";
import type {
  EstimateForEditorClient,
  VersionTreeClient,
} from "@/features/estimates/lib/serialize-estimate";
import type { Locale } from "@/lib/locale";
import type { SectionData } from "./estimate-items-table";
import { EstimateDiscountDialog } from "./estimate-discount-dialog";
import { EstimateHeader } from "./estimate-header";
import { EstimatePdfPreviewDialog } from "./estimate-pdf-preview-dialog";
import { EstimateMobileStickyBar } from "./estimate-mobile-sticky-bar";
import {
  EstimateSendDialog,
  openEstimateSendDialogDeferred,
  type EstimateSendDialogMode,
} from "./estimate-send-dialog";
import { EstimateContextCards } from "./estimate-context-cards";
import { EstimateItemsView } from "./estimate-items-view";
import { EstimateRightRail } from "./estimate-right-rail";
import { EstimateAiPanel } from "./estimate-ai-panel";
import { EstimateAiFloating } from "./estimate-ai-floating";
import {
  ESTIMATE_LAYOUT_CONFIG,
  estimateEditorAiSideGridClass,
  estimateEditorMobileStickyPaddingClass,
  estimateEditorTabShellClass,
  estimateEditorTabShellNarrowClass,
  mediaQueryMin,
} from "@/features/estimates/lib/estimate-layout-config";
import { useEstimateAiSideLayout } from "@/features/estimates/hooks/use-estimate-ai-side-layout";
import { useEstimateAiStickyMaxHeight } from "@/features/estimates/hooks/use-estimate-ai-sticky-max-height";
import type { AvatarPreset } from "@/components/avatars/user-avatar";
import type { EstimateActivityLogClient } from "@/features/estimates/lib/serialize-estimate-activity";
import type { EstimateNoteClient } from "@/features/estimates/lib/serialize-estimate-notes";
import type { PaymentInstallmentClient } from "@/features/estimates/lib/serialize-payment-installments";
import { computePaymentSummary } from "@/features/estimates/lib/payment-installment-summary";
import { isEstimateReceivable } from "@/features/payments/lib/receivable-estimate";
import type { Currency } from "@/i18n/formatters";
import type {
  EstimateAttachmentClient,
  WorkspaceStorageSummaryClient,
} from "@/features/attachments/lib/serialize-attachments";
import type { EstimatePdfClient } from "@/features/estimates/lib/serialize-estimate-pdfs";
import type { WorkspaceCompanyProfileClient } from "@/features/workspaces/lib/company-profile-for-export";
import {
  EstimateAttachmentsPanel,
  EstimateHistoryPanel,
  EstimateNotesPanel,
  EstimatePaymentsPanel,
  EstimatePdfDocumentsSection,
  EstimateSummaryPanel,
} from "./estimate-editor-lazy-tabs";
import { EstimateOverduePaymentsBanner } from "./estimate-overdue-payments-banner";
import { EstimateConfirmDeleteDialog } from "./estimate-confirm-delete-dialog";
import { EstimateEditorLayoutStyles } from "./estimate-editor-layout-styles";
import { EstimateGeneratingSkeleton } from "./estimate-generating-skeleton";
import { EstimateAiDraftRecoveryBanner } from "./estimate-ai-draft-recovery-banner";
import { EstimateConfigurationSourceBanner } from "./estimate-configuration-source-banner";
import {
  EstimateEditorTabs,
  type EstimateEditorTabId,
} from "./estimate-editor-tabs";
import {
  calculateEstimate,
  type LineItemCalcInput,
} from "@/features/estimates/lib/calculate-estimate";
import {
  baseUnitPriceFromUnitPrice,
  unitPriceFromBase,
} from "@/features/estimates/lib/margin-pricing";
import type {
  AssistantMessageClient,
  AssistantUsageClient,
} from "@/features/estimates/lib/assistant/assistant-types";
import { useEstimateAssistant } from "@/features/estimates/hooks/use-estimate-assistant";
import { AssistantRowStateProvider } from "./estimate-ai-row-state-context";
import { isEstimateVersionContentEditable, hasActiveSendJob, isEstimateVersionArchived } from "@/features/estimates/lib/version-mutability";
import type { WorkspaceIndustry } from "@prisma/client";
import { useEstimateSendPolling } from "@/features/estimates/hooks/use-estimate-send-polling";
import type { EstimateVersionWorkflowClient } from "@/features/estimates/lib/serialize-estimate-version-workflow";
import { sectionsToAutoSaveData } from "@/features/estimates/lib/sections-to-autosave";
import type { AutoSaveData } from "@/features/estimates/server/repository";
import {
  shouldApplyVersionTreeFromServer,
  versionTreeStructureKey,
} from "@/features/estimates/lib/version-tree-sync";
import {
  EstimateReadOnlyVersionBanner,
  EstimateViewOnlyBanner,
} from "./estimate-read-only-version-banner";
import { cn } from "@/lib/utils";
import { devTime, devTimeEnd, devPerfLog } from "@/features/estimates/lib/dev-perf";
import "@/features/estimates/styles/estimate-editor-layout.css";

interface EstimateEditorProps {
  estimate: EstimateForEditorClient;
  versionTree: VersionTreeClient | null;
  activeVersionId: string | null;
  workspaceSlug: string;
  locale: Locale;
  rulesApplied?: boolean;
  configurationSource?: {
    templateName: string | null;
  } | null;
  investmentPropertyType?: string | null;
  initialAiMessages?: AssistantMessageClient[];
  initialAiUsage?: AssistantUsageClient;
  isPinned?: boolean;
  userEmailsById?: Record<string, string>;
  initialNotes?: EstimateNoteClient[];
  initialActivityLogs?: EstimateActivityLogClient[];
  initialPaymentInstallments?: PaymentInstallmentClient[];
  initialAttachments?: EstimateAttachmentClient[];
  initialPdfDocuments?: EstimatePdfClient[];
  workspaceCompanyProfile: WorkspaceCompanyProfileClient;
  workspaceLogoUrl?: string | null;
  storageSummary?: WorkspaceStorageSummaryClient;
  currentUserId?: string;
  currentUserAvatarUrl?: string | null;
  currentUserAvatarPreset?: AvatarPreset | null;
  /** Undo depth available for AI edits, resolved from the workspace plan. */
  maxUndoSteps?: number;
  /** Snapshots currently available to undo (capped by plan). */
  availableUndoSteps?: number;
  versionWorkflow: EstimateVersionWorkflowClient;
  workspaceIndustry: WorkspaceIndustry;
  /**
   * False for workspace VIEWERs. The server refuses their writes, so the editor shows the
   * estimate read-only and hides every action that changes it.
   */
  canEdit: boolean;
  /**
   * True when a ready PDF of the active version is current (same locale, template and
   * content). VIEWERs can open only such a PDF: making a new one needs MEMBER.
   */
  hasCurrentPdf: boolean;
}

export function EstimateEditor({
  estimate,
  versionTree,
  activeVersionId,
  workspaceSlug,
  locale,
  rulesApplied = false,
  configurationSource = null,
  investmentPropertyType = null,
  initialAiMessages = [],
  initialAiUsage = { remaining: null, max: null },
  isPinned = false,
  userEmailsById = {},
  initialNotes = [],
  initialActivityLogs = [],
  initialPaymentInstallments = [],
  initialAttachments = [],
  initialPdfDocuments = [],
  workspaceCompanyProfile: initialWorkspaceCompanyProfile,
  workspaceLogoUrl = null,
  storageSummary = {
    usedBytes: "0",
    limitBytes: "262144000",
    usedFormatted: "0 B",
    limitFormatted: "250 MB",
    usedPercent: 0,
    level: "ok",
  },
  currentUserId = "",
  currentUserAvatarUrl = null,
  currentUserAvatarPreset = null,
  maxUndoSteps = 1,
  availableUndoSteps = 0,
  versionWorkflow,
  workspaceIndustry,
  canEdit,
  hasCurrentPdf,
}: EstimateEditorProps) {
  const t = useTranslations("estimates");
  const router = useRouter();
  const searchParams = useSearchParams();
  const [workspaceCompanyProfile, setWorkspaceCompanyProfile] = useState(
    initialWorkspaceCompanyProfile,
  );
  const [sections, setSections] = useState<SectionData[]>(() =>
    versionTreeToSections(versionTree),
  );
  const sectionsRef = useRef(sections);
  sectionsRef.current = sections;
  const [marginPercent, setMarginPercent] = useState<number>(versionTree?.marginPercent ?? 0);
  const marginPercentRef = useRef(marginPercent);
  marginPercentRef.current = marginPercent;
  const [discount, setDiscount] = useState<EstimateDiscount | null>(versionTree?.discount ?? null);
  /** Written together with the state, so a save started in the same tick sees the new value. */
  const discountRef = useRef(discount);
  const [discountDialogOpen, setDiscountDialogOpen] = useState(false);
  const openDiscountDialog = useCallback(() => setDiscountDialogOpen(true), []);
  const [versionUpdatedAt, setVersionUpdatedAt] = useState(
    versionTree?.updatedAt ?? new Date().toISOString(),
  );
  const isDirtyRef = useRef(false);
  const dirtyGenerationRef = useRef(0);
  const persistGenerationSnapshotRef = useRef(0);
  const isSavingRef = useRef(false);
  const forceApplyVersionTreeRef = useRef(false);
  const wasGeneratingRef = useRef(false);
  const lastAppliedStructureRef = useRef(versionTreeStructureKey(versionTree));
  const isAiSideLayout = useEstimateAiSideLayout();
  const [showAiPanel, setShowAiPanel] = useState(false);
  const aiStickyRef = useRef<HTMLDivElement>(null);
  const [tableSearchQuery, setTableSearchQuery] = useState("");
  const [mobilePositionSheetOpen, setMobilePositionSheetOpen] = useState(false);
  const [sendDialogOpen, setSendDialogOpen] = useState(false);
  const [sendDialogMode, setSendDialogMode] = useState<EstimateSendDialogMode>("send");
  const [paymentInstallments, setPaymentInstallments] = useState<PaymentInstallmentClient[]>(
    initialPaymentInstallments,
  );
  const [attachmentsCount, setAttachmentsCount] = useState(initialAttachments.length);

  useEffect(() => {
    setAttachmentsCount(initialAttachments.length);
  }, [initialAttachments]);

  useEffect(() => {
    const mq = window.matchMedia(
      mediaQueryMin(ESTIMATE_LAYOUT_CONFIG.breakpoints.aiAutoOpen),
    );
    if (mq.matches && canEdit) {
      setShowAiPanel(true);
    }
  }, [canEdit]);
  const [activeTab, setActiveTab] = useState<EstimateEditorTabId>("items");

  useEffect(() => {
    const tab = searchParams.get("tab");
    if (tab === "attachments") {
      setActiveTab("attachments");
    }
  }, [searchParams]);

  // History and the summary show activity loaded with the page. Payment changes
  // mark it stale, and it is reloaded once one of those tabs opens, instead of
  // reloading the whole page after every change.
  const activityStaleRef = useRef(false);
  const markActivityStale = useCallback(() => {
    activityStaleRef.current = true;
  }, []);
  const openTab = useCallback(
    (tab: EstimateEditorTabId) => {
      setActiveTab(tab);
      if ((tab === "history" || tab === "summary") && activityStaleRef.current) {
        activityStaleRef.current = false;
        router.refresh();
      }
    },
    [router],
  );

  const isItemsTab = activeTab === "items";
  const isWideTabShell = activeTab === "items" || activeTab === "summary";
  const showSideAiPanel =
    showAiPanel && Boolean(activeVersionId) && isAiSideLayout && isItemsTab;
  const aiStickyMaxHeight = useEstimateAiStickyMaxHeight(aiStickyRef, showSideAiPanel);
  const { advancedMode, setAdvancedMode } = useEstimateAdvancedMode();
  const { topPanelHidden, toggleTopPanel } = useEstimateFocusMode();

  const requestStatus = estimate.estimateRequest?.status ?? null;
  const isGenerating =
    requestStatus === "PENDING" || requestStatus === "PROCESSING";
  const canManualRetryAiDraft = estimate.canManualRetryAiDraft;

  const activeVersion = versionTree;
  const versionStatus = activeVersion?.status ?? "DRAFT";
  const latestPdfForVersion = useMemo(() => {
    if (!activeVersionId) {
      return null;
    }

    const forVersion = initialPdfDocuments.filter(
      (document) => document.versionId === activeVersionId,
    );

    if (forVersion.length === 0) {
      return null;
    }

    return forVersion.reduce((latest, document) =>
      document.generatedAt > latest.generatedAt ? document : latest,
    );
  }, [activeVersionId, initialPdfDocuments]);
  const workflowStatus = versionWorkflow.status;
  const isArchived = isEstimateVersionArchived(versionWorkflow.archivedAt);
  const { isSending, startPolling, resumePollingIfNeeded, shouldResumePolling } =
    useEstimateSendPolling({
      estimateId: estimate.id,
      workspaceId: estimate.workspaceId,
      workspaceSlug,
      locale,
      versionStatus: workflowStatus,
      lastSentAt: versionWorkflow.lastSentAt,
      activeSendTransportStatus: versionWorkflow.activeSend?.transportStatus,
      serverActiveSendId: versionWorkflow.activeSend?.id ?? null,
      serverActiveSendRunId: versionWorkflow.activeSend?.runId ?? null,
    });

  const serverActiveSend = hasActiveSendJob(versionWorkflow.activeSend?.transportStatus);
  const showSendInProgress =
    serverActiveSend || (isSending && workflowStatus === "DRAFT");

  useEffect(() => {
    const activeSend = versionWorkflow.activeSend;
    if (!activeSend?.runId) {
      return;
    }
    if (!shouldResumePolling(activeSend.id)) {
      return;
    }
    resumePollingIfNeeded(activeSend.id, activeSend.runId);
  }, [resumePollingIfNeeded, shouldResumePolling, versionWorkflow.activeSend]);

  const isContentEditable = isEstimateVersionContentEditable({
    status: versionStatus,
    archivedAt: versionWorkflow.archivedAt,
  });
  const isVersionReadOnly = !canEdit || !isContentEditable || showSendInProgress;
  // VIEWERs may open a current PDF, but cannot generate a new one.
  const canOpenPdf = canEdit || hasCurrentPdf;

  const handleSendStarted = useCallback(
    (payload: { sendId: string; runId: string }) => {
      startPolling(payload.sendId, payload.runId);
    },
    [startPolling],
  );

  const allVersions = estimate.versions.map((v) => ({
    id: v.id,
    versionNumber: v.versionNumber,
    status: v.status,
    archivedAt: v.archivedAt,
  }));

  const commitSections = useCallback((updater: (prev: SectionData[]) => SectionData[]) => {
    const next = updater(sectionsRef.current);
    sectionsRef.current = next;
    devTime("setSections");
    setSections(next);
    devTimeEnd("setSections");
    return next;
  }, []);

  const markDirty = useCallback(() => {
    isDirtyRef.current = true;
    dirtyGenerationRef.current += 1;
  }, []);

  const buildAutosavePayload = useCallback((): AutoSaveData => {
    devTime("buildAutosavePayload");
    const { sections: sectionsPayload } = sectionsToAutoSaveData(sectionsRef.current);
    const payload = {
      marginPercent: marginPercentRef.current,
      discount: discountRef.current,
      sections: sectionsPayload,
    };
    devTimeEnd("buildAutosavePayload");
    return payload;
  }, []);

  const { status: autosaveStatus, save, onBlur: autosaveOnBlur } = useEstimateAutosave({
    versionId: activeVersionId ?? "",
    workspaceId: estimate.workspaceId,
    initialUpdatedAt: versionUpdatedAt,
    locale,
    enabled: !isVersionReadOnly,
    onPersistStart: () => {
      isSavingRef.current = true;
      persistGenerationSnapshotRef.current = dirtyGenerationRef.current;
    },
    onPersisted: (updatedAt, { isQueueIdle }) => {
      isSavingRef.current = false;
      setVersionUpdatedAt(updatedAt);
      if (
        isQueueIdle &&
        dirtyGenerationRef.current === persistGenerationSnapshotRef.current
      ) {
        isDirtyRef.current = false;
      }
    },
    onPersistError: () => {
      isSavingRef.current = false;
    },
  });

  const ensureSavedBeforePdfExport = useCallback(async (): Promise<boolean> => {
    if (isVersionReadOnly) {
      return true;
    }

    if (!isDirtyRef.current && autosaveStatus !== "saving" && !isSavingRef.current) {
      return true;
    }

    await autosaveOnBlur(buildAutosavePayload());

    for (let attempt = 0; attempt < 24; attempt += 1) {
      if (!isSavingRef.current && !isDirtyRef.current) {
        return true;
      }

      await new Promise((resolve) => {
        setTimeout(resolve, 250);
      });
    }

    return false;
  }, [autosaveOnBlur, autosaveStatus, buildAutosavePayload, isVersionReadOnly]);

  const { onBeforeExport: onBeforePdfExport, dialog: companyProfilePdfWarningDialog } =
    useEstimatePdfBeforeExport({
      workspaceCompanyProfile,
      ensureSaved: ensureSavedBeforePdfExport,
      workspaceId: estimate.workspaceId,
      workspaceSlug,
      workspaceLogoUrl,
      locale,
      onProfileUpdated: setWorkspaceCompanyProfile,
    });

  const openSendDialog = useCallback(
    async (mode: EstimateSendDialogMode) => {
      const gate = await onBeforePdfExport();
      if (!gate.proceed) {
        if (gate.reason === "unsaved") {
          appToast.error(t("editor.pdfExport.saveBeforeExport"));
        }
        return;
      }

      setSendDialogMode(mode);
      setSendDialogOpen(true);
    },
    [onBeforePdfExport, t],
  );

  const { exportPdf, isExporting } = useEstimatePdfExport({
    estimateId: estimate.id,
    versionId: activeVersionId,
    workspaceId: estimate.workspaceId,
    workspaceSlug,
    locale,
    serverLatestPdfId: latestPdfForVersion?.id ?? null,
    serverLatestPdfGeneratedAt: latestPdfForVersion?.generatedAt ?? null,
    onBeforeExport: canEdit ? onBeforePdfExport : undefined,
  });

  const { previewPdf, isPreviewLoading, previewState, closePreview } =
    useEstimatePdfPreview({
      estimateId: estimate.id,
      versionId: activeVersionId,
      workspaceId: estimate.workspaceId,
      workspaceSlug,
      locale,
      serverLatestPdfId: latestPdfForVersion?.id ?? null,
      serverLatestPdfGeneratedAt: latestPdfForVersion?.generatedAt ?? null,
      onBeforeExport: canEdit ? onBeforePdfExport : undefined,
    });

  const isMobile = useEstimateMobileLayout();

  const handleDownloadPdf = useCallback(() => {
    if (isMobile) {
      void previewPdf();
      return;
    }

    void exportPdf();
  }, [exportPdf, isMobile, previewPdf]);

  const isPdfDownloading = isMobile ? isPreviewLoading : isExporting;

  const isPdfPreviewOpen = previewState.status !== "closed";

  useEffect(() => {
    if (isPdfPreviewOpen) {
      setShowAiPanel(false);
    }
  }, [isPdfPreviewOpen]);

  const applyVersionTree = useCallback((tree: VersionTreeClient | null) => {
    const nextSections = versionTreeToSections(tree);
    sectionsRef.current = nextSections;
    setSections(nextSections);
    const nextMargin = tree?.marginPercent ?? 0;
    marginPercentRef.current = nextMargin;
    setMarginPercent(nextMargin);
    const nextDiscount = tree?.discount ?? null;
    discountRef.current = nextDiscount;
    setDiscount(nextDiscount);
    if (tree?.updatedAt) {
      setVersionUpdatedAt(tree.updatedAt);
    }
    lastAppliedStructureRef.current = versionTreeStructureKey(tree);
  }, []);

  useEffect(() => {
    if (!versionTree) return;

    const generationJustFinished = wasGeneratingRef.current && !isGenerating;

    if (isGenerating) {
      wasGeneratingRef.current = true;
      return;
    }

    wasGeneratingRef.current = false;

    const forceApply = forceApplyVersionTreeRef.current;
    if (forceApply) {
      forceApplyVersionTreeRef.current = false;
    }

    if (
      !shouldApplyVersionTreeFromServer({
        isDirty: isDirtyRef.current,
        isSaving: isSavingRef.current,
        generationJustFinished,
        forceApply,
      })
    ) {
      return;
    }

    applyVersionTree(versionTree);
  }, [versionTree, isGenerating, applyVersionTree]);

  const handleAiMutation = useCallback(
    (result: { updatedAt: string; versionTree: VersionTreeClient | null }) => {
      isDirtyRef.current = false;
      if (result.versionTree) {
        applyVersionTree(result.versionTree);
      } else if (result.updatedAt) {
        setVersionUpdatedAt(result.updatedAt);
      }
      router.refresh();
    },
    [applyVersionTree, router],
  );

  const openAiPanel = useCallback(() => setShowAiPanel(true), []);

  const assistant = useEstimateAssistant({
    versionId: activeVersionId,
    workspaceId: estimate.workspaceId,
    workspaceSlug,
    estimateId: estimate.id,
    locale,
    initialMessages: initialAiMessages,
    initialUsage: initialAiUsage,
    maxUndoSteps,
    availableUndoSteps,
    readOnly: isVersionReadOnly,
    viewOnly: !canEdit,
    ensureSaved: ensureSavedBeforePdfExport,
    onVersionMutated: handleAiMutation,
    onOpenPanel: openAiPanel,
  });

  const askAiAboutItem = useCallback(
    (itemName: string) => {
      assistant.compose(t("ai.askAboutItemPrompt", { name: itemName }));
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [assistant.compose, t],
  );

  const triggerSave = useCallback(() => {
    if (!activeVersionId) return;
    save(buildAutosavePayload());
  }, [activeVersionId, save, buildAutosavePayload]);

  const triggerBlurSave = useCallback(async () => {
    if (!activeVersionId) return;
    devTime("blurSave");
    await autosaveOnBlur(buildAutosavePayload());
    devTimeEnd("blurSave");
  }, [activeVersionId, autosaveOnBlur, buildAutosavePayload]);

  const editingContext = {
    activeVersionId,
    workspaceId: estimate.workspaceId,
    locale,
    isVersionReadOnly,
    sectionsRef,
    commitSections,
    markDirty,
    triggerSave,
  };
  const {
    isAddingSection,
    handleAddSection,
    handleUpdateSection,
    handleDeleteSection,
    deleteSectionNow,
    sectionPendingDelete,
    sectionDeleteOpen,
    setSectionDeleteOpen,
  } = useEstimateSectionHandlers(editingContext);
  const {
    addingItemSectionIds,
    handleAddItem,
    handleUpdateItem,
    handlePersistItem,
    handleDeleteItem,
    handleDuplicateItem,
    handleSetVatForAll,
    handleMoveItem,
    handleReorderItems,
  } = useEstimateLineItemHandlers({
    ...editingContext,
    advancedMode,
    marginPercent,
    versionUpdatedAt,
    setVersionUpdatedAt,
    isDirtyRef,
  });

  const handleAdvancedModeChange = useCallback(
    (nextAdvanced: boolean) => {
      if (isVersionReadOnly) return;
      if (nextAdvanced && !advancedMode) {
        commitSections((prev) =>
          prev.map((s) => ({
            ...s,
            items: s.items.map((li) => {
              const base =
                li.baseUnitPrice > 0
                  ? li.baseUnitPrice
                  : baseUnitPriceFromUnitPrice(li.unitPrice, marginPercent);
              return {
                ...li,
                baseUnitPrice: base,
                unitPrice: unitPriceFromBase(base, marginPercent),
              };
            }),
          })),
        );
      } else if (!nextAdvanced && advancedMode) {
        commitSections((prev) =>
          prev.map((s) => ({
            ...s,
            items: s.items.map((li) => ({
              ...li,
              baseUnitPrice: li.unitPrice,
            })),
          })),
        );
      }
      setAdvancedMode(nextAdvanced);
    },
    [advancedMode, isVersionReadOnly, marginPercent, setAdvancedMode, commitSections],
  );

  const handleMarginChange = useCallback(
    (value: number) => {
      if (isVersionReadOnly) return;
      marginPercentRef.current = value;
      setMarginPercent(value);
      if (advancedMode) {
        commitSections((prev) => applyMarginToSections(prev, value));
      }
      markDirty();
      if (activeVersionId) save(buildAutosavePayload());
    },
    [advancedMode, activeVersionId, isVersionReadOnly, save, commitSections, markDirty, buildAutosavePayload],
  );

  const handleMarginBlur = useCallback(
    (value: number) => {
      if (isVersionReadOnly) return;
      marginPercentRef.current = value;
      setMarginPercent(value);
      if (advancedMode) {
        commitSections((prev) => applyMarginToSections(prev, value));
      }
      markDirty();
      if (activeVersionId) void autosaveOnBlur(buildAutosavePayload());
    },
    [advancedMode, activeVersionId, isVersionReadOnly, autosaveOnBlur, commitSections, markDirty, buildAutosavePayload],
  );

  const handleDiscountChange = useCallback(
    (next: EstimateDiscount | null) => {
      if (isVersionReadOnly) return;
      discountRef.current = next;
      setDiscount(next);
      markDirty();
      markActivityStale();
      triggerSave();
    },
    [isVersionReadOnly, markActivityStale, markDirty, triggerSave],
  );

  const allItems: LineItemCalcInput[] = sections.flatMap((s) =>
    s.items.map((li) => ({
      quantity: li.quantity,
      unitPrice: li.unitPrice,
      vatRate: li.vatRate,
    })),
  );

  const customerTotalGross = calculateEstimate(allItems, marginPercent, discount).totalGross;
  const paymentSummary = computePaymentSummary(customerTotalGross, paymentInstallments);
  // Same rule as the receivables list: no overdue alarm for a draft nobody has seen.
  const overduePaymentsCount = isEstimateReceivable({
    latestVersionId: estimate.latestVersionId,
    versions: estimate.versions,
    installments: paymentInstallments,
  })
    ? paymentSummary.overdueCount
    : 0;
  const estimateCurrency: Currency = estimate.currency === "EUR" ? "EUR" : "PLN";

  const customerData = estimate.estimateRequest?.customerData as
    | { fullName?: string; email?: string }
    | null
    | undefined;
  const addressData = estimate.estimateRequest?.address as
    | { streetAddress?: string; city?: string }
    | null
    | undefined;

  const versionCreatorId =
    activeVersion?.createdByUserId ?? estimate.latestVersion?.createdByUserId ?? null;
  const updatedByEmail = versionCreatorId
    ? (userEmailsById[versionCreatorId] ?? null)
    : null;

  return (
    <AssistantRowStateProvider
      pending={assistant.pending}
      selectedIndexes={assistant.selectedIndexes}
      highlighted={assistant.highlightedItemIds}
      askAboutItem={!isVersionReadOnly && activeVersionId ? askAiAboutItem : null}
    >
    <div
      className={cn(
        "estimate-editor mx-auto min-w-0 w-full space-y-6 pb-8",
        !isGenerating && estimateEditorMobileStickyPaddingClass,
      )}
    >
      <EstimateEditorLayoutStyles />
      {!canEdit ? <EstimateViewOnlyBanner /> : null}
      {canEdit && isArchived ? (
        <div className="rounded-xl border border-border/70 bg-muted/40 px-4 py-3 text-sm text-muted-foreground">
          {t("editor.archivedBanner")}
        </div>
      ) : null}
      {canEdit && !isArchived && !isContentEditable ? (
        <EstimateReadOnlyVersionBanner workflow={versionWorkflow} />
      ) : null}
      {showSendInProgress ? (
        <div className="rounded-xl border border-primary/20 bg-primary/5 px-4 py-3 text-sm text-foreground">
          {t("editor.sendInProgressBanner")}
        </div>
      ) : null}
      {autosaveStatus === "conflict" && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/90 px-4 py-3 text-sm text-amber-800 shadow-sm dark:border-amber-700 dark:bg-amber-950/30 dark:text-amber-200">
          {t("editor.conflictBanner")}{" "}
          <button
            className="underline underline-offset-4"
            onClick={() => {
              forceApplyVersionTreeRef.current = true;
              isDirtyRef.current = false;
              router.refresh();
            }}
          >
            {t("editor.reload")}
          </button>
        </div>
      )}

      <EstimateHeader
        title={estimate.title}
        estimateId={estimate.id}
        workspaceId={estimate.workspaceId}
        workspaceSlug={workspaceSlug}
        locale={locale}
        versions={allVersions}
        activeVersionId={activeVersionId ?? ""}
        autosaveStatus={autosaveStatus}
        workflow={versionWorkflow}
        isSending={isSending}
        onOpenSendDialog={openSendDialog}
        rulesApplied={rulesApplied}
        isPinned={isPinned}
        canManualRetryAiDraft={canManualRetryAiDraft}
        canEdit={canEdit}
        onBeforePdfExport={onBeforePdfExport}
        onPreviewPdf={canOpenPdf ? previewPdf : undefined}
        isPreviewLoading={isPreviewLoading}
        onDownloadPdf={canOpenPdf ? handleDownloadPdf : undefined}
        isPdfDownloading={isPdfDownloading}
      />

      <EstimatePdfPreviewDialog
        state={previewState}
        onOpenChange={(open) => {
          if (!open) {
            closePreview();
          }
        }}
        onSend={
          canEdit && versionStatus === "DRAFT" && !isArchived && !isSending
            ? () => {
                closePreview();
                openEstimateSendDialogDeferred(openSendDialog, "send");
              }
            : undefined
        }
      />

      {companyProfilePdfWarningDialog}

      <EstimateConfirmDeleteDialog
        open={sectionDeleteOpen}
        onOpenChange={setSectionDeleteOpen}
        title={
          sectionPendingDelete?.title.trim()
            ? t("confirmDelete.sectionTitleWithName", { name: sectionPendingDelete.title.trim() })
            : t("confirmDelete.sectionTitle")
        }
        description={t("confirmDelete.sectionDescription", {
          count: sectionPendingDelete?.items.length ?? 0,
        })}
        confirmLabel={t("confirmDelete.sectionConfirm")}
        onConfirm={() => {
          setSectionDeleteOpen(false);
          if (sectionPendingDelete) void deleteSectionNow(sectionPendingDelete.id);
        }}
      />

      {!topPanelHidden ? (
        <div className="estimate-top-band-container">
          <div
            className={cn(
              "estimate-top-band",
              isGenerating && "estimate-top-band--stacked",
              !isGenerating &&
                (advancedMode ? "estimate-top-band--advanced" : "estimate-top-band--basic"),
            )}
          >
            <div className="estimate-top-band-card min-w-0">
              <EstimateContextCards
                requestNumber={estimate.estimateRequest?.requestNumber}
                requestHref={
                  estimate.estimateRequest
                    ? `/${locale}/dashboard/${workspaceSlug}/requests/${estimate.estimateRequest.id}`
                    : null
                }
                customerName={customerData?.fullName}
                customerEmail={customerData?.email}
                investmentPropertyType={investmentPropertyType}
                investmentStreet={addressData?.streetAddress}
                investmentCity={addressData?.city}
                requestCreatedAt={estimate.estimateRequest?.createdAt ?? estimate.createdAt}
                updatedAt={activeVersion?.updatedAt ?? null}
                updatedByEmail={updatedByEmail}
                locale={locale}
              />
            </div>

            {!isGenerating ? (
              <div className="estimate-top-band-card min-w-0">
                <EstimateRightRail
                  className="h-full w-full min-w-0"
                  items={allItems}
                  discount={discount}
                  onEditDiscount={openDiscountDialog}
                  marginPercent={marginPercent}
                  onMarginChange={handleMarginChange}
                  onMarginBlur={handleMarginBlur}
                  readOnly={isVersionReadOnly}
                  currency={estimate.currency}
                  advancedMode={advancedMode}
                />
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      {isGenerating ? (
        <EstimateGeneratingSkeleton
          estimateId={estimate.id}
          workspaceId={estimate.workspaceId}
          workspaceSlug={workspaceSlug}
          locale={locale}
          initialStatus={requestStatus}
          initialCanManualRetry={canManualRetryAiDraft}
          canRetry={canEdit}
        />
      ) : (
        <div
          className={cn(
            "min-w-0",
            showAiPanel && activeVersionId && isAiSideLayout && isItemsTab
              ? estimateEditorAiSideGridClass
              : "grid gap-6",
          )}
        >
          <div className="min-w-0 space-y-4">
            <EstimateOverduePaymentsBanner
              overdueCount={overduePaymentsCount}
              onOpenPayments={() => setActiveTab("payments")}
            />
            <div
              className={cn(
                estimateEditorTabShellClass,
                !isWideTabShell && estimateEditorTabShellNarrowClass,
              )}
            >
              {/* overflow-clip, not hidden: it rounds the corners without becoming a scroll box, so the items' sticky totals bar can stick to the viewport. */}
              <div className="min-w-0 overflow-clip rounded-2xl border bg-card/95 shadow-sm">
              <EstimateEditorTabs
                activeTab={activeTab}
                onTabChange={openTab}
                attachmentsCount={attachmentsCount}
                overduePaymentsCount={overduePaymentsCount}
                topPanelHidden={topPanelHidden}
                onToggleTopPanel={toggleTopPanel}
              />

              {activeTab === "history" ? (
                <EstimateHistoryPanel initialLogs={initialActivityLogs} />
              ) : activeTab === "notes" ? (
                <EstimateNotesPanel
                  estimateId={estimate.id}
                  workspaceId={estimate.workspaceId}
                  workspaceSlug={workspaceSlug}
                  locale={locale}
                  initialNotes={initialNotes}
                  currentUserId={currentUserId}
                  currentUserAvatarUrl={currentUserAvatarUrl}
                  currentUserAvatarPreset={currentUserAvatarPreset}
                />
              ) : activeTab === "payments" ? (
                <EstimatePaymentsPanel
                  estimateId={estimate.id}
                  workspaceId={estimate.workspaceId}
                  workspaceSlug={workspaceSlug}
                  locale={locale}
                  currency={estimateCurrency}
                  customerTotalGross={customerTotalGross}
                  installments={paymentInstallments}
                  onInstallmentsChange={setPaymentInstallments}
                  onActivityLogged={markActivityStale}
                  readOnly={!canEdit}
                />
              ) : activeTab === "attachments" ? (
                <EstimateAttachmentsPanel
                  estimateId={estimate.id}
                  workspaceId={estimate.workspaceId}
                  workspaceSlug={workspaceSlug}
                  locale={locale}
                  initialAttachments={initialAttachments}
                  storageSummary={storageSummary}
                  readOnly={isVersionReadOnly}
                  onAttachmentsCountChange={setAttachmentsCount}
                />
              ) : activeTab === "documents" ? (
                <EstimatePdfDocumentsSection
                  estimateId={estimate.id}
                  workspaceId={estimate.workspaceId}
                  locale={locale}
                  documents={initialPdfDocuments}
                />
              ) : activeTab === "summary" ? (
                <EstimateSummaryPanel
                  estimate={estimate}
                  versionTree={versionTree}
                  activeVersionId={activeVersionId}
                  activityLogs={initialActivityLogs}
                  workspaceSlug={workspaceSlug}
                  locale={locale}
                  currency={estimateCurrency}
                  customerTotalGross={customerTotalGross}
                  installments={paymentInstallments}
                  attachments={initialAttachments}
                  workspaceIndustry={workspaceIndustry}
                  onOpenTab={openTab}
                  onExportPdf={handleDownloadPdf}
                  canEdit={canEdit}
                />
              ) : activeTab === "items" ? (
                <div className="min-w-0">
                  {canEdit && canManualRetryAiDraft && !isGenerating ? (
                    <EstimateAiDraftRecoveryBanner
                      estimateId={estimate.id}
                      workspaceId={estimate.workspaceId}
                      workspaceSlug={workspaceSlug}
                      locale={locale}
                      variant={requestStatus === "FAILED" ? "failed" : "missing"}
                    />
                  ) : null}
                  <EstimateItemsView
                    sections={sections}
                    currency={estimate.currency}
                    discount={discount}
                    onEditDiscount={openDiscountDialog}
                    advancedMode={advancedMode}
                    marginPercent={marginPercent}
                    tableSearchQuery={tableSearchQuery}
                    readOnly={isVersionReadOnly}
                    onAdvancedModeChange={handleAdvancedModeChange}
                    onMarginChange={handleMarginChange}
                    onMarginBlur={handleMarginBlur}
                    onAddSection={handleAddSection}
                    isAddingSection={isAddingSection}
                    addingItemSectionIds={addingItemSectionIds}
                    autosaveStatus={autosaveStatus}
                    showAiPanel={showAiPanel}
                    onToggleAiPanel={() => setShowAiPanel((v) => !v)}
                    aiUsesSideLayout={isAiSideLayout}
                    onTableSearchQueryChange={setTableSearchQuery}
                    onUpdateSection={handleUpdateSection}
                    onDeleteSection={handleDeleteSection}
                    onAddItem={handleAddItem}
                    onUpdateItem={handleUpdateItem}
                    onPersistItem={handlePersistItem}
                    onDeleteItem={handleDeleteItem}
                    onDuplicateItem={handleDuplicateItem}
                    onMoveItem={handleMoveItem}
                    onSetVatForAll={handleSetVatForAll}
                    onReorderItems={handleReorderItems}
                    onBlur={triggerBlurSave}
                    topPanelHidden={topPanelHidden}
                    onToggleTopPanel={toggleTopPanel}
                    onMobilePositionSheetOpenChange={setMobilePositionSheetOpen}
                  />
                  {configurationSource ? (
                    <div className="mx-4 mt-4 mb-4">
                      <EstimateConfigurationSourceBanner
                        templateName={configurationSource.templateName}
                      />
                    </div>
                  ) : null}
                </div>
              ) : (
                <div className="px-4 py-16 text-center text-sm text-muted-foreground">
                  {t("editor.tabPlaceholder")}
                </div>
              )}
              </div>
            </div>
          </div>

          {showSideAiPanel ? (
            <div
              ref={aiStickyRef}
              className="estimate-ai-sticky"
              style={
                {
                  "--estimate-ai-side-min-h": `${ESTIMATE_LAYOUT_CONFIG.stickyAi.sideMinHeightVh}dvh`,
                  ...(aiStickyMaxHeight != null
                    ? {
                        "--estimate-ai-sticky-max-h": `${aiStickyMaxHeight}px`,
                      }
                    : {}),
                } as React.CSSProperties
              }
            >
              <EstimateAiPanel assistant={assistant} />
            </div>
          ) : null}
        </div>
      )}

      {!isGenerating ? (
        <EstimateMobileStickyBar
          items={allItems}
          discount={discount}
          currency={estimate.currency}
          locale={locale}
          versionStatus={versionStatus}
          isSending={isSending}
          canSend={canEdit}
          sendSheetOpen={sendDialogOpen}
          onSendClick={() => openEstimateSendDialogDeferred(openSendDialog, "send")}
          onAiToggle={
            activeVersionId && !isAiSideLayout && isItemsTab
              ? () => setShowAiPanel((open) => !open)
              : undefined
          }
          aiOpen={showAiPanel}
        />
      ) : null}

      {!isGenerating && !isVersionReadOnly ? (
        <EstimateDiscountDialog
          open={discountDialogOpen}
          onOpenChange={setDiscountDialogOpen}
          discount={discount}
          items={allItems}
          currency={estimate.currency}
          onApply={handleDiscountChange}
        />
      ) : null}

      {!isGenerating && canEdit ? (
        <EstimateSendDialog
          open={sendDialogOpen}
          onOpenChange={setSendDialogOpen}
          mode={sendDialogMode}
          estimateId={estimate.id}
          versionId={activeVersionId ?? ""}
          workspaceId={estimate.workspaceId}
          workspaceSlug={workspaceSlug}
          locale={locale}
          defaultEmail={versionWorkflow.defaultCustomerEmail}
          onSendStarted={handleSendStarted}
        />
      ) : null}

      {!isGenerating && activeVersionId && !isAiSideLayout && isItemsTab ? (
        <EstimateAiFloating
          open={showAiPanel}
          onOpenChange={setShowAiPanel}
          hideTrigger={mobilePositionSheetOpen}
          suppressed={isPdfPreviewOpen}
          assistant={assistant}
        />
      ) : null}
    </div>
    </AssistantRowStateProvider>
  );
}
