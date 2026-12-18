"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, FileText } from "lucide-react";
import { useTranslations } from "next-intl";

import { getRequestAttachmentUrlsAction } from "@/features/estimate-requests/server/request-attachment-actions";
import type { WorkspaceRequestDetail } from "@/features/estimate-requests/server/workspace-requests";
import type { Locale } from "@/lib/locale";

/** Signed links live 15 minutes; renew them before that while the page stays open. */
const URL_REFRESH_MS = 10 * 60 * 1000;

function formatFileSize(bytes: number, locale: Locale): string {
  const megabytes = bytes / (1024 * 1024);
  const formatter = new Intl.NumberFormat(locale === "pl" ? "pl-PL" : "en-US", {
    maximumFractionDigits: megabytes >= 10 ? 0 : 1,
  });
  return megabytes >= 1
    ? `${formatter.format(megabytes)} MB`
    : `${formatter.format(Math.max(1, bytes / 1024))} kB`;
}

export function RequestAttachmentsGallery({
  requestId,
  workspaceId,
  locale,
  attachments,
  failedAttachments,
}: {
  requestId: string;
  workspaceId: string;
  locale: Locale;
  attachments: WorkspaceRequestDetail["attachments"];
  failedAttachments: WorkspaceRequestDetail["failedAttachments"];
}) {
  const t = useTranslations("requests");
  const [urls, setUrls] = useState<Record<string, string> | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [brokenImageIds, setBrokenImageIds] = useState<string[]>([]);

  useEffect(() => {
    if (attachments.length === 0) return;
    let cancelled = false;

    const load = async () => {
      const result = await getRequestAttachmentUrlsAction({ requestId, workspaceId, locale });
      if (cancelled) return;
      if (result.success) {
        setUrls(result.data.urls);
        setLoadFailed(false);
      } else {
        setLoadFailed(true);
      }
    };

    void load();
    const timer = setInterval(() => void load(), URL_REFRESH_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [attachments.length, requestId, workspaceId, locale]);

  const images = attachments.filter((file) => file.attachmentType === "IMAGE");
  const documents = attachments.filter((file) => file.attachmentType !== "IMAGE");

  return (
    <div className="space-y-4 px-5 py-4">
      {failedAttachments.length > 0 ? (
        <div className="flex gap-2.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2.5 text-sm text-amber-800 dark:text-amber-300">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <div className="min-w-0">
            <p>{t("detail.failedUploads", { count: failedAttachments.length })}</p>
            <p className="mt-1 truncate text-xs opacity-80">
              {failedAttachments.map((file) => file.originalFileName).join(", ")}
            </p>
          </div>
        </div>
      ) : null}

      {loadFailed ? (
        <p className="text-sm text-destructive">{t("detail.attachmentsError")}</p>
      ) : null}

      {images.length > 0 ? (
        <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {images.map((file) => {
            const url = urls?.[file.id];
            const broken = brokenImageIds.includes(file.id);
            return (
              <li key={file.id} className="aspect-square overflow-hidden rounded-lg bg-muted/40">
                {url && !broken ? (
                  <a
                    href={url}
                    target="_blank"
                    rel="noreferrer"
                    className="block size-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-inset"
                    aria-label={t("detail.attachmentOpen", { name: file.originalFileName })}
                    title={file.originalFileName}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={url}
                      alt={file.originalFileName}
                      loading="lazy"
                      className="size-full object-cover transition-transform hover:scale-[1.03]"
                      onError={() => setBrokenImageIds((ids) => [...ids, file.id])}
                    />
                  </a>
                ) : (
                  <div
                    className={
                      urls === null && !loadFailed
                        ? "size-full animate-pulse"
                        : "flex size-full items-center justify-center text-muted-foreground"
                    }
                    title={file.originalFileName}
                  >
                    {urls === null && !loadFailed ? null : <FileText className="size-6" aria-hidden />}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      ) : null}

      {documents.length > 0 ? (
        <ul className="space-y-1.5">
          {documents.map((file) => {
            const url = urls?.[file.id];
            const label = (
              <>
                <FileText className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                <span className="min-w-0 flex-1 truncate">{file.originalFileName}</span>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {formatFileSize(file.fileSizeBytes, locale)}
                </span>
              </>
            );
            return (
              <li key={file.id}>
                {url ? (
                  <a
                    href={url}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm text-primary hover:bg-muted/40"
                  >
                    {label}
                  </a>
                ) : (
                  <div className="flex items-center gap-2 px-2 py-1.5 text-sm">{label}</div>
                )}
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
