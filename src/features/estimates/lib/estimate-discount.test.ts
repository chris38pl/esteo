import assert from "node:assert/strict";

import { calculateEstimate } from "./calculate-estimate";
import {
  discountFromColumns,
  discountGrossAmount,
  discountToColumns,
  isSameDiscount,
  normalizeDiscount,
} from "./estimate-discount";
import { computePaymentSummary } from "./payment-installment-summary";

const near = (actual: number, expected: number, message: string) =>
  assert.ok(Math.abs(actual - expected) < 1e-6, `${message}: ${actual} != ${expected}`);

// normalizeDiscount
assert.equal(normalizeDiscount(null), null);
assert.equal(normalizeDiscount({ type: "PERCENT", value: 0 }), null, "0% is no discount");
assert.equal(normalizeDiscount({ type: "AMOUNT", value: -5 }), null, "a negative one would raise the price");
assert.equal(normalizeDiscount({ type: "AMOUNT", value: Number.NaN }), null);
assert.equal(normalizeDiscount({ type: "OTHER" as "AMOUNT", value: 5 }), null, "unknown type");
assert.deepEqual(normalizeDiscount({ type: "PERCENT", value: 140 }), { type: "PERCENT", value: 100 });
assert.deepEqual(normalizeDiscount({ type: "AMOUNT", value: 10.005 }), { type: "AMOUNT", value: 10.01 });

// columns
assert.deepEqual(discountToColumns(null), { discountType: null, discountValue: null });
assert.deepEqual(
  discountFromColumns({ discountType: "PERCENT", discountValue: { toString: () => "7.50" } }),
  { type: "PERCENT", value: 7.5 },
);
assert.equal(discountFromColumns({ discountType: "PERCENT", discountValue: null }), null);
assert.ok(isSameDiscount(null, { type: "AMOUNT", value: 0 }), "nothing off is the same as none");
assert.ok(!isSameDiscount({ type: "AMOUNT", value: 10 }, { type: "PERCENT", value: 10 }));

// calculateEstimate: 1000 net at 23% and 1000 net at 8% = 2310 gross
const items = [
  { quantity: 10, unitPrice: 100, vatRate: 0.23 },
  { quantity: 1, unitPrice: 1000, vatRate: 0.08 },
];

const plain = calculateEstimate(items, 25);
near(plain.totalGross, 2310, "no discount: gross");
near(plain.grossBeforeDiscount, 2310, "no discount: gross before");
assert.equal(plain.discountGross, 0);
near(plain.profit, 400, "no discount: profit");

const percent = calculateEstimate(items, 25, { type: "PERCENT", value: 10 });
near(percent.totalNet, 1800, "10%: net");
near(percent.totalVat, 279, "10%: VAT falls at both rates");
near(percent.totalGross, 2079, "10%: gross");
near(percent.discountGross, 231, "10%: taken off");
near(percent.grossBeforeDiscount, 2310, "10%: gross before");
near(percent.costBasis, 1600, "a discount does not change the cost");
near(percent.profit, 200, "a discount comes out of the profit");

const amount = calculateEstimate(items, 0, { type: "AMOUNT", value: 310 });
near(amount.totalGross, 2000, "amount: the customer pays exactly the round price");
near(amount.totalNet + amount.totalVat, amount.totalGross, "amount: net and VAT add up to gross");
near(amount.totalNet / plain.totalNet, 2000 / 2310, "amount: spread evenly over both VAT rates");
assert.ok(amount.profit < 0, "a discount with no margin is a loss");

const tooMuch = calculateEstimate(items, 0, { type: "AMOUNT", value: 99999 });
assert.equal(tooMuch.totalGross, 0, "a discount above the total stops at 0");
assert.equal(tooMuch.totalNet, 0);
near(tooMuch.discountGross, 2310, "and shows what it really took off");

const empty = calculateEstimate([], 0, { type: "AMOUNT", value: 100 });
assert.deepEqual([empty.totalNet, empty.totalGross, empty.discountGross], [0, 0, 0], "empty estimate");

// The printed column adds up: rounded gross before - discount = rounded gross after.
const cents = calculateEstimate([{ quantity: 1, unitPrice: 1003.71, vatRate: 0.23 }], 0, {
  type: "PERCENT",
  value: 7,
});
assert.equal(
  cents.totalGross.toFixed(2),
  (Number(cents.grossBeforeDiscount.toFixed(2)) - cents.discountGross).toFixed(2),
);
assert.equal(discountGrossAmount({ type: "PERCENT", value: 7 }, 1234.56), 86.42);

// Installments are measured against the discounted price.
const paid = computePaymentSummary(percent.totalGross, []);
near(paid.remaining, 2079, "remaining to pay is the discounted price");

console.log("estimate-discount: ok");
