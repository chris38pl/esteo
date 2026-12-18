"use client";

import { useTransition } from "react";
import { useTranslations } from "next-intl";

import { appToast } from "@/components/ui/app-toast";
import { EstimateConfirmDeleteDialog } from "@/features/estimates/components/estimate-confirm-delete-dialog";
import { deleteEstimateTemplateAction } from "@/features/workspace-configuration/server/actions";
import type { Locale } from "@/lib/locale";

/** Asks before deleting an estimate template, then deletes it. */
export function TemplateDeleteDialog({
  open,
  onOpenChange,
  templateId,
  templateName,
  isDefault,
  workspaceId,
  workspaceSlug,
  locale,
  onDeleted,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  templateId: string | null;
  templateName: string;
  isDefault: boolean;
  workspaceId: string;
  workspaceSlug: string;
  locale: Locale;
  onDeleted: () => void;
}) {
  const t = useTranslations("workspaces.configuration.templates.deleteDialog");
  const tToast = useTranslations("workspaces.configuration.templates.toast");
  const [isPending, startTransition] = useTransition();
  const name = templateName.trim();

  function handleConfirm() {
    if (!templateId) return;

    startTransition(async () => {
      const result = await deleteEstimateTemplateAction(
        { workspaceId, workspaceSlug, templateId },
        locale,
      );
      if (!result.success) {
        appToast.error(result.error);
        return;
      }
      appToast.success(tToast("deleted"));
      onOpenChange(false);
      onDeleted();
    });
  }

  return (
    <EstimateConfirmDeleteDialog
      open={open}
      onOpenChange={onOpenChange}
      title={name ? t("titleWithName", { name }) : t("title")}
      description={isDefault ? t("descriptionDefault") : t("description")}
      confirmLabel={t("confirm")}
      onConfirm={handleConfirm}
      isPending={isPending}
    />
  );
}
