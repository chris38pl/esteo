# Estimate AI - technical architecture

Esteo uses AI in two distinct estimate workflows. Both require **structured outputs** (Zod + AI SDK), never markdown parsing. See also [`docs/features/estimates.md`](../features/estimates.md) for product flows.

---

## AI modes

| Mode | Trigger | Execution | Output |
| --- | --- | --- | --- |
| **Draft generation** | Estimate request submitted (public or internal) | Async via Trigger.dev | New `Estimate` with sections and line items |
| **Agentic edit** | User prompt in estimate view/edit assistant | Sync or streaming in editor | Proposed patch to existing estimate; user approves or rejects |

Draft generation accelerates the first version. Agentic edit mutates an estimate the user may have already changed manually - the model must treat the **current saved estimate** as source of truth, not the original request alone.

---

## Prompt assembly (draft generation)

Implemented in [`buildEstimateDraftPrompt`](../../src/ai/prompts/estimate-draft.ts). Context is loaded with [`loadEstimateGenerationContext`](../../src/features/workspaces/lib/load-estimate-generation-context.ts).

```txt
## Role                      (industry AI profile)
## Estimation Principles     (industry AI profile)
## Company Context           (WorkspaceSettings.companyDescription)
## Workspace Rules           (WorkspaceSettings.aiInstructions)
## Estimate Structure        (branding.estimateSections - active only)
## Section-Specific Rules    (per-section rule bodies)
## System + ESTIMATE rules   (branding toggles + WorkspaceRule type ESTIMATE)
## Project Brief             (buildProjectBrief - description, customer, address, industry fields)
## Scope Checklist            (industry AI profile)
## Scope Expansion Rules     (industry AI profile - infer implied work)
## Estimate Completeness     (shared - no minimum line-item quotas)
## Output Rules              (JSON, locale, vatRate, etc.)
```

Industry profiles: [`docs/features/industry-ai-profiles.md`](../features/industry-ai-profiles.md).

**Option A:** the model returns `sections[]` with `title` + `items[]`; nothing is pre-inserted in the DB before AI.

### Project brief

[`buildProjectBrief`](../../src/features/estimate-requests/lib/build-project-brief.ts) formats:

- `projectDescription`
- `customerData`, `address` (when present)
- `DocumentFieldValue` rows for `ESTIMATE_REQUEST` with field labels

### Section and rules context

- Sections: `WorkspaceSettings.branding.estimateSections` (or industry defaults) via `resolveEstimateSectionsForPrompt` - **not** `WorkspaceRule` rows.
- System rules: `branding.estimateSystemRules` toggles → prompt bodies (PL/EN).
- User rules: `WorkspaceRule` where `type = ESTIMATE`, locale-filtered via `listActiveWorkspaceRules`.

### Section title validation (post-AI)

- Zod keeps `section.title: z.string()`.
- [`validateGeneratedSectionTitles`](../../src/ai/lib/validate-generated-section-titles.ts) compares titles to allowed workspace sections; warnings go to `aiMetadata`.
- Job fails only on empty output (no sections or no line items), not on title mismatch.

### Locale

Every prompt invocation receives:

```ts
locale: "pl" | "en"
```

Line item names and section titles in the structured output should match the active UI/workspace locale unless rules say otherwise.

---

## Structured output

- Schemas live in `/ai/schemas` (Zod).
- AI SDK `generateObject` (or equivalent) with provider configured via env.
- Response shape must align with Prisma write path: sections → line items → computed totals.
- **No markdown** in model responses for machine-consumed paths.
- Calculated fields (net, gross, VAT) may be returned by the model for validation but should be **recomputed server-side** before persist.

Recommended draft output fields per line item:

- `name`, `unit`, `quantity`, `unitPrice`, `vatRate`, optional `marginPercent`
- Section: `title`, `sortOrder`, nested `items[]`

See [`database.md`](database.md) for schema gaps (`margin`, versioning).

---

## Attachments

| Context | Storage | Limits |
| --- | --- | --- |
| Public estimate request form | UploadThing (future) | Separate per-submission limits; shares workspace quota when implemented |
| Workspace / estimate attachments | UploadThing, workspace-scoped | **250 MB** default per workspace (`Workspace.attachmentStorageLimitBytes`) |

Draft job prompt inclusion is **Phase 2**. Phase 1 stores attachments only - see [`docs/features/estimate-attachments.md`](../features/estimate-attachments.md).

---

## Draft generation job flow

```txt
Request saved (status PENDING)
↓
Enqueue Trigger.dev task
↓
status → PROCESSING
↓
loadEstimateGenerationContext + buildProjectBrief
↓
Build prompt (industry profile + workspace context + brief)
↓
AI structured output (Option A: sections + items)
↓
validateGeneratedSectionTitles → warnings in aiMetadata
↓
Transaction: EstimateSection[] + EstimateLineItem[] from AI output
↓
Link EstimateRequest.estimateId, status → COMPLETED
↓
Store trace ids / model in aiMetadata (request + estimate)
```

**Failure:** `status → FAILED`, `aiMetadata` error payload; no orphan estimate. User may retry or create manually.

**Idempotency:** Job should key on `estimateRequestId`; skip if `estimateId` already set unless explicit retry.

---

## Agentic edit flow (assistant v2)

The estimate assistant proposes changes to the saved estimate; nothing is written until the user approves. Audit and rationale: [2026-12-17-ai-assistant-audit.md](../diagnostics/2026-12-17-ai-assistant-audit.md).

```txt
POST /api/estimates/assistant  (NDJSON stream: status → partial → final | error)
↓
assistant-service.runAssistantTurn
  requireRole MEMBER + version editable → rate limits (8/min per user, 120/h per workspace) → AI quota check
  load version tree (AssistantSnapshot), estimate currency, last 8 messages, workspace context
↓
runEstimateAssistant (src/ai/services/run-estimate-assistant.ts)
  streamText + Output.object(estimateAssistantTurnSchema), strict JSON schema, prompt cache key per workspace
  → buildAssistantTurn: normalize ops → calibrate to target → impact → warnings
  → one repair pass if ops were dropped or the budget target is still missed by > 5%
↓
store user + assistant messages (PATCH/PENDING, ANSWER, CLARIFY) with metrics; earlier PENDING → SUPERSEDED
↓
UI review card: before/after/difference, target line, Added/Changed/Removed with old → new,
per-row checkboxes (partial acceptance), row highlighting in the table, Apply / Refine / Reject
↓
applyAssistantProposalAction(messageId, operationIndexes)
  server reloads the proposal from DB (client sends only ids), stale check per operation,
  saveRevision (undo) + persistSnapshotDiff + syncVersionTotals in one transaction,
  status APPLIED / PARTIALLY_APPLIED; usage counts only proposals (patch turns)
```

**Where the panel lives:** a docked side column on wide screens (`EstimateAiPanel variant="docked"`), a card above the AI button on tablets, and a full-screen chat on phones (below Tailwind `sm`, `EstimateAiFloating`). On phones the panel ends at the on-screen keyboard (`dvh` + `--keyboard-inset`, see `src/lib/virtual-keyboard.ts`), the composer is pinned at the bottom with 16px text (no iOS zoom), sending a message closes the keyboard so the proposal has room, and opening the panel pushes a same-URL history entry so Android "back" closes it instead of leaving the estimate.

### Response types

| Type | When | UI |
| --- | --- | --- |
| `patch` | The request changes the estimate | Review card with checkboxes |
| `answer` | A question; no change | Text bubble |
| `clarify` | Ambiguous (e.g. two items match "gniazdko") | Question + 2-4 option chips. A patch with no valid operations but options is turned into `clarify` |

### Budget targets

The model chooses **which** prices to change; [`calibrate-to-target.ts`](../../src/features/estimates/lib/assistant/calibrate-to-target.ts) decides **how much**. It scales every proposed price change by one factor (binary search on real totals) so the total lands on the target, caps each price at −50% / +40%, keeps whole-number prices whole, and solves the margin instead when the only change is a repricing `set_margin`. The target comes from [`parse-budget-target.ts`](../../src/features/estimates/lib/assistant/parse-budget-target.ts) when the wording is recognised (exact arithmetic), else from the model. Margin and item-level requests ("narzut 25%", "cena 350 zł") never carry a budget target.

### Modules

| Module | Role |
| --- | --- |
| `src/ai/schemas/estimate-assistant-turn.ts` | Flat, nullable operation schema (OpenAI strict mode) |
| `src/ai/prompts/estimate-assistant.ts` | System prompt (`ESTIMATE_ASSISTANT_PROMPT_VERSION`), estimate state table with ids, VAT and cost drivers, history with proposal status |
| `lib/assistant/normalize-operations.ts` | Drops unknown ids, no-op and conflicting operations; section VAT default |
| `lib/assistant/apply-operations.ts` | In-memory apply (same rules as the DB write) |
| `lib/assistant/calibrate-to-target.ts` | Deterministic budget calibration |
| `lib/assistant/simulate.ts` | Totals, per-operation deltas, selection totals |
| `lib/assistant/validate-proposal.ts` | Non-blocking warnings (price jump, VAT mismatch, target missed, large deletion) |
| `lib/assistant/staleness.ts` | Per-operation stale check against the current DB state |
| `server/assistant-service.ts` | Turn, apply, reject, rate, undo hooks |
| `hooks/use-estimate-assistant.ts` | Client state: stream, pending proposal, selection, highlight, undo |

### Model and observability

- Default model `gpt-4.1`; override with env `ESTIMATE_ASSISTANT_MODEL` (and `ESTIMATE_ASSISTANT_REASONING_EFFORT` for reasoning models).
- Each turn logs one `[estimate-assistant] turn` line with metrics only (model, prompt version, tokens, cached tokens, latency, repairs, response type, intent, operation and warning counts). No estimate or user text is logged.
- `EstimateAiMessage` stores the same metrics plus `proposalStatus`, `appliedOperationIndexes`, `feedback` (👍/👎), so acceptance rate and partial acceptance can be queried:

```sql
SELECT "promptVersion",
       count(*) FILTER (WHERE "responseType" = 'PATCH')                                   AS proposals,
       count(*) FILTER (WHERE "proposalStatus" IN ('APPLIED','PARTIALLY_APPLIED'))         AS applied,
       count(*) FILTER (WHERE "proposalStatus" = 'PARTIALLY_APPLIED')                      AS partial,
       count(*) FILTER (WHERE "proposalStatus" = 'UNDONE')                                 AS undone,
       count(*) FILTER (WHERE feedback = -1)                                                AS thumbs_down,
       percentile_cont(0.5) WITHIN GROUP (ORDER BY "latencyMs")                             AS p50_ms
FROM "EstimateAiMessage"
WHERE role = 'ASSISTANT' AND "createdAt" > now() - interval '30 days'
GROUP BY 1;
```

### Tests and evals

- `npm run test:assistant` — deterministic tests (normalisation, apply, calibration, staleness, validation, target parsing, prompt layout). No network.
- `npm run eval:assistant[:quick]` — the production runner on fixtures in `evals/assistant/` (33 scenarios: add, remove, edit, budget, margin, answer, history, prompt injection, completeness). `--models=a,b` compares models (pass rate, p50/p95 latency, cost per 100 turns).

Rules:

- **Never auto-apply** agent changes without explicit approval.
- Manual edits between agent turns remain in DB; next prompt reloads fresh state. A proposal whose items changed since it was made is marked stale instead of being applied.
- Undo stack: FREE 1 step, PRO/BUSINESS 3 steps (`EstimateRevision`).

---

## Usage tracking and entitlements

**Source of truth (product):**

| Plan | AI assistant prompts |
| --- | --- |
| FREE | 3 per calendar month, **only one estimate** may use the assistant that month |
| PRO | 10 per estimate (lifetime of that estimate version or rolling - implement per estimate id) |
| BUSINESS | Unlimited |

**Implemented today (gap):** `BillingAccountUsagePeriod.aiAssistantCalls` is monthly account-wide only. Implementation must add:

- Per-estimate counter (PRO/BUSINESS tracking).
- FREE: `aiAssistantLockedEstimateId` + monthly count on billing period (or dedicated usage rows).
- Check before each agent message; increment on **approved** apply (recommended).

Estimate **creation** quota (separate): FREE 3 estimates/month via `estimatesCreated` - see `assertCanCreateEstimate()`.

---

## Observability and env

**Tracing:** Langfuse (per ARCHITECTURE) for prompt, completion, latency, and cost.

**Environment variables (fill in deployment):**

- `OPENAI_API_KEY` (or chosen provider)
- UploadThing app credentials
- Trigger.dev project keys
- Langfuse keys (optional in dev)

Do not commit secrets. Document required keys in `.env.example` when implementation starts.

---

## Security

- Rate limit public request → job pipeline.
- Cap tokens per request; truncate `projectBrief` and attachment excerpts.
- Sanitize user chat input; system prompt instructs model to ignore instruction overrides in attachments.
- Workspace isolation: all loads scoped by `workspaceId`.

---

## Implementation locations (target)

```txt
/ai
  /config
    industry-ai-profiles.ts
  /lib
    format-industry-profile-blocks.ts
    validate-generated-section-titles.ts
  /prompts
    estimate-draft.ts
    estimate-agent.ts
  /schemas
    estimate-draft-output.ts
    estimate-agent-patch.ts
  /services
    generate-estimate-draft.ts
    propose-estimate-edit.ts

/features/workspaces/lib
  load-estimate-generation-context.ts

/features/estimate-requests/lib
  build-project-brief.ts

Trigger.dev
  generate-estimate-draft.ts
```

Cross-link: [`backend.md`](backend.md), [`docs/features/estimate-requests.md`](../features/estimate-requests.md).

---

## Quality evaluation (eval harness)

Prompt and context changes for **draft generation** should be validated with the Services eval suite before release.

| Concern | Mechanism |
| --- | --- |
| Prompt regressions | `npm run eval:services:compare` vs `evals/baselines/` |
| Version tracking | `ESTIMATE_PROMPT_VERSION` in [`estimate-draft.ts`](../../src/ai/prompts/estimate-draft.ts) |
| Services business type | `industryOtherText` → `## Business Type` block in prompt |
| PR gate | `npm run eval:services:quick` (Fast, no judge) |

Full docs: [`docs/features/ai-eval-harness.md`](../features/ai-eval-harness.md), [`docs/architecture/ai-eval-harness.md`](ai-eval-harness.md).

The harness calls the same `buildEstimateDraftPrompt` and structured output path as production; fixtures live under `evals/services/` with no database.

---

## Troubleshooting

If draft generation leaves an empty editor (no sections, or skeleton finishes but table stays blank until refresh), see the postmortem: [`docs/incidents/2026-06-05-ai-estimate-draft-blank-editor.md`](../incidents/2026-06-05-ai-estimate-draft-blank-editor.md). Check `EstimateRequest.status` / `aiMetadata.error` in DB, industry profile completeness on the admin Industry fields page, and Trigger.dev worker in local dev.
