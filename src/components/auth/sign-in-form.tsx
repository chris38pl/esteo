// src\components\auth\sign-in-form.tsx
"use client";

import * as Clerk from "@clerk/elements/common";
import * as SignIn from "@clerk/elements/sign-in";
import Link from "next/link";
import { useTranslations } from "next-intl";

import { AppleOAuthButton } from "@/components/auth/apple-oauth-button";
import { GoogleOAuthButton } from "@/components/auth/google-oauth-button";
import { AuthLoadingIndicator } from "@/components/auth/auth-loading-indicator";
import {
  LocalizedClerkFieldError,
  LocalizedClerkGlobalError,
} from "@/components/auth/localized-clerk-errors";
import {
  SignInSecondFactorErrorBanner,
  SignInSecondFactorPrepare,
  SignInSecondFactorProvider,
  SignInSecondFactorResend,
} from "@/components/auth/sign-in-second-factor-prepare";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { authCrossLinkPath } from "@/lib/auth-cross-link";

export function SignInForm({
  locale,
  queryString = "",
}: {
  locale: string;
  queryString?: string;
}) {
  const t = useTranslations("auth");
  const c = useTranslations("common");

  return (
    <SignIn.Root
      routing="path"
      path={`/${locale}/sign-in`}
      fallback={<AuthLoadingIndicator message={t("signIn.loading")} />}
    >
      <LocalizedClerkGlobalError className="mb-4 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive" />
      <div id="clerk-captcha" />

      <SignIn.Step name="start">
        <div className="space-y-4">
          <Clerk.Field name="identifier" className="space-y-2">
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
            <Clerk.Input asChild type="password" required autoComplete="current-password">
              <Input className="h-10 rounded-lg" />
            </Clerk.Input>
            <LocalizedClerkFieldError className="text-xs text-destructive" />
          </Clerk.Field>

          <SignIn.Action submit asChild>
            <Button type="submit" className="h-11 w-full">
              {t("signIn.submit")}
            </Button>
          </SignIn.Action>

          <div className="flex items-center gap-3 pt-2">
            <Separator className="flex-1" />
            <span className="text-xs text-muted-foreground">{c("or")}</span>
            <Separator className="flex-1" />
          </div>

          <GoogleOAuthButton label={t("signIn.google")} />

          <AppleOAuthButton label={t("signIn.apple")} />

          <p className="text-center text-xs text-muted-foreground">
            {t("signIn.noAccount")}{" "}
            <Link
              href={authCrossLinkPath(locale, "sign-up", queryString)}
              className="font-medium text-primary hover:underline"
            >
              {t("signIn.createAccount")}
            </Link>
          </p>

          <p className="text-center text-xs text-muted-foreground">
            <Link
              href={`/${locale}/sign-in/forgot-password`}
              className="font-medium text-primary hover:underline"
            >
              {t("signIn.forgotPassword")}
            </Link>
          </p>
        </div>
      </SignIn.Step>

      <SignIn.Step name="verifications">
        <SignIn.Strategy name="email_code">
          <SignInSecondFactorProvider
            emailLimitMessage={t("errors.emailLimitExceeded")}
          >
            <SignInSecondFactorPrepare />
            <div className="space-y-4">
              <SignInSecondFactorErrorBanner className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive" />

              <p className="text-sm text-muted-foreground">
              {t("signIn.verifyEmailTitle")}{" "}
              <span className="font-medium text-foreground">
                <SignIn.SafeIdentifier />
              </span>
            </p>

            <Clerk.Field name="code" className="space-y-2">
              <Clerk.Label asChild>
                <Label>{t("fields.code")}</Label>
              </Clerk.Label>
              <Clerk.Input asChild required>
                <Input inputMode="numeric" autoComplete="one-time-code" className="h-10 rounded-lg" />
              </Clerk.Input>
              <LocalizedClerkFieldError className="text-xs text-destructive" />
            </Clerk.Field>

            <SignIn.Action submit asChild>
              <Button type="submit" className="h-11 w-full">
                {t("signIn.verifySubmit")}
              </Button>
            </SignIn.Action>

            <SignInSecondFactorResend
              resendLabel={t("signIn.resendCode")}
              resendWaitLabel={(seconds) =>
                t("signIn.resendCodeWait", { seconds })
              }
            />
            </div>
          </SignInSecondFactorProvider>
        </SignIn.Strategy>
      </SignIn.Step>
    </SignIn.Root>
  );
}
