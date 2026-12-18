import { setRequestLocale } from "next-intl/server";
import { redirect } from "next/navigation";
import { BusinessDocumentType } from "@prisma/client";

import type { Locale } from "@/lib/locale";
import { isLocale } from "@/lib/locale";
import { isAvatarPreset } from "@/lib/avatars/user-avatar-presets";
import { requireAuth } from "@/server/auth/require-auth";
import { canEditWorkspaceContent } from "@/server/permissions/require-workspace";
import { timed } from "@/server/request-timing";
import { inaccessibleWorkspaceHref } from "@/server/workspaces/inaccessible-workspace";
import { resolveWorkspaceBySlug } from "@/server/workspaces/active-workspace";
import {
  getEstimateForEditor,
  getVersionWithTree,
  countRevisions,
} from "@/features/estimates/server/repository";
import { SyncDashboardBreadcrumbDetail } from "@/components/layout/dashboard-top-nav/sync-dashboard-breadcrumb-detail";
import { EstimateEditor } from "@/features/estimates/components/estimate-editor";
import {
  serializeEstimateForEditor,
  serializeVersionWithTree,
} from "@/features/estimates/lib/serialize-estimate";
import {
  estimateAiRulesApplied,
  loadEstimateGenerationContext,
} from "@/features/workspaces/lib/load-estimate-generation-context";
import { getIndustryOptionLabel } from "@/features/estimate-requests/config/industry-option-labels";
import { listDocumentFieldValues } from "@/features/industry-fields/server/repository";
import { readTypedFieldValue } from "@/features/industry-fields/server/map-field-value";
import { serializeAssistantMessages } from "@/features/estimates/lib/assistant/serialize-assistant-messages";
import { listAiMessagesByVersionId } from "@/features/estimates/server/ai-messages-repository";
import { getAssistantUsage } from "@/features/estimates/server/assistant-service";
import { serializeEstimateActivityLogs } from "@/features/estimates/lib/serialize-estimate-activity";
import { serializeEstimateNotes } from "@/features/estimates/lib/serialize-estimate-notes";
import { listActivityLogsByEstimateId } from "@/features/estimates/server/activity-log-repository";
import { isEstimatePinned } from "@/features/estimates/server/pinned-estimates";
import { listNotesByEstimateId } from "@/features/estimates/server/notes-repository";
import { serializePaymentInstallments } from "@/features/estimates/lib/serialize-payment-installments";
import { listPaymentInstallmentsByEstimateId } from "@/features/estimates/server/payment-installments-repository";
import { resolveUserEmailsByIds } from "@/features/users/server/resolve-user-emails";
import { listAttachmentsByEstimateId } from "@/features/attachments/server/attachments-repository";
import {
  serializeEstimateAttachments,
  serializeWorkspaceStorageSummary,
} from "@/features/attachments/lib/serialize-attachments";
import { getWorkspaceStorageSummary } from "@/features/attachments/server/assert-workspace-storage";
import { listEstimatePdfsByEstimateId } from "@/features/estimates/server/estimate-pdf-repository";
import { isEstimatePdfCacheHit } from "@/features/estimates/server/pdf-export-service";
import { serializeEstimatePdfs } from "@/features/estimates/lib/serialize-estimate-pdfs";
import { getMaxUndoSteps } from "@/server/permissions/entitlements";
import { findWorkspaceSettings } from "@/features/workspaces/server/repository";
import {
  buildWorkspaceCompanyProfileExport,
  serializeWorkspaceCompanyProfileClient,
} from "@/features/workspaces/lib/company-profile-for-export";
import { loadEstimateVersionWorkflow } from "@/features/estimates/server/load-estimate-version-workflow";
import type { EstimateVersionWorkflowClient } from "@/features/estimates/lib/serialize-estimate-version-workflow";

function readConfigurationSource(aiMetadata: unknown): {
  templateName: string | null;
} | null {
  if (!aiMetadata || typeof aiMetadata !== "object") {
    return null;
  }

  const metadata = aiMetadata as Record<string, unknown>;
  const snapshot = metadata.configurationSnapshot;
  if (!snapshot || typeof snapshot !== "object") {
    return null;
  }

  const snapshotRecord = snapshot as Record<string, unknown>;
  const template = snapshotRecord.template;
  const templateName =
    template && typeof template === "object" && typeof (template as Record<string, unknown>).name === "string"
      ? ((template as Record<string, string>).name ?? null)
      : null;

  if (!templateName) {
    return null;
  }

  return { templateName };
}

export default async function EstimateEditorPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; workspaceSlug: string; estimateId: string }>;
  searchParams: Promise<{ v?: string }>;
}) {
  const { locale, workspaceSlug, estimateId } = await params;
  const { v } = await searchParams;
  const resolvedLocale: Locale = isLocale(locale) ? locale : "pl";

  setRequestLocale(resolvedLocale);

  const user = await requireAuth(resolvedLocale);
  const resolved = await resolveWorkspaceBySlug(workspaceSlug, user.id);

  if (!resolved) {
    redirect(await inaccessibleWorkspaceHref(resolvedLocale, workspaceSlug, user.id));
  }

  const estimate = await timed("page.estimate", () =>
    getEstimateForEditor(estimateId, resolved.workspace.id),
  );

  if (!estimate) {
    redirect(`/${resolvedLocale}/dashboard/${workspaceSlug}/estimates`);
  }

  let activeVersionId = estimate.latestVersionId ?? estimate.versions[0]?.id;

  if (v) {
    const versionNumber = parseInt(v, 10);
    const found = estimate.versions.find((ver) => ver.versionNumber === versionNumber);
    if (found) {
      activeVersionId = found.id;
    }
  }

  const workspaceId = resolved.workspace.id;

  // Everything below depends only on the estimate, so it loads in one wave.
  const [
    canEdit,
    rawVersionTree,
    generationContext,
    requestFieldValues,
    aiMessageRows,
    aiUsage,
    pinned,
    userEmailsMap,
    noteRows,
    activityRows,
    paymentInstallmentRows,
    attachmentRows,
    pdfRows,
    maxUndoSteps,
    revisionCount,
    workspaceSettings,
    loadedVersionWorkflow,
  ] = await timed("page.data", () => Promise.all([
    // VIEWERs get a read-only editor: every editor write needs MEMBER on the server.
    canEditWorkspaceContent(user, workspaceId),
    activeVersionId ? getVersionWithTree(activeVersionId, workspaceId) : Promise.resolve(null),
    loadEstimateGenerationContext(workspaceId, resolvedLocale),
    estimate.estimateRequest
      ? listDocumentFieldValues({
          workspaceId,
          documentType: BusinessDocumentType.ESTIMATE_REQUEST,
          documentId: estimate.estimateRequest.id,
        })
      : Promise.resolve([]),
    activeVersionId != null
      ? listAiMessagesByVersionId(activeVersionId, workspaceId)
      : Promise.resolve([]),
    getAssistantUsage(workspaceId),
    isEstimatePinned({ userId: user.id, workspaceId, estimateId }),
    // The active version is one of `estimate.versions`, so its author is covered here.
    resolveUserEmailsByIds(estimate.versions.map((version) => version.createdByUserId)),
    listNotesByEstimateId(estimateId),
    listActivityLogsByEstimateId(estimateId),
    listPaymentInstallmentsByEstimateId(estimateId),
    listAttachmentsByEstimateId(estimateId, workspaceId),
    listEstimatePdfsByEstimateId(estimateId),
    getMaxUndoSteps(workspaceId),
    activeVersionId != null ? countRevisions(activeVersionId) : Promise.resolve(0),
    findWorkspaceSettings(workspaceId),
    activeVersionId
      ? loadEstimateVersionWorkflow(
          activeVersionId,
          workspaceId,
          estimate.estimateRequest?.customerData,
        )
      : Promise.resolve(null),
  ]));

  const serializedTree = rawVersionTree ? serializeVersionWithTree(rawVersionTree) : null;
  const configurationSource = readConfigurationSource(estimate.aiMetadata);
  const sectionCount = serializedTree?.sections.length ?? 0;
  const requestStatus = estimate.estimateRequest?.status ?? "none";
  // Remount only for a new version, an AI draft filling in (empty → filled) or a request status
  // change. Adding or deleting a section must not remount: that would drop the open tab and state.
  const editorKey = `${activeVersionId ?? "none"}-${sectionCount === 0 ? "empty" : "filled"}-${requestStatus}`;

  const rulesApplied = generationContext
    ? estimateAiRulesApplied(generationContext)
    : false;

  const propertyTypeValue = requestFieldValues.find(
    (field) => field.fieldKey === "property_type",
  );
  const rawPropertyType = propertyTypeValue
    ? readTypedFieldValue(propertyTypeValue)
    : null;
  const investmentPropertyType =
    typeof rawPropertyType === "string" && rawPropertyType.length > 0
      ? getIndustryOptionLabel(
          "property_type",
          rawPropertyType,
          resolvedLocale,
          "label",
        )
      : null;

  const initialAiMessages = serializeAssistantMessages(aiMessageRows);

  const breadcrumbLabel =
    estimate.title?.trim() ||
    estimate.estimateRequest?.requestNumber?.trim() ||
    null;

  const userEmailsById = Object.fromEntries(userEmailsMap);
  const initialNotes = serializeEstimateNotes(noteRows);
  const initialActivityLogs = serializeEstimateActivityLogs(activityRows);
  const initialPaymentInstallments = serializePaymentInstallments(paymentInstallmentRows);
  const initialAttachments = serializeEstimateAttachments(attachmentRows);
  const storageSummary = serializeWorkspaceStorageSummary(
    getWorkspaceStorageSummary({
      attachmentStorageUsedBytes: resolved.workspace.attachmentStorageUsedBytes,
      attachmentStorageLimitBytes: resolved.workspace.attachmentStorageLimitBytes,
    }),
  );
  const initialPdfDocuments = serializeEstimatePdfs(pdfRows);
  // Same test as the export action's fast path, which is the only path open to VIEWERs.
  const activePdfRow = pdfRows.find((row) => row.versionId === activeVersionId);
  const hasCurrentPdf =
    activePdfRow != null &&
    rawVersionTree != null &&
    isEstimatePdfCacheHit(
      activePdfRow,
      workspaceId,
      activePdfRow.id,
      rawVersionTree.updatedAt,
      resolvedLocale,
    );

  const availableUndoSteps = Math.min(revisionCount, maxUndoSteps);
  const workspaceCompanyProfile = serializeWorkspaceCompanyProfileClient({
    name: resolved.workspace.name,
    settings: workspaceSettings,
  });
  const workspaceCompanyProfileExport = buildWorkspaceCompanyProfileExport({
    name: resolved.workspace.name,
    settings: workspaceSettings,
  });
  const versionWorkflow: EstimateVersionWorkflowClient = loadedVersionWorkflow ?? {
    status: rawVersionTree?.status ?? "DRAFT",
    archivedAt: rawVersionTree?.archivedAt?.toISOString() ?? null,
    lastSentAt: null,
    lastSentToEmail: null,
    acceptedAt: null,
    rejectedAt: null,
    successfulSendCount: 0,
    activeSend: null,
    defaultCustomerEmail: null,
  };

  return (
    <>
      <SyncDashboardBreadcrumbDetail label={breadcrumbLabel} />
      <EstimateEditor
        key={editorKey}
        estimate={serializeEstimateForEditor(estimate, sectionCount)}
        versionTree={serializedTree}
        activeVersionId={activeVersionId ?? null}
        workspaceSlug={workspaceSlug}
        locale={resolvedLocale}
        rulesApplied={rulesApplied}
        configurationSource={configurationSource}
        investmentPropertyType={investmentPropertyType}
        initialAiMessages={initialAiMessages}
        initialAiUsage={aiUsage}
        isPinned={pinned}
        userEmailsById={userEmailsById}
        initialNotes={initialNotes}
        initialActivityLogs={initialActivityLogs}
        initialPaymentInstallments={initialPaymentInstallments}
        initialAttachments={initialAttachments}
        initialPdfDocuments={initialPdfDocuments}
        storageSummary={storageSummary}
        currentUserId={user.id}
        currentUserAvatarUrl={user.avatarUrl}
        currentUserAvatarPreset={
          isAvatarPreset(user.avatarPreset) ? user.avatarPreset : null
        }
        maxUndoSteps={maxUndoSteps}
        availableUndoSteps={availableUndoSteps}
        workspaceCompanyProfile={workspaceCompanyProfile}
        workspaceLogoUrl={workspaceCompanyProfileExport.logoUrl}
        versionWorkflow={versionWorkflow}
        workspaceIndustry={resolved.workspace.industry}
        canEdit={canEdit}
        hasCurrentPdf={hasCurrentPdf}
      />
    </>
  );
}
