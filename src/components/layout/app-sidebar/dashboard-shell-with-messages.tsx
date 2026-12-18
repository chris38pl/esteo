import type { ReactNode } from "react";

import { ClientMessages } from "@/components/i18n/client-messages";
import { DashboardShell as DashboardShellClient } from "@/components/layout/app-sidebar/dashboard-shell";
import { isIssueTrackerEnabled } from "@/lib/issue-tracker/guard";
import type { Locale } from "@/lib/locale";

/** The dashboard shell with the messages its sidebar, navbar and dialogs use. */
export function DashboardShell({ locale, children }: { locale: Locale; children: ReactNode }) {
  return (
    <ClientMessages
      locale={locale}
      scope={isIssueTrackerEnabled() ? ["dashboardShell", "issueReport"] : ["dashboardShell"]}
    >
      <DashboardShellClient locale={locale}>{children}</DashboardShellClient>
    </ClientMessages>
  );
}
