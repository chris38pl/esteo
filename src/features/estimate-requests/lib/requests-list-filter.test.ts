import assert from "node:assert/strict";

import { declineRequestSchema } from "../schemas/request-triage";
import type { WorkspaceRequestListItem } from "../server/workspace-requests";
import type { RequestProgress } from "./request-progress";
import {
  countMatchingRequests,
  DEFAULT_REQUEST_LIST_ARCHIVE_SCOPE,
  EMPTY_REQUEST_LIST_DATE_RANGE,
  EMPTY_REQUEST_LIST_FILTER,
  requestIsVisible,
  type RequestListArchiveScope,
  type RequestListFilterState,
} from "./requests-list-filter";

const request = (
  id: string,
  progress: RequestProgress,
  archivedAt: Date | null = null,
): WorkspaceRequestListItem => ({
  id,
  requestNumber: id,
  status: "PENDING",
  progress,
  customerFullName: "Jan Kowalski",
  customerEmail: null,
  customerPhone: null,
  streetAddress: null,
  city: null,
  postalCode: null,
  propertyType: null,
  floorArea: null,
  attachmentCount: 0,
  estimateId: null,
  estimateTitle: null,
  archivedAt,
  createdAt: new Date("2026-12-01"),
  updatedAt: new Date("2026-12-01"),
});

const requests = [
  request("new", "NEW"),
  request("declined", "DECLINED"),
  request("declined-archived", "DECLINED", new Date()),
  request("sent-archived", "SENT", new Date()),
];

const visible = (
  archiveScope: RequestListArchiveScope,
  filter: RequestListFilterState = EMPTY_REQUEST_LIST_FILTER,
  searchQuery = "",
) => {
  const options = { searchQuery, filter, dateRange: EMPTY_REQUEST_LIST_DATE_RANGE, archiveScope };
  const ids = requests.filter((item) => requestIsVisible(item, options)).map((item) => item.id);
  assert.equal(countMatchingRequests(requests, options), ids.length);
  return ids;
};

const onlyDeclined: RequestListFilterState = {
  logic: "and",
  conditions: [{ id: "1", field: "status", operator: "equals", value: "DECLINED" }],
};

assert.deepEqual(
  visible(DEFAULT_REQUEST_LIST_ARCHIVE_SCOPE),
  ["new", "declined"],
  "archived requests are hidden by default; declined ones alone are not",
);
assert.deepEqual(visible("archived"), ["declined-archived", "sent-archived"]);
assert.equal(visible("all").length, requests.length);
assert.deepEqual(visible("active", onlyDeclined), ["declined"]);
assert.deepEqual(visible("all", onlyDeclined), ["declined", "declined-archived"]);
assert.deepEqual(visible("archived", EMPTY_REQUEST_LIST_FILTER, "kowalski sent"), []);
assert.deepEqual(visible("archived", EMPTY_REQUEST_LIST_FILTER, "sent-arch"), ["sent-archived"]);

const decline = (reason: string | null) =>
  declineRequestSchema.safeParse({
    requestId: "cmqay52uo006auf5gxjomyr2e",
    workspaceId: "cmqay52uo006auf5gxjomyr2e",
    workspaceSlug: "firma",
    locale: "pl",
    reason,
    archive: false,
  });
assert.equal(decline("  ").data?.reason, null, "a blank reason is no reason");
assert.equal(decline(" za daleko ").data?.reason, "za daleko");
assert.equal(decline("x".repeat(501)).success, false);

console.log("requests-list-filter: ok");
