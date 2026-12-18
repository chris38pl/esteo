"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Bot, Send, X } from "lucide-react";
import { useTranslations } from "next-intl";
import type { EstimateVersionStatus } from "@prisma/client";

import { Button } from "@/components/ui/button";
import { calculateEstimate, type LineItemCalcInput } from "@/features/estimates/lib/calculate-estimate";
import type { EstimateDiscount } from "@/features/estimates/lib/estimate-discount";
import { estimateMobileStickyBarClass } from "@/features/estimates/lib/estimate-layout-config";
import { estimatePrimaryButtonClassName } from "./estimate-action-button-styles";
import type { Locale } from "@/lib/locale";
import { cn } from "@/lib/utils";

interface EstimateMobileStickyBarProps {
  items: LineItemCalcInput[];
  discount: EstimateDiscount | null;
  currency: string;
  locale: Locale;
  versionStatus: EstimateVersionStatus;
  isSending: boolean;
  /** False for workspace VIEWERs, who cannot send. */
  canSend?: boolean;
  sendSheetOpen?: boolean;
  onSendClick: () => void;
  /**
   * Opens the AI assistant. On phones it sits here instead of a floating button,
   * which covered the amounts on the right of the cards.
   */
  onAiToggle?: () => void;
  aiOpen?: boolean;
}

function formatCurrency(value: number, currency: string, locale: string): string {
  return new Intl.NumberFormat(locale === "pl" ? "pl-PL" : "en-US", {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

export function EstimateMobileStickyBar({
  items,
  discount,
  currency,
  locale,
  versionStatus,
  isSending,
  canSend: canSendEstimate = true,
  sendSheetOpen = false,
  onSendClick,
  onAiToggle,
  aiOpen = false,
}: EstimateMobileStickyBarProps) {
  const t = useTranslations("estimates");
  const [mounted, setMounted] = useState(false);
  const calc = calculateEstimate(items, 0, discount);
  const canSend = canSendEstimate && versionStatus === "DRAFT" && !isSending;

  useEffect(() => {
    setMounted(true);
  }, []);

  const bar = (
    <div
      className={cn(
        estimateMobileStickyBarClass,
        "fixed inset-x-0 bottom-0 z-50 flex items-center justify-between gap-4 border-t border-border/80 bg-card px-4 pt-3",
        // The keyboard lifts fixed bars; this one would cover the field being edited.
        "keyboard-open:hidden",
        sendSheetOpen && "pointer-events-none",
      )}
      style={{
        paddingBottom: "calc(0.75rem + env(safe-area-inset-bottom, 0px))",
      }}
    >
      <div className="min-w-0">
        <p className="text-xs text-muted-foreground">
          {discount ? t("discount.grossAfter") : t("summary.gross")}
        </p>
        <p className="truncate text-lg font-semibold tabular-nums text-primary">
          {formatCurrency(calc.totalGross, currency, locale)}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {onAiToggle ? (
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="size-10 rounded-full text-primary"
            aria-label={aiOpen ? t("editor.closeAi") : t("editor.aiAssistant")}
            aria-expanded={aiOpen}
            aria-controls={aiOpen ? "estimate-ai-floating-dialog" : undefined}
            onClick={onAiToggle}
          >
            {aiOpen ? <X className="size-5" /> : <Bot className="size-5" />}
          </Button>
        ) : null}
        {canSend ? (
          <Button
            type="button"
            size="sm"
            className={cn(estimatePrimaryButtonClassName, "shrink-0")}
            disabled={isSending}
            onClick={onSendClick}
          >
            {t("header.actions.sendEstimate")}
            <Send className="size-4" />
          </Button>
        ) : null}
      </div>
    </div>
  );

  if (!mounted) return null;
  return createPortal(bar, document.body);
}
