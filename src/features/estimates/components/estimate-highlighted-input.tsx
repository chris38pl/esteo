"use client";

import { type ComponentProps, useEffect, useLayoutEffect, useRef } from "react";

import { Input } from "@/components/ui/input";
import { splitSearchHighlight } from "@/features/estimates/lib/split-search-highlight";
import { cn } from "@/lib/utils";

type EstimateHighlightedInputProps = ComponentProps<typeof Input> & {
  searchQuery: string;
};

export function EstimateHighlightedInput({
  searchQuery,
  className,
  value,
  ...props
}: EstimateHighlightedInputProps) {
  const text = String(value ?? "");
  const parts = splitSearchHighlight(text, searchQuery);
  const hasHighlight = searchQuery.trim().length > 0;

  return (
    <div className="relative min-w-0">
      {hasHighlight ? (
        <div
          aria-hidden
          className={cn(
            "pointer-events-none absolute inset-0 flex items-center overflow-hidden px-1 text-sm",
            className,
          )}
        >
          <span className="min-w-0 truncate whitespace-pre">
            {parts.map((part, index) =>
              part.match ? (
                <mark
                  key={index}
                  className="rounded-sm bg-blue-200/80 text-foreground dark:bg-blue-500/35 dark:text-inherit"
                >
                  {part.text}
                </mark>
              ) : (
                <span key={index}>{part.text}</span>
              ),
            )}
          </span>
        </div>
      ) : null}
      <Input
        {...props}
        value={value}
        className={cn(
          className,
          hasHighlight &&
            "relative bg-transparent text-transparent caret-foreground selection:bg-primary/25 selection:text-transparent",
        )}
      />
    </div>
  );
}

function fitTextareaHeight(el: HTMLTextAreaElement | null) {
  if (!el) return;
  el.style.height = "auto";
  el.style.height = `${el.scrollHeight}px`;
}

type EstimateHighlightedTextareaProps = Omit<ComponentProps<"textarea">, "rows"> & {
  searchQuery: string;
};

/**
 * One-line field that wraps instead of cutting the text off: a narrow items table
 * leaves the name column too little room for a single line. Enter adds no line
 * break (names stay one line of text), and pasted line breaks become spaces.
 */
export function EstimateHighlightedTextarea({
  searchQuery,
  className,
  value,
  onChange,
  onKeyDown,
  ...props
}: EstimateHighlightedTextareaProps) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const text = String(value ?? "");
  const parts = splitSearchHighlight(text, searchQuery);
  const hasHighlight = searchQuery.trim().length > 0;

  useLayoutEffect(() => {
    fitTextareaHeight(ref.current);
  }, [text]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let width = el.clientWidth;
    const observer = new ResizeObserver(() => {
      if (el.clientWidth === width) return;
      width = el.clientWidth;
      fitTextareaHeight(el);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const textClassName = "px-1 py-1.5 text-sm leading-5 whitespace-pre-wrap break-words";

  return (
    <div className="relative min-w-0">
      {hasHighlight ? (
        <div
          aria-hidden
          className={cn("pointer-events-none absolute inset-0 overflow-hidden", textClassName, className)}
        >
          {parts.map((part, index) =>
            part.match ? (
              <mark
                key={index}
                className="rounded-sm bg-blue-200/80 text-foreground dark:bg-blue-500/35 dark:text-inherit"
              >
                {part.text}
              </mark>
            ) : (
              <span key={index}>{part.text}</span>
            ),
          )}
        </div>
      ) : null}
      <textarea
        {...props}
        ref={ref}
        rows={1}
        value={value}
        onChange={(event) => {
          if (/[\r\n]/.test(event.target.value)) {
            event.target.value = event.target.value.replace(/\s*[\r\n]+\s*/g, " ");
          }
          onChange?.(event);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.preventDefault();
          onKeyDown?.(event);
        }}
        className={cn(
          "block min-h-8 w-full min-w-0 resize-none overflow-hidden bg-transparent outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50",
          textClassName,
          className,
          hasHighlight &&
            "relative bg-transparent text-transparent caret-foreground selection:bg-primary/25 selection:text-transparent",
        )}
      />
    </div>
  );
}
