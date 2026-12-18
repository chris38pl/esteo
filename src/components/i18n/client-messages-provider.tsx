"use client";

import { useMemo, type ReactNode } from "react";
import { NextIntlClientProvider, useMessages } from "next-intl";

import { mergeMessages } from "@/i18n/pick-messages";
import type { Locale } from "@/lib/locale";

type MessageTree = Parameters<typeof mergeMessages>[0];

/**
 * Adds `messages` to the ones the parent provider already sent, for this subtree only.
 * Locale formats, time zone and `now` are inherited from the parent provider.
 */
export function ClientMessagesProvider({
  locale,
  messages,
  children,
}: {
  locale: Locale;
  messages: MessageTree;
  children: ReactNode;
}) {
  const parentMessages = useMessages() as MessageTree;
  const merged = useMemo(() => mergeMessages(parentMessages, messages), [parentMessages, messages]);

  return (
    <NextIntlClientProvider locale={locale} messages={merged}>
      {children}
    </NextIntlClientProvider>
  );
}
