import type { ReactNode } from "react";

import { ClientMessages } from "@/components/i18n/client-messages";
import { resolveRequestLocale } from "@/i18n/request-locale";

/**
 * Sends the client messages this section uses (see src/i18n/client-message-scopes.ts).
 * Account settings: billing invoices and paid workspaces (the shell sends the rest).
 */
export default async function AccountLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;

  return (
    <ClientMessages locale={await resolveRequestLocale(locale)} scope="account">
      {children}
    </ClientMessages>
  );
}
