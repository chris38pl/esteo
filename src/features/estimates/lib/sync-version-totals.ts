import type { Prisma } from "@prisma/client";

import { prisma } from "@/db/client";
import { calculateEstimate } from "@/features/estimates/lib/calculate-estimate";

type TxClient = Prisma.TransactionClient;

type AutosaveSectionsPayload = Array<{
  items: Array<{
    quantity: number;
    unitPrice: number;
    vatRate: number;
  }>;
}>;

export async function syncVersionTotalsFromPayload(
  sections: AutosaveSectionsPayload,
  versionId: string,
  tx?: TxClient,
): Promise<{ totalNet: number; totalGross: number }> {
  const items = sections.flatMap((section) =>
    section.items.map((lineItem) => ({
      quantity: lineItem.quantity,
      unitPrice: lineItem.unitPrice,
      vatRate: lineItem.vatRate,
    })),
  );

  const { totalNet, totalGross } = calculateEstimate(items, 0);
  const client = tx ?? prisma;

  await client.$executeRaw`
    UPDATE "EstimateVersion"
    SET "totalNet" = ${totalNet}, "totalGross" = ${totalGross}
    WHERE "id" = ${versionId}
  `;

  return { totalNet, totalGross };
}

export async function syncVersionTotals(
  versionId: string,
  workspaceId: string,
  tx?: TxClient,
): Promise<{ totalNet: number; totalGross: number }> {
  const client = tx ?? prisma;

  // Live items in live sections of this version, in one query. Reading the version
  // with its sections and items took three, one per level.
  const lineItems = await client.estimateLineItem.findMany({
    where: {
      deletedAt: null,
      section: {
        versionId,
        deletedAt: null,
        version: { workspaceId },
      },
    },
    select: { quantity: true, unitPrice: true, vatRate: true },
  });

  const items = lineItems.map((lineItem) => ({
    quantity: Number(lineItem.quantity),
    unitPrice: Number(lineItem.unitPrice),
    vatRate: Number(lineItem.vatRate),
  }));

  const { totalNet, totalGross } = calculateEstimate(items, 0);

  // The workspace condition keeps the old rule: a version outside the workspace is
  // never written (it used to return early when the version was not found).
  await client.$executeRaw`
    UPDATE "EstimateVersion"
    SET "totalNet" = ${totalNet}, "totalGross" = ${totalGross}
    WHERE "id" = ${versionId} AND "workspaceId" = ${workspaceId}
  `;

  return { totalNet, totalGross };
}

export async function syncLatestVersionTotalsForWorkspace(
  workspaceId: string,
): Promise<void> {
  const estimates = await prisma.estimate.findMany({
    where: { workspaceId, deletedAt: null },
    select: { latestVersionId: true },
  });

  const versionIds = estimates
    .map((estimate) => estimate.latestVersionId)
    .filter((id): id is string => Boolean(id));

  await Promise.all(
    versionIds.map((versionId) => syncVersionTotals(versionId, workspaceId)),
  );
}

/** Recomputes totals for every estimate version (all workspaces). */
export async function syncAllVersionTotals(): Promise<{ updated: number }> {
  const versions = await prisma.estimateVersion.findMany({
    select: { id: true, workspaceId: true },
  });

  for (const version of versions) {
    await syncVersionTotals(version.id, version.workspaceId);
  }

  return { updated: versions.length };
}
