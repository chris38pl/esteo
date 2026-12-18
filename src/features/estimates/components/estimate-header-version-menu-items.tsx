"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Archive, ArchiveRestore, Trash2 } from "lucide-react";
import { useTransition } from "react";

import { appToast } from "@/components/ui/app-toast";
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import {
  archiveEstimateVersionAction,
  deleteEstimateVersionAction,
  unarchiveEstimateVersionAction,
} from "@/features/estimates/server/actions";
import type { Locale } from "@/lib/locale";
import { estimateHeaderMoreMenuPinActionClass } from "@/features/estimates/lib/estimate-header-layout";
import { cn } from "@/lib/utils";

import { EstimateConfirmDeleteDialog } from "./estimate-confirm-delete-dialog";

export function EstimateHeaderVersionMenuItems({
  estimateId,
  activeVersionId,
  isArchived,
  workspaceId,
  workspaceSlug,
  locale,
}: {
  estimateId: string;
  activeVersionId: string;
  isArchived: boolean;
  workspaceId: string;
  workspaceSlug: string;
  locale: Locale;
}) {
  const t = useTranslations("estimates");
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <>
      {isArchived ? (
        <DropdownMenuItem
          className={cn("gap-2", estimateHeaderMoreMenuPinActionClass)}
          disabled={pending}
          onSelect={() => {
            startTransition(async () => {
              const result = await unarchiveEstimateVersionAction({
                estimateId,
                versionId: activeVersionId,
                workspaceId,
                workspaceSlug,
                locale,
              });
              if (result.success) {
                router.refresh();
              } else {
                appToast.error(t("header.actions.versionActionError"));
              }
            });
          }}
        >
          <ArchiveRestore className="size-4" />
          {t("header.actions.unarchiveVersion")}
        </DropdownMenuItem>
      ) : (
        <DropdownMenuItem
          className={cn("gap-2", estimateHeaderMoreMenuPinActionClass)}
          disabled={pending}
          onSelect={() => {
            startTransition(async () => {
              const result = await archiveEstimateVersionAction({
                estimateId,
                versionId: activeVersionId,
                workspaceId,
                workspaceSlug,
                locale,
              });
              if (result.success) {
                router.refresh();
              } else {
                appToast.error(t("header.actions.versionActionError"));
              }
            });
          }}
        >
          <Archive className="size-4" />
          {t("header.actions.archiveVersion")}
        </DropdownMenuItem>
      )}
    </>
  );
}

/** Destructive, so it sits last in the menu, after a separator. */
export function EstimateHeaderDeleteVersionMenuItem({
  versionCount,
  onRequestDelete,
}: {
  versionCount: number;
  /** Opens the delete confirmation; it lives outside the menu so closing the menu keeps it open. */
  onRequestDelete: () => void;
}) {
  const t = useTranslations("estimates");
  const canDelete = versionCount > 1;

  return (
    <>
      <DropdownMenuSeparator />
      <DropdownMenuItem
        variant="destructive"
        className={cn("gap-2", estimateHeaderMoreMenuPinActionClass)}
        disabled={!canDelete}
        onSelect={() => {
          if (canDelete) {
            onRequestDelete();
          }
        }}
      >
        <Trash2 className="size-4" />
        {t("header.actions.deleteVersion")}
      </DropdownMenuItem>
    </>
  );
}

/** Confirms and performs a hard delete of the active version. */
export function EstimateVersionDeleteDialog({
  open,
  onOpenChange,
  estimateId,
  activeVersionId,
  versionNumber,
  workspaceId,
  workspaceSlug,
  locale,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  estimateId: string;
  activeVersionId: string;
  versionNumber: number | null;
  workspaceId: string;
  workspaceSlug: string;
  locale: Locale;
}) {
  const t = useTranslations("estimates");
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function handleConfirm() {
    startTransition(async () => {
      const result = await deleteEstimateVersionAction({
        estimateId,
        versionId: activeVersionId,
        workspaceId,
        workspaceSlug,
        locale,
      });
      if (!result.success) {
        appToast.error(t("header.actions.versionActionError"));
        return;
      }

      onOpenChange(false);
      router.replace(
        `/${locale}/dashboard/${workspaceSlug}/estimates/${estimateId}?v=${result.data.redirectVersionNumber}`,
      );
    });
  }

  return (
    <EstimateConfirmDeleteDialog
      open={open}
      onOpenChange={onOpenChange}
      title={
        versionNumber != null
          ? t("confirmDelete.versionTitle", { number: versionNumber })
          : t("header.actions.deleteVersion")
      }
      description={t("confirmDelete.versionDescription")}
      confirmLabel={t("header.actions.deleteVersion")}
      onConfirm={handleConfirm}
      isPending={pending}
    />
  );
}
