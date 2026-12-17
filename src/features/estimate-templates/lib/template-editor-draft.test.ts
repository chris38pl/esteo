import assert from "node:assert/strict";

import { Prisma } from "@prisma/client";

import {
  buildTemplatePayload,
  emptyTemplateDraft,
  resolveDraftAfterTemplateSave,
  templateToEditorDraft,
} from "@/features/estimate-templates/lib/template-editor-draft";
import { formatPersistedDecimal } from "@/features/estimate-templates/lib/template-pricing";
import { estimateTemplateInputSchema } from "@/features/estimate-templates/schemas/estimate-template";
import type { SerializedTemplate } from "@/features/workspace-configuration/server/service";

const draft = emptyTemplateDraft("Łazienka");
draft.sections = [
  {
    id: "section-1",
    title: "Montaż",
    guidance: "",
    sortOrder: 0,
    items: [
      {
        id: "kept-empty",
        name: "Montaż WC",
        unit: "szt",
        unitPrice: "null",
        vatRate: "null",
        note: "",
        sortOrder: 0,
      },
      {
        id: "kept-priced",
        name: "Montaż umywalki",
        unit: "szt",
        unitPrice: "280",
        vatRate: "8",
        note: "",
        sortOrder: 1,
      },
      {
        id: "blank-row",
        name: "",
        unit: "",
        unitPrice: "",
        vatRate: "",
        note: "",
        sortOrder: 2,
      },
    ],
  },
];

const payload = buildTemplatePayload(draft);
const parsed = estimateTemplateInputSchema.parse(payload);

assert.equal(parsed.sections.length, 1);
assert.equal(parsed.sections[0]?.items.length, 2);
assert.equal(parsed.sections[0]?.items[0]?.name, "Montaż WC");
assert.equal(parsed.sections[0]?.items[0]?.unitPrice, null);
assert.equal(parsed.sections[0]?.items[0]?.vatRate, null);
assert.equal(parsed.sections[0]?.items[1]?.unitPrice, "280");

const reloaded = templateToEditorDraft({
  id: "template-1",
  name: parsed.name,
  description: parsed.description ?? null,
  generationMode: parsed.generationMode,
  currency: parsed.currency,
  sortOrder: 0,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  sections: parsed.sections.map((section, sectionIndex) => ({
    id: `section-${sectionIndex}`,
    title: section.title,
    guidance: section.guidance ?? null,
    sortOrder: section.sortOrder ?? sectionIndex,
    items: section.items.map((item, itemIndex) => ({
      id: `item-${itemIndex}`,
      name: item.name,
      unit: item.unit ?? null,
      unitPrice: item.unitPrice ?? null,
      vatRate: item.vatRate ?? null,
      note: item.note ?? null,
      guidance: item.guidance ?? null,
      sortOrder: item.sortOrder ?? itemIndex,
    })),
  })),
} satisfies SerializedTemplate);

assert.equal(reloaded.sections[0]?.items.length, 2);
assert.equal(reloaded.sections[0]?.items[0]?.unitPrice, "");
assert.equal(reloaded.sections[0]?.items[0]?.vatRate, "");
assert.equal(reloaded.sections[0]?.items[1]?.unitPrice, "280");

const zeroDraft = emptyTemplateDraft("Zero");
zeroDraft.sections = [
  {
    id: "section-zero",
    title: "Sekcja",
    guidance: "",
    sortOrder: 0,
    items: [
      {
        id: "item-zero",
        name: "Pozycja",
        unit: "szt.",
        unitPrice: "0",
        vatRate: "0",
        note: "",
        sortOrder: 0,
      },
    ],
  },
];
const zeroPayload = buildTemplatePayload(zeroDraft);
assert.equal(zeroPayload.sections[0]?.items[0]?.unitPrice, "0");
assert.equal(zeroPayload.sections[0]?.items[0]?.vatRate, "0");
assert.equal(formatPersistedDecimal(new Prisma.Decimal(0), "fixed"), "0.00");
assert.equal(formatPersistedDecimal(new Prisma.Decimal(0), "plain"), "0");
assert.equal(formatPersistedDecimal(null, "fixed"), null);

function savedTemplate(unitPrice: string | null, vatRate: string | null): SerializedTemplate {
  return {
    id: "template-stale",
    name: zeroDraft.name,
    description: null,
    generationMode: "SMART",
    currency: "PLN",
    sortOrder: 0,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    sections: [
      {
        id: "section-server",
        title: "Sekcja",
        guidance: null,
        sortOrder: 0,
        items: [
          {
            id: "item-server",
            name: "Pozycja",
            unit: "szt.",
            unitPrice,
            vatRate,
            note: null,
            guidance: null,
            sortOrder: 0,
          },
        ],
      },
    ],
  };
}

const editedDuringSave = emptyTemplateDraft("Zero");
editedDuringSave.name = zeroDraft.name;
editedDuringSave.sections = [
  {
    ...zeroDraft.sections[0]!,
    items: [{ ...zeroDraft.sections[0]!.items[0]!, unitPrice: "80", vatRate: "8" }],
  },
];

const keptLocal = resolveDraftAfterTemplateSave(
  editedDuringSave,
  savedTemplate("50", "23"),
  2,
  3,
);
assert.equal(keptLocal.sections[0]?.items[0]?.unitPrice, "80");
assert.equal(keptLocal.sections[0]?.items[0]?.vatRate, "8");

const appliedServer = resolveDraftAfterTemplateSave(
  editedDuringSave,
  savedTemplate("50", "23"),
  2,
  2,
);
assert.equal(appliedServer.sections[0]?.items[0]?.unitPrice, "50");
assert.equal(appliedServer.sections[0]?.items[0]?.vatRate, "23");
