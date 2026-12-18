"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useCallback, useTransition } from "react";

import { appToast, type AppToastAction } from "@/components/ui/app-toast";
import {
  declineRequestAction,
  restoreRequestAction,
  setRequestArchivedAction,
  type RequestTriageResult,
} from "@/features/estimate-requests/server/workspace-request-actions";
import type { Locale } from "@/lib/locale";

/** Declining and archiving a request, each with a toast that can take it back. */
export function useRequestTriage(target: {
  requestId: string;
  workspaceId: string;
  workspaceSlug: string;
  locale: Locale;
}) {
  const t = useTranslations("requests.triage");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const { requestId, workspaceId, workspaceSlug, locale } = target;

  const run = useCallback(
    (
      action: () => Promise<RequestTriageResult>,
      successMessage: string,
      options?: { undo?: () => void; onSuccess?: () => void },
    ) => {
      startTransition(async () => {
        const result = await action().catch(
          (): RequestTriageResult => ({ success: false, code: "UNKNOWN" }),
        );

        if (!result.success) {
          appToast.error(t(`errors.${result.code}`));
          return;
        }

        const undoAction: AppToastAction | undefined = options?.undo
          ? { label: t("undo"), onClick: options.undo }
          : undefined;
        appToast.success(successMessage, { primaryAction: undoAction });
        options?.onSuccess?.();
        router.refresh();
      });
    },
    [router, t],
  );

  const restore = useCallback(() => {
    run(
      () => restoreRequestAction({ requestId, workspaceId, workspaceSlug, locale }),
      t("restored"),
    );
  }, [locale, requestId, run, t, workspaceId, workspaceSlug]);

  const unarchive = useCallback(() => {
    run(
      () =>
        setRequestArchivedAction({
          requestId,
          workspaceId,
          workspaceSlug,
          locale,
          archived: false,
        }),
      t("unarchived"),
    );
  }, [locale, requestId, run, t, workspaceId, workspaceSlug]);

  const archive = useCallback(() => {
    run(
      () =>
        setRequestArchivedAction({ requestId, workspaceId, workspaceSlug, locale, archived: true }),
      t("archived"),
      { undo: unarchive },
    );
  }, [locale, requestId, run, t, unarchive, workspaceId, workspaceSlug]);

  const decline = useCallback(
    (input: { reason: string; archive: boolean }, onSuccess: () => void) => {
      run(
        () => declineRequestAction({ requestId, workspaceId, workspaceSlug, locale, ...input }),
        input.archive ? t("declinedAndArchived") : t("declined"),
        { undo: restore, onSuccess },
      );
    },
    [locale, requestId, restore, run, t, workspaceId, workspaceSlug],
  );

  return { isPending, decline, restore, archive, unarchive };
}
