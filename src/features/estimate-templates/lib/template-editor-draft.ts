import type { SystemEstimateTemplate } from "@/features/estimate-templates/config/system-templates";
import type { TemplateGenerationMode } from "@/features/estimate-templates/lib/template-generation-mode";
import {
  normalizeTemplateDecimalInput,
  normalizeTemplateTextInput,
  TEMPLATE_CURRENCY_LENGTH,
  TEMPLATE_DECIMAL_PATTERN,
} from "@/features/estimate-templates/lib/template-pricing";
import type { SerializedTemplate } from "@/features/workspace-configuration/server/service";

export type TemplateItemDraft = {
  id: string;
  name: string;
  unit: string;
  unitPrice: string;
  vatRate: string;
  note: string;
  sortOrder: number;
};

export type TemplateSectionDraft = {
  id: string;
  title: string;
  guidance: string;
  sortOrder: number;
  items: TemplateItemDraft[];
};

export type TemplateEditorDraft = {
  name: string;
  description: string;
  generationMode: TemplateGenerationMode;
  currency: string;
  sections: TemplateSectionDraft[];
};

export function createTemplateDraftId(): string {
  return crypto.randomUUID();
}

function emptyTemplateItem(sortOrder = 0): TemplateItemDraft {
  return {
    id: createTemplateDraftId(),
    name: "",
    unit: "",
    unitPrice: "",
    vatRate: "",
    note: "",
    sortOrder,
  };
}

export function emptyTemplateDraft(defaultName = ""): TemplateEditorDraft {
  return {
    name: defaultName,
    description: "",
    generationMode: "SMART",
    currency: "PLN",
    sections: [
      {
        id: createTemplateDraftId(),
        title: "",
        guidance: "",
        sortOrder: 0,
        items: [emptyTemplateItem(0)],
      },
    ],
  };
}

function nullableString(value: string | null | undefined): string {
  return normalizeTemplateTextInput(value);
}

function decimalToDraftString(value: string | null | undefined): string {
  return normalizeTemplateDecimalInput(value);
}

function payloadDecimal(value: string | null | undefined): string | null {
  let normalized = normalizeTemplateDecimalInput(value);
  if (normalized.endsWith(".")) {
    normalized = normalized.slice(0, -1);
  }
  if (!normalized || !TEMPLATE_DECIMAL_PATTERN.test(normalized)) {
    return null;
  }
  return normalized;
}

export function templateToEditorDraft(
  template: SerializedTemplate | SystemEstimateTemplate,
): TemplateEditorDraft {
  return {
    name: template.name,
    description: template.description ?? "",
    generationMode: template.generationMode ?? "SMART",
    currency: template.currency ?? "PLN",
    sections: template.sections.map((section, sectionIndex) => ({
      id: "id" in section && section.id ? section.id : createTemplateDraftId(),
      title: section.title,
      guidance: section.guidance ?? "",
      sortOrder: section.sortOrder ?? sectionIndex,
      items: section.items.map((item, itemIndex) => ({
        id: "id" in item && item.id ? item.id : createTemplateDraftId(),
        name: item.name,
        unit: nullableString(item.unit),
        unitPrice: decimalToDraftString(item.unitPrice),
        vatRate: decimalToDraftString(item.vatRate),
        note: item.note ?? "",
        sortOrder: item.sortOrder ?? itemIndex,
      })),
    })),
  };
}

/** A named line is kept even when unit or price is empty. Blank rows stay local-only. */
export function isTemplateItemSavable(item: TemplateItemDraft): boolean {
  return Boolean(item.name.trim());
}

export function buildTemplatePayload(draft: TemplateEditorDraft) {
  return {
    name: draft.name.trim(),
    description: draft.description.trim() || null,
    generationMode: draft.generationMode,
    currency: draft.currency.trim().toUpperCase().slice(0, TEMPLATE_CURRENCY_LENGTH) || "PLN",
    sections: draft.sections
      .map((section, sectionIndex) => ({
        title: section.title.trim(),
        guidance: section.guidance.trim() || null,
        sortOrder: sectionIndex,
        items: section.items
          .filter(isTemplateItemSavable)
          .map((item, itemIndex) => ({
            name: item.name.trim(),
            unit: normalizeTemplateTextInput(item.unit) || null,
            unitPrice: payloadDecimal(item.unitPrice),
            vatRate: payloadDecimal(item.vatRate),
            note: item.note.trim() || null,
            guidance: null,
            sortOrder: itemIndex,
          })),
      }))
      .filter((section) => section.title && section.items.length > 0),
  };
}

export function isTemplateDraftSavable(draft: TemplateEditorDraft): boolean {
  const payload = buildTemplatePayload(draft);
  return Boolean(
    draft.name.trim() &&
      draft.currency.trim().length === TEMPLATE_CURRENCY_LENGTH &&
      payload.sections.length > 0,
  );
}

export function mergeTemplateDraftAfterSave(
  draft: TemplateEditorDraft,
  saved: SerializedTemplate,
): TemplateEditorDraft {
  const savedDraft = templateToEditorDraft(saved);
  const savedTitles = new Set(savedDraft.sections.map((section) => section.title));

  const mergedSaved = savedDraft.sections.map((savedSection) => {
    const source = draft.sections.find((section) => section.title.trim() === savedSection.title);
    if (!source) {
      return savedSection;
    }
    const incompleteItems = source.items.filter((item) => !isTemplateItemSavable(item));
    if (incompleteItems.length === 0) {
      return savedSection;
    }
    return {
      ...savedSection,
      items: [...savedSection.items, ...incompleteItems],
    };
  });

  const unsavedSections = draft.sections
    .filter((section) => !savedTitles.has(section.title.trim()))
    .map((section) => ({
      ...section,
      items: section.items.filter((item) => !isTemplateItemSavable(item)),
    }))
    .filter((section) => section.items.length > 0 || section.title.trim().length === 0);

  return {
    ...savedDraft,
    sections: [...mergedSaved, ...unsavedSections],
  };
}

/** A response from an older save must not replace prices typed while that request was in flight. */
export function resolveDraftAfterTemplateSave(
  draft: TemplateEditorDraft,
  saved: SerializedTemplate,
  revisionAtStart: number,
  revisionNow: number,
): TemplateEditorDraft {
  if (revisionNow !== revisionAtStart) {
    return draft;
  }
  return mergeTemplateDraftAfterSave(draft, saved);
}
