import { redirect } from "next/navigation";
import { setRequestLocale } from "next-intl/server";

import { TipsListPanel } from "@/features/tips/components/tips-list-panel";
import type { Locale } from "@/lib/locale";
import { isLocale } from "@/lib/locale";
import { requireAuth } from "@/server/auth/require-auth";
import { inaccessibleWorkspaceHref } from "@/server/workspaces/inaccessible-workspace";
import { resolveWorkspaceBySlug } from "@/server/workspaces/active-workspace";

export default async function TipsPage({
  params,
}: {
  params: Promise<{ locale: string; workspaceSlug: string }>;
}) {
  const { locale, workspaceSlug } = await params;
  const resolvedLocale: Locale = isLocale(locale) ? locale : "pl";

  setRequestLocale(resolvedLocale);

  const user = await requireAuth(resolvedLocale);
  const resolved = await resolveWorkspaceBySlug(workspaceSlug, user.id);

  if (!resolved) {
    redirect(await inaccessibleWorkspaceHref(resolvedLocale, workspaceSlug, user.id));
  }

  return (
    <TipsListPanel locale={resolvedLocale} workspaceSlug={resolved.canonicalSlug} />
  );
}
