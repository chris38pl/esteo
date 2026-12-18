"use client";

import { MarketingCTA } from "@/features/marketing/components/cta";
import { MarketingUserAvatarButton } from "@/features/marketing/components/marketing-user-avatar-button";
import { useMarketingAuthCta } from "@/features/marketing/lib/use-marketing-auth-cta";
import type { Locale } from "@/lib/locale";

/**
 * The static HTML has the signed-out button; Clerk `useAuth` swaps in "go to app" + avatar
 * on the client once it knows the session. The header's right column leaves room for both.
 */
export function MarketingHeaderAuth({ locale }: { locale: Locale }) {
  const { isSignedIn, copy, appHref } = useMarketingAuthCta(locale);

  if (!isSignedIn) {
    return (
      <MarketingCTA href={`/${locale}/sign-in`} size="sm" className="hidden md:inline-flex">
        {copy.headerSignIn}
      </MarketingCTA>
    );
  }

  return (
    <div className="flex items-center gap-2">
      <MarketingCTA href={appHref} size="sm" className="hidden md:inline-flex">
        {copy.goToApp}
      </MarketingCTA>
      <MarketingUserAvatarButton />
    </div>
  );
}
