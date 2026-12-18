import assert from "node:assert/strict";

import type { PaymentInstallmentClient } from "@/features/estimates/lib/serialize-payment-installments";
import type { PaymentListPageItem } from "@/features/payments/server/list-payments-page-data";

import { applyInstallmentUpdates } from "./apply-installment-updates";

function installment(overrides: Partial<PaymentInstallmentClient> = {}): PaymentInstallmentClient {
  return {
    id: "i1",
    estimateId: "e1",
    name: "Zaliczka",
    amount: 1000,
    paidAmount: 0,
    dueDate: "2026-12-01",
    paidAt: null,
    note: null,
    createdAt: "2026-11-01T10:00:00.000Z",
    updatedAt: "2026-11-01T10:00:00.000Z",
    ...overrides,
  };
}

function item(daysUntilDue: number | null, inst = installment()): PaymentListPageItem {
  return {
    installment: inst,
    status: daysUntilDue !== null && daysUntilDue < 0 ? "OVERDUE" : "PENDING",
    remainingAmount: inst.amount - inst.paidAmount,
    daysUntilDue,
    estimate: {
      id: "e1",
      workspaceId: "w1",
      title: "Remont",
      currency: "PLN",
      requestNumber: null,
      totalGross: 1000,
    },
    listContext: {
      customerName: null,
      customerLocation: null,
      investmentDescription: null,
      customerEmail: null,
    },
  };
}

const later = "2026-12-18T12:00:00.000Z";

// No updates: the same array comes back.
{
  const items = [item(5)];
  assert.equal(applyInstallmentUpdates(items, new Map()), items);
}

// Marked paid: status and remaining follow.
{
  const [row] = applyInstallmentUpdates(
    [item(-3)],
    new Map([["i1", installment({ paidAmount: 1000, paidAt: later, updatedAt: later })]]),
  );
  assert.equal(row.status, "PAID");
  assert.equal(row.remainingAmount, 0);
  assert.equal(row.installment.paidAmount, 1000);
}

// Part paid: overdue stays overdue, a future one becomes partial.
{
  const update = new Map([["i1", installment({ paidAmount: 400, updatedAt: later })]]);
  assert.equal(applyInstallmentUpdates([item(-3)], update)[0].status, "OVERDUE");
  assert.equal(applyInstallmentUpdates([item(4)], update)[0].status, "PARTIAL");
  assert.equal(applyInstallmentUpdates([item(null)], update)[0].remainingAmount, 600);
}

// Undone back to nothing paid.
{
  const update = new Map([["i1", installment({ paidAmount: 0, updatedAt: later })]]);
  assert.equal(applyInstallmentUpdates([item(4)], update)[0].status, "PENDING");
}

// A newer copy from the server wins over the local one.
{
  const fromServer = item(4, installment({ paidAmount: 1000, updatedAt: "2026-12-19T08:00:00.000Z" }));
  const [row] = applyInstallmentUpdates(
    [fromServer],
    new Map([["i1", installment({ paidAmount: 0, updatedAt: later })]]),
  );
  assert.equal(row, fromServer);
}

console.log("apply-installment-updates: ok");
