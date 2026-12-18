import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";

import { HomeLandingFloatingControls } from "@/features/landing/components/home-landing-floating-controls";
import { HomeLandingPage } from "@/features/landing/components/home-landing-page";
import { createMarketingPageMetadata } from "@/features/marketing/seo/create-page-metadata";
import type { Locale } from "@/lib/locale";
import { isLocale } from "@/lib/locale";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale: localeParam } = await params;
  const locale: Locale = isLocale(localeParam) ? localeParam : "pl";
  return createMarketingPageMetadata(locale, "home");
}

export default async function MarketingHomePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale: localeParam } = await params;
  const locale: Locale = isLocale(localeParam) ? localeParam : "pl";

  setRequestLocale(locale);

  return (
    <>
      <HomeLandingFloatingControls locale={locale} />
      <HomeLandingPage locale={locale} />
    </>
  );
}
