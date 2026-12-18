"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { SAVED_DISPLAY_MS } from "@/features/estimates/lib/estimate-layout-config";
import {
  autoSaveAction,
  getVersionUpdatedAtAction,
} from "@/features/estimates/server/actions";
import type { AutoSaveData } from "@/features/estimates/server/repository";

/**
 * - `pending`: edits are waiting for the debounce and are not on the server yet.
 * - `conflict`: someone else (another tab, user or job) saved this version; saving stops
 *   until the editor applies the server state again.
 */
export type AutoSaveStatus = "idle" | "pending" | "saving" | "saved" | "error" | "conflict";

export interface UseEstimateAutosaveOptions {
  versionId: string;
  workspaceId: string;
  initialUpdatedAt: string;
  locale?: string;
  enabled?: boolean;
  onPersistStart?: () => void;
  onPersisted?: (updatedAt: string, meta: { isQueueIdle: boolean }) => void;
  onPersistError?: () => void;
}

export interface UseEstimateAutosaveReturn {
  status: AutoSaveStatus;
  save: (data: AutoSaveData) => void;
  onBlur: (data: AutoSaveData) => Promise<void>;
  isQueueIdle: () => boolean;
}

const DEBOUNCE_MS = 3000;
/** How many version timestamps this tab remembers as its own (see `knownUpdatedAtsRef`). */
const KNOWN_UPDATED_AT_LIMIT = 50;

export function useEstimateAutosave({
  versionId,
  workspaceId,
  initialUpdatedAt,
  locale = "pl",
  enabled = true,
  onPersistStart,
  onPersisted,
  onPersistError,
}: UseEstimateAutosaveOptions): UseEstimateAutosaveReturn {
  const [status, setStatus] = useState<AutoSaveStatus>("idle");
  const updatedAtRef = useRef<string>(initialUpdatedAt);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingDataRef = useRef<AutoSaveData | null>(null);
  const queuedPayloadRef = useRef<AutoSaveData | null>(null);
  const persistInFlightRef = useRef(false);
  const drainPromiseRef = useRef<Promise<void> | null>(null);
  const statusRef = useRef<AutoSaveStatus>("idle");
  /** True from the first edit until a save lands with nothing newer waiting. */
  const hasUnsavedChangesRef = useRef(false);
  /**
   * Version timestamps whose content this tab already has: its own saves and the
   * server states the editor applied. A conflict against one of these is caused by
   * this tab (a stale ref), so retrying is safe. Any other timestamp means somebody
   * else changed the version, and retrying would overwrite their work.
   */
  const knownUpdatedAtsRef = useRef<Set<string>>(new Set([initialUpdatedAt]));

  const rememberUpdatedAt = useCallback((updatedAt: string) => {
    const known = knownUpdatedAtsRef.current;
    known.delete(updatedAt);
    known.add(updatedAt);
    if (known.size > KNOWN_UPDATED_AT_LIMIT) {
      const oldest = known.values().next().value;
      if (oldest !== undefined) {
        known.delete(oldest);
      }
    }
  }, []);

  useEffect(() => {
    rememberUpdatedAt(initialUpdatedAt);

    if (!persistInFlightRef.current) {
      updatedAtRef.current = initialUpdatedAt;
    }

    // The editor applied a newer server state (e.g. after "Odśwież" on the conflict
    // banner), so local content is based on it again and saving can resume.
    if (statusRef.current === "conflict") {
      statusRef.current = "idle";
      setStatus("idle");
    }
  }, [initialUpdatedAt, rememberUpdatedAt]);

  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  const isQueueIdle = useCallback(() => {
    return (
      !persistInFlightRef.current &&
      queuedPayloadRef.current === null &&
      debounceTimerRef.current === null
    );
  }, []);

  const persistOnce = useCallback(
    async (data: AutoSaveData, allowConflictRetry: boolean): Promise<"success" | "conflict" | "error"> => {
      const result = await autoSaveAction({
        versionId,
        workspaceId,
        data,
        expectedUpdatedAt: updatedAtRef.current,
        locale: locale as "pl" | "en",
      });

      if (!result.success) {
        return "error";
      }

      if (!result.data.conflict) {
        updatedAtRef.current = result.data.updatedAt;
        rememberUpdatedAt(result.data.updatedAt);
        return "success";
      }

      if (!allowConflictRetry) {
        return "conflict";
      }

      const fresh = await getVersionUpdatedAtAction({
        versionId,
        workspaceId,
        locale: locale as "pl" | "en",
      });

      if (!fresh.success) {
        return "conflict";
      }

      if (!knownUpdatedAtsRef.current.has(fresh.data.updatedAt)) {
        // Somebody else saved this version. Do not overwrite their changes.
        return "conflict";
      }

      updatedAtRef.current = fresh.data.updatedAt;

      const retry = await autoSaveAction({
        versionId,
        workspaceId,
        data,
        expectedUpdatedAt: updatedAtRef.current,
        locale: locale as "pl" | "en",
      });

      if (!retry.success) {
        return "error";
      }

      if (retry.data.conflict) {
        return "conflict";
      }

      updatedAtRef.current = retry.data.updatedAt;
      rememberUpdatedAt(retry.data.updatedAt);
      return "success";
    },
    [versionId, workspaceId, locale, rememberUpdatedAt],
  );

  const drainPersistQueue = useCallback(async (): Promise<void> => {
    if (persistInFlightRef.current) {
      return drainPromiseRef.current ?? Promise.resolve();
    }

    if (!enabled || statusRef.current === "conflict") {
      return Promise.resolve();
    }

    persistInFlightRef.current = true;
    onPersistStart?.();
    setStatus("saving");

    const run = async () => {
      let completedSuccessfully = false;

      try {
        while (queuedPayloadRef.current) {
          const data = queuedPayloadRef.current;
          queuedPayloadRef.current = null;

          const outcome = await persistOnce(data, true);

          if (outcome === "error") {
            setStatus("error");
            onPersistError?.();
            return;
          }

          if (outcome === "conflict") {
            statusRef.current = "conflict";
            setStatus("conflict");
            onPersistError?.();
            return;
          }
        }

        if (debounceTimerRef.current !== null) {
          // Newer edits arrived while this save ran; they are still waiting.
          setStatus("pending");
        } else {
          hasUnsavedChangesRef.current = false;
          setStatus("saved");
        }
        completedSuccessfully = true;
      } catch {
        setStatus("error");
        onPersistError?.();
      } finally {
        persistInFlightRef.current = false;
        drainPromiseRef.current = null;

        if (queuedPayloadRef.current && statusRef.current !== "conflict") {
          void drainPersistQueue();
        } else if (completedSuccessfully) {
          onPersisted?.(updatedAtRef.current, {
            isQueueIdle: debounceTimerRef.current === null,
          });
        }
      }
    };

    drainPromiseRef.current = run();
    return drainPromiseRef.current;
  }, [enabled, onPersistStart, onPersisted, onPersistError, persistOnce]);

  const enqueuePersist = useCallback(
    (data: AutoSaveData): Promise<void> => {
      if (!enabled || statusRef.current === "conflict") {
        return Promise.resolve();
      }

      queuedPayloadRef.current = data;
      return drainPersistQueue();
    },
    [enabled, drainPersistQueue],
  );

  /** Saves edits that are still waiting for the debounce, right now. */
  const flushPending = useCallback((): Promise<void> => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }

    const latest = pendingDataRef.current;
    pendingDataRef.current = null;
    if (!latest) {
      return drainPromiseRef.current ?? Promise.resolve();
    }

    return enqueuePersist(latest);
  }, [enqueuePersist]);

  const onBlur = useCallback(
    (data: AutoSaveData) => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      pendingDataRef.current = null;
      if (enabled && statusRef.current !== "conflict") {
        hasUnsavedChangesRef.current = true;
      }
      return enqueuePersist(data);
    },
    [enabled, enqueuePersist],
  );

  const save = useCallback(
    (data: AutoSaveData) => {
      if (!enabled || statusRef.current === "conflict") return;

      pendingDataRef.current = data;
      hasUnsavedChangesRef.current = true;

      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }

      if (!persistInFlightRef.current) {
        setStatus("pending");
      }

      debounceTimerRef.current = setTimeout(() => {
        debounceTimerRef.current = null;
        const latest = pendingDataRef.current;
        pendingDataRef.current = null;
        if (latest) {
          void enqueuePersist(latest);
        }
      }, DEBOUNCE_MS);
    },
    [enabled, enqueuePersist],
  );

  // Edits must not be lost when the user leaves: save what is waiting when the
  // editor unmounts (client-side navigation), when the tab is hidden or closed, and
  // ask the browser to confirm leaving while something is still unsaved.
  const flushPendingRef = useRef(flushPending);
  useEffect(() => {
    flushPendingRef.current = flushPending;
  }, [flushPending]);

  useEffect(() => {
    const handleHidden = () => {
      if (document.visibilityState === "hidden") {
        void flushPendingRef.current();
      }
    };
    const handlePageHide = () => {
      void flushPendingRef.current();
    };
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!hasUnsavedChangesRef.current) {
        return;
      }

      void flushPendingRef.current();
      event.preventDefault();
      // Older browsers show the prompt only when returnValue is set.
      event.returnValue = "";
    };

    document.addEventListener("visibilitychange", handleHidden);
    window.addEventListener("pagehide", handlePageHide);
    window.addEventListener("beforeunload", handleBeforeUnload);

    return () => {
      document.removeEventListener("visibilitychange", handleHidden);
      window.removeEventListener("pagehide", handlePageHide);
      window.removeEventListener("beforeunload", handleBeforeUnload);
      void flushPendingRef.current();
    };
  }, []);

  useEffect(() => {
    if (status !== "saved") return;
    const timer = setTimeout(() => setStatus("idle"), SAVED_DISPLAY_MS);
    return () => clearTimeout(timer);
  }, [status]);

  return { status, save, onBlur, isQueueIdle };
}
