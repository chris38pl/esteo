"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@clerk/nextjs";
import { useTranslations } from "next-intl";

import { appToast } from "@/components/ui/app-toast";
import type {
  AssistantMessageClient,
  AssistantProposal,
  AssistantStreamEvent,
  AssistantUsageClient,
} from "@/features/estimates/lib/assistant/assistant-types";
import type { VersionTreeClient } from "@/features/estimates/lib/serialize-estimate";
import {
  applyAssistantProposalAction,
  rateAssistantMessageAction,
  rejectAssistantProposalAction,
  undoChangeAction,
} from "@/features/estimates/server/actions";
import type { Locale } from "@/lib/locale";

const APPLIED_TOAST_ID = "estimate-assistant-applied";

export type AssistantStreamingState = {
  step: Extract<AssistantStreamEvent, { type: "status" }>["step"];
  responseType: AssistantMessageClient["responseType"];
  message: string;
  operations: Array<{ op: string | null; name: string | null; reason: string | null }>;
};

export type PendingProposal = {
  messageId: string;
  proposal: AssistantProposal;
};

type VersionMutation = { updatedAt: string; versionTree: VersionTreeClient | null };

const HIGHLIGHT_MS = 4000;

function allIndexes(proposal: AssistantProposal): number[] {
  return proposal.operations.map((_, index) => index);
}

/**
 * Assistant state for one estimate version. Lives in the editor so the conversation survives
 * the mobile panel closing, and so the items table can preview the pending proposal.
 */
export function useEstimateAssistant(input: {
  versionId: string | null;
  workspaceId: string;
  workspaceSlug: string;
  estimateId: string;
  locale: Locale;
  initialMessages: AssistantMessageClient[];
  initialUsage: AssistantUsageClient;
  maxUndoSteps: number;
  availableUndoSteps: number;
  readOnly: boolean;
  /** True for workspace VIEWERs: they can read the conversation but not use the assistant. */
  viewOnly?: boolean;
  /** Saves pending autosave edits; resolves false when that failed. */
  ensureSaved: () => Promise<boolean>;
  onVersionMutated: (result: VersionMutation) => void;
  onOpenPanel?: () => void;
}) {
  const t = useTranslations("estimates");
  const { getToken } = useAuth();
  const {
    versionId,
    workspaceId,
    workspaceSlug,
    estimateId,
    locale,
    ensureSaved,
    onVersionMutated,
    onOpenPanel,
  } = input;

  const [messages, setMessages] = useState<AssistantMessageClient[]>(input.initialMessages);
  const [usage, setUsage] = useState<AssistantUsageClient>(input.initialUsage);
  const [streaming, setStreaming] = useState<AssistantStreamingState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [focusToken, setFocusToken] = useState(0);
  const [isApplying, setIsApplying] = useState(false);
  const [isUndoing, setIsUndoing] = useState(false);
  const [undoStepsLeft, setUndoStepsLeft] = useState(input.availableUndoSteps);
  const [highlightedItemIds, setHighlightedItemIds] = useState<ReadonlySet<string>>(new Set());
  const [selection, setSelection] = useState<{ messageId: string; indexes: number[] } | null>(null);
  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  const abortRef = useRef<AbortController | null>(null);
  const highlightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // The editor is keyed by version, so messages only need seeding once. Undo depth follows
  // the server value after each refresh (React's "adjust state on prop change" pattern).
  const [trackedUndoSteps, setTrackedUndoSteps] = useState(input.availableUndoSteps);
  if (trackedUndoSteps !== input.availableUndoSteps) {
    setTrackedUndoSteps(input.availableUndoSteps);
    setUndoStepsLeft(input.availableUndoSteps);
  }

  useEffect(
    () => () => {
      abortRef.current?.abort();
      if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
    },
    [],
  );

  const pending = useMemo<PendingProposal | null>(() => {
    for (let index = messages.length - 1; index >= 0; index -= 1) {
      const message = messages[index];
      if (message.role === "assistant" && message.proposal && message.proposalStatus === "pending") {
        return { messageId: message.id, proposal: message.proposal };
      }
    }
    return null;
  }, [messages]);

  const selectedIndexes = useMemo<number[]>(() => {
    if (!pending) return [];
    if (selection && selection.messageId === pending.messageId) return selection.indexes;
    return allIndexes(pending.proposal);
  }, [pending, selection]);

  const setSelectedIndexes = useCallback(
    (indexes: number[]) => {
      if (!pending) return;
      setSelection({ messageId: pending.messageId, indexes: [...indexes].sort((a, b) => a - b) });
    },
    [pending],
  );

  const isAtLimit = usage.max !== null && usage.remaining !== null && usage.remaining <= 0;
  const isBusy = streaming !== null || isApplying || isUndoing;

  const replaceMessage = useCallback((next: AssistantMessageClient) => {
    setMessages((prev) => prev.map((message) => (message.id === next.id ? next : message)));
  }, []);

  const highlight = useCallback((ids: string[]) => {
    if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
    setHighlightedItemIds(new Set(ids));
    highlightTimerRef.current = setTimeout(() => setHighlightedItemIds(new Set()), HIGHLIGHT_MS);
  }, []);

  const send = useCallback(
    async (text: string) => {
      const message = text.trim();
      if (!versionId || input.readOnly || !message || streaming) return;

      setError(null);
      setDraft("");
      const tempId = `local-${Date.now()}`;
      const optimistic: AssistantMessageClient = {
        id: tempId,
        role: "user",
        content: message,
        createdAt: new Date().toISOString(),
        responseType: null,
        options: [],
        proposal: null,
        proposalStatus: null,
        appliedOperationIndexes: null,
        feedback: null,
      };
      setMessages((prev) => [...prev, optimistic]);
      setStreaming({ step: "reading", responseType: null, message: "", operations: [] });

      const saved = await ensureSaved();
      if (!saved) {
        setStreaming(null);
        setMessages((prev) => prev.filter((m) => m.id !== tempId));
        setDraft(message);
        setError(t("ai.errors.save_failed"));
        return;
      }

      const controller = new AbortController();
      abortRef.current = controller;
      let finished = false;

      const fail = (messageText: string) => {
        setMessages((prev) => prev.filter((m) => m.id !== tempId));
        setDraft(message);
        setError(messageText);
      };

      // The session cookie can be a few seconds stale (a phone tab that was in the background,
      // a missed refresh). Clerk does not refresh it on POST and its middleware answers a
      // signed-out API call with 404, so send a fresh token and retry once when refused.
      const post = async (freshToken: boolean) => {
        const token = await getToken(freshToken ? { skipCache: true } : undefined).catch(() => null);
        return fetch("/api/estimates/assistant", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({ workspaceId, versionId, message, locale }),
          signal: controller.signal,
        });
      };
      const isSignedOutStatus = (status: number) => status === 401 || status === 404;

      try {
        let response = await post(false);
        if (isSignedOutStatus(response.status)) {
          response = await post(true);
        }

        if (!response.ok || !response.body) {
          console.error("[estimate assistant] request refused", { status: response.status });
          fail(
            t(
              isSignedOutStatus(response.status)
                ? "ai.errors.unauthorized"
                : response.status === 429
                  ? "ai.errors.rate_limited"
                  : "ai.errors.unknown",
            ),
          );
          return;
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        const handleEvent = (event: AssistantStreamEvent) => {
          switch (event.type) {
            case "status":
              setStreaming((prev) => (prev ? { ...prev, step: event.step } : prev));
              break;
            case "partial":
              setStreaming((prev) =>
                prev
                  ? {
                      ...prev,
                      responseType: event.responseType,
                      message: event.message,
                      operations: event.operations,
                    }
                  : prev,
              );
              break;
            case "final":
              finished = true;
              setMessages((prev) => [
                ...prev
                  .filter((m) => m.id !== tempId)
                  .map((m) =>
                    m.proposalStatus === "pending"
                      ? { ...m, proposalStatus: "superseded" as const }
                      : m,
                  ),
                event.userMessage,
                event.assistantMessage,
              ]);
              setUsage(event.usage);
              break;
            case "error":
              finished = true;
              fail(event.message);
              if (event.code === "limit_reached") {
                setUsage((prev) => ({ ...prev, remaining: 0 }));
              }
              break;
          }
        };

        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          let newline = buffer.indexOf("\n");
          while (newline >= 0) {
            const line = buffer.slice(0, newline).trim();
            buffer = buffer.slice(newline + 1);
            if (line) {
              try {
                handleEvent(JSON.parse(line) as AssistantStreamEvent);
              } catch {
                // ignore a malformed line; the final event decides the outcome
              }
            }
            newline = buffer.indexOf("\n");
          }
        }

        if (!finished) {
          // The server always ends with a final or error event, so the connection was cut.
          console.error("[estimate assistant] stream ended without a result");
          fail(t("ai.errors.network"));
        }
      } catch (caught) {
        if (controller.signal.aborted) {
          setMessages((prev) => prev.filter((m) => m.id !== tempId));
          setDraft(message);
        } else {
          console.error("[estimate assistant] stream failed", caught);
          fail(t("ai.errors.network"));
        }
      } finally {
        abortRef.current = null;
        setStreaming(null);
      }
    },
    [ensureSaved, getToken, input.readOnly, locale, streaming, t, versionId, workspaceId],
  );

  const stop = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  const undo = useCallback(async () => {
    if (!versionId || input.readOnly || isUndoing) return;
    // The "applied" toast offers undo too; one undo must not leave a second button behind.
    appToast.dismiss(APPLIED_TOAST_ID);
    setIsUndoing(true);
    setError(null);
    try {
      const result = await undoChangeAction({
        versionId,
        workspaceId,
        workspaceSlug,
        estimateId,
        locale,
      });
      if (!result.success) {
        setError(result.error);
        appToast.error(result.error);
        return;
      }
      setUndoStepsLeft((steps) => Math.max(0, steps - 1));
      setMessages((prev) => {
        const lastApplied = [...prev]
          .reverse()
          .find((m) => m.proposalStatus === "applied" || m.proposalStatus === "partially_applied");
        return lastApplied
          ? prev.map((m) => (m.id === lastApplied.id ? { ...m, proposalStatus: "undone" as const } : m))
          : prev;
      });
      onVersionMutated(result.data);
      appToast.info(t("ai.undoDone"));
    } finally {
      setIsUndoing(false);
    }
  }, [estimateId, input.readOnly, isUndoing, locale, onVersionMutated, t, versionId, workspaceId, workspaceSlug]);

  const apply = useCallback(
    async (messageId: string, operationIndexes: number[]) => {
      if (!versionId || input.readOnly || isApplying || operationIndexes.length === 0) return;
      setIsApplying(true);
      setError(null);
      try {
        const saved = await ensureSaved();
        if (!saved) {
          setError(t("ai.errors.save_failed"));
          return;
        }
        const result = await applyAssistantProposalAction({
          versionId,
          workspaceId,
          workspaceSlug,
          estimateId,
          messageId,
          operationIndexes,
          locale,
        });
        if (!result.success) {
          setError(result.error);
          if (result.code === "proposal_not_pending") {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === messageId && m.proposalStatus === "pending"
                  ? { ...m, proposalStatus: "superseded" as const }
                  : m,
              ),
            );
          }
          return;
        }
        replaceMessage(result.data.message);
        if (result.data.status === "stale") {
          setError(t("ai.staleProposal"));
          return;
        }
        onVersionMutated({
          updatedAt: result.data.updatedAt,
          versionTree: result.data.versionTree,
        });
        highlight(result.data.changedItemIds);
        setUndoStepsLeft((steps) => Math.min(input.maxUndoSteps, steps + 1));
        appToast.success(t("ai.appliedToast", { count: operationIndexes.length }), {
          id: APPLIED_TOAST_ID,
          primaryAction: { label: t("ai.undo"), onClick: () => void undo() },
          duration: 8000,
        });
      } finally {
        setIsApplying(false);
      }
    },
    [
      ensureSaved,
      estimateId,
      highlight,
      input.maxUndoSteps,
      input.readOnly,
      isApplying,
      locale,
      onVersionMutated,
      replaceMessage,
      t,
      undo,
      versionId,
      workspaceId,
      workspaceSlug,
    ],
  );

  const reject = useCallback(
    async (messageId: string) => {
      if (!versionId) return;
      setMessages((prev) =>
        prev.map((m) => (m.id === messageId ? { ...m, proposalStatus: "rejected" as const } : m)),
      );
      const result = await rejectAssistantProposalAction({
        versionId,
        workspaceId,
        messageId,
        locale,
      });
      if (result.success) {
        replaceMessage(result.data);
      }
    },
    [locale, replaceMessage, versionId, workspaceId],
  );

  const rate = useCallback(
    async (messageId: string, feedback: 1 | -1) => {
      if (!versionId || input.viewOnly) return;
      const current = messagesRef.current.find((m) => m.id === messageId);
      const nextValue: 1 | -1 | null = current?.feedback === feedback ? null : feedback;
      setMessages((prev) =>
        prev.map((m) => (m.id === messageId ? { ...m, feedback: nextValue } : m)),
      );
      await rateAssistantMessageAction({
        versionId,
        workspaceId,
        messageId,
        feedback: nextValue,
        locale,
      });
    },
    [input.viewOnly, locale, versionId, workspaceId],
  );

  /** Opens the panel with a prefilled request (row menu, suggestions). */
  const compose = useCallback(
    (text: string) => {
      setDraft(text);
      setFocusToken((token) => token + 1);
      onOpenPanel?.();
    },
    [onOpenPanel],
  );

  return {
    messages,
    usage,
    streaming,
    error,
    setError,
    draft,
    setDraft,
    focusToken,
    pending,
    selectedIndexes,
    setSelectedIndexes,
    highlightedItemIds,
    isAtLimit,
    isBusy,
    isApplying,
    isUndoing,
    undoStepsLeft,
    maxUndoSteps: input.maxUndoSteps,
    readOnly: input.readOnly,
    viewOnly: input.viewOnly ?? false,
    locale,
    send,
    stop,
    apply,
    reject,
    rate,
    undo,
    compose,
  };
}

export type EstimateAssistantController = ReturnType<typeof useEstimateAssistant>;
