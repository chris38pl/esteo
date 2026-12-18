import assert from "node:assert/strict";

import { DEFAULT_VAT_RATE, dominantVatRate } from "./dominant-vat-rate";

const section = (...rates: number[]) => ({ items: rates.map((vatRate) => ({ vatRate })) });

assert.equal(dominantVatRate([]), DEFAULT_VAT_RATE, "no sections: default rate");
assert.equal(dominantVatRate([section()]), DEFAULT_VAT_RATE, "no items: default rate");
assert.equal(dominantVatRate([], 0.08), 0.08, "no sections: the workspace rate");
assert.equal(dominantVatRate([section()], 0), 0, "no items: a workspace rate of 0% counts as set");
assert.equal(
  dominantVatRate([section(0.23, 0.23)], 0.08),
  0.23,
  "the estimate's own rate wins over the workspace rate",
);
assert.equal(
  dominantVatRate([section(0.08, 0.23), section(0.08)]),
  0.08,
  "the rate most items use wins, across sections",
);
assert.equal(dominantVatRate([section(0.08, 0.23)]), 0.08, "a tie keeps the first rate seen");
assert.equal(
  dominantVatRate([section(Number.NaN, Number.NaN, 0.05)]),
  0.05,
  "rates that are not numbers are ignored",
);

console.log("dominant-vat-rate: ok");
