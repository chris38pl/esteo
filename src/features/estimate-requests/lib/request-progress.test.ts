import assert from "node:assert/strict";

import { deriveRequestProgress } from "./request-progress";

const withVersion = (status: "DRAFT" | "SENT" | "ACCEPTED" | "REJECTED") => ({
  deletedAt: null,
  latestVersion: { status },
});

assert.equal(deriveRequestProgress({ status: "PENDING", estimate: null }), "NEW");
assert.equal(deriveRequestProgress({ status: "COMPLETED", estimate: null }), "NEW", "estimate removed");
assert.equal(deriveRequestProgress({ status: "FAILED", estimate: null }), "FAILED");
assert.equal(deriveRequestProgress({ status: "PROCESSING", estimate: withVersion("DRAFT") }), "GENERATING");
assert.equal(deriveRequestProgress({ status: "PROCESSING", estimate: null }), "GENERATING");
assert.equal(deriveRequestProgress({ status: "COMPLETED", estimate: withVersion("DRAFT") }), "DRAFT");
assert.equal(deriveRequestProgress({ status: "FAILED", estimate: withVersion("DRAFT") }), "DRAFT");
assert.equal(deriveRequestProgress({ status: "PENDING", estimate: withVersion("SENT") }), "SENT");
assert.equal(deriveRequestProgress({ status: "COMPLETED", estimate: withVersion("ACCEPTED") }), "ACCEPTED");
assert.equal(deriveRequestProgress({ status: "COMPLETED", estimate: withVersion("REJECTED") }), "REJECTED");
assert.equal(
  deriveRequestProgress({
    status: "COMPLETED",
    estimate: { deletedAt: new Date(), latestVersion: { status: "SENT" } },
  }),
  "NEW",
  "a deleted estimate does not count",
);
assert.equal(
  deriveRequestProgress({ status: "COMPLETED", estimate: { deletedAt: null, latestVersion: null } }),
  "DRAFT",
);

console.log("request-progress: ok");
