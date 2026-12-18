import assert from "node:assert/strict";

import type { PaymentListPageItem } from "@/features/payments/server/list-payments-page-data";

import { buildPaymentsCsv, escapeCsvText, paymentsCsvFileName } from "./payments-csv";

const labels = {
  headers: {
    requestNumber: "Nr",
    client: "Klient",
    estimate: "Wycena",
    payment: "Płatność",
    dueDate: "Termin",
    amount: "Kwota",
    received: "Otrzymano",
    remaining: "Pozostało",
    currency: "Waluta",
    status: "Status",
    daysOverdue: "Dni po terminie",
  },
  status: { PAID: "Opłacone", PARTIAL: "Częściowo", PENDING: "Oczekujące", OVERDUE: "Po terminie" },
  estimateFallback: "Wycena",
};

const row: PaymentListPageItem = {
  installment: {
    id: "i1",
    estimateId: "e1",
    name: "Zaliczka; 30%",
    amount: 1234.5,
    paidAmount: 200,
    dueDate: "2026-12-01",
    paidAt: null,
    note: null,
    createdAt: "2026-11-01T00:00:00.000Z",
    updatedAt: "2026-11-01T00:00:00.000Z",
  },
  status: "OVERDUE",
  remainingAmount: 1034.5,
  daysUntilDue: -17,
  estimate: {
    id: "e1",
    workspaceId: "w1",
    title: null,
    currency: "PLN",
    requestNumber: "ER-2026-00007",
    totalGross: 5000,
  },
  listContext: {
    customerName: '=HYPERLINK("x")',
    customerLocation: null,
    investmentDescription: null,
    customerEmail: null,
  },
};

const pl = buildPaymentsCsv([row], labels, "pl");
assert.ok(pl.startsWith("\uFEFFNr;Klient;"), "BOM and semicolon header in Polish");
const plRow = pl.split("\r\n")[1];
assert.equal(
  plRow,
  `ER-2026-00007;"'=HYPERLINK(""x"")";Wycena;"Zaliczka; 30%";2026-12-01;1234,50;200,00;1034,50;PLN;Po terminie;17`,
  "Polish row: comma decimals, quoted separator, defused formula, days overdue",
);

const en = buildPaymentsCsv([{ ...row, status: "PAID", remainingAmount: 0 }], labels, "en");
assert.equal(
  en.split("\r\n")[1],
  `ER-2026-00007,"'=HYPERLINK(""x"")",Wycena,Zaliczka; 30%,2026-12-01,1234.50,200.00,0.00,PLN,Opłacone,`,
  "English row: comma separator, dot decimals, no overdue days once paid",
);

assert.equal(escapeCsvText("-5", ";"), "'-5", "a leading minus in text is defused");
assert.equal(escapeCsvText("a\nb", ";"), '"a\nb"', "newlines are quoted");
assert.equal(paymentsCsvFileName("naleznosci", new Date(2026, 0, 5)), "naleznosci-2026-01-05.csv");

console.log("payments-csv: ok");
