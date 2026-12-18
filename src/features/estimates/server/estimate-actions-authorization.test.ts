/**
 * Who may call the estimate server actions and Client API mutations, and which rows they may touch.
 *
 * Runs the real actions, routers, role check, service and repository against an in-memory stand-in
 * for Prisma, so it needs no database. Sign-in, next/cache and translations are stubbed.
 * Run: `npm run test:estimate-authorization`
 */
import assert from "node:assert/strict";
import { createRequire } from "node:module";

type Row = Record<string, unknown>;
type Args = { where?: Row; data?: Row };
type Handler = (args: Args) => unknown;
type Action = (...args: unknown[]) => Promise<{ success: boolean; error?: string }>;

const load = createRequire(__filename);

const WORKSPACE = "ckworkspace0000000000000a";
const OTHER_WORKSPACE = "ckworkspace0000000000000b";
const ESTIMATE = "ckestimate00000000000000a";
const VERSION = "ckversion000000000000000a";
const SECTION = "cksection000000000000000a";
const ITEM = "ckitem0000000000000000000a";
const FOREIGN_SECTION = "cksection000000000000000b";
const FOREIGN_ITEM = "ckitem0000000000000000000b";

const NOT_A_MEMBER = "You are not a member of this workspace.";
const ROLE_TOO_LOW = "Insufficient workspace permissions.";
const SUSPENDED = "Workspace access suspended.";

// ---------------------------------------------------------------------------
// Stand-ins
// ---------------------------------------------------------------------------

let currentUser = { id: "outsider", platformRole: "NONE" };
/** Database calls made after the role check, as "model.method". */
let calls: string[] = [];
let handlers: Record<string, Handler> = {};

const roleCheckHandlers: Record<string, Handler> = {
  "workspace.findFirst": ({ where }) => ({ id: where?.id, ownerId: "owner", deletedAt: null }),
  "workspaceMember.findFirst": ({ where }) => {
    const userId = String(where?.userId);
    const role = { viewer: "VIEWER", member: "MEMBER", owner: "OWNER", suspended: "MEMBER" }[userId];
    // Everyone here belongs to WORKSPACE only.
    return role && where?.workspaceId === WORKSPACE
      ? { role, state: userId === "suspended" ? "SUSPENDED" : "ACTIVE" }
      : null;
  },
};

const fakePrisma: object = new Proxy(
  {},
  {
    get: (_target, model) => {
      if (model === "$transaction") {
        return (work: unknown) =>
          typeof work === "function" ? work(fakePrisma) : Promise.all(work as Promise<unknown>[]);
      }
      if (model === "$executeRaw") {
        return async () => 0;
      }
      return new Proxy(
        {},
        {
          get: (_model, method) => async (args: Args) => {
            const name = `${String(model)}.${String(method)}`;
            if (handlers[name]) {
              calls.push(name);
              return handlers[name](args);
            }
            if (roleCheckHandlers[name]) {
              return roleCheckHandlers[name](args);
            }
            calls.push(name);
            throw new Error(`No data for ${name}`);
          },
        },
      );
    },
  },
);

function stubModule(id: string, exports: unknown): void {
  const filename = load.resolve(id);
  load.cache[filename] = { id: filename, filename, loaded: true, exports } as NodeJS.Module;
}

stubModule("@/db/client", { prisma: fakePrisma });
stubModule("@/server/auth/require-auth", { requireAuth: async () => currentUser });
stubModule("next/cache", {
  revalidatePath: () => undefined,
  revalidateTag: () => undefined,
  unstable_cache: (fn: unknown) => fn,
});
stubModule("next-intl/server", { getTranslations: async () => (key: string) => key });
// Translated texts are not under test: keep the original reason of each refusal.
const { PermissionError } = load("@/server/permissions/errors") as {
  PermissionError: new (message: string, code?: string) => Error;
};
stubModule("@/server/permissions/action-error-message", {
  actionErrorMessage: async (error: unknown) =>
    error instanceof PermissionError ? error.message : "Something went wrong.",
});
stubModule("@/server/permissions/workspace-access-suspended-error", {
  createWorkspaceAccessSuspendedError: async () => new PermissionError(SUSPENDED, "access_suspended"),
});
// Plan limits and usage counters are not under test.
stubModule("@/server/permissions/entitlements", {
  ...(load("@/server/permissions/entitlements") as object),
  getMaxUndoSteps: async () => 3,
  incrementAiAssistantUsage: async () => undefined,
});

const estimateActions = load("@/features/estimates/server/actions") as Record<string, Action>;
const paymentActions = load("@/features/estimates/server/payment-installments-actions") as Record<
  string,
  Action
>;
const comparisonActions = load("@/features/estimates/server/version-comparison-actions") as Record<
  string,
  Action
>;
const configurationActions = load("@/features/workspace-configuration/server/actions") as Record<
  string,
  Action
>;
const { createClientCaller } = load("@/server/client-api/root") as {
  createClientCaller: (ctx: Row) => { estimate: Record<string, (input: Row) => Promise<unknown>> };
};

async function callAs(
  userId: string,
  action: Action,
  input: Row,
  data: Record<string, Handler> = {},
) {
  currentUser = { id: userId, platformRole: "NONE" };
  calls = [];
  handlers = data;
  // Actions log timings and unexpected errors; here an error only means "got past the role check".
  const { error, timeEnd } = console;
  console.error = console.timeEnd = () => undefined;
  try {
    return { result: await action(input), calls: [...calls] };
  } finally {
    Object.assign(console, { error, timeEnd });
  }
}

// ---------------------------------------------------------------------------
// Minimum role per action
// ---------------------------------------------------------------------------

const base = { workspaceId: WORKSPACE, workspaceSlug: "acme", locale: "pl" };
const version = { ...base, estimateId: ESTIMATE, versionId: VERSION };
const installment = { ...base, estimateId: ESTIMATE, installmentId: "installment" };
const expectedUpdatedAt = "2026-01-01T00:00:00.000Z";
const row = { name: "Item", quantity: 1, unitPrice: 1, vatRate: 0.23 };
const message = { ...version, messageId: "message" };

type Case = [minimumRole: "VIEWER" | "MEMBER" | "OWNER", input: Row];

const estimateCases: Record<string, Case> = {
  createInternalEstimateAction: [
    "MEMBER",
    {
      workspaceId: WORKSPACE,
      locale: "pl",
      customer: { fullName: "Jan Kowalski", email: "jan@example.com", phone: "600100200" },
      address: {
        streetAddress: "Prosta 1",
        city: "Warszawa",
        postalCode: "00-001",
        voivodeship: "mazowieckie",
      },
      project: {
        preferredStartDate: "1-3-months",
        description: "Remont łazienki w domu jednorodzinnym.",
      },
      industryFields: {},
    },
  ],
  createNewVersionAction: ["MEMBER", version],
  archiveEstimateVersionAction: ["MEMBER", version],
  unarchiveEstimateVersionAction: ["MEMBER", version],
  deleteEstimateVersionAction: ["MEMBER", version],
  updateEstimateTitleAction: ["MEMBER", { ...base, estimateId: ESTIMATE, title: "Title" }],
  autoSaveAction: ["MEMBER", { ...version, data: { marginPercent: 1 }, expectedUpdatedAt }],
  patchLineItemAction: [
    "MEMBER",
    { ...version, itemId: ITEM, data: row, sections: [], expectedUpdatedAt },
  ],
  addSectionAction: ["MEMBER", version],
  addLineItemAction: ["MEMBER", { ...base, sectionId: SECTION }],
  deleteLineItemAction: ["MEMBER", { ...base, itemId: ITEM }],
  deleteSectionAction: ["MEMBER", { ...base, sectionId: SECTION }],
  reorderAction: ["MEMBER", { ...version, items: [] }],
  applyAssistantProposalAction: ["MEMBER", { ...message, operationIndexes: [0] }],
  rejectAssistantProposalAction: ["MEMBER", message],
  rateAssistantMessageAction: ["MEMBER", { ...message, feedback: 1 }],
  undoChangeAction: ["MEMBER", version],
  retryEstimateGenerationAction: ["MEMBER", version],
  getVersionUpdatedAtAction: ["VIEWER", version],
  getGenerationStatusAction: ["VIEWER", version],
};

const paymentCases: Record<string, Case> = {
  createPaymentInstallmentAction: ["MEMBER", { ...installment, name: "Deposit", amount: 100 }],
  updatePaymentInstallmentAction: ["MEMBER", { ...installment, name: "Deposit", amount: 100 }],
  deletePaymentInstallmentAction: ["MEMBER", installment],
  recordPaymentInstallmentAction: ["MEMBER", { ...installment, paymentAmount: 100 }],
  markPaymentInstallmentPaidAction: ["MEMBER", installment],
  markPaymentInstallmentUnpaidAction: ["MEMBER", installment],
  reorderPaymentInstallmentsAction: ["MEMBER", { ...installment, installmentIds: [ITEM] }],
  generatePaymentScheduleAction: [
    "MEMBER",
    { ...installment, presetId: "50-50", customerTotalGross: 100, presetNames: {} },
  ],
};

const comparisonCases: Record<string, Case> = {
  getVersionComparisonSummaryAction: [
    "VIEWER",
    { ...version, baseVersionNumber: 1, targetVersionNumber: 2 },
  ],
};

const configurationCases: Record<string, Case> = {
  listEstimatesForTemplateImportAction: ["OWNER", base],
  importTemplateFromEstimateAction: ["OWNER", { ...base, estimateId: ESTIMATE, name: "Template" }],
};

const RANK = { outsider: 0, suspended: 0, viewer: 1, member: 2, owner: 3 };
const REQUIRED_RANK = { VIEWER: 1, MEMBER: 2, OWNER: 3 };
const REFUSAL: Record<string, string> = { outsider: NOT_A_MEMBER, suspended: SUSPENDED };
/** Assistant actions answer with a code and its own text instead of the reason above. */
const ASSISTANT_REFUSAL = { success: false, code: "forbidden", error: "ai.errors.forbidden" };

async function checkRoles(actions: Record<string, Action>, cases: Record<string, Case>) {
  for (const [name, [minimumRole, input]] of Object.entries(cases)) {
    assert.equal(typeof actions[name], "function", `${name} is exported`);

    for (const [userId, rank] of Object.entries(RANK)) {
      const { result, calls: dbCalls } = await callAs(userId, actions[name], input);
      const label = `${name} as ${userId}`;

      if (rank < REQUIRED_RANK[minimumRole]) {
        const expected = name.includes("Assistant")
          ? ASSISTANT_REFUSAL
          : { success: false, error: REFUSAL[userId] ?? ROLE_TOO_LOW };
        assert.deepEqual(result, expected, `${label} is refused`);
        assert.deepEqual(dbCalls, [], `${label} reaches no data`);
      } else {
        assert.notEqual(result.error, NOT_A_MEMBER, `${label} is allowed`);
        assert.notEqual(result.error, ROLE_TOO_LOW, `${label} is allowed`);
        assert.notEqual(result.error, SUSPENDED, `${label} is allowed`);
        assert.ok(dbCalls.length > 0, `${label} gets to the data (${result.error})`);
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Client API
// ---------------------------------------------------------------------------

const apiBase = { workspaceSlug: "acme", estimateId: ESTIMATE };

const apiMutations: Record<string, Row> = {
  create: { ...estimateCases.createInternalEstimateAction[1], workspaceSlug: "acme" },
  update: { ...apiBase, title: "Title" },
  send: { ...apiBase, versionId: VERSION, sentToEmail: "jan@example.com" },
};

/** Workspaces the caller belongs to, as the slug lookup asks for them. */
const slugLookupHandlers: Record<string, Handler> = {
  "user.findUnique": () => ({ platformRole: "NONE" }),
  "workspaceSlugAlias.findUnique": () => null,
  "workspace.findMany": ({ where }) => {
    const { members } = (where ?? {}) as { members?: { some: { userId: string } } };
    const userId = members ? members.some.userId : where?.ownerId;
    return userId !== "outsider" && (members || userId === "owner")
      ? [{ id: WORKSPACE, slug: "acme" }]
      : [];
  },
};

async function checkClientApi() {
  const lookups = Object.keys(slugLookupHandlers);

  for (const [name, input] of Object.entries(apiMutations)) {
    for (const [userId, rank] of Object.entries(RANK)) {
      const user = { id: userId, email: `${userId}@example.com`, platformRole: "NONE" };
      const api = createClientCaller({ user, locale: "pl", headers: new Headers() });
      const mutation: Action = async (mutationInput) => {
        try {
          await api.estimate[name](mutationInput as Row);
          return { success: true };
        } catch (error) {
          const { code, message } = error as { code: string; message: string };
          return { success: false, error: `${code}: ${message}` };
        }
      };
      const { result, calls: dbCalls } = await callAs(userId, mutation, input, slugLookupHandlers);
      const dataCalls = dbCalls.filter((call) => !lookups.includes(call));
      const label = `estimate.${name} as ${userId}`;

      if (rank < REQUIRED_RANK.MEMBER) {
        const expected =
          userId === "outsider"
            ? "NOT_FOUND: Workspace not found."
            : `FORBIDDEN: ${REFUSAL[userId] ?? ROLE_TOO_LOW}`;
        assert.deepEqual(result, { success: false, error: expected }, `${label} is refused`);
        assert.deepEqual(dataCalls, [], `${label} reaches no data`);
      } else {
        assert.ok(!result.error?.includes(ROLE_TOO_LOW), `${label} is allowed`);
        assert.ok(dataCalls.length > 0, `${label} gets to the data (${result.error})`);
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Ids of another workspace
// ---------------------------------------------------------------------------

/** The part of Prisma's `where` these queries use: equality, `in` and one related row. */
function matches(record: Row, where: Row = {}): boolean {
  return Object.entries(where).every(([key, expected]) => {
    const actual = record[key];
    if (expected !== null && typeof expected === "object") {
      const { in: list } = expected as { in?: unknown[] };
      return list ? list.includes(actual) : matches(actual as Row, expected as Row);
    }
    return actual === expected;
  });
}

function createEstimateData() {
  const ownSection = { id: SECTION, versionId: VERSION, workspaceId: WORKSPACE };
  const foreignSection = {
    id: FOREIGN_SECTION,
    versionId: "ckversion000000000000000b",
    workspaceId: OTHER_WORKSPACE,
  };
  const sections: Row[] = [ownSection, foreignSection];
  const items: Row[] = [
    { id: ITEM, workspaceId: WORKSPACE, section: ownSection, unitPrice: 10, deletedAt: null },
    {
      id: FOREIGN_ITEM,
      workspaceId: OTHER_WORKSPACE,
      section: foreignSection,
      unitPrice: 10,
      deletedAt: null,
    },
  ];
  const find = (rows: Row[], where?: Row) => rows.filter((record) => matches(record, where));
  const versionRow = {
    id: VERSION,
    estimateId: ESTIMATE,
    workspaceId: WORKSPACE,
    versionNumber: 1,
    status: "DRAFT",
    archivedAt: null,
    marginPercent: 0,
    createdAt: new Date(expectedUpdatedAt),
    updatedAt: new Date(expectedUpdatedAt),
    sections: [],
  };

  const data: Record<string, Handler> = {
    "estimateVersion.findFirst": () => versionRow,
    "estimateVersion.findUniqueOrThrow": () => versionRow,
    "estimateVersionSend.findFirst": () => null,
    "estimateSection.count": ({ where }) => find(sections, where).length,
    "estimateLineItem.count": ({ where }) => find(items, where).length,
    "estimateLineItem.update": ({ where, data: change }) => {
      const [item] = find(items, where);
      if (!item) throw new Error("Record to update not found.");
      return Object.assign(item, change);
    },
    "estimateLineItem.updateMany": ({ where, data: change }) => {
      const found = find(items, where);
      found.forEach((item) => Object.assign(item, change));
      return { count: found.length };
    },
    "estimateLineItem.findMany": () => [],
    "estimateRevision.create": () => ({ id: "revision" }),
    "estimateRevision.findMany": () => [],
    "estimateActivityLog.create": () => ({ id: "activity" }),
  };

  const item = (id: string) => items.find((record) => record.id === id)!;
  return { data, item };
}

async function checkReorder() {
  const reorder = (
    items: Array<{ id: string; sectionId: string; sortOrder: number }>,
    data: Record<string, Handler>,
  ) => callAs("member", estimateActions.reorderAction, { ...version, items }, data);

  const own = createEstimateData();
  const moved = await reorder([{ id: ITEM, sectionId: SECTION, sortOrder: 4 }], own.data);
  assert.equal(moved.result.success, true, "own items can be reordered");
  assert.equal(own.item(ITEM).sortOrder, 4);

  const foreignItem = createEstimateData();
  const stolen = await reorder(
    [
      { id: ITEM, sectionId: SECTION, sortOrder: 0 },
      { id: FOREIGN_ITEM, sectionId: SECTION, sortOrder: 1 },
    ],
    foreignItem.data,
  );
  assert.deepEqual(stolen.result, { success: false, error: "Line item not found." });
  assert.ok(!stolen.calls.includes("estimateLineItem.updateMany"), "nothing is written");

  const foreignTarget = createEstimateData();
  const leaked = await reorder(
    [{ id: ITEM, sectionId: FOREIGN_SECTION, sortOrder: 0 }],
    foreignTarget.data,
  );
  assert.deepEqual(leaked.result, { success: false, error: "Section not found." });
  assert.ok(!leaked.calls.includes("estimateLineItem.updateMany"), "nothing is written");

  const unsaved = createEstimateData();
  const mixed = await reorder(
    [
      { id: "temp-1", sectionId: SECTION, sortOrder: 0 },
      { id: ITEM, sectionId: SECTION, sortOrder: 1 },
    ],
    unsaved.data,
  );
  assert.equal(mixed.result.success, true, "rows not saved yet are skipped");
  assert.equal(unsaved.item(ITEM).sortOrder, 1);
}

/** A proposal is stored on the server; the client only names it, so the name must be scoped. */
async function checkForeignProposal() {
  const foreign: Row = {
    id: "foreign-message",
    versionId: "ckversion000000000000000b",
    workspaceId: OTHER_WORKSPACE,
    role: "ASSISTANT",
    proposalStatus: "PENDING",
    feedback: null,
  };
  const data: Record<string, Handler> = {
    ...createEstimateData().data,
    "estimateAiMessage.findFirst": ({ where }) => (matches(foreign, where) ? foreign : null),
    "estimateAiMessage.updateMany": ({ where, data: change }) => {
      if (!matches(foreign, where)) return { count: 0 };
      Object.assign(foreign, change);
      return { count: 1 };
    },
  };
  const before = { ...foreign };
  const input = { ...version, messageId: foreign.id, operationIndexes: [0], feedback: 1 };

  const applied = await callAs("member", estimateActions.applyAssistantProposalAction, input, data);
  assert.deepEqual(applied.result, ASSISTANT_REFUSAL, "a foreign proposal cannot be applied");
  const rejected = await callAs("member", estimateActions.rejectAssistantProposalAction, input, data);
  assert.deepEqual(rejected.result, ASSISTANT_REFUSAL, "a foreign proposal cannot be rejected");
  const rated = await callAs("member", estimateActions.rateAssistantMessageAction, input, data);
  assert.ok(rated.calls.includes("estimateAiMessage.updateMany"));
  assert.deepEqual(foreign, before, "a foreign message stays as it was");
}

async function main() {
  // A new action has to be added to the table, with its role, before this passes.
  assert.deepEqual(Object.keys(estimateCases).sort(), Object.keys(estimateActions).sort());
  assert.deepEqual(Object.keys(paymentCases).sort(), Object.keys(paymentActions).sort());
  assert.deepEqual(Object.keys(comparisonCases).sort(), Object.keys(comparisonActions).sort());

  await checkRoles(estimateActions, estimateCases);
  await checkRoles(paymentActions, paymentCases);
  await checkRoles(comparisonActions, comparisonCases);
  await checkRoles(configurationActions, configurationCases);
  await checkReorder();
  await checkForeignProposal();
  await checkClientApi();

  console.log("estimate-actions-authorization.test.ts: all assertions passed");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
