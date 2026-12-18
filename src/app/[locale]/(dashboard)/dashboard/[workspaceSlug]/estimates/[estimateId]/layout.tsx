import type { Metadata } from "next";
import type { ReactNode } from "react";

import { createAppMetadata } from "@/features/app/metadata/create-app-metadata";
import { getEstimateDocumentTitle } from "@/features/app/metadata/get-entity-document-title";
import { getViewerWorkspaceId } from "@/features/app/metadata/get-viewer-workspace-id";
import { resolveRequestLocale } from "@/i18n/request-locale";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; workspaceSlug: string; estimateId: string }>;
}): Promise<Metadata> {
  const { locale: localeParam, workspaceSlug, estimateId } = await params;
  const locale = await resolveRequestLocale(localeParam);

  const workspaceId = await getViewerWorkspaceId(workspaceSlug);

  const title = workspaceId
    ? await getEstimateDocumentTitle({
        estimateId,
        workspaceId,
        locale,
      })
    : "Esteo";

  return createAppMetadata({ title });
}

/** Keeps the estimate editor within the dashboard main column (no horizontal bleed). */
export default function EstimateEditorLayout({ children }: { children: React.ReactNode }) {
  return <div className="mx-auto min-w-0 w-full max-w-full">{children}</div>;
}
