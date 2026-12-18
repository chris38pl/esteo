"use client";

import { useLocale, useTranslations } from "next-intl";
import { useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { DecimalInput } from "@/components/ui/decimal-input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { calculateEstimate, type LineItemCalcInput } from "@/features/estimates/lib/calculate-estimate";
import {
  MAX_DISCOUNT_AMOUNT,
  normalizeDiscount,
  type EstimateDiscount,
} from "@/features/estimates/lib/estimate-discount";
import { formatEstimateCurrency } from "@/features/estimates/lib/format-estimate-currency";
import { cn } from "@/lib/utils";

interface EstimateDiscountDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  discount: EstimateDiscount | null;
  items: LineItemCalcInput[];
  currency: string;
  onApply: (discount: EstimateDiscount | null) => void;
}

/** Sets the discount on the whole version, with the price before and after it. */
export function EstimateDiscountDialog({
  open,
  onOpenChange,
  discount,
  items,
  currency,
  onApply,
}: EstimateDiscountDialogProps) {
  const t = useTranslations("estimates.discount");

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md rounded-2xl">
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription>{t("description")}</DialogDescription>
        </DialogHeader>
        {/* Mounted only while the dialog is open, so it always starts from the saved discount. */}
        <DiscountForm
          discount={discount}
          items={items}
          currency={currency}
          onCancel={() => onOpenChange(false)}
          onApply={(next) => {
            onApply(next);
            onOpenChange(false);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

function DiscountForm({
  discount,
  items,
  currency,
  onCancel,
  onApply,
}: {
  discount: EstimateDiscount | null;
  items: LineItemCalcInput[];
  currency: string;
  onCancel: () => void;
  onApply: (discount: EstimateDiscount | null) => void;
}) {
  const t = useTranslations("estimates.discount");
  const locale = useLocale();
  const valueId = useId();
  const typeLabelId = useId();
  const [type, setType] = useState<EstimateDiscount["type"]>(discount?.type ?? "PERCENT");
  const [value, setValue] = useState(discount?.value ?? 0);

  const draft = normalizeDiscount({ type, value });
  const calc = calculateEstimate(items, 0, draft);
  const money = (amount: number) => formatEstimateCurrency(amount, currency, locale);
  const isAboveTotal = type === "AMOUNT" && value > calc.grossBeforeDiscount;

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        onApply(draft);
      }}
    >
      <div className="space-y-2">
        <Label id={typeLabelId}>{t("typeLabel")}</Label>
        <div role="group" aria-labelledby={typeLabelId} className="grid grid-cols-2 gap-2">
          {(["PERCENT", "AMOUNT"] as const).map((option) => (
            <Button
              key={option}
              type="button"
              variant="outline"
              aria-pressed={type === option}
              className={cn(
                type === option && "border-primary bg-primary/10 text-primary hover:bg-primary/15",
              )}
              onClick={() => {
                if (option === type) return;
                setType(option);
                // 10% and 10 PLN are different discounts; carrying the number over misleads.
                setValue(0);
              }}
            >
              {t(`type.${option}`)}
            </Button>
          ))}
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor={valueId}>{t(`valueLabel.${type}`)}</Label>
        <div className="relative">
          <DecimalInput
            key={type}
            id={valueId}
            autoFocus
            value={value}
            onValueChange={setValue}
            min={0}
            max={type === "PERCENT" ? 100 : MAX_DISCOUNT_AMOUNT}
            className="h-11 rounded-xl pr-14 tabular-nums"
          />
          <span className="pointer-events-none absolute inset-y-0 right-4 flex items-center text-sm text-muted-foreground">
            {type === "PERCENT" ? "%" : currency}
          </span>
        </div>
        {isAboveTotal ? (
          <p className="text-xs text-amber-600 dark:text-amber-400">{t("aboveTotal")}</p>
        ) : null}
      </div>

      <dl className="space-y-1.5 rounded-xl border border-border/60 bg-muted/30 px-4 py-3 text-sm">
        <div className="flex justify-between gap-4">
          <dt className="text-muted-foreground">{t("grossBefore")}</dt>
          <dd className="tabular-nums">{money(calc.grossBeforeDiscount)}</dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-muted-foreground">{t("label")}</dt>
          <dd className="tabular-nums">{money(calc.discountGross > 0 ? -calc.discountGross : 0)}</dd>
        </div>
        <div className="flex justify-between gap-4 border-t border-border/60 pt-1.5 font-semibold">
          <dt>{t("grossAfter")}</dt>
          <dd className="tabular-nums text-primary">{money(calc.totalGross)}</dd>
        </div>
      </dl>

      <DialogFooter>
        {discount ? (
          <Button
            type="button"
            variant="ghost"
            className="text-destructive hover:text-destructive sm:mr-auto"
            onClick={() => onApply(null)}
          >
            {t("remove")}
          </Button>
        ) : null}
        <Button type="button" variant="outline" onClick={onCancel}>
          {t("cancel")}
        </Button>
        <Button type="submit" disabled={!draft && !discount}>
          {t("apply")}
        </Button>
      </DialogFooter>
    </form>
  );
}
