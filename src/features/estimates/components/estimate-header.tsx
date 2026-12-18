"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import type { EstimateVersionStatus } from "@prisma/client";
import { ChevronDown, Ellipsis, Eye } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  estimateHeaderActionsDividerClassName,
  estimateOutlineButtonClassName,
  estimateOutlineIconButtonClassName,
} from "./estimate-action-button-styles";
import { EstimateVersionSelector } from "./estimate-version-selector";
import {
  EstimateHeaderAutosaveIndicator,
  EstimateHeaderStatusBadge,
} from "./estimate-header-status-badge";
import { EstimateHeaderWorkflowActions } from "./estimate-header-workflow-actions";
import type { EstimateSendDialogMode } from "./estimate-send-dialog";
import {
  EstimateWorkflowDialog,
  type EstimateWorkflowDialogAction,
} from "./estimate-workflow-dialog";
import { EstimateRulesIndicator } from "./estimate-rules-indicator";
import { EstimateHeaderPinMenuItem } from "./estimate-header-pin-menu-item";
import { EstimateHeaderRenameMenuItem } from "./estimate-header-rename-menu-item";
import { EstimateRenameDialog } from "./estimate-rename-dialog";
import {
  EstimateHeaderDeleteVersionMenuItem,
  EstimateHeaderVersionMenuItems,
  EstimateVersionDeleteDialog,
} from "./estimate-header-version-menu-items";
import { EstimateHeaderRetryAiMenuItem } from "./estimate-header-retry-ai-menu-item";
import { EstimateHeaderPdfExportMenuItem } from "./estimate-header-pdf-export-menu-item";
import type { EstimatePdfBeforeExportResult } from "@/features/estimates/hooks/use-estimate-pdf-output";
import type { AutoSaveStatus } from "@/features/estimates/hooks/use-estimate-autosave";
import type { EstimateVersionWorkflowClient } from "@/features/estimates/lib/serialize-estimate-version-workflow";
import type { Locale } from "@/lib/locale";
import {
  estimateHeaderClass,
  estimateHeaderDesktopActionsClass,
  estimateHeaderInlineActionButtonClass,
  estimateHeaderInlineActionMenuItemClass,
  estimateHeaderMobileMetaClass,
  estimateHeaderPrimaryClass,
  estimateHeaderTitleClass,
} from "@/features/estimates/lib/estimate-header-layout";
import { cn } from "@/lib/utils";

const headerInlineActionButtonClassName = cn(
  estimateOutlineButtonClassName,
  estimateHeaderInlineActionButtonClass,
);

const headerMoreMenuInlineActionClassName = cn(
  "gap-2",
  estimateHeaderInlineActionMenuItemClass,
);

interface Version {
  id: string;
  versionNumber: number;
  status: EstimateVersionStatus;
  archivedAt?: string | null;
}

interface EstimateHeaderProps {
  title?: string | null;
  estimateId: string;
  workspaceId: string;
  workspaceSlug: string;
  locale: Locale;
  versions: Version[];
  activeVersionId: string;
  autosaveStatus: AutoSaveStatus;
  workflow: EstimateVersionWorkflowClient;
  isSending: boolean;
  onOpenSendDialog: (mode: EstimateSendDialogMode) => void;
  rulesApplied?: boolean;
  isPinned?: boolean;
  canManualRetryAiDraft?: boolean;
  /** False for workspace VIEWERs: actions that change the estimate are hidden. */
  canEdit?: boolean;
  onBeforePdfExport?: () => Promise<EstimatePdfBeforeExportResult>;
  onPreviewPdf?: () => void;
  isPreviewLoading?: boolean;
  onDownloadPdf?: () => void;
  isPdfDownloading?: boolean;
}

interface EstimateHeaderMoreMenuProps {
  title?: string | null;
  estimateId: string;
  workspaceId: string;
  workspaceSlug: string;
  locale: Locale;
  activeVersionId: string;
  activeStatus: EstimateVersionStatus;
  isArchived: boolean;
  versions: Version[];
  workflow: EstimateVersionWorkflowClient;
  isSending: boolean;
  onOpenSendDialog: (mode: EstimateSendDialogMode) => void;
  onOpenWorkflowDialog: (action: EstimateWorkflowDialogAction) => void;
  onOpenRenameDialog: () => void;
  isPinned: boolean;
  canManualRetryAiDraft?: boolean;
  /** False for workspace VIEWERs: actions that change the estimate are hidden. */
  canEdit?: boolean;
  onBeforePdfExport?: () => Promise<EstimatePdfBeforeExportResult>;
  onPreviewPdf?: () => void;
  isPreviewLoading?: boolean;
  onDownloadPdf?: () => void;
  isPdfDownloading?: boolean;
  trigger: React.ReactNode;
}

function EstimateHeaderMoreMenu({
  title,
  estimateId,
  workspaceId,
  workspaceSlug,
  locale,
  activeVersionId,
  activeStatus,
  isArchived,
  versions,
  workflow,
  isSending,
  onOpenSendDialog,
  onOpenWorkflowDialog,
  onOpenRenameDialog,
  isPinned,
  canManualRetryAiDraft = false,
  canEdit = true,
  onBeforePdfExport,
  onPreviewPdf,
  isPreviewLoading = false,
  onDownloadPdf,
  isPdfDownloading = false,
  trigger,
}: EstimateHeaderMoreMenuProps) {
  const t = useTranslations("estimates");
  const [deleteVersionOpen, setDeleteVersionOpen] = useState(false);
  const activeVersionNumber =
    versions.find((version) => version.id === activeVersionId)?.versionNumber ?? null;

  const workflowActionProps = {
    estimateId,
    versionId: activeVersionId,
    workspaceId,
    workspaceSlug,
    locale,
    versionStatus: activeStatus,
    workflow,
    isSending,
    onOpenSendDialog,
    onOpenWorkflowDialog,
    variant: "menu" as const,
  };

  return (
    <>
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {canEdit ? <EstimateHeaderWorkflowActions {...workflowActionProps} /> : null}
        {canEdit ? <EstimateHeaderRenameMenuItem onOpenRenameDialog={onOpenRenameDialog} /> : null}
        <EstimateHeaderPinMenuItem
          estimateId={estimateId}
          workspaceId={workspaceId}
          workspaceSlug={workspaceSlug}
          locale={locale}
          isPinned={isPinned}
        />
        {canEdit ? (
          <EstimateHeaderVersionMenuItems
            estimateId={estimateId}
            activeVersionId={activeVersionId}
            isArchived={isArchived}
            workspaceId={workspaceId}
            workspaceSlug={workspaceSlug}
            locale={locale}
          />
        ) : null}
        {canEdit && canManualRetryAiDraft ? (
          <EstimateHeaderRetryAiMenuItem
            estimateId={estimateId}
            workspaceId={workspaceId}
            workspaceSlug={workspaceSlug}
            locale={locale}
          />
        ) : null}
        {onDownloadPdf ? (
          <EstimateHeaderPdfExportMenuItem
            versionId={activeVersionId}
            onDownloadPdf={onDownloadPdf}
            isDownloading={isPdfDownloading}
          />
        ) : null}
        {onPreviewPdf ? (
          <DropdownMenuItem
            className={headerMoreMenuInlineActionClassName}
            disabled={isPreviewLoading}
            onSelect={() => {
              onPreviewPdf();
            }}
          >
            <Eye className="size-4" />
            {t("header.actions.preview")}
          </DropdownMenuItem>
        ) : null}
        {canEdit ? (
          <EstimateHeaderDeleteVersionMenuItem
            versionCount={versions.length}
            onRequestDelete={() => setDeleteVersionOpen(true)}
          />
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
    <EstimateVersionDeleteDialog
      open={deleteVersionOpen}
      onOpenChange={setDeleteVersionOpen}
      estimateId={estimateId}
      activeVersionId={activeVersionId}
      versionNumber={activeVersionNumber}
      workspaceId={workspaceId}
      workspaceSlug={workspaceSlug}
      locale={locale}
    />
    </>
  );
}

export function EstimateHeader({
  title,
  estimateId,
  workspaceId,
  workspaceSlug,
  locale,
  versions,
  activeVersionId,
  autosaveStatus,
  workflow,
  isSending,
  onOpenSendDialog,
  rulesApplied = true,
  isPinned = false,
  canManualRetryAiDraft = false,
  canEdit = true,
  onBeforePdfExport,
  onPreviewPdf,
  isPreviewLoading = false,
  onDownloadPdf,
  isPdfDownloading = false,
}: EstimateHeaderProps) {
  const t = useTranslations("estimates");
  const [workflowDialogAction, setWorkflowDialogAction] =
    useState<EstimateWorkflowDialogAction | null>(null);
  const [renameDialogOpen, setRenameDialogOpen] = useState(false);
  const activeStatus = workflow.status;
  const isArchived = workflow.archivedAt != null;
  const headerTitle = title ?? t("editor.titleEyebrow");

  const statusBadge = (
    <EstimateHeaderStatusBadge versionStatus={activeStatus} isArchived={isArchived} />
  );

  const workflowActionProps = {
    estimateId,
    versionId: activeVersionId,
    workspaceId,
    workspaceSlug,
    locale,
    versionStatus: activeStatus,
    workflow,
    isSending,
    onOpenSendDialog,
    onOpenWorkflowDialog: setWorkflowDialogAction,
    variant: "inline" as const,
  };

  const moreMenuProps = {
    title,
    estimateId,
    workspaceId,
    workspaceSlug,
    locale,
    activeVersionId,
    activeStatus,
    isArchived,
    versions,
    workflow,
    isSending,
    onOpenSendDialog,
    onOpenWorkflowDialog: setWorkflowDialogAction,
    onOpenRenameDialog: () => setRenameDialogOpen(true),
    isPinned,
    canManualRetryAiDraft,
    canEdit,
    onBeforePdfExport,
    onPreviewPdf,
    isPreviewLoading,
    onDownloadPdf,
    isPdfDownloading,
  };

  return (
    <>
      <header className={estimateHeaderClass}>
      <div className={estimateHeaderPrimaryClass}>
        <div className="min-w-0">
          {/* The version selector next to the actions already names the version. */}
          <h1 className={estimateHeaderTitleClass}>{headerTitle}</h1>
        </div>
        <div className="estimate-header__status-desktop items-center gap-3 self-center">
          {statusBadge}
          <EstimateHeaderAutosaveIndicator autosaveStatus={autosaveStatus} />
        </div>
      </div>

      <div className={estimateHeaderMobileMetaClass}>
        {statusBadge}
        <EstimateVersionSelector
          estimateId={estimateId}
          workspaceId={workspaceId}
          versions={versions}
          activeVersionId={activeVersionId}
          locale={locale}
          workspaceSlug={workspaceSlug}
          canCreateVersion={canEdit}
        />
        <EstimateRulesIndicator
          workspaceSlug={workspaceSlug}
          locale={locale}
          rulesApplied={rulesApplied}
        />
        <EstimateHeaderMoreMenu
          {...moreMenuProps}
          trigger={
            <Button
              type="button"
              variant="outline"
              size="icon"
              className={estimateOutlineIconButtonClassName}
              aria-label={t("header.actions.more")}
            >
              <Ellipsis className="size-4" />
            </Button>
          }
        />
        <EstimateHeaderAutosaveIndicator autosaveStatus={autosaveStatus} className="ml-auto" />
      </div>

      <div className={estimateHeaderDesktopActionsClass}>
        <div className="flex min-w-0 flex-wrap items-center gap-2.5">
          {onPreviewPdf ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className={headerInlineActionButtonClassName}
              disabled={isPreviewLoading}
              onClick={() => onPreviewPdf()}
            >
              <Eye className="size-4" />
              {t("header.actions.preview")}
            </Button>
          ) : null}
          {canEdit ? <EstimateHeaderWorkflowActions {...workflowActionProps} /> : null}
          <EstimateHeaderMoreMenu
            {...moreMenuProps}
            trigger={
              <Button
                type="button"
                variant="outline"
                size="sm"
                className={estimateOutlineButtonClassName}
              >
                {t("header.actions.more")}
                <ChevronDown className="size-4" />
              </Button>
            }
          />
        </div>

        <div
          role="separator"
          aria-orientation="vertical"
          className={estimateHeaderActionsDividerClassName}
        />

        <div className="flex min-w-0 flex-wrap items-center gap-2.5">
          <EstimateRulesIndicator
            workspaceSlug={workspaceSlug}
            locale={locale}
            rulesApplied={rulesApplied}
          />

          <EstimateVersionSelector
            estimateId={estimateId}
            workspaceId={workspaceId}
            versions={versions}
            activeVersionId={activeVersionId}
            locale={locale}
            workspaceSlug={workspaceSlug}
            canCreateVersion={canEdit}
          />
        </div>
      </div>
    </header>

      {canEdit && workflowDialogAction ? (
        <EstimateWorkflowDialog
          open
          onOpenChange={(open) => {
            if (!open) {
              setWorkflowDialogAction(null);
            }
          }}
          action={workflowDialogAction}
          estimateId={estimateId}
          versionId={activeVersionId}
          workspaceId={workspaceId}
          workspaceSlug={workspaceSlug}
          locale={locale}
        />
      ) : null}

      <EstimateRenameDialog
        open={canEdit && renameDialogOpen}
        onOpenChange={setRenameDialogOpen}
        initialTitle={title}
        estimateId={estimateId}
        workspaceId={workspaceId}
        workspaceSlug={workspaceSlug}
        locale={locale}
      />
    </>
  );
}
