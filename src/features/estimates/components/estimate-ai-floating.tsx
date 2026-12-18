"use client";

import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { Bot, X } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { EstimateAiPanel, type EstimateAiPanelProps } from "./estimate-ai-panel";

type EstimateAiFloatingProps = Omit<EstimateAiPanelProps, "variant" | "onClose"> & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Hide the FAB while another overlay is active (e.g. mobile position edit sheet). */
  hideTrigger?: boolean;
  /** Hide the entire floating AI (FAB + panel) while a higher overlay is active (e.g. PDF preview). */
  suppressed?: boolean;
};

/** Below Tailwind `sm` the panel covers the whole screen. Keep in sync with the `max-sm:` classes. */
const PHONE_QUERY = "(max-width: 639.98px)";

const subscribeNever = () => () => {};

export function EstimateAiFloating({
  open,
  onOpenChange,
  hideTrigger = false,
  suppressed = false,
  ...panelProps
}: EstimateAiFloatingProps) {
  const t = useTranslations("estimates");
  const isClient = useSyncExternalStore(
    subscribeNever,
    () => true,
    () => false,
  );

  const onOpenChangeRef = useRef(onOpenChange);
  useEffect(() => {
    onOpenChangeRef.current = onOpenChange;
  }, [onOpenChange]);

  const visible = open && !suppressed;

  // Declared before the history effect: React runs unmount cleanups in declaration order.
  const mountedRef = useRef(false);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  /**
   * Full screen on phones: "back" should close the assistant, not leave the estimate, so opening
   * it pushes a history entry for the same URL. Tracked in a ref: Next.js rewrites
   * `history.state` on router updates, so a marker stored there does not survive.
   */
  const pushedEntryRef = useRef(false);
  useEffect(() => {
    if (!visible || !window.matchMedia(PHONE_QUERY).matches) return;
    if (!pushedEntryRef.current) {
      // Next.js copies its router state into the new entry, so going back to the previous one is a no-op.
      window.history.pushState(null, "");
      pushedEntryRef.current = true;
    }
    const onPopState = () => {
      if (!pushedEntryRef.current) return;
      // The browser has already left the entry.
      pushedEntryRef.current = false;
      onOpenChangeRef.current(false);
    };
    window.addEventListener("popstate", onPopState);
    return () => {
      window.removeEventListener("popstate", onPopState);
      // Closed by the editor (not by back or the close button): drop the entry pushed on open.
      // Skipped on unmount, where a navigation may already own the top entry.
      if (mountedRef.current && pushedEntryRef.current) {
        pushedEntryRef.current = false;
        window.history.back();
      }
    };
  }, [visible]);

  const close = useCallback(() => {
    if (pushedEntryRef.current) {
      // Pops the entry pushed on open; the popstate listener closes the panel.
      window.history.back();
      return;
    }
    onOpenChange(false);
  }, [onOpenChange]);

  useEffect(() => {
    if (!visible) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) close();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [close, visible]);

  const ui = (
    <div data-estimate-ai-floating className="pointer-events-none">
      {open ? (
        <button
          type="button"
          className="pointer-events-auto fixed inset-0 z-[60] bg-black/25 backdrop-blur-[1px] max-sm:hidden dark:bg-black/45"
          aria-label={t("editor.closeAi")}
          onClick={close}
        />
      ) : null}

      {open ? (
        <div
          id="estimate-ai-floating-dialog"
          className={cn(
            "estimate-ai-floating-panel pointer-events-auto fixed z-[70] flex flex-col",
            // Phone: the whole screen down to the keyboard (dvh shrinks with it on Android,
            // --keyboard-inset covers browsers that only shrink the visual viewport).
            "inset-x-0 top-0 h-[calc(100dvh_-_var(--keyboard-inset,0px))] animate-in fade-in-0 slide-in-from-bottom-4 duration-200",
            // Tablet: a card above the FAB.
            "sm:inset-x-auto sm:top-auto sm:right-4 sm:bottom-20 sm:h-auto sm:w-[min(22rem,calc(100vw-2rem))] sm:max-w-[calc(100vw-2rem)]",
            // With the keyboard open the FAB is hidden, so the card takes the space right above the keyboard.
            "sm:keyboard-open:bottom-[calc(0.5rem_+_var(--keyboard-inset,0px))]",
          )}
          role="dialog"
          aria-modal="true"
          aria-label={t("editor.aiAssistant")}
        >
          <EstimateAiPanel
            {...panelProps}
            variant="floating"
            onClose={close}
            className="estimate-ai-panel--floating max-sm:h-full sm:max-h-[min(70dvh,calc(100dvh-6rem))] sm:shadow-xl sm:keyboard-open:max-h-[calc(100dvh_-_1rem_-_var(--keyboard-inset,0px))]"
          />
        </div>
      ) : null}

      {hideTrigger ? null : (
        <Button
          type="button"
          size="icon"
          aria-expanded={open}
          aria-controls={open ? "estimate-ai-floating-dialog" : undefined}
          aria-label={open ? t("editor.closeAi") : t("editor.aiAssistant")}
          className={cn(
            "pointer-events-auto fixed bottom-4 right-4 z-[70] size-14 rounded-full shadow-lg keyboard-open:hidden",
            "bg-primary text-primary-foreground hover:bg-primary/90",
            // On phones the open panel has its own close button and the FAB would cover the composer.
            open && "ring-2 ring-ring ring-offset-2 ring-offset-background max-sm:hidden",
          )}
          onClick={() => (open ? close() : onOpenChange(true))}
        >
          {open ? <X className="size-6" /> : <Bot className="size-6" />}
        </Button>
      )}
    </div>
  );

  if (!isClient || suppressed) return null;
  return createPortal(ui, document.body);
}
