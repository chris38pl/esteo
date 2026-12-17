import assert from "node:assert/strict";

import { WorkspaceIndustry } from "@prisma/client";

import { normalizeTemplateGenerationOutput } from "@/ai/lib/normalize-template-generation-output";
import { buildTemplateGenerationPrompt } from "@/ai/prompts/template-generation";

const draft = normalizeTemplateGenerationOutput({
  name: "Kosztorys",
  description: "Opis",
  sections: [
    {
      title: "Ściany",
      guidance: null,
      sortOrder: 0,
      items: [
        {
          name: "Malowanie",
          unit: "45 zł/m²",
          unitPrice: null,
          vatRate: "8%",
          guidance: null,
          sortOrder: 0,
        },
        {
          name: "Gruntowanie",
          unit: "zł/m²",
          unitPrice: "50",
          vatRate: "0",
          guidance: null,
          sortOrder: 1,
        },
        {
          name: "Odbiór",
          unit: "kpl.",
          unitPrice: null,
          vatRate: null,
          guidance: null,
          sortOrder: 2,
        },
        {
          name: "Listwy",
          unit: "zł/mb",
          unitPrice: null,
          vatRate: null,
          guidance: null,
          sortOrder: 3,
        },
        {
          name: "Montaż",
          unit: "szt.",
          unitPrice: "1 200,50",
          vatRate: "23%",
          guidance: null,
          sortOrder: 4,
        },
        {
          name: "Gratis",
          unit: "szt.",
          unitPrice: "0",
          vatRate: "0",
          guidance: null,
          sortOrder: 5,
        },
      ],
    },
  ],
});

const items = draft.sections[0]?.items ?? [];

assert.equal(items[0]?.unit, "m²");
assert.equal(items[0]?.unitPrice, "45");
assert.equal(items[0]?.vatRate, "8");
assert.equal(items[1]?.unit, "m²");
assert.equal(items[1]?.unitPrice, "50");
assert.equal(items[1]?.vatRate, "0");
assert.equal(items[2]?.unit, "kpl.");
assert.equal(items[2]?.unitPrice, "");
assert.equal(items[2]?.vatRate, "");
assert.equal(items[3]?.unit, "mb");
assert.equal(items[3]?.unitPrice, "");
assert.equal(items[4]?.unit, "szt.");
assert.equal(items[4]?.unitPrice, "1200.50");
assert.equal(items[4]?.vatRate, "23");
assert.equal(items[5]?.unitPrice, "0");
assert.equal(items[5]?.vatRate, "0");

const prompt = buildTemplateGenerationPrompt({
  userOutline: "Malowanie 45 zł/m²",
  locale: "pl",
  industry: WorkspaceIndustry.CONSTRUCTION,
  industryOtherText: null,
  companyDescription: null,
  aiInstructions: null,
  generationMode: "faithful",
});

assert.equal(prompt.includes("no prices, quantities, or VAT."), false);
assert.equal(prompt.includes("Never invent prices or VAT."), true);
assert.equal(prompt.includes('unitPrice "45"'), true);
