import type { Prisma } from "@prisma/client";

import { prisma } from "@/db/client";
import { calculateEstimate } from "@/features/estimates/lib/calculate-estimate";

type TxClient = Prisma.TransactionClient;

/**
 * Recomputes the version totals from its saved line items in one statement,
 * the same sums as calculateEstimate(items, 0). Autosave calls it inside its
 * transaction, after the item updates, so the totals never come from numbers
 * the client sent. One round trip, like the payload-based version it replaces.
 */
export async function syncVersionTotalsInDb(
  versionId: string,
  workspaceId: string,
  tx?: TxClient,
): Promise<void> {
  const client = tx ?? prisma;

  await client.$executeRaw`
    UPDATE "EstimateVersion" AS v
    SET "totalNet" = totals.net, "totalGross" = totals.gross
    FROM (
      SELECT
        COALESCE(SUM(li."quantity" * li."unitPrice"), 0) AS net,
        COALESCE(SUM(li."quantity" * li."unitPrice" * (1 + li."vatRate")), 0) AS gross
      FROM "EstimateLineItem" AS li
      JOIN "EstimateSection" AS s ON s."id" = li."sectionId"
      WHERE s."versionId" = ${versionId}
        AND s."deletedAt" IS NULL
        AND li."deletedAt" IS NULL
    ) AS totals
    WHERE v."id" = ${versionId} AND v."workspaceId" = ${workspaceId}
  `;
}

export async function syncVersionTotals(
  versionId: string,
  workspaceId: string,
  tx?: TxClient,
): Promise<{ totalNet: number; totalGross: number }> {
  const client = tx ?? prisma;

  const version = await client.estimateVersion.findFirst({
    where: { id: versionId, workspaceId },
    include: {
      sections: {
        where: { deletedAt: null },
        include: {
          lineItems: {
            where: { deletedAt: null },
          },
        },
      },
    },
  });

  if (!version) {
    return { totalNet: 0, totalGross: 0 };
  }

  const items = version.sections.flatMap((section) =>
    section.lineItems.map((lineItem) => ({
      quantity: Number(lineItem.quantity),
      unitPrice: Number(lineItem.unitPrice),
      vatRate: Number(lineItem.vatRate),
    })),
  );

  const { totalNet, totalGross } = calculateEstimate(items, 0);

  await client.$executeRaw`
    UPDATE "EstimateVersion"
    SET "totalNet" = ${totalNet}, "totalGross" = ${totalGross}
    WHERE "id" = ${versionId}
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
