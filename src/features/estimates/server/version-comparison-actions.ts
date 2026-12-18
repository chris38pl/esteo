"use server";

import "server-only";

import {
  compareEstimateVersions,
  versionTreeToSnapshot,
  type VersionComparisonSummary,
} from "@/features/estimates/lib/compare-estimate-versions";
import {
  serializeVersionWithTree,
} from "@/features/estimates/lib/serialize-estimate";
import { requireAuth } from "@/server/auth/require-auth";
import { PermissionError } from "@/server/permissions/errors";
import type { Locale } from "@/lib/locale";
import { actionErrorMessage } from "@/server/permissions/action-error-message";
import { requireWorkspace } from "@/server/permissions/require-workspace";
import { getEstimateForEditor, getVersionWithTree } from "./repository";

type ActionResult<T> = { success: true; data: T } | { success: false; error: string };

async function toActionError(error: unknown, locale: Locale): Promise<ActionResult<never>> {
  if (!(error instanceof PermissionError)) {
    console.error("[version-comparison action]", error);
  }
  return { success: false, error: await actionErrorMessage(error, locale) };
}

export async function getVersionComparisonSummaryAction(input: {
  estimateId: string;
  workspaceId: string;
  baseVersionNumber: number;
  targetVersionNumber: number;
  locale?: "pl" | "en";
}): Promise<ActionResult<VersionComparisonSummary>> {
  try {
    const user = await requireAuth(input.locale ?? "pl");
    await requireWorkspace(user, input.workspaceId);

    const estimate = await getEstimateForEditor(input.estimateId, input.workspaceId);
    if (!estimate) {
      throw new PermissionError("Estimate not found.");
    }

    const baseVersion = estimate.versions.find(
      (version) => version.versionNumber === input.baseVersionNumber,
    );
    const targetVersion = estimate.versions.find(
      (version) => version.versionNumber === input.targetVersionNumber,
    );

    if (!baseVersion || !targetVersion) {
      throw new PermissionError("Version not found.");
    }

    const [baseTree, targetTree] = await Promise.all([
      getVersionWithTree(baseVersion.id, input.workspaceId),
      getVersionWithTree(targetVersion.id, input.workspaceId),
    ]);

    if (!baseTree || !targetTree) {
      throw new PermissionError("Version not found.");
    }

    const summary = compareEstimateVersions({
      baseSnapshot: versionTreeToSnapshot(serializeVersionWithTree(baseTree)),
      targetSnapshot: versionTreeToSnapshot(serializeVersionWithTree(targetTree)),
      baseVersionNumber: input.baseVersionNumber,
      targetVersionNumber: input.targetVersionNumber,
      baseTotalGross: Number(baseVersion.totalGross),
      targetTotalGross: Number(targetVersion.totalGross),
    });

    return { success: true, data: summary };
  } catch (error) {
    return toActionError(error, input.locale ?? "pl");
  }
}
