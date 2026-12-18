import type { ReactNode } from "react";

import { ClientMessages } from "@/components/i18n/client-messages";
import { resolveRequestLocale } from "@/i18n/request-locale";

/** Full dashboard main width - same shell as estimate editor routes. */
export default async function BillingLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;

  return (
    <ClientMessages locale={await resolveRequestLocale(locale)} scope="billing">
      <div className="mx-auto min-w-0 w-full max-w-full">{children}</div>
    </ClientMessages>
  );
}
