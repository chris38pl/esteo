import "server-only";

import type { ReactNode } from "react";

import { ClientMessagesProvider } from "@/components/i18n/client-messages-provider";
import { CLIENT_MESSAGE_SCOPES, type ClientMessageScope } from "@/i18n/client-message-scopes";
import { getMessagesForLocale } from "@/i18n/messages";
import { pickMessages } from "@/i18n/pick-messages";
import type { Locale } from "@/lib/locale";

const pickedByKey = new Map<string, ReturnType<typeof pickMessages>>();

/** Messages of the given scopes, for a `NextIntlClientProvider`. Picked once per locale and scope set. */
export function getClientMessages(
  locale: Locale,
  scopes: readonly ClientMessageScope[],
): ReturnType<typeof pickMessages> {
  const key = `${locale}:${scopes.join(",")}`;
  let picked = pickedByKey.get(key);
  if (!picked) {
    picked = pickMessages(
      getMessagesForLocale(locale),
      scopes.flatMap((scope) => CLIENT_MESSAGE_SCOPES[scope]),
    );
    pickedByKey.set(key, picked);
  }
  return picked;
}

/**
 * Sends the messages of `scope` to the client components below, on top of what the layouts
 * above already sent. See src/i18n/client-message-scopes.ts.
 */
export function ClientMessages({
  locale,
  scope,
  children,
}: {
  locale: Locale;
  scope: ClientMessageScope | readonly ClientMessageScope[];
  children: ReactNode;
}) {
  const scopes = typeof scope === "string" ? [scope] : scope;
  return (
    <ClientMessagesProvider locale={locale} messages={getClientMessages(locale, scopes)}>
      {children}
    </ClientMessagesProvider>
  );
}
