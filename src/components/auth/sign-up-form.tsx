"use client";

import * as Clerk from "@clerk/elements/common";
import * as SignUp from "@clerk/elements/sign-up";
import { useSignUp } from "@clerk/nextjs";
import Link from "next/link";
import { useRef, useState, type MouseEvent } from "react";
import { useTranslations } from "next-intl";

import { AppleOAuthButton } from "@/components/auth/apple-oauth-button";
import { GoogleOAuthButton } from "@/components/auth/google-oauth-button";
import { SignUpContinue } from "@/components/auth/sign-up-continue";
import { SignUpTermsAcceptance } from "@/components/auth/sign-up-terms-acceptance";
import {
  SignUpVerificationErrorBanner,
  SignUpVerificationErrorProvider,
  SignUpVerificationPrepareDedup,
} from "@/components/auth/sign-up-verification-prepare-dedup";
import {
  LocalizedClerkFieldError,
  LocalizedClerkGlobalError,
} from "@/components/auth/localized-clerk-errors";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { authCrossLinkPath } from "@/lib/auth-cross-link";
import type { Locale } from "@/lib/locale";

function SignUpVerifyEmail() {
  const { isLoaded, signUp } = useSignUp();
  const email = signUp?.emailAddress;

  if (!isLoaded || !email) {
    return null;
  }

  return email;
}

export function SignUpForm({
  locale,
  queryString = "",
}: {
  locale: Locale;
  queryString?: string;
}) {
  const t = useTranslations("auth");
  const c = useTranslations("common");
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [showTermsError, setShowTermsError] = useState(false);
  const termsCheckboxRef = useRef<HTMLButtonElement>(null);

  const handleTermsChange = (accepted: boolean) => {
    setTermsAccepted(accepted);
    if (accepted) {
      setShowTermsError(false);
    }
  };

  // Buttons stay clickable without consent; a click points the user to the checkbox.
  const promptForTerms = () => {
    setShowTermsError(true);
    termsCheckboxRef.current?.focus();
  };

  // Also catches Enter in a field: implicit submission clicks the submit button.
  const handleSubmitClick = (event: MouseEvent<HTMLButtonElement>) => {
    if (!termsAccepted) {
      event.preventDefault();
      promptForTerms();
    }
  };

  return (
    <SignUpVerificationErrorProvider
      emailLimitMessage={t("errors.emailLimitExceeded")}
    >
      <SignUp.Root
        routing="path"
        path={`/${locale}/sign-up`}
      >
        <SignUpVerificationPrepareDedup />
      <LocalizedClerkGlobalError className="mb-4 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive" />
      <div id="clerk-captcha" />

      <SignUp.Step name="start">
        <div className="space-y-4">
          <Clerk.Field name="firstName" className="space-y-2">
            <Clerk.Label asChild>
              <Label>{t("fields.name")}</Label>
            </Clerk.Label>
            <Clerk.Input asChild type="text" required autoComplete="name">
              <Input
                placeholder={t("fields.namePlaceholder")}
                className="h-10 rounded-lg"
              />
            </Clerk.Input>
            <LocalizedClerkFieldError className="text-xs text-destructive" />
          </Clerk.Field>

          <Clerk.Field name="emailAddress" className="space-y-2">
            <Clerk.Label asChild>
              <Label>{t("fields.email")}</Label>
            </Clerk.Label>
            <Clerk.Input asChild type="email" required autoComplete="email">
              <Input
                placeholder={t("fields.emailPlaceholder")}
                className="h-10 rounded-lg"
              />
            </Clerk.Input>
            <LocalizedClerkFieldError className="text-xs text-destructive" />
          </Clerk.Field>

          <Clerk.Field name="password" className="space-y-2">
            <Clerk.Label asChild>
              <Label>{t("fields.password")}</Label>
            </Clerk.Label>
            <Clerk.Input asChild type="password" required autoComplete="new-password">
              <Input className="h-10 rounded-lg" />
            </Clerk.Input>
            <LocalizedClerkFieldError className="text-xs text-destructive" />
          </Clerk.Field>

          <SignUpTermsAcceptance
            locale={locale}
            accepted={termsAccepted}
            onAcceptedChange={handleTermsChange}
            showError={showTermsError}
            checkboxRef={termsCheckboxRef}
          />

          <SignUp.Action submit asChild>
            <Button type="submit" className="h-11 w-full" onClick={handleSubmitClick}>
              {t("signUp.submit")}
            </Button>
          </SignUp.Action>

          <div className="flex items-center gap-3 pt-2">
            <Separator className="flex-1" />
            <span className="text-xs text-muted-foreground">{c("or")}</span>
            <Separator className="flex-1" />
          </div>

          <GoogleOAuthButton
            label={t("signUp.google")}
            blocked={!termsAccepted}
            onBlockedClick={promptForTerms}
          />

          <AppleOAuthButton
            label={t("signUp.apple")}
            blocked={!termsAccepted}
            onBlockedClick={promptForTerms}
          />

          <p className="text-center text-xs text-muted-foreground">
            {t("signUp.haveAccount")}{" "}
            <Link
              href={authCrossLinkPath(locale, "sign-in", queryString)}
              className="font-medium text-primary hover:underline"
            >
              {t("signUp.signInLink")}
            </Link>
          </p>
        </div>
      </SignUp.Step>

      <SignUp.Step name="continue">
        <SignUpContinue />
      </SignUp.Step>

      <SignUp.Step name="verifications">
        <SignUp.Strategy name="email_code">
          <div className="space-y-4">
            <SignUpVerificationErrorBanner className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive" />

            <p className="text-sm text-muted-foreground">
              {t("signUp.verifyEmailTitle")}{" "}
              <span className="font-medium text-foreground">
                <SignUpVerifyEmail />
              </span>
            </p>

            <Clerk.Field name="code" className="space-y-2">
              <Clerk.Label asChild>
                <Label>{t("fields.code")}</Label>
              </Clerk.Label>
              <Clerk.Input asChild required>
                <Input inputMode="numeric" autoComplete="one-time-code" />
              </Clerk.Input>
              <LocalizedClerkFieldError className="text-xs text-destructive" />
            </Clerk.Field>

            <SignUp.Action submit asChild>
              <Button type="submit" className="w-full">
                {t("signUp.verifySubmit")}
              </Button>
            </SignUp.Action>

            <SignUp.Action
              resend
              fallback={({ resendableAfter }) => (
                <p className="text-center text-xs text-muted-foreground">
                  {t("signUp.resendCodeWait", { seconds: resendableAfter })}
                </p>
              )}
              asChild
            >
              <button
                type="button"
                className="w-full text-center text-xs font-medium text-primary hover:underline disabled:opacity-50"
              >
                {t("signUp.resendCode")}
              </button>
            </SignUp.Action>
          </div>
        </SignUp.Strategy>
      </SignUp.Step>
    </SignUp.Root>
    </SignUpVerificationErrorProvider>
  );
}
