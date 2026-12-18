"use client";

import { useTranslations } from "next-intl";
import { Download, ExternalLink, Loader2, Send } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useEstimateMobileLayout } from "@/features/estimates/hooks/use-estimate-mobile-layout";
import {
  createMobileDismissGuardedOpenChange,
  getMobileSheetOutsideDismissHandlers,
  useIgnoreInitialOutsideDismiss,
} from "@/features/estimates/hooks/use-mobile-outside-dismiss-guard";
import { downloadEstimatePdfFile } from "@/features/estimates/lib/fetch-estimate-pdf-blob-url";

export type EstimatePdfPreviewDialogState =
  | { status: "closed" }
  | { status: "loading" }
  | {
      status: "ready";
      blobUrl: string;
      fileName: string;
      viewerTitle: string;
    }
  | { status: "error"; message: string };

interface EstimatePdfPreviewDialogProps {
  state: EstimatePdfPreviewDialogState;
  onOpenChange: (open: boolean) => void;
  /** Shown while the version can still be sent: closes the preview and opens the send form. */
  onSend?: () => void;
}

export function EstimatePdfPreviewDialog({
  state,
  onOpenChange,
  onSend,
}: EstimatePdfPreviewDialogProps) {
  const t = useTranslations("estimates");
  const isMobile = useEstimateMobileLayout();
  const isOpen = state.status !== "closed";
  const ignoreOutsideDismissRef = useIgnoreInitialOutsideDismiss(isOpen && isMobile);

  const handleOpenChange = createMobileDismissGuardedOpenChange(
    ignoreOutsideDismissRef,
    (open) => {
      if (!open) {
        onOpenChange(false);
      }
    },
  );

  const dialogOutsideHandlers = isMobile
    ? getMobileSheetOutsideDismissHandlers(ignoreOutsideDismissRef)
    : {};

  function handleClose() {
    handleOpenChange(false);
  }

  function handleDownload() {
    if (state.status !== "ready") {
      return;
    }

    downloadEstimatePdfFile(state.blobUrl, state.fileName);
  }

  function handleOpenPdf() {
    if (state.status !== "ready") {
      return;
    }

    window.open(state.blobUrl, "_blank", "noopener,noreferrer");
  }

  return (
    <Dialog open={isOpen} onOpenChange={handleOpenChange}>
      <DialogContent
        showCloseButton={state.status !== "loading"}
        className="flex h-[min(90dvh,56rem)] max-w-[min(96vw,64rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-[min(96vw,64rem)]"
        {...dialogOutsideHandlers}
      >
        <DialogHeader className="shrink-0 border-b border-border/60 px-5 py-4 text-left">
          <DialogTitle>
            {state.status === "ready"
              ? state.viewerTitle
              : t("editor.pdfPreview.title")}
          </DialogTitle>
          <DialogDescription>
            {state.status === "loading"
              ? t("editor.pdfPreview.loadingHint")
              : state.status === "error"
                ? state.message
                : isMobile && state.status === "ready"
                  ? t("editor.pdfPreview.mobileHint")
                  : t("editor.pdfPreview.description")}
          </DialogDescription>
        </DialogHeader>

        <div className="relative min-h-0 flex-1 bg-muted/20">
          {state.status === "loading" ? (
            <div className="flex h-full min-h-[20rem] flex-col items-center justify-center gap-3 px-6 text-center">
              <Loader2 className="size-8 animate-spin text-primary" />
              <p className="text-sm font-medium text-foreground">
                {t("editor.pdfPreview.loading")}
              </p>
              <p className="text-xs text-muted-foreground">
                {t("editor.pdfPreview.loadingHint")}
              </p>
            </div>
          ) : null}

          {state.status === "error" ? (
            <div className="flex h-full min-h-[12rem] items-center justify-center px-6 text-center text-sm text-destructive">
              {state.message}
            </div>
          ) : null}

          {state.status === "ready" && isMobile ? (
            <div className="flex h-full min-h-[16rem] flex-col items-center justify-center gap-4 px-6 text-center">
              <p className="max-w-sm text-sm text-muted-foreground">
                {t("editor.pdfPreview.mobileHint")}
              </p>
              <Button type="button" size="lg" onClick={handleOpenPdf}>
                <ExternalLink className="size-4" />
                {t("editor.pdfPreview.open")}
              </Button>
            </div>
          ) : null}

          {state.status === "ready" && !isMobile ? (
            <iframe
              src={state.blobUrl}
              title={state.viewerTitle}
              className="absolute inset-0 size-full border-0 bg-background"
            />
          ) : null}
        </div>

        {state.status === "ready" ? (
          <DialogFooter
            className={
              isMobile
                ? "shrink-0 border-t border-border/60 px-5 py-4"
                : "shrink-0 border-t border-border/60 px-5 py-4 sm:justify-between"
            }
          >
            {isMobile ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  className="w-full"
                  onClick={handleClose}
                >
                  {t("editor.pdfPreview.close")}
                </Button>
                <Button
                  type="button"
                  variant={onSend ? "outline" : "default"}
                  className="w-full"
                  onClick={handleDownload}
                >
                  <Download className="size-4" />
                  {t("editor.pdfPreview.download")}
                </Button>
                {onSend ? (
                  <Button type="button" className="w-full" onClick={onSend}>
                    <Send className="size-4" />
                    {t("editor.pdfPreview.send")}
                  </Button>
                ) : null}
              </>
            ) : (
              <>
                <Button type="button" variant="outline" onClick={handleClose}>
                  {t("editor.pdfPreview.close")}
                </Button>
                <div className="flex flex-wrap justify-end gap-2">
                  <Button
                    type="button"
                    variant={onSend ? "outline" : "default"}
                    onClick={handleDownload}
                  >
                    <Download className="size-4" />
                    {t("editor.pdfPreview.download")}
                  </Button>
                  {onSend ? (
                    <Button type="button" onClick={onSend}>
                      <Send className="size-4" />
                      {t("editor.pdfPreview.send")}
                    </Button>
                  ) : null}
                </div>
              </>
            )}
          </DialogFooter>
        ) : null}

        {state.status === "error" ? (
          <DialogFooter className="shrink-0 border-t border-border/60 px-5 py-4">
            <Button type="button" variant="outline" onClick={handleClose}>
              {t("editor.pdfPreview.close")}
            </Button>
          </DialogFooter>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
