"use client";

import Link from "next/link";
import { ArrowRight, LockKeyhole, Mail, UserRound } from "lucide-react";
import { useTranslations } from "next-intl";
import type { WorkspaceMemberSuspendedReason } from "@prisma/client";

import { Button } from "@/components/ui/button";
import { InvitationsHubShell } from "@/features/workspaces/components/invitations-hub-shell";

export type SuspendedWorkspaceNextStep = "workspaces" | "invitations" | "onboarding";

export type SuspendedWorkspaceAccessView = {
  workspaceName: string;
  reason: WorkspaceMemberSuspendedReason | null;
  ownerName: string | null;
  ownerEmail: string | null;
  nextStep: SuspendedWorkspaceNextStep;
  nextHref: string;
};

const NEXT_STEP_LABEL_KEYS = {
  workspaces: "actions.goToWorkspaces",
  invitations: "actions.viewInvitations",
  onboarding: "actions.createWorkspace",
} as const satisfies Record<SuspendedWorkspaceNextStep, string>;

function reasonKey(reason: WorkspaceMemberSuspendedReason | null) {
  return reason ?? "unknown";
}

function ownerFixKey(reason: WorkspaceMemberSuspendedReason | null) {
  return reason === "SEAT_OVERAGE" || reason === "UNPAID" ? reason : "unknown";
}

/** Tells a suspended member why they cannot open the workspace and who can restore access. */
export function SuspendedWorkspaceAccess({ view }: { view: SuspendedWorkspaceAccessView }) {
  const t = useTranslations("workspaces.suspendedAccess");
  const ownerLabel = view.ownerName ?? view.ownerEmail ?? t("ownerFallback", { workspaceName: view.workspaceName });

  return (
    <InvitationsHubShell>
      <article className="space-y-6 rounded-2xl border border-border/60 bg-card p-6 shadow-sm md:rounded-3xl md:p-8">
        <header className="flex items-start gap-3">
          <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl bg-amber-500/10 text-amber-600 ring-1 ring-border/60 dark:text-amber-400">
            <LockKeyhole className="size-5" strokeWidth={1.75} />
          </span>
          <div className="min-w-0 space-y-1">
            <p className="text-xs font-medium tracking-wide text-amber-700 uppercase dark:text-amber-400">
              {t("eyebrow")}
            </p>
            <h1 className="text-xl font-semibold tracking-tight break-words text-foreground">
              {t("title", { workspaceName: view.workspaceName })}
            </h1>
          </div>
        </header>

        <p className="text-sm leading-relaxed text-muted-foreground">
          {t(`reasons.${reasonKey(view.reason)}`)}
        </p>

        <section className="space-y-3 rounded-xl border border-border/60 bg-muted/15 p-4">
          <div className="space-y-1">
            <h2 className="text-sm font-semibold text-foreground">{t("contactTitle")}</h2>
            <p className="text-sm text-muted-foreground">{t(`ownerFix.${ownerFixKey(view.reason)}`)}</p>
          </div>
          <div className="flex min-w-0 items-center gap-3">
            <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
              <UserRound className="size-4" strokeWidth={1.75} />
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-foreground">{ownerLabel}</p>
              {view.ownerName && view.ownerEmail ? (
                <p className="text-xs break-all text-muted-foreground">{view.ownerEmail}</p>
              ) : null}
            </div>
          </div>
          {view.ownerEmail ? (
            <Button asChild variant="outline" className="w-full rounded-lg sm:w-auto">
              <a href={`mailto:${view.ownerEmail}`}>
                <Mail className="size-4" strokeWidth={1.75} />
                {t("emailOwner")}
              </a>
            </Button>
          ) : null}
        </section>

        <ul className="space-y-1.5 text-xs leading-relaxed text-muted-foreground">
          <li>{t("dataSafe")}</li>
          <li>{t("restoreHint")}</li>
        </ul>

        <Button asChild size="lg" className="w-full rounded-lg">
          <Link href={view.nextHref}>
            {t(NEXT_STEP_LABEL_KEYS[view.nextStep])}
            <ArrowRight className="size-4" strokeWidth={2.25} />
          </Link>
        </Button>
      </article>
    </InvitationsHubShell>
  );
}
