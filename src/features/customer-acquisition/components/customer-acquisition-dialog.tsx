"use client";

import { useEffect, useState, useTransition } from "react";
import { UserPlus } from "lucide-react";
import { useTranslations } from "next-intl";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { CustomerFormQrSection } from "@/features/customer-acquisition/components/customer-form-qr-section";
import { CustomerFormStatsSection } from "@/features/customer-acquisition/components/customer-form-stats-section";
import { EstimateRequestFormHeroCard } from "@/features/estimate-requests/components/estimate-request-form-hero-card";
import {
  getCustomerAcquisitionStatsAction,
  type CustomerAcquisitionStats,
} from "@/features/customer-acquisition/server/get-customer-acquisition-stats";
import type { Locale } from "@/lib/locale";
import { cn } from "@/lib/utils";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  locale: Locale;
  workspaceId: string | null;
  workspaceSlug: string | null;
};

export function CustomerAcquisitionDialog({
  open,
  onOpenChange,
  locale,
  workspaceId,
  workspaceSlug,
}: Props) {
  const t = useTranslations("customerAcquisition");
  const [stats, setStats] = useState<CustomerAcquisitionStats | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (!open || !workspaceId) {
      return;
    }

    function fetchStats() {
      startTransition(async () => {
        const result = await getCustomerAcquisitionStatsAction({ workspaceId: workspaceId!, locale });
        if (result.success) {
          setStats(result.data);
        } else {
          setStats(null);
        }
      });
    }

    fetchStats();

    function handleVisibilityChange() {
      if (document.visibilityState === "visible") {
        fetchStats();
      }
    }

    window.addEventListener("focus", fetchStats);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      window.removeEventListener("focus", fetchStats);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [open, workspaceId, locale]);

  useEffect(() => {
    if (!open) {
      setStats(null);
    }
  }, [open]);

  if (!workspaceSlug) {
    return null;
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        mobileFullscreen
        onOpenAutoFocus={(event) => event.preventDefault()}
        className={cn(
          "flex flex-col gap-5 bg-card p-4 text-card-foreground shadow-none",
          "max-sm:pt-[max(1rem,env(safe-area-inset-top))] max-sm:pb-[max(1rem,env(safe-area-inset-bottom))]",
          "sm:max-w-2xl sm:rounded-xl sm:border-border/60 sm:p-6 sm:shadow-sm",
        )}
      >
        <div className="flex items-center gap-3 pr-8">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
            <UserPlus className="size-5" strokeWidth={2} aria-hidden />
          </span>
          <div className="min-w-0 text-left">
            <DialogTitle className="text-lg leading-tight">{t("dialog.title")}</DialogTitle>
            <DialogDescription className="mt-1">{t("dialog.description")}</DialogDescription>
          </div>
        </div>

        <EstimateRequestFormHeroCard
          workspaceSlug={workspaceSlug}
          locale={locale}
          variant="dialog"
          className="w-full shrink-0"
        />

        <div className="space-y-4">
          <CustomerFormQrSection locale={locale} workspaceSlug={workspaceSlug} />
          <CustomerFormStatsSection stats={stats} loading={pending} locale={locale} />
        </div>
      </DialogContent>
    </Dialog>
  );
}
