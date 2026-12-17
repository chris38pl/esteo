"use client";

import { useEffect, useRef } from "react";
import {
  Bot,
  Loader2,
  Mic,
  MicOff,
  RotateCcw,
  Send,
  Sparkles,
  Square,
  ThumbsDown,
  ThumbsUp,
  X,
} from "lucide-react";
import { useTranslations } from "next-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { EstimateAssistantController } from "@/features/estimates/hooks/use-estimate-assistant";
import type { AssistantMessageClient } from "@/features/estimates/lib/assistant/assistant-types";
import { useSpeechRecognition } from "@/features/issues/hooks/use-speech-recognition";
import { cn } from "@/lib/utils";

import { EstimateAiProposalCard } from "./estimate-ai-proposal-card";

export interface EstimateAiPanelProps {
  assistant: EstimateAssistantController;
  className?: string;
  onClose?: () => void;
}

const SUGGESTION_KEYS = ["complete", "cheaper", "margin", "explain"] as const;

const OP_LABEL_KEYS = [
  "add_item",
  "update_item",
  "delete_item",
  "add_section",
  "rename_section",
  "move_item",
  "set_margin",
] as const;

function isOpLabelKey(value: string | null): value is (typeof OP_LABEL_KEYS)[number] {
  return value !== null && (OP_LABEL_KEYS as readonly string[]).includes(value);
}

function FeedbackButtons({
  message,
  onRate,
}: {
  message: AssistantMessageClient;
  onRate: (value: 1 | -1) => void;
}) {
  const t = useTranslations("estimates.ai");
  return (
    <div className="mt-1 flex gap-0.5 self-start">
      <button
        type="button"
        className={cn(
          "rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground",
          message.feedback === 1 && "text-primary",
        )}
        aria-label={t("feedback.up")}
        aria-pressed={message.feedback === 1}
        onClick={() => onRate(1)}
      >
        <ThumbsUp className="size-3" />
      </button>
      <button
        type="button"
        className={cn(
          "rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground",
          message.feedback === -1 && "text-destructive",
        )}
        aria-label={t("feedback.down")}
        aria-pressed={message.feedback === -1}
        onClick={() => onRate(-1)}
      >
        <ThumbsDown className="size-3" />
      </button>
    </div>
  );
}

export function EstimateAiPanel({ assistant, className, onClose }: EstimateAiPanelProps) {
  const t = useTranslations("estimates");
  const {
    messages,
    usage,
    streaming,
    error,
    draft,
    setDraft,
    focusToken,
    pending,
    selectedIndexes,
    setSelectedIndexes,
    isAtLimit,
    isBusy,
    isApplying,
    isUndoing,
    undoStepsLeft,
    maxUndoSteps,
    readOnly,
    locale,
  } = assistant;
  const { isListening, isSupported, toggleListening, stopListening } = useSpeechRecognition(locale);

  const scrollBodyRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const body = scrollBodyRef.current;
    if (body) body.scrollTop = body.scrollHeight;
  }, [messages.length, streaming?.step, streaming?.operations.length]);

  useEffect(() => {
    if (focusToken > 0) inputRef.current?.focus();
  }, [focusToken]);

  useEffect(() => () => stopListening(), [stopListening]);

  const appendTranscript = (text: string) => {
    setDraft((prev) => (prev.trim().length > 0 ? `${prev.trim()} ${text}` : text));
  };

  const handleSend = (text = draft) => {
    if (readOnly || !text.trim() || streaming) return;
    stopListening();
    void assistant.send(text);
  };

  const handleRefine = () => {
    setDraft(t("ai.refinePrefix"));
    inputRef.current?.focus();
  };

  const previousUserText = (index: number): string | null => {
    for (let i = index - 1; i >= 0; i -= 1) {
      if (messages[i].role === "user") return messages[i].content;
    }
    return null;
  };

  const inputDisabled = readOnly || isAtLimit || streaming !== null;

  return (
    <aside
      className={cn("estimate-ai-panel rounded-2xl border bg-card/95 p-4 shadow-sm", className)}
      onKeyDown={(event) => {
        if (
          event.key === "Enter" &&
          (event.ctrlKey || event.metaKey) &&
          pending &&
          !draft.trim() &&
          selectedIndexes.length > 0
        ) {
          event.preventDefault();
          void assistant.apply(pending.messageId, selectedIndexes);
        }
      }}
    >
      <div className="mb-3 flex shrink-0 items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="flex size-9 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Bot className="size-4" />
          </span>
          <div>
            <p className="text-sm font-semibold">{t("editor.aiAssistant")}</p>
            <p className="text-xs text-muted-foreground">{t("ai.panelHint")}</p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {usage.max !== null ? (
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <span
                    className={cn(
                      "rounded-full border px-2 py-0.5 text-[11px] tabular-nums text-muted-foreground",
                      isAtLimit && "border-destructive/40 text-destructive",
                    )}
                  >
                    {usage.remaining ?? "?"}/{usage.max}
                  </span>
                </TooltipTrigger>
                <TooltipContent>
                  {t("ai.usageTooltip", { remaining: usage.remaining ?? 0, max: usage.max })}
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          ) : null}
          {onClose ? (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-8 shrink-0"
              onClick={onClose}
              aria-label={t("editor.closeAi")}
            >
              <X className="size-4" />
            </Button>
          ) : null}
        </div>
      </div>

      <div ref={scrollBodyRef} className="estimate-ai-scroll-body mb-3 flex flex-col gap-3">
        <div
          className="estimate-ai-messages flex flex-col gap-2 rounded-xl border bg-muted/20 p-3"
          aria-live="polite"
        >
          {messages.length === 0 && !streaming ? (
            <div className="flex flex-col gap-2">
              <p className="text-xs leading-relaxed text-muted-foreground">{t("ai.emptyHint")}</p>
              {!readOnly && !isAtLimit ? (
                <div className="flex flex-wrap gap-1.5">
                  {SUGGESTION_KEYS.map((key) => (
                    <button
                      key={key}
                      type="button"
                      className="inline-flex items-center gap-1 rounded-full border bg-background px-2.5 py-1 text-[11px] text-foreground shadow-xs transition-colors hover:border-primary/50 hover:bg-primary/5"
                      onClick={() => handleSend(t(`ai.suggestions.${key}`))}
                    >
                      <Sparkles className="size-3 text-primary" />
                      {t(`ai.suggestions.${key}`)}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}

          {messages.map((message, index) => {
            if (message.role === "user") {
              return (
                <div
                  key={message.id}
                  className="max-w-[85%] self-end break-words rounded-xl bg-primary px-3 py-2 text-xs text-primary-foreground shadow-sm"
                >
                  {message.content}
                </div>
              );
            }

            if (message.responseType === "patch" && message.proposal) {
              const isCurrent = pending?.messageId === message.id;
              const retryText = previousUserText(index);
              return (
                <div key={message.id} className="flex flex-col">
                  <EstimateAiProposalCard
                    messageId={message.id}
                    proposal={message.proposal}
                    status={message.proposalStatus}
                    appliedOperationIndexes={message.appliedOperationIndexes}
                    locale={locale}
                    readOnly={readOnly}
                    isApplying={isApplying}
                    selectedIndexes={isCurrent ? selectedIndexes : []}
                    onSelectionChange={setSelectedIndexes}
                    onApply={(indexes) => void assistant.apply(message.id, indexes)}
                    onReject={() => void assistant.reject(message.id)}
                    onRefine={handleRefine}
                    onRetry={retryText ? () => handleSend(retryText) : undefined}
                  />
                  <FeedbackButtons message={message} onRate={(value) => void assistant.rate(message.id, value)} />
                </div>
              );
            }

            return (
              <div key={message.id} className="flex max-w-[90%] flex-col self-start">
                <div className="whitespace-pre-line break-words rounded-xl bg-background px-3 py-2 text-xs shadow-sm">
                  {message.content}
                  {message.responseType === null && message.proposalStatus === "superseded" ? (
                    <Badge variant="outline" className="ml-1 px-1 py-0 text-[10px]">
                      {t("ai.legacyProposal")}
                    </Badge>
                  ) : null}
                </div>
                {message.responseType === "clarify" && message.options.length > 0 ? (
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {message.options.map((option) => (
                      <button
                        key={option}
                        type="button"
                        disabled={inputDisabled || index !== messages.length - 1}
                        className="rounded-full border bg-background px-2.5 py-1 text-[11px] shadow-xs transition-colors hover:border-primary/50 hover:bg-primary/5 disabled:cursor-not-allowed disabled:opacity-50"
                        onClick={() => handleSend(option)}
                      >
                        {option}
                      </button>
                    ))}
                  </div>
                ) : null}
                {message.responseType ? (
                  <FeedbackButtons message={message} onRate={(value) => void assistant.rate(message.id, value)} />
                ) : null}
              </div>
            );
          })}

          {streaming ? (
            <div className="flex max-w-[90%] flex-col gap-1.5 self-start rounded-xl bg-background px-3 py-2 text-xs shadow-sm">
              <span className="flex items-center gap-2 text-muted-foreground">
                <Loader2 className="size-3 animate-spin" />
                {t(`ai.steps.${streaming.step}`)}
              </span>
              {streaming.message ? <p className="whitespace-pre-line">{streaming.message}</p> : null}
              {streaming.operations.length > 0 ? (
                <ul className="flex flex-col gap-1">
                  {streaming.operations.map((operation, opIndex) => (
                    <li
                      key={opIndex}
                      className="animate-in fade-in rounded-md border bg-muted/30 px-2 py-1 text-muted-foreground"
                    >
                      <span className="font-medium text-foreground">
                        {isOpLabelKey(operation.op) ? t(`ai.opLabels.${operation.op}`) : "…"}
                      </span>
                      {operation.name ? ` · ${operation.name}` : ""}
                      {operation.reason ? <span className="block italic">{operation.reason}</span> : null}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>

      {error ? (
        <p className="mb-2 shrink-0 text-xs text-destructive" role="alert">
          {error}
        </p>
      ) : null}

      <div className="flex shrink-0 gap-2">
        <textarea
          ref={inputRef}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey && !event.ctrlKey && !event.metaKey) {
              event.preventDefault();
              handleSend();
            }
          }}
          placeholder={pending ? t("ai.placeholderRefine") : t("ai.placeholder")}
          disabled={inputDisabled}
          rows={2}
          maxLength={2000}
          className={cn(
            "min-w-0 flex-1 resize-none rounded-xl border border-input bg-background px-3 py-2 text-xs shadow-xs ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50",
            isListening && "ring-2 ring-primary/40",
          )}
        />

        {isSupported ? (
          <Button
            type="button"
            size="icon-sm"
            variant={isListening ? "destructive" : "outline"}
            onClick={() => toggleListening(appendTranscript)}
            disabled={inputDisabled}
            className="self-end rounded-lg"
            aria-label={isListening ? t("ai.stopRecording") : t("ai.recordPrompt")}
          >
            {isListening ? <MicOff className="size-3" /> : <Mic className="size-3" />}
          </Button>
        ) : null}

        {streaming ? (
          <Button
            size="icon-sm"
            variant="outline"
            onClick={assistant.stop}
            className="self-end rounded-lg"
            aria-label={t("ai.stop")}
          >
            <Square className="size-3" />
          </Button>
        ) : (
          <Button
            size="icon-sm"
            onClick={() => handleSend()}
            disabled={inputDisabled || !draft.trim()}
            className="self-end rounded-lg"
            aria-label={t("ai.send")}
          >
            <Send className="size-3" />
          </Button>
        )}
      </div>

      <div className="mt-2 flex shrink-0 items-center justify-between gap-2">
        {isAtLimit ? <p className="text-xs text-muted-foreground">{t("ai.limitReached")}</p> : null}
        <TooltipProvider>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="sm"
                className="ml-auto gap-1.5 rounded-lg text-xs"
                onClick={() => void assistant.undo()}
                disabled={readOnly || isUndoing || isBusy || undoStepsLeft === 0}
              >
                <RotateCcw className="size-3" />
                {t("ai.undo")}
                {maxUndoSteps === 1 ? (
                  <Badge variant="outline" className="text-xs">
                    {t("ai.upgradeForMore")}
                  </Badge>
                ) : null}
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              {undoStepsLeft === 0
                ? t("ai.noUndoAvailable")
                : maxUndoSteps === 1
                  ? t("ai.undoTooltipFree")
                  : t("ai.undoTooltipPaid", { steps: undoStepsLeft })}
            </TooltipContent>
          </Tooltip>
        </TooltipProvider>
      </div>
    </aside>
  );
}
