"use client";

import { Archive, ArchiveRestore, Ban, Undo2 } from "lucide-react";
import { useTranslations } from "next-intl";

import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import type { useRequestTriage } from "@/features/estimate-requests/hooks/use-request-triage";
import { canDeclineRequest, type RequestProgress } from "@/features/estimate-requests/lib/request-progress";

/** The decline and archive entries, shared by the list row menu and the request page menu. */
export function RequestTriageMenuItems({
  progress,
  archived,
  triage,
  onDecline,
}: {
  progress: RequestProgress;
  archived: boolean;
  triage: ReturnType<typeof useRequestTriage>;
  onDecline: () => void;
}) {
  const t = useTranslations("requests.triage");

  return (
    <>
      {progress === "DECLINED" ? (
        <DropdownMenuItem className="gap-2" disabled={triage.isPending} onSelect={triage.restore}>
          <Undo2 className="size-4" />
          {t("restore")}
        </DropdownMenuItem>
      ) : null}
      {canDeclineRequest(progress) ? (
        <DropdownMenuItem className="gap-2" disabled={triage.isPending} onSelect={onDecline}>
          <Ban className="size-4" />
          {t("decline")}
        </DropdownMenuItem>
      ) : null}
      {archived ? (
        <DropdownMenuItem className="gap-2" disabled={triage.isPending} onSelect={triage.unarchive}>
          <ArchiveRestore className="size-4" />
          {t("unarchive")}
        </DropdownMenuItem>
      ) : (
        <DropdownMenuItem className="gap-2" disabled={triage.isPending} onSelect={triage.archive}>
          <Archive className="size-4" />
          {t("archive")}
        </DropdownMenuItem>
      )}
    </>
  );
}
