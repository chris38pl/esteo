import type { ReactNode } from "react";

import { ClientMessages } from "@/components/i18n/client-messages";
import { resolveRequestLocale } from "@/i18n/request-locale";

/**
 * Sends the client messages this section uses (see src/i18n/client-message-scopes.ts).
 * Public estimate request form.
 */
export default async function PublicLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;

  return (
    <ClientMessages locale={await resolveRequestLocale(locale)} scope="publicEstimateRequest">
      {children}
    </ClientMessages>
  );
}
