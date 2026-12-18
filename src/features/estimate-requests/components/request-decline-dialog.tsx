"use client";

import { useTranslations } from "next-intl";
import { useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { DECLINE_REASON_MAX_LENGTH } from "@/features/estimate-requests/schemas/request-triage";

export function RequestDeclineDialog({
  open,
  onOpenChange,
  isPending,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  isPending: boolean;
  onSubmit: (input: { reason: string; archive: boolean }) => void;
}) {
  const t = useTranslations("requests.triage.dialog");
  const reasonId = useId();
  const archiveId = useId();
  const [reason, setReason] = useState("");
  const [archive, setArchive] = useState(true);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md rounded-2xl">
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription>{t("description")}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor={reasonId}>{t("reasonLabel")}</Label>
            <Textarea
              id={reasonId}
              value={reason}
              maxLength={DECLINE_REASON_MAX_LENGTH}
              placeholder={t("reasonPlaceholder")}
              onChange={(event) => setReason(event.target.value)}
            />
          </div>
          <div className="flex items-start gap-2.5">
            <Checkbox
              id={archiveId}
              className="mt-0.5"
              checked={archive}
              onCheckedChange={(checked) => setArchive(checked === true)}
            />
            <Label htmlFor={archiveId} className="text-sm leading-snug font-normal">
              {t("archiveLabel")}
            </Label>
          </div>
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={isPending}
            onClick={() => onOpenChange(false)}
          >
            {t("cancel")}
          </Button>
          <Button type="button" disabled={isPending} onClick={() => onSubmit({ reason, archive })}>
            {isPending ? t("submitting") : t("submit")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
