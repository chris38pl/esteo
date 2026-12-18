import { setRequestLocale } from "next-intl/server";
import type { ReactNode } from "react";

import { MarketingShell } from "@/features/marketing/components/marketing-shell";
import type { Locale } from "@/lib/locale";
import { isLocale, locales } from "@/lib/locale";

/**
 * Marketing pages are prerendered per locale and served from the CDN.
 * Nothing under this layout may read the request (`auth()`, `headers()`, `cookies()`,
 * `searchParams`, `useSearchParams`): the signed-in state comes from Clerk `useAuth` on the client.
 */
export function generateStaticParams() {
  return locales.map((locale) => ({ locale }));
}

/** Any other first segment (e.g. a missing `/favicon.png`) is a 404, not a render of `/[locale]`. */
export const dynamicParams = false;

/** Refresh once a day so date-based copy stays current (footer year, days since last incident). */
export const revalidate = 86400;

export default async function MarketingLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale: localeParam } = await params;
  const locale: Locale = isLocale(localeParam) ? localeParam : "pl";

  setRequestLocale(locale);

  return <MarketingShell locale={locale}>{children}</MarketingShell>;
}
