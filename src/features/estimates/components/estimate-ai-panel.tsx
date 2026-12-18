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
import { useVirtualKeyboardOpen } from "@/lib/virtual-keyboard";
import { cn } from "@/lib/utils";

import { EstimateAiProposalCard } from "./estimate-ai-proposal-card";

export interface EstimateAiPanelProps {
  assistant: EstimateAssistantController;
  className?: string;
  onClose?: () => void;
  /**
   * - `docked`: side column on wide screens.
   * - `floating`: FAB popup; below Tailwind `sm` it is a full-screen chat
   *   (header / scrolling messages / composer pinned above the keyboard).
   */
  variant?: "docked" | "floating";
}

/** Scroll distance from the bottom that still counts as "following the conversation". */
const STICK_TO_BOTTOM_PX = 48;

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
  large,
}: {
  message: AssistantMessageClient;
  onRate: (value: 1 | -1) => void;
  large: boolean;
}) {
  const t = useTranslations("estimates.ai");
  const buttonClass = cn(
    "rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground",
    large && "max-sm:p-2",
  );
  const iconClass = cn("size-3", large && "max-sm:size-4");
  return (
    <div className="mt-1 flex gap-0.5 self-start">
      <button
        type="button"
        className={cn(buttonClass, message.feedback === 1 && "text-primary")}
        aria-label={t("feedback.up")}
        aria-pressed={message.feedback === 1}
        onClick={() => onRate(1)}
      >
        <ThumbsUp className={iconClass} />
      </button>
      <button
        type="button"
        className={cn(buttonClass, message.feedback === -1 && "text-destructive")}
        aria-label={t("feedback.down")}
        aria-pressed={message.feedback === -1}
        onClick={() => onRate(-1)}
      >
        <ThumbsDown className={iconClass} />
      </button>
    </div>
  );
}

export function EstimateAiPanel({
  assistant,
  className,
  onClose,
  variant = "docked",
}: EstimateAiPanelProps) {
  const floating = variant === "floating";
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
    viewOnly,
    locale,
  } = assistant;
  const { isListening, isSupported, toggleListening, stopListening } = useSpeechRecognition(locale);
  const keyboardOpen = useVirtualKeyboardOpen();

  const scrollBodyRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const followBottomRef = useRef(true);

  useEffect(() => {
    const body = scrollBodyRef.current;
    if (!body) return;
    body.scrollTop = body.scrollHeight;
    followBottomRef.current = true;
  }, [messages.length, streaming?.step, streaming?.operations.length]);

  // The keyboard (or a rotation) shrinks the list: keep the latest message in view.
  useEffect(() => {
    const body = scrollBodyRef.current;
    if (!body || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      if (followBottomRef.current) body.scrollTop = body.scrollHeight;
    });
    observer.observe(body);
    return () => observer.disconnect();
  }, []);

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
    // On a phone the proposal needs the screen; the keyboard comes back on the next tap.
    if (keyboardOpen) inputRef.current?.blur();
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
      className={cn(
        "estimate-ai-panel rounded-2xl border bg-card/95 p-4 shadow-sm",
        floating && "max-sm:rounded-none max-sm:border-0 max-sm:bg-background max-sm:p-0 max-sm:shadow-none",
        className,
      )}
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
      <div
        className={cn(
          "mb-3 flex shrink-0 items-center justify-between gap-3",
          floating &&
            "max-sm:mb-0 max-sm:border-b max-sm:px-4 max-sm:pb-2.5 max-sm:pt-[max(0.625rem,env(safe-area-inset-top))]",
        )}
      >
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Bot className="size-4" />
          </span>
          <div className="min-w-0">
            <p className={cn("text-sm font-semibold", floating && "max-sm:text-base")}>
              {t("editor.aiAssistant")}
            </p>
            <p className={cn("text-xs text-muted-foreground", floating && "max-sm:keyboard-open:hidden")}>
              {t("ai.panelHint")}
            </p>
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
              className={cn("size-8 shrink-0", floating && "max-sm:size-11")}
              onClick={onClose}
              aria-label={t("editor.closeAi")}
            >
              <X className={cn("size-4", floating && "max-sm:size-5")} />
            </Button>
          ) : null}
        </div>
      </div>

      <div
        ref={scrollBodyRef}
        className={cn(
          "estimate-ai-scroll-body mb-3 flex flex-col gap-3 overscroll-contain",
          // No bottom padding here: a sticky proposal footer stops at the padding edge, and the
          // messages would show through the gap below it. The messages box carries that space.
          floating && "max-sm:mb-0 max-sm:px-3 max-sm:pt-3",
        )}
        onScroll={(event) => {
          const body = event.currentTarget;
          followBottomRef.current =
            body.scrollHeight - body.scrollTop - body.clientHeight <= STICK_TO_BOTTOM_PX;
        }}
      >
        <div
          className={cn(
            "estimate-ai-messages flex flex-col gap-2 rounded-xl border bg-muted/20 p-3",
            floating &&
              "max-sm:gap-3 max-sm:rounded-none max-sm:border-0 max-sm:bg-transparent max-sm:p-0 max-sm:pb-3 max-sm:text-sm",
          )}
          aria-live="polite"
        >
          {messages.length === 0 && !streaming ? (
            <div className="flex flex-col gap-2">
              <p className={cn("text-xs leading-relaxed text-muted-foreground", floating && "max-sm:text-sm")}>
                {viewOnly ? t("ai.viewOnly") : t("ai.emptyHint")}
              </p>
              {!readOnly && !isAtLimit ? (
                <div className={cn("flex flex-wrap gap-1.5", floating && "max-sm:gap-2")}>
                  {SUGGESTION_KEYS.map((key) => (
                    <button
                      key={key}
                      type="button"
                      className={cn(
                        "inline-flex items-center gap-1 rounded-full border bg-background px-2.5 py-1 text-[11px] text-foreground shadow-xs transition-colors hover:border-primary/50 hover:bg-primary/5",
                        floating && "max-sm:px-3 max-sm:py-2 max-sm:text-sm",
                      )}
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
                  className={cn(
                    "max-w-[85%] self-end break-words rounded-xl bg-primary px-3 py-2 text-xs text-primary-foreground shadow-sm",
                    floating && "max-sm:text-sm",
                  )}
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
                  {!viewOnly ? (
                    <FeedbackButtons
                      message={message}
                      large={floating}
                      onRate={(value) => void assistant.rate(message.id, value)}
                    />
                  ) : null}
                </div>
              );
            }

            return (
              <div key={message.id} className="flex max-w-[90%] flex-col self-start">
                <div
                  className={cn(
                    "whitespace-pre-line break-words rounded-xl bg-background px-3 py-2 text-xs shadow-sm",
                    floating && "max-sm:border max-sm:text-sm",
                  )}
                >
                  {message.content}
                  {message.responseType === null && message.proposalStatus === "superseded" ? (
                    <Badge variant="outline" className="ml-1 px-1 py-0 text-[10px]">
                      {t("ai.legacyProposal")}
                    </Badge>
                  ) : null}
                </div>
                {message.responseType === "clarify" && message.options.length > 0 && !viewOnly ? (
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {message.options.map((option) => (
                      <button
                        key={option}
                        type="button"
                        disabled={inputDisabled || index !== messages.length - 1}
                        className={cn(
                          "rounded-full border bg-background px-2.5 py-1 text-[11px] shadow-xs transition-colors hover:border-primary/50 hover:bg-primary/5 disabled:cursor-not-allowed disabled:opacity-50",
                          floating && "max-sm:px-3 max-sm:py-2 max-sm:text-sm",
                        )}
                        onClick={() => handleSend(option)}
                      >
                        {option}
                      </button>
                    ))}
                  </div>
                ) : null}
                {message.responseType && !viewOnly ? (
                  <FeedbackButtons
                    message={message}
                    large={floating}
                    onRate={(value) => void assistant.rate(message.id, value)}
                  />
                ) : null}
              </div>
            );
          })}

          {streaming ? (
            <div
              className={cn(
                "flex max-w-[90%] flex-col gap-1.5 self-start rounded-xl bg-background px-3 py-2 text-xs shadow-sm",
                floating && "max-sm:border max-sm:text-sm",
              )}
            >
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

      {viewOnly ? (
        messages.length > 0 ? (
          <p
            className={cn(
              "shrink-0 text-xs leading-relaxed text-muted-foreground",
              floating &&
                "max-sm:border-t max-sm:bg-background max-sm:px-3 max-sm:pt-2 max-sm:pb-[max(0.5rem,env(safe-area-inset-bottom))] max-sm:text-sm",
            )}
          >
            {t("ai.viewOnly")}
          </p>
        ) : null
      ) : (
        <div
          className={cn(
            "flex shrink-0 flex-col",
            floating &&
              "max-sm:border-t max-sm:bg-background max-sm:px-3 max-sm:pt-2 max-sm:pb-[max(0.5rem,env(safe-area-inset-bottom))]",
          )}
        >
          {error ? (
            <p className={cn("mb-2 text-xs text-destructive", floating && "max-sm:text-sm")} role="alert">
              {error}
            </p>
          ) : null}

          <div className="flex gap-2">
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
              enterKeyHint="send"
              className={cn(
                "min-w-0 flex-1 resize-none rounded-xl border border-input bg-background px-3 py-2 text-xs shadow-xs ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50",
                // 16px: iOS zooms the page into smaller fields on focus.
                floating && "max-sm:text-base max-sm:leading-snug",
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
                className={cn("self-end rounded-lg", floating && "max-sm:size-11 max-sm:rounded-xl")}
                aria-label={isListening ? t("ai.stopRecording") : t("ai.recordPrompt")}
              >
                {isListening ? (
                  <MicOff className={cn("size-3", floating && "max-sm:size-5")} />
                ) : (
                  <Mic className={cn("size-3", floating && "max-sm:size-5")} />
                )}
              </Button>
            ) : null}

            {streaming ? (
              <Button
                size="icon-sm"
                variant="outline"
                onClick={assistant.stop}
                className={cn("self-end rounded-lg", floating && "max-sm:size-11 max-sm:rounded-xl")}
                aria-label={t("ai.stop")}
              >
                <Square className={cn("size-3", floating && "max-sm:size-4")} />
              </Button>
            ) : (
              <Button
                size="icon-sm"
                onClick={() => handleSend()}
                disabled={inputDisabled || !draft.trim()}
                className={cn("self-end rounded-lg", floating && "max-sm:size-11 max-sm:rounded-xl")}
                aria-label={t("ai.send")}
              >
                <Send className={cn("size-3", floating && "max-sm:size-5")} />
              </Button>
            )}
          </div>

          <div
            className={cn(
              "mt-2 flex items-center justify-between gap-2",
              // While typing on a phone every line of height goes to the conversation.
              floating && "max-sm:mt-1 max-sm:keyboard-open:hidden",
            )}
          >
            {isAtLimit ? <p className="text-xs text-muted-foreground">{t("ai.limitReached")}</p> : null}
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="sm"
                    className={cn("ml-auto gap-1.5 rounded-lg text-xs", floating && "max-sm:h-10 max-sm:text-sm")}
                    onClick={() => void assistant.undo()}
                    disabled={readOnly || isUndoing || isBusy || undoStepsLeft === 0}
                  >
                    <RotateCcw className={cn("size-3", floating && "max-sm:size-4")} />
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
        </div>
      )}
    </aside>
  );
}
