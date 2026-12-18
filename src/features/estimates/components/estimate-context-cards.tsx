"use client";

import { Building2, CalendarClock, FileText, User } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";

import type { Locale } from "@/lib/locale";
import { cn } from "@/lib/utils";

interface EstimateContextCardsProps {
  requestNumber?: string | null;
  /** When set, the request number links to the request it came from. */
  requestHref?: string | null;
  customerName?: string | null;
  customerEmail?: string | null;
  investmentPropertyType?: string | null;
  investmentStreet?: string | null;
  investmentCity?: string | null;
  requestCreatedAt?: string | Date | null;
  updatedAt?: string | Date | null;
  updatedByEmail?: string | null;
  locale: Locale;
}

const iconClassName =
  "estimate-context-card__icon flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/8 text-primary ring-1 ring-primary/10";

export function EstimateContextCards({
  requestNumber,
  requestHref,
  customerName,
  customerEmail,
  investmentPropertyType,
  investmentStreet,
  investmentCity,
  requestCreatedAt,
  updatedAt,
  updatedByEmail,
  locale,
}: EstimateContextCardsProps) {
  const t = useTranslations("estimates.context");
  const dateLocale = locale === "pl" ? "pl-PL" : "en-US";

  const formatDate = (value: string | Date) =>
    new Intl.DateTimeFormat(dateLocale, {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    }).format(new Date(value));

  const formatDateTime = (value: string | Date) =>
    new Intl.DateTimeFormat(dateLocale, {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(value));

  const cards = [
    {
      key: "request",
      icon: FileText,
      heading: t("request"),
      primary: requestNumber ?? t("empty"),
      href: requestNumber && requestHref ? requestHref : null,
      secondary: requestCreatedAt
        ? t("createdOn", { date: formatDate(requestCreatedAt) })
        : t("noDate"),
    },
    {
      key: "investment",
      icon: Building2,
      heading: t("investment"),
      primary: investmentPropertyType ?? t("investmentFallback"),
      secondary: [investmentStreet, investmentCity].filter(Boolean).join(", ") || t("noAddress"),
    },
    {
      key: "client",
      icon: User,
      heading: t("client"),
      primary: customerName ?? customerEmail ?? t("empty"),
      secondary: customerName && customerEmail ? customerEmail : t("noEmail"),
    },
    {
      key: "updated",
      icon: CalendarClock,
      heading: t("lastUpdated"),
      primary: updatedAt ? formatDateTime(updatedAt) : t("noDate"),
      secondary: t("editedBy", {
        user: updatedByEmail ?? t("system"),
      }),
    },
  ];

  return (
    <section className="flex h-full min-h-[8.75rem] min-w-0 flex-1 flex-col overflow-hidden rounded-xl border border-border/70 bg-card/95 shadow-sm">
      <div className="estimate-context-grid min-h-0 flex-1">
        {cards.map((card) => {
          const Icon = card.icon;

          return (
            <div
              key={card.key}
              className={cn(
                "estimate-context-card flex h-full min-h-full min-w-0 items-center gap-3 self-stretch px-5 py-4",
                "bg-card/95",
              )}
            >
              <span className={iconClassName}>
                <Icon className="size-5" />
              </span>
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-muted-foreground">
                  {card.heading}
                </p>
                <p className="estimate-context-card__primary mt-1 truncate text-sm font-semibold text-foreground">
                  {"href" in card && card.href ? (
                    <Link
                      href={card.href}
                      className="text-primary underline-offset-4 hover:underline"
                    >
                      {card.primary}
                    </Link>
                  ) : (
                    card.primary
                  )}
                </p>
                <p className="mt-0.5 truncate text-xs text-muted-foreground">
                  {card.secondary}
                </p>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
