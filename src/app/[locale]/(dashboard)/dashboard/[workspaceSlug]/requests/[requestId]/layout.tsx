import type { Metadata } from "next";
import type { ReactNode } from "react";

import { createAppMetadata } from "@/features/app/metadata/create-app-metadata";
import { getRequestDocumentTitle } from "@/features/app/metadata/get-entity-document-title";
import { getViewerWorkspaceId } from "@/features/app/metadata/get-viewer-workspace-id";
import { resolveRequestLocale } from "@/i18n/request-locale";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; workspaceSlug: string; requestId: string }>;
}): Promise<Metadata> {
  const { locale: localeParam, workspaceSlug, requestId } = await params;
  const locale = await resolveRequestLocale(localeParam);

  const workspaceId = await getViewerWorkspaceId(workspaceSlug);

  const title = workspaceId
    ? await getRequestDocumentTitle({
        requestId,
        workspaceId,
        locale,
      })
    : "Esteo";

  return createAppMetadata({ title });
}

export default function WorkspaceRequestDetailLayout({ children }: { children: ReactNode }) {
  return <div className="mx-auto min-w-0 w-full max-w-full">{children}</div>;
}
