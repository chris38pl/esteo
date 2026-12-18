import assert from "node:assert/strict";

import {
  canDeclineRequest,
  deriveRequestProgress as derive,
  REQUEST_PROGRESS_VALUES,
  type RequestProgressInput,
} from "./request-progress";

const deriveRequestProgress = (
  input: Omit<RequestProgressInput, "declinedAt"> & { declinedAt?: Date },
) => derive({ declinedAt: null, ...input });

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

const declinedAt = new Date();
for (const estimate of [null, withVersion("DRAFT"), withVersion("SENT"), withVersion("REJECTED")]) {
  assert.equal(deriveRequestProgress({ status: "COMPLETED", declinedAt, estimate }), "DECLINED");
}
assert.equal(
  deriveRequestProgress({ status: "FAILED", declinedAt, estimate: null }),
  "DECLINED",
  "declining beats a failed AI draft",
);
assert.equal(
  deriveRequestProgress({ status: "COMPLETED", declinedAt, estimate: withVersion("ACCEPTED") }),
  "ACCEPTED",
  "an accepted estimate beats declining",
);

assert.deepEqual(
  REQUEST_PROGRESS_VALUES.filter(canDeclineRequest),
  ["NEW", "DRAFT", "SENT", "FAILED"],
  "no declining while generating, after an outcome or twice",
);

console.log("request-progress: ok");
