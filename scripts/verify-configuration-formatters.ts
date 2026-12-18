import assert from "node:assert/strict";

import { formatEstimateTemplateBlock } from "@/features/workspaces/lib/prompt-context";
import { estimateTemplateInputSchema } from "@/features/estimate-templates/schemas/estimate-template";

const templateBlock = formatEstimateTemplateBlock(
  {
    name: "Remont łazienki",
    currency: "PLN",
    generationMode: "SMART",
    sections: [
      {
        title: "Hydraulika",
        guidance: "Preferuj montaż armatury, jeśli pasuje do zakresu.",
        items: [
          { name: "Montaż WC", unit: "szt", unitPrice: "450" },
          {
            name: "Montaż umywalki",
            unit: "szt",
            unitPrice: "280",
            guidance: "Tylko jeśli klient chce umywalkę.",
          },
        ],
      },
    ],
  },
  "pl",
);

assert.match(templateBlock, /bazę usług i cen referencyjnych/);
assert.match(templateBlock, /Wybierz tylko pozycje pasujące do zakresu prac/);
assert.match(templateBlock, /Montaż WC/);
assert.match(templateBlock, /unitPrice: 450 PLN/);

const conservativeBlock = formatEstimateTemplateBlock(
  {
    name: "Standard",
    currency: "PLN",
    generationMode: "CONSERVATIVE",
    sections: [
      {
        title: "Hydraulika",
        items: [{ name: "Montaż WC", unit: "szt", unitPrice: "450" }],
      },
    ],
  },
  "pl",
);

assert.match(conservativeBlock, /standardową wycenę/);
assert.match(conservativeBlock, /Zachowaj większość pozycji z cenami/);

function parsesTemplateItem(item: Record<string, unknown>): boolean {
  return estimateTemplateInputSchema.safeParse({
    name: "Test",
    sections: [{ title: "Sekcja", items: [item] }],
  }).success;
}
// The price is optional since a3c26b0; a price that is not a number is still refused.
assert.equal(parsesTemplateItem({ name: "Pozycja", unit: "m²" }), true);
assert.equal(parsesTemplateItem({ name: "Pozycja", unit: "m²", unitPrice: "450" }), true);
assert.equal(parsesTemplateItem({ name: "Pozycja", unit: "m²", unitPrice: "dużo" }), false);
assert.equal(parsesTemplateItem({ name: "", unit: "m²" }), false);

console.log("Configuration formatter verification passed.");
