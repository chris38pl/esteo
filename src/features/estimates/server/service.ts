import { BusinessDocumentType } from "@prisma/client";
import { prisma } from "@/db/client";
import { getIndustryFieldsForDocument } from "@/features/industry-fields/server/get-fields-for-workspace";
import {
  upsertDocumentFieldValues,
  validateDocumentFieldValues,
} from "@/features/industry-fields/server/validate-document-values";
import { buildEstimateTitleFromPublicRequest } from "@/features/estimates/lib/build-estimate-title-from-public-request";
import { coerceIndustryFieldValues } from "@/features/estimate-requests/lib/coerce-industry-field-values";
import type { InternalEstimateCreateInput } from "@/features/estimate-requests/schemas/request";
import {
  discountFromColumns,
  isSameDiscount,
  normalizeDiscount,
} from "@/features/estimates/lib/estimate-discount";
import type { Locale } from "@/lib/locale";
import {
  assertCanCreateEstimate,
  getMaxUndoSteps,
} from "@/server/permissions/entitlements";
import {
  scheduleUpsertSearchDocumentForEstimate,
  scheduleUpsertSearchDocumentForInquiry,
} from "@/features/search/server/index-service";
import { recordUsageInTx } from "@/server/billing/usage-service";
import { tasks } from "@trigger.dev/sdk";
import type { generateEstimateDraftTask } from "@/trigger/generate-estimate-draft";
import type { User } from "@prisma/client";
import { requireWorkspace } from "@/server/permissions/require-workspace";
import {
  ESTIMATE_ACTIVITY_ACTIONS,
  logEstimateActivity,
} from "./activity-log";
import {
  assertVersionEditable,
  archiveEstimateVersion as archiveEstimateVersionInRepository,
  autoSave,
  createVersionCopy,
  ESTIMATE_WRITE_TRANSACTION,
  deleteEstimateVersion as deleteEstimateVersionInRepository,
  deleteRevision,
  getRevisions,
  restoreRevision,
  unarchiveEstimateVersion as unarchiveEstimateVersionInRepository,
  updateEstimateTitle as updateEstimateTitleInRepository,
  type AutoSaveData,
  type AutoSaveResult,
} from "./repository";
import { serverPerfEnd, serverPerfStart } from "@/features/estimates/lib/server-perf";
import { markAssistantProposalUndone } from "./assistant-service";
export { retryEstimateDraftGeneration } from "./retry-estimate-draft-generation";

// ---------------------------------------------------------------------------
// Internal estimate creation
// ---------------------------------------------------------------------------

export async function createInternalEstimate(
  input: {
    userId: string;
    workspaceId: string;
    locale: Locale;
  } & InternalEstimateCreateInput,
): Promise<{ estimateId: string }> {
  await assertCanCreateEstimate(input.workspaceId);

  const workspace = await prisma.workspace.findFirst({
    where: { id: input.workspaceId, deletedAt: null },
    select: { id: true, industry: true },
  });

  if (!workspace) {
    throw new Error("Workspace not found.");
  }

  const fields = await getIndustryFieldsForDocument({
    workspaceId: workspace.id,
    documentType: BusinessDocumentType.ESTIMATE_REQUEST,
    locale: input.locale,
  });

  const dynamicValues = coerceIndustryFieldValues({
    fields,
    values: input.industryFields,
  });

  await validateDocumentFieldValues({
    industry: workspace.industry,
    documentType: BusinessDocumentType.ESTIMATE_REQUEST,
    values: dynamicValues,
  });

  const explicitTitle = input.title?.trim() || undefined;
  const generatedTitle = buildEstimateTitleFromPublicRequest({
    industry: workspace.industry,
    fullName: input.customer.fullName,
    address: input.address,
    industryFieldValues: dynamicValues,
    locale: input.locale,
  });
  const estimateTitle = explicitTitle ?? generatedTitle ?? null;

  const requestNumber = await generateInternalRequestNumber(input.workspaceId);

  const { estimateId, versionId, requestId } = await prisma.$transaction(async (tx) => {
    const { estimateId: eid, versionId: vid } = await createEstimateWithFirstVersionInTx(
      tx,
      {
        workspaceId: input.workspaceId,
        title: estimateTitle ?? undefined,
        createdByUserId: input.userId,
      },
    );

    const createdRequest = await tx.estimateRequest.create({
      data: {
        workspaceId: input.workspaceId,
        requestNumber,
        estimateId: eid,
        customerData: {
          fullName: input.customer.fullName,
          email: input.customer.email,
          phone: input.customer.phone,
          project: {
            preferredStartDate: input.project.preferredStartDate,
          },
        },
        address: input.address,
        projectDescription: input.project.description,
        attachments: [],
        aiMetadata: {
          source: "internal_dashboard",
          createdByUserId: input.userId,
        },
      },
      select: { id: true },
    });

    await recordUsageInTx(tx, {
      workspaceId: input.workspaceId,
      userId: input.userId,
      meter: "ESTIMATE_CREATED",
    });

    return { estimateId: eid, versionId: vid, requestId: createdRequest.id };
  });

  if (Object.keys(dynamicValues).length > 0) {
    await upsertDocumentFieldValues({
      workspaceId: input.workspaceId,
      industry: workspace.industry,
      documentType: BusinessDocumentType.ESTIMATE_REQUEST,
      documentId: requestId,
      values: dynamicValues,
    });
  }

  await tasks.trigger<typeof generateEstimateDraftTask>("generate-estimate-draft", {
    estimateRequestId: requestId,
    estimateId,
    versionId,
    workspaceId: input.workspaceId,
    locale: input.locale,
  });

  await logEstimateActivity({
    estimateId,
    workspaceId: input.workspaceId,
    actorType: "USER",
    actorUserId: input.userId,
    category: "ESTIMATE",
    action: ESTIMATE_ACTIVITY_ACTIONS.estimate_created,
    metadata: { source: "manual" },
  });

  scheduleUpsertSearchDocumentForEstimate(estimateId);
  scheduleUpsertSearchDocumentForInquiry(requestId);

  return { estimateId };
}

// ---------------------------------------------------------------------------
// Version management
// ---------------------------------------------------------------------------

export async function createNewVersion(input: {
  estimateId: string;
  workspaceId: string;
  userId: string;
}): Promise<{ versionId: string; versionNumber: number }> {
  const estimate = await prisma.estimate.findFirstOrThrow({
    where: { id: input.estimateId, workspaceId: input.workspaceId, deletedAt: null },
    include: {
      versions: { select: { id: true, versionNumber: true } },
      latestVersion: { select: { id: true } },
    },
  });

  if (estimate.versions.length >= 10) {
    throw new Error("VERSION_LIMIT_REACHED");
  }

  const maxVersionNumber = Math.max(...estimate.versions.map((v) => v.versionNumber));
  const newVersionNumber = maxVersionNumber + 1;
  const fromVersionId = estimate.latestVersionId ?? estimate.versions[0].id;

  const { versionId } = await createVersionCopy({
    fromVersionId,
    workspaceId: input.workspaceId,
    userId: input.userId,
    newVersionNumber,
  });

  await logEstimateActivity({
    estimateId: input.estimateId,
    workspaceId: input.workspaceId,
    actorType: "USER",
    actorUserId: input.userId,
    category: "VERSION",
    action: ESTIMATE_ACTIVITY_ACTIONS.version_created,
    metadata: { versionNumber: newVersionNumber },
  });

  return { versionId, versionNumber: newVersionNumber };
}

export async function archiveEstimateVersion(input: {
  estimateId: string;
  versionId: string;
  workspaceId: string;
  userId: string;
}): Promise<void> {
  const version = await prisma.estimateVersion.findFirst({
    where: {
      id: input.versionId,
      workspaceId: input.workspaceId,
      estimateId: input.estimateId,
    },
    select: { versionNumber: true, status: true, archivedAt: true },
  });

  if (!version) {
    await archiveEstimateVersionInRepository(input);
    return;
  }

  const wasArchived = version.archivedAt != null;
  await archiveEstimateVersionInRepository(input);

  if (wasArchived) {
    return;
  }

  await logEstimateActivity({
    estimateId: input.estimateId,
    workspaceId: input.workspaceId,
    actorType: "USER",
    actorUserId: input.userId,
    category: "VERSION",
    action: ESTIMATE_ACTIVITY_ACTIONS.version_archived,
    metadata: { versionNumber: version.versionNumber },
  });
}

export async function unarchiveEstimateVersion(input: {
  estimateId: string;
  versionId: string;
  workspaceId: string;
  userId: string;
}): Promise<void> {
  const version = await prisma.estimateVersion.findFirst({
    where: {
      id: input.versionId,
      workspaceId: input.workspaceId,
      estimateId: input.estimateId,
    },
    select: { versionNumber: true, status: true, archivedAt: true },
  });

  if (!version) {
    await unarchiveEstimateVersionInRepository(input);
    return;
  }

  const wasArchived = version.archivedAt != null;
  await unarchiveEstimateVersionInRepository(input);

  if (!wasArchived) {
    return;
  }

  await logEstimateActivity({
    estimateId: input.estimateId,
    workspaceId: input.workspaceId,
    actorType: "USER",
    actorUserId: input.userId,
    category: "VERSION",
    action: ESTIMATE_ACTIVITY_ACTIONS.version_unarchived,
    metadata: { versionNumber: version.versionNumber },
  });
}

export async function deleteEstimateVersion(input: {
  estimateId: string;
  versionId: string;
  workspaceId: string;
  userId: string;
}): Promise<{ redirectVersionNumber: number }> {
  const deleting = await prisma.estimateVersion.findFirst({
    where: {
      id: input.versionId,
      workspaceId: input.workspaceId,
      estimateId: input.estimateId,
    },
    select: { versionNumber: true },
  });

  if (!deleting) {
    throw new Error("VERSION_NOT_FOUND");
  }

  const result = await deleteEstimateVersionInRepository(input);

  await logEstimateActivity({
    estimateId: input.estimateId,
    workspaceId: input.workspaceId,
    actorType: "USER",
    actorUserId: input.userId,
    category: "VERSION",
    action: ESTIMATE_ACTIVITY_ACTIONS.version_deleted,
    metadata: { versionNumber: deleting.versionNumber },
  });

  return result;
}

// ---------------------------------------------------------------------------
// Undo
// ---------------------------------------------------------------------------

export async function undoLastChange(input: {
  versionId: string;
  workspaceId: string;
  userId: string;
}): Promise<void> {
  await assertVersionEditable(input.versionId, input.workspaceId);

  const maxSteps = await getMaxUndoSteps(input.workspaceId);
  const revisions = await getRevisions(input.versionId, maxSteps);

  if (revisions.length === 0) {
    throw new Error("NO_REVISIONS");
  }

  const latest = revisions[0];
  await restoreRevision(input.versionId, input.workspaceId, latest.id);
  await deleteRevision(latest.id, input.versionId);
  await markAssistantProposalUndone(latest.id);
}

// ---------------------------------------------------------------------------
// Estimate metadata
// ---------------------------------------------------------------------------

export async function updateEstimateTitle(
  user: User,
  input: {
    estimateId: string;
    workspaceId: string;
    title: string | null;
  },
): Promise<{ title: string | null }> {
  await requireWorkspace(user, input.workspaceId);
  const result = await updateEstimateTitleInRepository(input);

  await logEstimateActivity({
    estimateId: input.estimateId,
    workspaceId: input.workspaceId,
    actorType: "USER",
    actorUserId: user.id,
    category: "ESTIMATE",
    action: ESTIMATE_ACTIVITY_ACTIONS.estimate_renamed,
  });

  scheduleUpsertSearchDocumentForEstimate(input.estimateId);

  return result;
}

// ---------------------------------------------------------------------------
// Autosave
// ---------------------------------------------------------------------------

export async function autoSaveVersion(input: {
  versionId: string;
  workspaceId: string;
  userId: string;
  data: AutoSaveData;
  expectedUpdatedAt: Date;
}): Promise<AutoSaveResult> {
  // autoSave reads the version once and returns the values from before the save
  // (margin, discount, estimate, number) that the logs below need.
  serverPerfStart("autoSaveAction.autoSaveVersion.autoSave");
  const { before: current, ...result } = await autoSave({
    versionId: input.versionId,
    workspaceId: input.workspaceId,
    data: input.data,
    expectedUpdatedAt: input.expectedUpdatedAt,
  });
  serverPerfEnd("autoSaveAction.autoSaveVersion.autoSave");

  if (
    current &&
    !result.conflict &&
    input.data.marginPercent !== undefined &&
    Number(current.marginPercent) !== input.data.marginPercent
  ) {
    serverPerfStart("autoSaveAction.autoSaveVersion.logMarginActivity");
    await logEstimateActivity({
      estimateId: current.estimateId,
      workspaceId: input.workspaceId,
      actorType: "USER",
      actorUserId: input.userId,
      category: "FINANCIAL",
      action: ESTIMATE_ACTIVITY_ACTIONS.margin_changed,
      metadata: {
        versionNumber: current.versionNumber,
        oldMargin: Number(current.marginPercent),
        newMargin: input.data.marginPercent,
      },
    });
    serverPerfEnd("autoSaveAction.autoSaveVersion.logMarginActivity");
  }

  if (
    current &&
    !result.conflict &&
    input.data.discount !== undefined &&
    !isSameDiscount(current.discount, input.data.discount)
  ) {
    const discount = normalizeDiscount(input.data.discount);
    await logEstimateActivity({
      estimateId: current.estimateId,
      workspaceId: input.workspaceId,
      actorType: "USER",
      actorUserId: input.userId,
      category: "FINANCIAL",
      action: discount
        ? ESTIMATE_ACTIVITY_ACTIONS.discount_set
        : ESTIMATE_ACTIVITY_ACTIONS.discount_removed,
      metadata: {
        versionNumber: current.versionNumber,
        ...(discount ? { discountType: discount.type, discountValue: discount.value } : {}),
      },
    });
  }

  return result;
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

async function getRequestIdForEstimate(estimateId: string): Promise<string> {
  const req = await prisma.estimateRequest.findFirstOrThrow({
    where: { estimateId },
    select: { id: true },
  });
  return req.id;
}

async function generateInternalRequestNumber(workspaceId: string): Promise<string> {
  const year = new Date().getUTCFullYear();
  const prefix = `ER-${year}-`;
  const count = await prisma.estimateRequest.count({
    where: { workspaceId, requestNumber: { startsWith: prefix } },
  });
  return `${prefix}${String(count + 1).padStart(5, "0")}`;
}

type TxClient = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

async function createEstimateWithFirstVersionInTx(
  tx: TxClient,
  input: {
    workspaceId: string;
    title?: string;
    createdByUserId?: string;
  },
): Promise<{ estimateId: string; versionId: string }> {
  const estimate = await tx.estimate.create({
    data: {
      workspaceId: input.workspaceId,
      title: input.title ?? null,
      latestVersionId: null,
    },
  });

  const version = await tx.estimateVersion.create({
    data: {
      estimateId: estimate.id,
      workspaceId: input.workspaceId,
      versionNumber: 1,
      status: "DRAFT",
      marginPercent: 0,
      createdByUserId: input.createdByUserId ?? null,
    },
  });

  await tx.estimate.update({
    where: { id: estimate.id },
    data: { latestVersionId: version.id },
  });

  return { estimateId: estimate.id, versionId: version.id };
}
