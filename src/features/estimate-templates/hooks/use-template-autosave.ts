"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { SAVED_DISPLAY_MS } from "@/features/estimates/lib/estimate-layout-config";
import {
  createTemplateAutosaveController,
  TEMPLATE_AUTOSAVE_DEBOUNCE_MS,
  type TemplateAutoSaveStatus,
  type TemplateAutosaveController,
} from "@/features/estimate-templates/hooks/template-autosave-controller";

export type { TemplateAutoSaveStatus };

export function useTemplateAutosave({
  enabled,
  canSave,
  getCanSave,
  onSave,
}: {
  enabled: boolean;
  canSave: boolean;
  /** When provided, evaluated at save time instead of the render-time `canSave` flag. */
  getCanSave?: () => boolean;
  onSave: () => Promise<boolean>;
}) {
  const [status, setStatus] = useState<TemplateAutoSaveStatus>("idle");
  const latestRef = useRef({ enabled, canSave, getCanSave, onSave });
  const controllerRef = useRef<TemplateAutosaveController | null>(null);

  useEffect(() => {
    latestRef.current = { enabled, canSave, getCanSave, onSave };
  }, [enabled, canSave, getCanSave, onSave]);

  const ensureController = useCallback(() => {
    if (controllerRef.current == null) {
      controllerRef.current = createTemplateAutosaveController({
        debounceMs: TEMPLATE_AUTOSAVE_DEBOUNCE_MS,
        isEnabled: () => latestRef.current.enabled,
        isSavable: () => latestRef.current.getCanSave?.() ?? latestRef.current.canSave,
        save: () => latestRef.current.onSave(),
        onStatus: setStatus,
      });
    }
    return controllerRef.current;
  }, []);

  const scheduleSave = useCallback(() => {
    ensureController().scheduleSave();
  }, [ensureController]);

  const saveNow = useCallback(() => {
    return ensureController().saveNow();
  }, [ensureController]);

  useEffect(() => {
    const controller = ensureController();
    const flush = () => {
      void controller.flushPending();
    };
    const onPageHide = () => flush();
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        flush();
      }
    };

    window.addEventListener("pagehide", onPageHide);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pagehide", onPageHide);
      document.removeEventListener("visibilitychange", onVisibility);
      flush();
    };
  }, [ensureController]);

  useEffect(() => {
    if (status !== "saved") return;
    const timer = setTimeout(() => setStatus("idle"), SAVED_DISPLAY_MS);
    return () => clearTimeout(timer);
  }, [status]);

  return { status, scheduleSave, saveNow };
}
