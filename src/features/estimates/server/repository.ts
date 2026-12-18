import { createId } from "@paralleldrive/cuid2";
import { Prisma, type EstimateVersionStatus } from "@prisma/client";

import { prisma } from "@/db/client";
import { DEFAULT_VAT_RATE } from "@/features/estimates/lib/dominant-vat-rate";
import {
  discountFromColumns,
  discountToColumns,
  type EstimateDiscount,
} from "@/features/estimates/lib/estimate-discount";
import { isPersistedEntityId } from "@/features/estimates/lib/persisted-entity-id";
import { serverPerfEnd, serverPerfStart } from "@/features/estimates/lib/server-perf";
import { syncVersionTotals } from "@/features/estimates/lib/sync-version-totals";
import { isEstimateVersionContentEditable } from "@/features/estimates/lib/version-mutability";
import { ACTIVE_SEND_TRANSPORT_STATUSES } from "@/features/estimates/lib/estimate-send-constants";
import { PermissionError } from "@/server/permissions/errors";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type EstimateWithLatestVersion = Awaited<ReturnType<typeof getEstimateForEditor>>;
export type VersionWithTree = Awaited<ReturnType<typeof getVersionWithTree>>;

type EstimateListQueryRow = Prisma.EstimateGetPayload<{
  include: {
    latestVersion: {
      select: {
        id: true;
        versionNumber: true;
        status: true;
        archivedAt: true;
        updatedAt: true;
        createdByUserId: true;
      };
    };
    estimateRequest: {
      select: {
        id: true;
        requestNumber: true;
        status: true;
        createdAt: true;
        customerData: true;
        address: true;
      };
    };
    _count: {
      select: { versions: true };
    };
  };
}>;

export type EstimateListItem = Omit<EstimateListQueryRow, "latestVersion"> & {
  latestVersion:
    | (NonNullable<EstimateListQueryRow["latestVersion"]> & {
        totalNet: number;
        totalGross: number;
      })
    | null;
};
export type RevisionSnapshot = {
  sections: Array<{
    id: string;
    title: string;
    sortOrder: number;
    items: Array<{
      id: string;
      name: string;
      unit: string | null;
      quantity: number;
      unitPrice: number;
      vatRate: number;
      sortOrder: number;
    }>;
  }>;
  marginPercent: number;
  /** Missing in snapshots saved before discounts existed. */
  discount?: EstimateDiscount | null;
};

/**
 * Limits for the interactive transactions that write estimate content (autosave,
 * line item patch, version copy, revision restore, AI patch).
 *
 * Prisma's defaults are maxWait 2 s and timeout 5 s. When each database round trip
 * cost about 95 ms, the row-by-row writes ran past 5 s and failed with P2028
 * "Transaction not found". The writes are now a fixed handful of statements, so these
 * limits only come into play when the database is slow: wait up to 5 s for a
 * connection, and roll back after 15 s instead of holding the version's rows locked.
 */
export const ESTIMATE_WRITE_TRANSACTION = {
  maxWait: 5_000,
  timeout: 15_000,
} satisfies { maxWait: number; timeout: number };

// ---------------------------------------------------------------------------
// Create
// ---------------------------------------------------------------------------

export async function createEstimateWithFirstVersion(input: {
  workspaceId: string;
  title?: string;
  createdByUserId?: string;
}): Promise<{ estimateId: string; versionId: string }> {
  return prisma.$transaction(async (tx) => {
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
  });
}

// ---------------------------------------------------------------------------
// Read
// ---------------------------------------------------------------------------

export async function getEstimateForEditor(estimateId: string, workspaceId: string) {
  return prisma.estimate.findFirst({
    where: { id: estimateId, workspaceId, deletedAt: null },
    include: {
      estimateRequest: {
        select: {
          id: true,
          requestNumber: true,
          status: true,
          customerData: true,
          address: true,
          projectDescription: true,
          createdAt: true,
          updatedAt: true,
        },
      },
      latestVersion: {
        select: {
          id: true,
          versionNumber: true,
          status: true,
          archivedAt: true,
          marginPercent: true,
          totalNet: true,
          totalGross: true,
          createdByUserId: true,
          updatedAt: true,
        },
      },
      versions: {
        orderBy: { versionNumber: "asc" },
        select: {
          id: true,
          versionNumber: true,
          status: true,
          archivedAt: true,
          marginPercent: true,
          totalNet: true,
          totalGross: true,
          createdAt: true,
          createdByUserId: true,
          updatedAt: true,
        },
      },
    },
  });
}

export async function updateEstimateTitle(input: {
  estimateId: string;
  workspaceId: string;
  title: string | null;
}): Promise<{ title: string | null }> {
  const estimate = await prisma.estimate.findFirst({
    where: {
      id: input.estimateId,
      workspaceId: input.workspaceId,
      deletedAt: null,
    },
    select: { id: true },
  });

  if (!estimate) {
    throw new PermissionError("Estimate not found.");
  }

  const updated = await prisma.estimate.update({
    where: { id: input.estimateId, workspaceId: input.workspaceId },
    data: { title: input.title },
    select: { title: true },
  });

  return { title: updated.title };
}

export async function getVersionWithTree(versionId: string, workspaceId: string) {
  return prisma.estimateVersion.findFirst({
    where: { id: versionId, workspaceId },
    include: {
      sections: {
        where: { deletedAt: null },
        orderBy: { sortOrder: "asc" },
        include: {
          lineItems: {
            where: { deletedAt: null },
            orderBy: { sortOrder: "asc" },
          },
        },
      },
    },
  });
}

export async function listEstimates(workspaceId: string): Promise<EstimateListItem[]> {
  const estimates = await prisma.estimate.findMany({
    where: { workspaceId, deletedAt: null },
    orderBy: { createdAt: "desc" },
    include: {
      latestVersion: {
        select: {
          id: true,
          versionNumber: true,
          status: true,
          archivedAt: true,
          updatedAt: true,
          createdByUserId: true,
          // Totals come with the list query; a second round trip used to fetch them.
          totalNet: true,
          totalGross: true,
        },
      },
      estimateRequest: {
        select: {
          id: true,
          requestNumber: true,
          status: true,
          createdAt: true,
          customerData: true,
          address: true,
        },
      },
      _count: {
        select: { versions: true },
      },
    },
  });

  return estimates.map((estimate): EstimateListItem => {
    const { latestVersion, ...rest } = estimate;
    if (!latestVersion) {
      return { ...rest, latestVersion: null };
    }
    const { totalNet, totalGross, ...version } = latestVersion;
    return {
      ...rest,
      latestVersion: {
        ...version,
        totalNet: Number(totalNet),
        totalGross: Number(totalGross),
      },
    };
  });
}

// ---------------------------------------------------------------------------
// Version copy
// ---------------------------------------------------------------------------

export async function createVersionCopy(input: {
  fromVersionId: string;
  workspaceId: string;
  userId: string;
  newVersionNumber: number;
}): Promise<{ versionId: string }> {
  return prisma.$transaction(async (tx) => {
    const source = await tx.estimateVersion.findUniqueOrThrow({
      where: { id: input.fromVersionId, workspaceId: input.workspaceId },
      include: {
        sections: {
          where: { deletedAt: null },
          orderBy: { sortOrder: "asc" },
          include: {
            lineItems: {
              where: { deletedAt: null },
              orderBy: { sortOrder: "asc" },
            },
          },
        },
      },
    });

    const newVersion = await tx.estimateVersion.create({
      data: {
        estimateId: source.estimateId,
        workspaceId: input.workspaceId,
        versionNumber: input.newVersionNumber,
        status: "DRAFT",
        marginPercent: source.marginPercent,
        discountType: source.discountType,
        discountValue: source.discountValue,
        createdByUserId: input.userId,
      },
    });

    await insertSectionsWithItems(tx, {
      workspaceId: input.workspaceId,
      versionId: newVersion.id,
      sections: source.sections.map((section) => ({
        title: section.title,
        sortOrder: section.sortOrder,
        items: section.lineItems.map((item) => ({
          name: item.name,
          unit: item.unit,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          vatRate: item.vatRate,
          sortOrder: item.sortOrder,
        })),
      })),
    });

    await tx.estimate.update({
      where: { id: source.estimateId },
      data: { latestVersionId: newVersion.id },
    });

    await syncVersionTotals(newVersion.id, input.workspaceId, tx);

    return { versionId: newVersion.id };
  }, ESTIMATE_WRITE_TRANSACTION);
}

type SectionToInsert = {
  title: string;
  sortOrder: number;
  items: Array<{
    name: string;
    unit: string | null;
    quantity: Prisma.Decimal | number;
    unitPrice: Prisma.Decimal | number;
    vatRate: Prisma.Decimal | number;
    sortOrder: number;
  }>;
};

/**
 * Inserts sections and their line items with two statements, whatever the size of the
 * estimate. Section ids are made here so the items can point at them without reading
 * the sections back.
 */
async function insertSectionsWithItems(
  tx: Prisma.TransactionClient,
  input: { workspaceId: string; versionId: string; sections: SectionToInsert[] },
): Promise<void> {
  if (input.sections.length === 0) {
    return;
  }

  const sectionRows = input.sections.map((section) => ({
    id: createId(),
    workspaceId: input.workspaceId,
    versionId: input.versionId,
    title: section.title,
    sortOrder: section.sortOrder,
  }));
  await tx.estimateSection.createMany({ data: sectionRows });

  const itemRows = input.sections.flatMap((section, index) =>
    section.items.map((item) => ({
      workspaceId: input.workspaceId,
      sectionId: sectionRows[index].id,
      name: item.name,
      unit: item.unit,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      vatRate: item.vatRate,
      sortOrder: item.sortOrder,
    })),
  );
  if (itemRows.length > 0) {
    await tx.estimateLineItem.createMany({ data: itemRows });
  }
}

// ---------------------------------------------------------------------------
// Section & line item CRUD
// ---------------------------------------------------------------------------

export async function assertVersionEditable(
  versionId: string,
  workspaceId: string,
): Promise<void> {
  const version = await prisma.estimateVersion.findFirst({
    where: { id: versionId, workspaceId },
    select: { status: true, archivedAt: true },
  });

  if (!version) {
    throw new PermissionError("Estimate version not found.");
  }

  if (!isEstimateVersionContentEditable(version)) {
    if (version.archivedAt) {
      throw new PermissionError("Archived versions cannot be modified.");
    }

    throw new PermissionError(
      "This version was sent to the customer and cannot be edited. Create a new version.",
    );
  }

  const activeSend = await prisma.estimateVersionSend.findFirst({
    where: {
      versionId,
      transportStatus: { in: ACTIVE_SEND_TRANSPORT_STATUSES },
    },
    select: { id: true },
  });

  if (activeSend) {
    throw new PermissionError("A send is in progress. Please wait.");
  }
}

async function assertSectionVersionEditable(
  sectionId: string,
  workspaceId: string,
): Promise<void> {
  const section = await prisma.estimateSection.findFirst({
    where: { id: sectionId, workspaceId, deletedAt: null },
    select: { versionId: true },
  });
  if (!section) {
    throw new PermissionError("Section not found.");
  }
  await assertVersionEditable(section.versionId, workspaceId);
}

async function assertLineItemVersionEditable(
  itemId: string,
  workspaceId: string,
): Promise<void> {
  const item = await prisma.estimateLineItem.findFirst({
    where: { id: itemId, workspaceId, deletedAt: null },
    select: { section: { select: { versionId: true } } },
  });
  if (!item) {
    throw new PermissionError("Line item not found.");
  }
  await assertVersionEditable(item.section.versionId, workspaceId);
}

export async function archiveEstimateVersion(input: {
  versionId: string;
  workspaceId: string;
  estimateId: string;
}): Promise<void> {
  const version = await prisma.estimateVersion.findFirst({
    where: {
      id: input.versionId,
      workspaceId: input.workspaceId,
      estimateId: input.estimateId,
    },
    select: { archivedAt: true },
  });

  if (!version) {
    throw new PermissionError("Estimate version not found.");
  }

  if (version.archivedAt) {
    return;
  }

  await prisma.estimateVersion.update({
    where: { id: input.versionId, workspaceId: input.workspaceId },
    data: { archivedAt: new Date() },
  });
}

export async function unarchiveEstimateVersion(input: {
  versionId: string;
  workspaceId: string;
  estimateId: string;
}): Promise<void> {
  const version = await prisma.estimateVersion.findFirst({
    where: {
      id: input.versionId,
      workspaceId: input.workspaceId,
      estimateId: input.estimateId,
    },
    select: { archivedAt: true },
  });

  if (!version) {
    throw new PermissionError("Estimate version not found.");
  }

  if (!version.archivedAt) {
    return;
  }

  await prisma.estimateVersion.update({
    where: { id: input.versionId, workspaceId: input.workspaceId },
    data: { archivedAt: null },
  });
}

export async function deleteEstimateVersion(input: {
  versionId: string;
  workspaceId: string;
  estimateId: string;
}): Promise<{ redirectVersionNumber: number }> {
  return prisma.$transaction(async (tx) => {
    const versions = await tx.estimateVersion.findMany({
      where: { estimateId: input.estimateId, workspaceId: input.workspaceId },
      orderBy: { versionNumber: "desc" },
      select: { id: true, versionNumber: true },
    });

    if (versions.length <= 1) {
      throw new PermissionError("An estimate must have at least one version.");
    }

    const deleting = versions.find((version) => version.id === input.versionId);
    if (!deleting) {
      throw new PermissionError("Estimate version not found.");
    }

    const estimate = await tx.estimate.findFirstOrThrow({
      where: { id: input.estimateId, workspaceId: input.workspaceId },
      select: { latestVersionId: true },
    });

    await tx.estimateVersion.delete({
      where: { id: input.versionId, workspaceId: input.workspaceId },
    });

    const remaining = versions.filter((version) => version.id !== input.versionId);
    const fallback = remaining[0];

    if (estimate.latestVersionId === input.versionId) {
      await tx.estimate.update({
        where: { id: input.estimateId, workspaceId: input.workspaceId },
        data: { latestVersionId: fallback.id },
      });
    }

    return { redirectVersionNumber: fallback.versionNumber };
  });
}

export async function addSectionToVersion(input: {
  workspaceId: string;
  versionId: string;
  title?: string;
}) {
  await assertVersionEditable(input.versionId, input.workspaceId);

  const lastSection = await prisma.estimateSection.findFirst({
    where: { versionId: input.versionId, deletedAt: null },
    orderBy: { sortOrder: "desc" },
    select: { sortOrder: true },
  });
  return prisma.estimateSection.create({
    data: {
      workspaceId: input.workspaceId,
      versionId: input.versionId,
      title: input.title ?? "New section",
      sortOrder: (lastSection?.sortOrder ?? -1) + 1,
    },
  });
}

export async function addLineItemToSection(input: {
  workspaceId: string;
  sectionId: string;
}) {
  await assertSectionVersionEditable(input.sectionId, input.workspaceId);

  const [lastItem, settings] = await Promise.all([
    prisma.estimateLineItem.findFirst({
      where: { sectionId: input.sectionId, deletedAt: null },
      orderBy: { sortOrder: "desc" },
      select: { sortOrder: true },
    }),
    prisma.workspaceSettings.findUnique({
      where: { workspaceId: input.workspaceId },
      select: { defaultVatRate: true },
    }),
  ]);

  const item = await prisma.estimateLineItem.create({
    data: {
      workspaceId: input.workspaceId,
      sectionId: input.sectionId,
      name: "",
      quantity: 0,
      unitPrice: 0,
      vatRate: settings?.defaultVatRate ?? DEFAULT_VAT_RATE,
      sortOrder: (lastItem?.sortOrder ?? -1) + 1,
    },
  });

  return item;
}

export async function upsertSection(input: {
  id?: string;
  workspaceId: string;
  versionId: string;
  title: string;
  sortOrder?: number;
}) {
  await assertVersionEditable(input.versionId, input.workspaceId);

  if (input.id) {
    return prisma.estimateSection.update({
      where: { id: input.id },
      data: { title: input.title, sortOrder: input.sortOrder ?? 0 },
    });
  }
  return prisma.estimateSection.create({
    data: {
      workspaceId: input.workspaceId,
      versionId: input.versionId,
      title: input.title,
      sortOrder: input.sortOrder ?? 0,
    },
  });
}

export async function upsertLineItem(input: {
  id?: string;
  workspaceId: string;
  sectionId: string;
  name: string;
  unit?: string | null;
  quantity: number;
  unitPrice: number;
  vatRate: number;
  sortOrder?: number;
}) {
  await assertSectionVersionEditable(input.sectionId, input.workspaceId);

  const data = {
    name: input.name,
    unit: input.unit ?? null,
    quantity: input.quantity,
    unitPrice: input.unitPrice,
    vatRate: input.vatRate,
    sortOrder: input.sortOrder ?? 0,
  };

  if (input.id) {
    return prisma.estimateLineItem.update({ where: { id: input.id }, data });
  }
  return prisma.estimateLineItem.create({
    data: {
      workspaceId: input.workspaceId,
      sectionId: input.sectionId,
      ...data,
    },
  });
}

export async function deleteLineItem(itemId: string, workspaceId: string) {
  await assertLineItemVersionEditable(itemId, workspaceId);

  const lineItem = await prisma.estimateLineItem.findFirstOrThrow({
    where: { id: itemId, workspaceId },
    select: { section: { select: { versionId: true } } },
  });

  const result = await prisma.estimateLineItem.update({
    where: { id: itemId, workspaceId },
    data: { deletedAt: new Date() },
  });

  await syncVersionTotals(lineItem.section.versionId, workspaceId);
  return result;
}

export async function deleteSection(sectionId: string, workspaceId: string) {
  const section = await prisma.estimateSection.findFirstOrThrow({
    where: { id: sectionId, workspaceId, deletedAt: null },
    select: { versionId: true },
  });
  await assertVersionEditable(section.versionId, workspaceId);

  const result = await prisma.$transaction(async (tx) => {
    await tx.estimateLineItem.updateMany({
      where: { sectionId, workspaceId },
      data: { deletedAt: new Date() },
    });
    return tx.estimateSection.update({
      where: { id: sectionId, workspaceId },
      data: { deletedAt: new Date() },
    });
  });

  await syncVersionTotals(section.versionId, workspaceId);
  return result;
}

export async function reorderItems(
  versionId: string,
  workspaceId: string,
  items: Array<{ id: string; sectionId: string; sortOrder: number }>,
) {
  await assertVersionEditable(versionId, workspaceId);

  // Rows the client has not saved yet carry temp- ids; autosave skips them the same way.
  const persisted = items.filter(
    (item) => isPersistedEntityId(item.id) && isPersistedEntityId(item.sectionId),
  );
  if (persisted.length === 0) {
    return [];
  }

  // The ids come from the client. Every item, and every section it moves into, must belong
  // to this version; otherwise nothing is written. Soft-deleted rows still count, so a row
  // deleted in another tab does not fail the whole reorder.
  const targetSectionIds = [...new Set(persisted.map((item) => item.sectionId))];
  const itemIds = [...new Set(persisted.map((item) => item.id))];
  const [ownedSectionCount, ownedItemCount] = await Promise.all([
    prisma.estimateSection.count({
      where: { id: { in: targetSectionIds }, versionId, workspaceId },
    }),
    prisma.estimateLineItem.count({
      where: { id: { in: itemIds }, workspaceId, section: { versionId, workspaceId } },
    }),
  ]);
  if (ownedSectionCount !== targetSectionIds.length) {
    throw new PermissionError("Section not found.");
  }
  if (ownedItemCount !== itemIds.length) {
    throw new PermissionError("Line item not found.");
  }

  return prisma.$transaction(
    persisted.map((item) =>
      prisma.estimateLineItem.updateMany({
        where: {
          id: item.id,
          workspaceId,
          section: { versionId, workspaceId },
        },
        data: { sectionId: item.sectionId, sortOrder: item.sortOrder },
      }),
    ),
  );
}

// ---------------------------------------------------------------------------
// Revisions (undo snapshots)
// ---------------------------------------------------------------------------

export async function saveRevision(
  input: {
    versionId: string;
    workspaceId: string;
    userId: string;
    source: "AI_APPROVED" | "MANUAL";
    maxRetainSteps?: number;
  },
  /** Pass to save the revision in the same transaction as the change it protects. */
  existingTx?: Prisma.TransactionClient,
): Promise<{ revisionId: string }> {
  const db = existingTx ?? prisma;
  const version = await db.estimateVersion.findUniqueOrThrow({
    where: { id: input.versionId },
    include: {
      sections: {
        where: { deletedAt: null },
        orderBy: { sortOrder: "asc" },
        include: {
          lineItems: {
            where: { deletedAt: null },
            orderBy: { sortOrder: "asc" },
          },
        },
      },
    },
  });

  const snapshot: RevisionSnapshot = {
    marginPercent: Number(version.marginPercent),
    discount: discountFromColumns(version),
    sections: version.sections.map((s) => ({
      id: s.id,
      title: s.title,
      sortOrder: s.sortOrder,
      items: s.lineItems.map((li) => ({
        id: li.id,
        name: li.name,
        unit: li.unit,
        quantity: Number(li.quantity),
        unitPrice: Number(li.unitPrice),
        vatRate: Number(li.vatRate),
        sortOrder: li.sortOrder,
      })),
    })),
  };

  const write = async (tx: Prisma.TransactionClient) => {
    const created = await tx.estimateRevision.create({
      data: {
        versionId: input.versionId,
        workspaceId: input.workspaceId,
        snapshotJson: snapshot as unknown as Prisma.InputJsonValue,
        source: input.source,
        createdByUserId: input.userId,
      },
      select: { id: true },
    });

    const revisions = await tx.estimateRevision.findMany({
      where: { versionId: input.versionId },
      orderBy: { createdAt: "asc" },
    });

    const maxRetain = input.maxRetainSteps ?? 3;
    if (revisions.length > maxRetain) {
      const toDelete = revisions.slice(0, revisions.length - maxRetain);
      await tx.estimateRevision.deleteMany({
        where: { id: { in: toDelete.map((r) => r.id) } },
      });
    }

    return { revisionId: created.id };
  };

  return existingTx ? write(existingTx) : prisma.$transaction(write);
}

export async function countRevisions(versionId: string): Promise<number> {
  return prisma.estimateRevision.count({
    where: { versionId },
  });
}

export async function deleteRevision(
  revisionId: string,
  versionId: string,
): Promise<void> {
  await prisma.estimateRevision.deleteMany({
    where: { id: revisionId, versionId },
  });
}

export async function getRevisions(versionId: string, limit = 3) {
  return prisma.estimateRevision.findMany({
    where: { versionId },
    orderBy: { createdAt: "desc" },
    take: limit,
  });
}

export async function restoreRevision(
  versionId: string,
  workspaceId: string,
  revisionId: string,
): Promise<void> {
  await assertVersionEditable(versionId, workspaceId);

  const revision = await prisma.estimateRevision.findUniqueOrThrow({
    where: { id: revisionId },
  });

  const snapshot = revision.snapshotJson as unknown as RevisionSnapshot;

  await prisma.$transaction(async (tx) => {
    const existingSections = await tx.estimateSection.findMany({
      where: { versionId, deletedAt: null },
    });

    await tx.estimateLineItem.updateMany({
      where: { sectionId: { in: existingSections.map((s) => s.id) } },
      data: { deletedAt: new Date() },
    });
    await tx.estimateSection.updateMany({
      where: { versionId },
      data: { deletedAt: new Date() },
    });

    await insertSectionsWithItems(tx, {
      workspaceId: revision.workspaceId,
      versionId,
      sections: snapshot.sections,
    });

    await tx.estimateVersion.update({
      where: { id: versionId },
      data: {
        marginPercent: snapshot.marginPercent,
        ...(snapshot.discount === undefined ? {} : discountToColumns(snapshot.discount)),
      },
    });

    await syncVersionTotals(versionId, workspaceId, tx);
  }, ESTIMATE_WRITE_TRANSACTION);
}

// ---------------------------------------------------------------------------
// Autosave with concurrency check
// ---------------------------------------------------------------------------

export interface AutoSaveData {
  marginPercent?: number;
  /** null removes the discount; leaving it out keeps the saved one. */
  discount?: EstimateDiscount | null;
  sections?: Array<{
    id?: string;
    title: string;
    sortOrder: number;
    items: Array<{
      id?: string;
      name: string;
      unit?: string | null;
      quantity: number;
      unitPrice: number;
      vatRate: number;
      sortOrder: number;
    }>;
  }>;
}

/** Thrown inside a save transaction when another save changed the version first. */
class VersionChangedError extends Error {
  constructor() {
    super("The estimate version changed during the save.");
  }
}

/**
 * Last write of a save: bumps the version only if it still has the `updatedAt` the
 * client started from. The check before the transaction catches most conflicts, but
 * two saves arriving together can both pass it. This conditional UPDATE is the real
 * check: a second save waits for the first one's row lock, then matches no row, and
 * VersionChangedError rolls back everything it wrote. The caller reports a conflict.
 * It runs after the section and item writes, so the lock order stays the same as
 * before this check existed.
 */
async function updateVersionIfUnchanged(
  tx: Prisma.TransactionClient,
  input: { versionId: string; workspaceId: string; expectedUpdatedAt: Date },
  data: Prisma.EstimateVersionUpdateManyMutationInput,
): Promise<{ updatedAt: Date }> {
  const rows = await tx.estimateVersion.updateManyAndReturn({
    where: {
      id: input.versionId,
      workspaceId: input.workspaceId,
      updatedAt: input.expectedUpdatedAt,
    },
    // Set explicitly: the conflict check depends on every save moving updatedAt.
    data: { ...data, updatedAt: new Date() },
    select: { updatedAt: true },
  });
  if (rows.length === 0) throw new VersionChangedError();
  return rows[0];
}

export interface AutoSaveResult {
  conflict: boolean;
  updatedAt?: Date;
}

export interface AutoSaveVersionResult extends AutoSaveResult {
  /** The version as it was before this save; absent when the version was not found. */
  before?: {
    marginPercent: Prisma.Decimal;
    discount: EstimateDiscount | null;
    estimateId: string;
    versionNumber: number;
  };
}

export async function autoSave(input: {
  versionId: string;
  workspaceId: string;
  data: AutoSaveData;
  expectedUpdatedAt: Date;
}): Promise<AutoSaveVersionResult> {
  serverPerfStart("autoSaveAction.autoSaveVersion.autoSave.conflictCheck");
  // Also returns what the service needs to log a margin change, so a save reads the
  // version once instead of twice.
  const current = await prisma.estimateVersion.findFirst({
    where: { id: input.versionId, workspaceId: input.workspaceId },
    select: {
      status: true,
      archivedAt: true,
      updatedAt: true,
      marginPercent: true,
      discountType: true,
      discountValue: true,
      estimateId: true,
      versionNumber: true,
    },
  });

  if (!current) {
    serverPerfEnd("autoSaveAction.autoSaveVersion.autoSave.conflictCheck");
    return { conflict: true };
  }

  if (!isEstimateVersionContentEditable(current)) {
    serverPerfEnd("autoSaveAction.autoSaveVersion.autoSave.conflictCheck");
    throw new PermissionError("This version cannot be modified.");
  }

  if (current.updatedAt.toISOString() !== input.expectedUpdatedAt.toISOString()) {
    serverPerfEnd("autoSaveAction.autoSaveVersion.autoSave.conflictCheck");
    return { conflict: true };
  }
  serverPerfEnd("autoSaveAction.autoSaveVersion.autoSave.conflictCheck");

  const before = {
    marginPercent: current.marginPercent,
    discount: discountFromColumns(current),
    estimateId: current.estimateId,
    versionNumber: current.versionNumber,
  };

  const updated = await prisma.$transaction(async (tx) => {
    const updateData: Prisma.EstimateVersionUpdateManyMutationInput = {};
    if (input.data.marginPercent !== undefined) {
      updateData.marginPercent = input.data.marginPercent;
    }
    if (input.data.discount !== undefined) {
      Object.assign(updateData, discountToColumns(input.data.discount));
    }

    if (input.data.sections) {
      serverPerfStart("autoSaveAction.autoSaveVersion.autoSave.tx.updates");
      const rows = collectPersistedAutoSaveRows(input.data.sections);
      await updateChangedSections(tx, input.versionId, input.workspaceId, rows.sections);
      await updateChangedLineItems(tx, input.versionId, input.workspaceId, rows.items);
      serverPerfEnd("autoSaveAction.autoSaveVersion.autoSave.tx.updates");
    }

    serverPerfStart("autoSaveAction.autoSaveVersion.autoSave.tx.versionUpdate");
    let version: { updatedAt: Date };
    try {
      version = await updateVersionIfUnchanged(tx, input, updateData);
    } finally {
      serverPerfEnd("autoSaveAction.autoSaveVersion.autoSave.tx.versionUpdate");
    }

    // After the version update, because the totals depend on the discount it stores.
    // The sync leaves updatedAt alone, so the value returned here stays current.
    if (input.data.sections || input.data.discount !== undefined) {
      serverPerfStart("autoSaveAction.autoSaveVersion.autoSave.tx.syncTotals");
      await syncVersionTotals(input.versionId, input.workspaceId, tx);
      serverPerfEnd("autoSaveAction.autoSaveVersion.autoSave.tx.syncTotals");
    }
    return version;
  }, ESTIMATE_WRITE_TRANSACTION).catch((error: unknown) => {
    if (error instanceof VersionChangedError) return null;
    throw error;
  });

  if (!updated) return { conflict: true };
  return { conflict: false, updatedAt: updated.updatedAt, before };
}

type AutoSaveSectionRow = { id: string; title: string; sortOrder: number };
type AutoSaveLineItemRow = {
  id: string;
  name: string;
  unit: string | null;
  quantity: number;
  unitPrice: number;
  vatRate: number;
  sortOrder: number;
};

/**
 * Flattens the autosave payload into the rows to write. Rows the client has not saved
 * yet (temp- ids) are skipped with a warning, as before. If an id appears twice, the
 * later row wins, which is what the old one-update-per-row loop did.
 */
function collectPersistedAutoSaveRows(sections: NonNullable<AutoSaveData["sections"]>): {
  sections: AutoSaveSectionRow[];
  items: AutoSaveLineItemRow[];
} {
  const sectionRows = new Map<string, AutoSaveSectionRow>();
  const itemRows = new Map<string, AutoSaveLineItemRow>();

  for (const section of sections) {
    if (!isPersistedEntityId(section.id)) {
      console.warn("[estimate autosave] server skipped section without persisted id", {
        kind: "section",
        id: section.id,
        title: section.title,
      });
      continue;
    }

    sectionRows.delete(section.id);
    sectionRows.set(section.id, {
      id: section.id,
      title: section.title,
      sortOrder: section.sortOrder,
    });

    for (const item of section.items) {
      if (!isPersistedEntityId(item.id)) {
        console.warn("[estimate autosave] server skipped line item without persisted id", {
          kind: "lineItem",
          id: item.id,
          sectionId: section.id,
          name: item.name,
        });
        continue;
      }

      for (const value of [item.quantity, item.unitPrice, item.vatRate]) {
        // JSON would turn NaN and Infinity into null; refuse them as Prisma did.
        if (typeof value === "number" && !Number.isFinite(value)) {
          throw new Error("Line item numbers must be finite.");
        }
      }

      itemRows.delete(item.id);
      itemRows.set(item.id, {
        id: item.id,
        name: item.name,
        unit: item.unit ?? null,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        vatRate: item.vatRate,
        sortOrder: item.sortOrder,
      });
    }
  }

  return { sections: [...sectionRows.values()], items: [...itemRows.values()] };
}

/**
 * One UPDATE for all sections of the payload. The database compares each row with
 * what is stored and writes only the ones that changed. Scoped to the version and
 * workspace, and live sections only, like the per-row updateMany it replaces. A field
 * missing from the payload keeps its stored value, as Prisma does with undefined.
 */
async function updateChangedSections(
  tx: Prisma.TransactionClient,
  versionId: string,
  workspaceId: string,
  rows: AutoSaveSectionRow[],
): Promise<void> {
  if (rows.length === 0) {
    return;
  }

  await tx.$executeRaw`
    UPDATE "EstimateSection" AS s
    SET "title" = COALESCE(v."title", s."title"),
        "sortOrder" = COALESCE(v."sortOrder", s."sortOrder"),
        "updatedAt" = (NOW() AT TIME ZONE 'UTC')
    FROM jsonb_to_recordset(${JSON.stringify(rows)}::text::jsonb)
      AS v("id" text, "title" text, "sortOrder" integer)
    WHERE s."id" = v."id"
      AND s."versionId" = ${versionId}
      AND s."workspaceId" = ${workspaceId}
      AND s."deletedAt" IS NULL
      AND (s."title", s."sortOrder") IS DISTINCT FROM (
        COALESCE(v."title", s."title"),
        COALESCE(v."sortOrder", s."sortOrder")
      )
  `;
}

/**
 * One UPDATE for all line items of the payload, writing only the rows that changed.
 * Numbers travel as JSON text and become numeric in the database, so they are stored
 * with the same digits Prisma wrote. Scoped like the per-row updateMany it replaces:
 * live item, same workspace, in a live section of this version. A field missing from
 * the payload keeps its stored value; a missing unit becomes null, as before.
 */
async function updateChangedLineItems(
  tx: Prisma.TransactionClient,
  versionId: string,
  workspaceId: string,
  rows: AutoSaveLineItemRow[],
): Promise<void> {
  if (rows.length === 0) {
    return;
  }

  await tx.$executeRaw`
    UPDATE "EstimateLineItem" AS li
    SET "name" = COALESCE(v."name", li."name"),
        "unit" = v."unit",
        "quantity" = COALESCE(v."quantity", li."quantity"),
        "unitPrice" = COALESCE(v."unitPrice", li."unitPrice"),
        "vatRate" = COALESCE(v."vatRate", li."vatRate"),
        "sortOrder" = COALESCE(v."sortOrder", li."sortOrder"),
        "updatedAt" = (NOW() AT TIME ZONE 'UTC')
    FROM jsonb_to_recordset(${JSON.stringify(rows)}::text::jsonb)
      AS v(
        "id" text,
        "name" text,
        "unit" text,
        "quantity" numeric,
        "unitPrice" numeric,
        "vatRate" numeric,
        "sortOrder" integer
      ),
      "EstimateSection" AS s
    WHERE li."id" = v."id"
      AND li."workspaceId" = ${workspaceId}
      AND li."deletedAt" IS NULL
      AND s."id" = li."sectionId"
      AND s."versionId" = ${versionId}
      AND s."workspaceId" = ${workspaceId}
      AND s."deletedAt" IS NULL
      AND (li."name", li."unit", li."quantity", li."unitPrice", li."vatRate", li."sortOrder")
        IS DISTINCT FROM (
          COALESCE(v."name", li."name"),
          v."unit",
          COALESCE(v."quantity", li."quantity"),
          COALESCE(v."unitPrice", li."unitPrice"),
          COALESCE(v."vatRate", li."vatRate"),
          COALESCE(v."sortOrder", li."sortOrder")
        )
  `;
}

export interface PatchLineItemData {
  name: string;
  unit?: string | null;
  quantity: number;
  unitPrice: number;
  vatRate: number;
}

export async function patchLineItem(input: {
  versionId: string;
  workspaceId: string;
  itemId: string;
  data: PatchLineItemData;
  expectedUpdatedAt: Date;
}): Promise<AutoSaveResult> {
  if (!isPersistedEntityId(input.itemId)) {
    throw new Error("Line item id is not persisted.");
  }

  serverPerfStart("patchLineItemAction.patchLineItem.conflictCheck");
  const current = await prisma.estimateVersion.findFirst({
    where: { id: input.versionId, workspaceId: input.workspaceId },
    select: {
      status: true,
      archivedAt: true,
      updatedAt: true,
    },
  });

  if (!current) {
    serverPerfEnd("patchLineItemAction.patchLineItem.conflictCheck");
    return { conflict: true };
  }

  if (!isEstimateVersionContentEditable(current)) {
    serverPerfEnd("patchLineItemAction.patchLineItem.conflictCheck");
    throw new PermissionError("This version cannot be modified.");
  }

  if (current.updatedAt.toISOString() !== input.expectedUpdatedAt.toISOString()) {
    serverPerfEnd("patchLineItemAction.patchLineItem.conflictCheck");
    return { conflict: true };
  }
  serverPerfEnd("patchLineItemAction.patchLineItem.conflictCheck");

  const updated = await prisma.$transaction(async (tx) => {
    serverPerfStart("patchLineItemAction.patchLineItem.tx.update");
    await tx.estimateLineItem.updateMany({
      where: {
        id: input.itemId,
        workspaceId: input.workspaceId,
        deletedAt: null,
        section: {
          versionId: input.versionId,
          workspaceId: input.workspaceId,
          deletedAt: null,
        },
      },
      data: {
        name: input.data.name,
        unit: input.data.unit ?? null,
        quantity: input.data.quantity,
        unitPrice: input.data.unitPrice,
        vatRate: input.data.vatRate,
      },
    });
    serverPerfEnd("patchLineItemAction.patchLineItem.tx.update");

    serverPerfStart("patchLineItemAction.patchLineItem.tx.syncTotals");
    await syncVersionTotals(input.versionId, input.workspaceId, tx);
    serverPerfEnd("patchLineItemAction.patchLineItem.tx.syncTotals");

    serverPerfStart("patchLineItemAction.patchLineItem.tx.versionUpdate");
    try {
      return await updateVersionIfUnchanged(tx, input, {});
    } finally {
      serverPerfEnd("patchLineItemAction.patchLineItem.tx.versionUpdate");
    }
  }, ESTIMATE_WRITE_TRANSACTION).catch((error: unknown) => {
    if (error instanceof VersionChangedError) return null;
    throw error;
  });

  if (!updated) return { conflict: true };
  return { conflict: false, updatedAt: updated.updatedAt };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

export async function getVersionStatus(
  versionId: string,
  workspaceId: string,
): Promise<EstimateVersionStatus | null> {
  const v = await prisma.estimateVersion.findFirst({
    where: { id: versionId, workspaceId },
    select: { status: true },
  });
  return v?.status ?? null;
}

export async function getVersionUpdatedAt(
  versionId: string,
  workspaceId: string,
): Promise<string | null> {
  const version = await prisma.estimateVersion.findFirst({
    where: { id: versionId, workspaceId },
    select: { updatedAt: true },
  });
  return version?.updatedAt.toISOString() ?? null;
}
