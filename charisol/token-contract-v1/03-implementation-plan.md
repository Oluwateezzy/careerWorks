# 03 — Implementation plan

> **Update 2026-11-13 (D22): themes and tiers were removed.** Every token has one value. There are no light/dark or custom themes, no per-theme `values`, no `themed` flag and no `tier` (primitive / semantic / component). Primary tokens are ordinary tokens whose names Strata defines; everything else is secondary. Text below that describes themes, tiers, dark values, `tokens.shared.json` / `tokens.<theme>.json`, the themes API or the theme switch is history, kept for context. See 02-decisions.md D22 for what replaced it.

Build in order. Each task lists files, work, and the checks that mark the task done. Each phase ends with checks that mark the phase done. Do not start a phase while the previous phase has open checks, except where "Can start after" says otherwise.

Repository root: `/Users/user/Desktop/charisol/design_system`. `be/` = `charisol-design-system-be`, `fe/` = `charisol-design-system-fe`, `sdk/` = `/Users/user/Desktop/charisol/charisol-design-system/strata-react` (`@strata-ds/core`), `mcp/` = `/Users/user/Desktop/charisol/charisol-design-system/strata-mcp` (`@strata-ds/mcp`). `sdk/` and `mcp/` are separate git repos.

Standing rules for every task:

- **Backend.** Tests go under `be/tests/unit` or `be/tests/integration` (`node --test`). A task that adds or changes a route updates `be/docs/openapi.js` in the same task, and `yarn docs:validate` passes. The pre-completion checklist in `be/CLAUDE.md` passes: lint, typecheck, unit, integration, functional, build, docs:validate, audit:refresh-spec.
- **Frontend.** Tests go under `fe/__tests__/<area>.<module>.test.ts(x)`. `yarn test`, `yarn lint` and `yarn build` pass (`fe/CLAUDE.md`). Service changes update `fe/docs/openapi.yaml`. Token names in new code go through `sanitizeTokenName`.
- Everything behind `FF_TOKEN_CONTRACT_V1` stays off in production until Phase 11, except new-project seeding (D20).

```text
Phase 0  Contract and facts
Phase 1  Contract core and seeding           ─┬─> Phase 10 Docs page (can start after 1)
Phase 2  Store IO, enforcement, themes API    │
Phase 3  Migration                            │
Phase 4  Generation                           │
Phase 5  Exports                             ─┼─> Phase 8 DESIGN.md (can start after 5)
Phase 6  Editor UI                           ─┼─> Phase 9 Playground (after 6)
Phase 7  Quick starts and agent skill (after 5 and 6)
Phase 11 Rollout (after all)
```

---

## Phase 0 — Contract and facts

No product behavior changes. This phase fixes the contract content and checks the assumptions in [00-current-state.md](./00-current-state.md).

### Task 0.1 — Write the contract JSON

**Files.** New `be/contracts/token-contract/v1.json`, `be/contracts/token-contract/README.md`.

**Work.** Turn [04-primary-token-contract.md](./04-primary-token-contract.md) into the JSON shape in 04 §4.

- All 120 tokens, each with `name`, `tier`, `category`, `group`, `type`, `themed`, `default` or `defaults`, `label`, `description`.
- The 16 themed tokens also get `playground: { step, order }`, and so do the foundation tokens the Playground exposes.
- Fill `groups` and `legacyAliases` from 04 §5.

The README states the change process: PR, design sign-off, version bump for any name change, and the D9 upgrade rule.

**Task validation.**

- A throwaway script prints the counts: 79 primitives, 16 themed, 25 foundation, 120 total. Record the output in the PR.
- Every `{ref}` in `defaults` names a token in the file.
- Every name matches `namingRule`.
- Design reviews the labels and descriptions, and approval is noted in the PR.

### Task 0.2 — Check default contrast

**Files.** Throwaway script, run against `v1.json`.

**Work.** Resolve every themed token for light and dark. Compute WCAG contrast for the pairs in 04 §2.

**Task validation.**

- Every pair meets its minimum in both themes. The table of results goes in the PR.
- If one fails, change the default mapping in 04 and the JSON. Do not lower the minimum.

### Task 0.3 — Complete the legacy map

**Files.** Throwaway script reading `be/constants/baselinePreset.js` and `be/constants/defaultDS.json`.

**Work.** List every key in both sets. Classify each one as:

- mapped (it is in 04 §5),
- same name as a primary token,
- secondary as-is,
- or unclear.

Add an entry for each unclear key to 04 §5 and `legacyAliases`, or mark it secondary on purpose.

**Task validation.**

- Zero unclear keys.
- 04 §5 and `legacyAliases` agree. A diff is in the PR.

### Task 0.4 — Confirm the lost-seed bug and measure production data

**Files.** None committed. Read-only queries.

**Work.**

1. On staging, create a project with `POST /v1/projects?preset=base`. Then `GET` its variables. Confirm whether the editor gets an empty store (00 §3).
2. In production, read-only: count projects. For a sample of 50 drafts, record:
   - token count
   - the share that use baseline-v2 names, legacy names, or neither
   - whether any token name collides with a primary name but has a different type
   - largest store size in bytes
3. Count `snapshot.published` webhook subscribers (`project.webhookUrl` set) and connected surfaces by `sdkVersion` (`models/ConnectedSurface.js`). These are the consumers that will see the new export format.

**Task validation.**

- A note in the Phase 1 PR covers: bug confirmed (yes or no), project count, the naming mix, type collisions found, max store size, webhook count, and SDK versions in use.
- If more than 5% of sampled projects have type collisions, the migration report format in Task 3.4 must list them per project. Record that decision.

### Task 0.5 — Feature flag

**Files.** `be/services/featureFlagsService.js`, `be/tests/unit/feature-flags.test.js`. In the frontend, wherever flags are read (grep `FF_PROTOTYPE_GENERATION`).

**Work.** Add `FF_TOKEN_CONTRACT_V1: false` to `DEFAULT_FLAGS`. Expose it to the frontend the same way the other flags are exposed.

**Task validation.**

- Unit test: the default resolves to `false`, a project override to `true` wins, and the env value is respected.
- The frontend can read the flag for a project. Check it in a component test or a service test.

### Phase 0 validation

- `v1.json` is merged, has design sign-off, and passes the count, reference and naming checks.
- Default contrast passes in both themes.
- The legacy map covers every baseline and legacy key.
- The production data note is recorded, including the seed bug result.
- The flag exists, defaults off, and can be overridden per project.

---

## Phase 1 — Contract core and seeding

New projects get the contract. No enforcement yet.

### Task 1.1 — Contract loader

**Files.** New `be/utils/tokenContract.js`, `be/tests/unit/token-contract.test.js`.

**Work.** Load `v1.json` once. Build `byName`, `byKey`, `themedNames`, `builtInThemes`, `legacyAliases` and `hash` (architecture §3). Export:

- `getContract()`
- `isPrimaryKey(key)`
- `contractTokenFor(key)`
- `toCssReference("{x}")`, which returns `var(--x)`

**Task validation.**

- Unit tests:
  - counts are 120 / 16
  - `isPrimaryKey("--color-bg-surface")` is true and `isPrimaryKey("--color-bg-canvas")` is false
  - `toCssReference("{color-white}")` returns `"var(--color-white)"`
  - `hash` is stable across two loads

### Task 1.2 — Color ramp

**Files.** New `be/utils/colorRamp.js`, `be/tests/unit/color-ramp.test.js`. Then replace the tint and shade code in `brandContextEngineController.js` (the 40% tint / 30% shade logic) with calls to it.

**Work.** `buildRamp(baseHex)` returns 11 steps (50–950) with `500 === baseHex`. Use OKLCH lightness steps, so ramps from different hues look even. It is a pure function with no dependencies beyond what the backend already has.

**Task validation.**

- `buildRamp("#2563EB")["500"] === "#2563EB"`.
- Lightness strictly decreases from 50 to 950 for 20 sample colors. The sample includes yellow, very dark, and very light colors.
- A golden file `be/tests/fixtures/color-ramp.golden.json` holds outputs for 20 colors. Task 9.1 reuses it.
- Existing `brandContextEngineController` tests pass.

### Task 1.3 — `buildContractStore` and `ensureContractTokens`

**Files.** `be/utils/tokenContract.js`, `be/tests/unit/token-contract-store.test.js`.

**Work.**

- `buildContractStore({ brandPrimary?, accentPrimary? })` returns the store in architecture §7: themes, 120 variables (with `set`, `tier`, `themed`, `value`, `values`, `description`, `label`, `origin: "contract"`, and mirrors `layer` and `comment`), and `contract: { version: 1 }`.
- `ensureContractTokens(store)` adds any missing primary token and any missing built-in theme, and fills missing theme values from contract defaults. It never changes an existing value.

**Task validation.**

- The built store has 120 variables, all `set: "primary"`.
- Themed variables have `values.light` and `values.dark`, and `value === values.light`.
- With `brandPrimary: "#7C3AED"`, `color-brand-500` is `#7C3AED` and the rest of the brand ramp equals `buildRamp`. The same holds for `accentPrimary` and the accent ramp. Without `accentPrimary`, the accent ramp has the contract defaults.
- Every variable resolves through `tokenResolver.resolveAllVariables` with no unresolved `var()`.
- `ensureContractTokens` on a store missing 10 primary tokens and `dark` adds exactly those, and leaves every other value byte-identical.

### Task 1.4 — Seed new projects, and fix the lost seed

**Files.**

- `be/controllers/frontendContractController.js` (`createProjectForUser`)
- `be/controllers/projectController.js` (legacy `create-new`)
- tests in `be/tests/integration/api-flows*` or a new `be/tests/integration/project-seed.test.js`

**Work.** On both create paths, build `buildContractStore({ brandPrimary })` and write it with `syncStoreToDraftData` (Phase 2 swaps this for `projectStoreIO.writeDraft`). Then `publishProjectSnapshot`. The `preset` query stays accepted. `preset=base` and no preset now both seed the contract. The 13 baseline components are still added when `preset=base`.

**Task validation.**

- Integration test: create a project, then `GET` its variables. There are 120 primary tokens. Today's bug (an empty editor store) no longer happens.
- Same check for the legacy `create-new` path.
- The published `variables.css` contains `--color-bg-surface`.
- Existing create-project tests pass, with updated expected counts.

### Task 1.5 — Serialize the new fields

**Files.** `frontendContractController.js` (`mapVariable`, project response), `be/controllers/syncController.js` (`/variables`), `be/docs/openapi.js` (a named `Variable` schema with the new fields, plus `Theme`), `be/tests/unit/frontend-contract.test.js`.

**Work.** Add the fields from architecture §4 to the responses. Add `themes` and `contract` to the project response. Leave old fields in place.

**Task validation.**

- Unit test: a contract-seeded project serializes `set`, `tier`, `themed`, `values` and `description`.
- An old store without the fields serializes as before, with no new keys present.
- `yarn docs:validate` passes. The new `Variable` schema is referenced by the variables endpoints.

### Task 1.6 — `GET /v1/token-contract`

**Files.** `be/routes/v1/index.js` or `be/routes/publicRoutes.js`, a small controller, `be/docs/openapi.js`, an integration test.

**Work.** Public. Returns `{ version, hash, contract }` with a 5-minute public cache header.

**Task validation.**

- Integration test: 200 with no auth. `hash` equals the `sha256` of the file bytes.
- `Cache-Control` is set.
- The OpenAPI entry exists, and docs:validate passes.

### Task 1.7 — Frontend contract copy and types

**Files.**

- `fe/data/token-contract.v1.json`, `fe/data/token-contract.v1.sha256`
- `fe/scripts/sync-token-contract.js`, `fe/package.json` script `contract:sync`
- `fe/lib/token-contract.ts`
- `fe/data/mock.types.ts`
- `fe/__tests__/lib.token-contract.test.ts`

**Work.**

- The script copies the file from `../charisol-design-system-be/contracts/token-contract/v1.json` and writes the hash.
- `token-contract.ts` exports typed lookups (the same API as the backend loader).
- Extend `DesignToken` and `DesignSystemData` with the new optional fields (architecture §4).

**Task validation.**

- Jest: the copy's hash equals the `.sha256` file. Counts are 120 / 16.
- A second test fails if the backend copy is reachable on disk and differs. Skip it when the path is absent, so CI for the frontend alone still runs.
- `yarn build` passes with the new types.

### Phase 1 validation

- A new project created on staging, through either create path, opens in the Tokens tab with 120 primary tokens, and its CDN `variables.css` has them.
- `GET /v1/token-contract` is live, and the frontend copy matches its hash.
- `buildRamp` and contract seeding are covered by unit tests, including the golden file.
- No behavior changed for existing projects. The full backend and frontend suites pass.

---

## Phase 2 — Store IO, enforcement, themes API

### Task 2.1 — One store IO module

**Files.**

- New `be/services/projectStoreIO.js`, `be/tests/unit/project-store-io.test.js`
- Callers:
  - `frontendContractController.js`, `brandContextEngineController.js`, `designSystemController.js`, `projectController.js`
  - `be/mcp/projectStore.js`
  - `services/bulkOperationService.js`
  - `controllers/designSystemSyncController.js`, `branchController.js`, `mergeController.js`

**Work.** Move hydrate and the three `syncStoreToDraftData` copies into `loadStore`, `writeDraft`, `writeBranch` and `writeVersion` (architecture §5). No contract logic yet, only the move. Callers keep their behavior.

Add `tests/unit/store-io-boundary.test.js`. It scans `be/controllers`, `be/services`, `be/mcp`, `be/utils` and `be/workers` for `vdraft.json`, `/branches/` or `v${` S3 key construction outside `projectStoreIO.js`, and fails if it finds any.

**Task validation.**

- All existing unit, integration and functional tests pass without changes to their expectations.
- The boundary test passes, and fails when a direct write is added in a scratch branch. Note that check in the PR.

### Task 2.2 — `assertContractTransition` and `validateVariableInput`

**Files.** `be/utils/tokenContract.js`, `be/utils/tokenValueValidators.js` (type parsers), `be/tests/unit/token-contract-enforce.test.js`.

**Work.** Implement every rule and error code in D8, and the invariants in architecture §4. Reuse the cycle detection in `tokenClassificationValidator.js`. `ContractViolationError` carries `violations[]`.

**Task validation.** One test per error code, with a passing and a failing case. Plus:

- Changing only a primary value passes.
- Adding a secondary token passes.
- Renaming a secondary token passes.
- A store with an extra custom theme where one themed primary token lacks a value fails with `THEME_INCOMPLETE`, and the violation names the token and the theme.
- With `allowContractUpgrade: true`, promoting a secondary token to primary passes.
- Performance: a 2,000-token store validates in under 50 ms on a laptop. Record the time.

### Task 2.3 — Enforce in the write boundary

**Files.** `be/services/projectStoreIO.js`, `be/utils/errors` (or wherever `createApiError` lives), and the error middleware.

**Work.**

- When the flag is on for the project, or the store has `contract.version === 1`, `writeDraft`, `writeBranch` and `writeVersion` call `assertContractTransition(before, next)`.
- Map `ContractViolationError` to 422 `TOKEN_CONTRACT_VIOLATION` with `violations`.
- Normalize mirrors on write: `value` from `values[default]`, `layer` from `tier`, `comment` from `description`.

**Task validation.**

- Integration tests on a seeded project:
  - deleting a primary token by v2 DELETE → 422
  - the same via the patch upload `remove` op → 422
  - via the bulk upsert `deleteVariables` → 422, listing all violations
  - via an MCP `execute_instruction` that tries to delete → error, store unchanged
- On a project without `contract` and with the flag off, the same calls behave as today.
- The S3 draft is unchanged after any 422. Compare the ETag before and after.

### Task 2.4 — Route-level rules for variables

**Files.**

- `frontendContractController.js`: variables create, update, delete, reclassify; new reset
- `projectController.js` (patch upload)
- `be/routes/v1/index.js`, `be/docs/openapi.js`
- integration test `be/tests/integration/variables-contract.test.js`

**Work.** Implement the table in architecture §5.

- Add `POST /v1/projects/:projectId/variables/:variableId/reset`.
- `PATCH` accepts `values` (a partial per-theme update) and `note`.
- Set `userEdited` timestamps on value changes made by a person. Generation does not set them; Phase 4 passes an actor type.
- Creating a token with no `set` creates `set: "secondary"`, `origin: "user"`. Validate its name with D9.

**Task validation.**

- Integration tests for each row of the table.
- A `PATCH` with `values.dark` changes only dark, sets `userEdited.values.dark`, and leaves `value` (light) alone.
- Reset restores the contract default and clears `userEdited`.
- Creating `--color-bg-surface` returns 409 `NAME_RESERVED`, and the message says to edit the existing token.
- Creating `Color Hero` is either sanitized to `color-hero` or rejected with `NAME_INVALID`, consistent with how the frontend sanitizes. Pick one and test it.
- OpenAPI documents `values`, `note`, `reset` and the 409 and 422 bodies.

### Task 2.5 — Themes API

**Files.** New `be/controllers/themeController.js`, routes, `openapi.js`, `be/tests/integration/themes.test.js`.

**Work.** Endpoints in architecture §6. Editor role for writes, via the existing `authorizeProjectAccess`. A theme id must pass the naming rule and must not be `light` or `dark`. Creating a theme copies values. Deleting a theme removes its values.

**Task validation.**

- Create `brand-b` from `light`: every themed primary token has `values["brand-b"]`, and `GET /themes` reports `complete: true`.
- Remove `values["brand-b"]` from one token through a raw store write: 422 `THEME_INCOMPLETE`.
- Deleting or renaming `dark` → 422 `BUILT_IN_THEME_DELETE`.
- A viewer gets 403 on POST.

### Task 2.6 — Per-theme resolver

**Files.** `be/utils/tokenResolver.js`, `be/tests/unit/token-resolver-themes.test.js`, shared fixture `be/tests/fixtures/theme-resolve.fixture.json`.

**Work.** `resolveAllVariables(store, { themeId })` follows architecture §6. The default `themeId` is the store default, so existing callers are unchanged.

**Task validation.**

- Using the fixture: `color-bg-surface` resolves to `#FFFFFF` in light and `#101828` in dark.
- A secondary token without `values` resolves to `value` in every theme.
- A themed secondary token with only `dark` resolves to `value` in a custom theme.
- Existing resolver tests pass.

### Phase 2 validation

- Every write path in 00 §4–5 goes through `projectStoreIO`, and the boundary test proves it.
- On a seeded project with the flag on, no API, patch, bulk, branch or MCP call can rename, delete or retype a primary token, or leave a theme incomplete. One integration test per path.
- Flag-off projects without `contract` behave exactly as before. The full existing suite passes, plus the Postman functional run.
- The themes API works end to end on staging: create `brand-b` through the API, and its values appear in the store and in `GET /themes`.

---

## Phase 3 — Migration

*Revised 2026-11-11 (D13): the owner starts the migration from project settings. No lazy migration, no batch script.*

### Task 3.1 — `migrateStoreToContract`

**Files.** `be/utils/tokenContractMigration.js`, `be/tests/unit/token-contract-migration.test.js`, fixtures in `be/tests/fixtures/migration/`: `baseline-v2.json` (from `buildBaselinePreset()`), `legacy-defaultds.json`, `plexo-like.json` (built from `fe/__tests__/fixtures/plexo-ds.css`), `empty.json`, `type-collision.json`.

**Work.** Implement D13 steps 1–6 and the rules in 04 §5. Return `{ store, report }`. The report holds `mapped[]`, `defaults[]`, `aliasesCreated[]`, `conflicts[]`, `rejectedValues[]`, `typeCollisions[]`, `secondary[]`, `repointed[]` and `migratedFrom`. Re-point secondary tokens (the component tokens among them) from aliased legacy names to the primary token, for example `--button-primary-bg → var(--color-action-primary)`. `checkMigration(before, after)` separates blocking violations from problems secondary tokens already had.

**Task validation.**

- For each fixture, `checkMigration` reports zero blocking violations.
- Same input and `now` give byte-identical output; running it on its own output changes nothing.
- In `baseline-v2`, `--color-bg-canvas` becomes a deprecated alias with `var(--color-bg-page)`, and `color-bg-page.values.light` references the same primitive the old canvas value did.
- After migration, every existing key in `baseline-v2` (257), `legacy-defaultds` (404) and `plexo-like` (266) resolves to the same light value. No exceptions were needed.
- `type-collision` keeps the contract default, keeps the old value as `-custom`, and lists the collision in the report.

### Task 3.2 — Migration from project settings

**Files.** `be/services/tokenContractMigrationService.js`, `be/controllers/tokenContractMigrationController.js`, routes and OpenAPI, `be/services/projectStoreIO.js` (backup keys, `writeBackup`), `be/tests/integration/token-contract-migration.test.js`; `fe/components/sections/project/TokenContractMigrationCard.tsx`, `fe/services/token-contract-migration.service.ts`, BFF routes under `fe/app/api/projects/[id]/token-contract/migration/`, `fe/__tests__/services.token-contract-migration.test.ts`.

**Work.**

- Preview (editor): the report summary, blocking and pre-existing problems, and the branches that will migrate. Writes nothing.
- Migrate (owner, flag on): back up the draft and active branches, migrate, write the draft with `Project.tokenContractMigration`, write branches, publish the snapshot, log the summary without values.
- Undo (owner, flag on or off): restore the backups and publish.
- Concurrent clicks give one migration: a per-project lock, and a re-read of `draftData.hash` before writing (409 `MIGRATION_CONFLICT`).
- Settings card: shown when the flag is on (or to undo); summary lines; "Migrate to token contract…" and "Undo migration…" with a confirm step.

**Task validation.**

- Preview writes nothing (zero S3 puts).
- Loading a legacy project with the flag on does not migrate it.
- Flag off: migrate answers 403 `FEATURE_DISABLED`.
- Migrate: the backup equals the old draft, the draft has the contract, the snapshot is published; a second migrate answers 409 and the draft ETag is unchanged.
- Two parallel migrates: one 200, one 409, one backup write.
- Editors can preview; only the owner can migrate or undo.
- Undo restores the draft and branch files byte for byte, with the flag off.

### Task 3.3 — Branches

**Work.** Migrating the project migrates every active branch head and base in the same step, with backups. Branches are never migrated on load.

**Task validation.**

- Integration test: on a project with a branch made before migration, migrate, edit a primary value on the branch, then merge. Main gets the value, and no violations occur.

### Phase 3 validation

- A staging copy of 50 production drafts (from Task 0.4) passes the preview with zero blocking violations.
- For each of those projects, a visual diff of a page styled by the old `variables.css` against the new `variables.css` shows no change in light theme. Use the `docs/export-types-guide/1-css-custom-properties` demo with legacy names, and Playwright screenshots at the same size.
- Rollback is proven on staging: "Undo migration" gives back the old store and the old exports.

---

## Phase 4 — Generation

### Task 4.0 — Bedrock generation client (D21)

**Files.** `be/services/bedrockService.js`, `be/services/llmCostTracker.js`, `be/cdk/lib/charisol-design-system-stack.ts`, `be/tests/unit/bedrock-service.test.js`, `be/tests/unit/llm-cost-tracker.test.js`.

**Work.** Task 8.1 moved forward, plus:

- `converse()` as in Task 8.1, with `cacheSystem` (adds a `cachePoint` after the first system block), `toolConfig`, `caller`, and cache token usage in the result.
- `converseStructured({ schema, toolName, ... })`: forced tool use, returns the tool input object. A text-only answer or a missing tool call throws `GENERATION_OUTPUT_INVALID` with the raw text attached.
- `recordLlmCall` in `llmCostTracker` with per-model prices (Haiku 5.5, Sonnet 5.5) and cache prices.
- Mock mode returns a per-caller fixture.
- CDK: Bedrock invoke and marketplace grants on the API Lambda; `GENERATION_MODEL_ID` env.

**Task validation.**

- Existing bedrock-service tests pass; `generateScreenCode` sends the same command as before.
- With a stubbed client: `converseStructured` sends `toolChoice.tool.name`, the schema as `inputSchema.json`, and a `cachePoint` after the contract block; it returns the tool input.
- A response with text and no tool call throws `GENERATION_OUTPUT_INVALID`.
- Throttling maps to the throttled error (429).
- `recordLlmCall` costs cache reads below normal input.
- `cdk synth` shows the Bedrock statement on the API Lambda role.

### Task 4.1 — `GenerationResult` schema, `correctStore` and `applyGenerationResult`

**Files.** `be/utils/applyGenerationResult.js`, `be/utils/correctStore.js`, `be/utils/generationResultSchema.js`, `be/tests/unit/apply-generation-result.test.js`, `be/tests/unit/correct-store.test.js`.

**Work.** Implement D12:

- `correctStore(store) → { store, corrections[] }`: every row of the D12 correction table. It runs before every apply. It never removes a token and never changes a user-edited value.
- `applyGenerationResult`: validation, user-edit protection, the secondary rules, the no-delete rule, and the report (which includes `corrected`). The actor type passed to `writeDraft` is `"generation"`, so `userEdited` is not set.

**Task validation.**

- A user-edited `color-bg-page` is skipped by default and replaced with `overwriteUserEdits: true`.
- An unknown primary key with a description moves to secondary. Without a description, it is dropped and reported.
- A secondary entry without a description is rejected.
- A secondary name that equals an existing `origin: "user"` token is left alone and reported as a conflict.
- An existing generated secondary token with no `userEdited` is updated.
- The variable count never decreases (property test with random results).
- The result always passes `assertContractTransition`.
- `correctStore`, one test per correction row:
  - a missing primary token is added
  - a missing dark value is filled
  - an unparseable primary value is reset and reported
  - an out-of-order brand step is rebuilt, but a user-edited step is kept
  - legacy names become aliases
  - a broken secondary reference is reported and its value kept
  - a failing default contrast pair is fixed by moving along the ramp, while a user-edited failing token is only reported
- `correctStore` on a correct store returns it unchanged with zero corrections (idempotent).
- Token count after `correctStore` is never lower than before (property test).

### Task 4.2 — Brand context generator

**Files.** `be/controllers/brandContextEngineController.js` (`generateBrandTokens`, `generateFoundationTokens`, `generateSemanticTokens`, `generateTypographyTokens`, `generateComponentTokens`, `applyBrandContextToProject`), `be/tests/unit/brandContextEngineController.test.js`.

**Work.**

- Produce a `GenerationResult` and apply it with Task 4.1.
- Remove the stale `--color-palette-N` delete (`:2240`).
- The brand ramp comes from `buildRamp`.
- Font choices fill `font-family-base`. A separate heading font, if the brand has one, becomes the secondary `font-family-heading` with a description.
- The brand's secondary color fills `color-accent-500`, and the primary accent ramp is rebuilt with `buildRamp`. A brand with no second color leaves the accent ramp unchanged. Further brand colors become secondary primitives with descriptions.
- Component tokens become `tier: "component"` secondary tokens pointing at primary tokens.
- Collaboration-branch behavior is unchanged.

**Task validation.**

- Generating twice for the same input gives the same store (deterministic).
- A brand with primary and secondary colors sets both `color-brand-500` and `color-accent-500`, and both ramps equal `buildRamp`.
- Regenerating on a store with secondary tokens, aliases and user edits keeps all of them. The report lists the corrections made.
- The token count after generation on a seeded project is 120 primary plus the secondary tokens that were added. Nothing is removed.
- The tests that cover 00 §2's brand mismatch (`docs/brand-tokens-refine-fonts.md`) now assert on contract names: `color-action-primary-hover` → brand-700 light.
- The response includes the report.

### Task 4.3 — Context engine (`generate-engine`)

**Files.** `be/utils/contextEngine.js`, `frontendContractController.js` (`generateDesignSystemEngine`), `be/tests/unit/context-engine.test.js` (new or existing), mock-mode fixture.

**Work.**

- Replace the RFC 6902 prompt and output with `GenerationResult` JSON.
- The prompt contains the contract (names, types, descriptions), the current primary values, existing secondary names, and the rules: no deletes, descriptions required on secondary.
- An empty store is seeded with `buildContractStore`, not replaced.
- The mock patch (no `GEMINI_API_KEY`) becomes a mock `GenerationResult` (`MOCK_BEDROCK=true`, D21).
- The call goes through `converseStructured` (Task 4.0) with the contract block cached.
- Parse failure: one retry with the error, then 502 with the raw model output saved to the job log. The model output is not stored.

**Task validation.**

- Mock mode: the result applies, and the response report lists the changed primary tokens.
- A unit test feeds a model output that contains a `remove` op or an RFC 6902 array: it is rejected and nothing is written.
- `prompt-templates.test.js` (or a new test) snapshots the prompt and checks it lists all 120 names.

### Task 4.4 — AI brief, image import, Figma link import, repair

**Files.** `be/utils/aiBriefGenerator.js`, `importAiBriefV2`, `be/utils/imageImportLlm.js`, `be/prompt-image-imports.md`, `be/promptv.md`, `be/prompt-figma-compact.md`, `be/promptII.md`, `be/utils/index.js` (`processFigmaNode`), `be/utils/designSystemRepair.js`, and their tests.

**Work.**

- Every path returns or builds a `GenerationResult` and calls `applyGenerationResult`.
- Prompts reference the contract instead of `defaultDS.json`.
- Name routing for extracted names: sanitized name in the contract → primary; in `legacyAliases` → primary via the map; otherwise → secondary.
- AI brief `analyze` returns the result and the report as a preview, with no write.
- `designSystemRepair` uses `ensureContractTokens`.

**Task validation.**

- For each path, a test with a stubbed LLM response containing a primary name, a legacy name and a new name checks that the primary is updated, the legacy name updates its mapped primary, and the new name becomes secondary with a description.
- `analyze` writes nothing (S3 put count is 0).
- `design-system-repair` tests pass against the contract.

### Task 4.5 — MCP

**Files.** `be/mcp/projectFunctions.js`, `be/mcp/server.js`, `be/utils/projectInstructionRunner.js`, `be/tests/unit/mcp-*.test.js`.

**Work.**

- `create_variable` creates secondary only. It rejects primary names with a message that points to `set_primary_value`.
- Add `get_token_contract` and `set_primary_value({ projectId, name, value? , values? })`.
- `get_variables` returns `set`, `tier`, `values` and `themes`.
- The instruction planner's tool list and system prompt describe the contract rules.

**Task validation.**

- MCP tests: `create_variable("--color-bg-surface")` errors. `set_primary_value` changes dark only when given `values.dark`.
- The `get_token_contract` output equals the contract.
- `execute_instruction("delete all colors")` ends with zero primary tokens removed, and its response reports why.

### Task 4.6 — File imports in the frontend and Style Dictionary

**Files.** `fe/lib/token-import.ts`, `fe/components/modals/import/TokenImportModal.tsx`, `be/utils/processors/styleDictionaryProcessor.js`, `fe/__tests__/lib.token-import*.test.ts`.

**Work.**

- Route names as in Task 4.4.
- Read `[data-theme="x"]` and `prefers-color-scheme: dark` blocks (CSS), and `$extensions.modes` (DTCG), into `values` for color tokens.
- The import review screen groups items as "Updates primary token", "New secondary token" and "Skipped", with reasons.

**Task validation.**

- `plexo-ds.css` and `plexo-ds.json` import with dark values present.
- The parity test still passes and now covers dark values.
- A file that redefines `--color-bg-surface` shows it under "Updates primary token", and applying it changes the value, not the name.

### Phase 4 validation

- On staging, run each generator on a seeded project and on a migrated project. In every run:
  - primary count stays 120
  - no token is removed, including secondary tokens and deprecated aliases
  - the store passes every invariant afterwards, even when it was broken before the run (corrected)
  - user-edited values survive unless overwrite was chosen
  - every new secondary token has a description
  - the run report is shown
- The brand-context generator is deterministic for a fixed input.
- An LLM output that tries to delete or rename is rejected, in unit tests and in one staging run with a crafted prompt.

---

## Phase 5 — Exports

### Task 5.1 — Exporter modules

**Files.** New `be/utils/exporters/{css,json,tailwind,scss,strata}.js`. Wire them in `be/utils/publishSnapshot.js`. `be/utils/cssFormatters.js` and `be/utils/tokenFormatters.js` are kept only for flag-off projects. Tests: `be/tests/unit/exporters-*.test.js` with golden files in `be/tests/fixtures/exports/`.

**Work.** Formats in D14 and the CSS example in architecture §9. Ordering:

1. primary primitive
2. primary semantic non-themed
3. primary themed
4. secondary
5. deprecated aliases

Values in CSS stay as `var()` references. JSON flat files hold resolved literals. Tailwind maps names to utility keys: `color-bg-surface → colors.bg.surface`, `space-2 → spacing.2`, `radius-md → borderRadius.md`, `font-size-md → fontSize.md`, `shadow-sm → boxShadow.sm`, `duration-fast → transitionDuration.fast`.

**Task validation.**

- Golden tests for a seeded store and a seeded store with `brand-b`: all files byte-match the golden files.
- `variables.css` parses with `postcss`.
- `tailwind.config.json` loads in Tailwind v3 and builds a page with `bg-bg-surface`.
- `tailwind.css` builds with Tailwind v4.
- `variables.scss` compiles with `sass`.
- `tokens.json` passes a DTCG schema check.
- `tokens.dark.json` has `"color-bg-surface": "#101828"`, matching spec §6.

### Task 5.2 — Publish the new files

**Files.** `be/utils/publishSnapshot.js` (the file list at `:87-94`, `manifest.json`), `be/controllers/publicController.js` (allowed asset names), `be/docs/openapi.js`, `be/tests/unit/publish-snapshot.test.js`, `be/tests/integration/public-projects.test.js`.

**Work.** Publish every file in D14 for projects with `contract.version === 1`, at the snapshot root and in `versions/{vid}/`. `manifest.json` lists them with sizes and hashes. The webhook payload adds `contractVersion` and `themes`.

**Task validation.**

- Integration test: `GET /v1/public/projects/:id/tokens/tokens.dark.json` returns 200 with the right content type.
- Every new file name is accepted, and an unknown name is still 404.
- A versioned URL serves the same bytes.
- Flag-off projects publish exactly today's file set.

### Task 5.3 — Sync API

**Files.** `be/controllers/syncController.js`, `openapi.js`, `be/tests/integration/sync*.test.js`.

**Work.** `/variables` adds the new fields and `themes`. `/custom` returns the secondary tokens (it returns `{}` today).

**Task validation.**

- An integration test checks both endpoints for a seeded project with one secondary token.
- An old-SDK-shaped request still works: the `value` field is present.

### Task 5.4 — Frontend export consolidation

**Files.**

- `fe/lib/public-assets.ts` (`PUBLIC_ASSET_FILE_NAMES`)
- `fe/app/api/public/projects/[id]/assets/[asset]/route.ts`
- `fe/components/modals/export-design-system/ExportDesignSystemModal.tsx`
- `fe/lib/token-transforms.ts`
- `fe/util/export.utils.ts`
- delete `fe/app/api/project/[id]/tokens.{ts,js,swift,dart}/route.ts` and the matching `fe/app/api/public/project/[id]/{variables.css,variables.scss,tailwind.config.json,strata.json}` formatters, if the wrapper can proxy the backend files directly
- `fe/components/sections/project/BrandBibleSection.tsx:1089` copy

**Work.**

- The asset map lists the new files.
- The modal downloads published files for CSS, SCSS, Tailwind v3 and v4, and JSON.
- Swift, Android, Flutter and Less move into `token-transforms.ts` and emit one block per theme (for example a `StrataTheme.light` / `.dark` struct in Swift).
- Delete the duplicate inline generators.
- Fix the Brand Bible format claim so it lists exactly what is offered.

**Task validation.**

- `lib.public-assets` and `api.public-strata-tokens` tests are updated and pass.
- New tests for theme-aware Swift and Flutter output.
- Grep shows no CSS or SCSS formatter left in `ExportDesignSystemModal.tsx`.
- `yarn build` passes, and there is no dead import.

**As built (2026-11-12).**

- The export dialog runs in the editor, often on private projects, which the public asset route refuses. It downloads from a new members-only route, `GET /v1/projects/{id}/snapshot-files/{name}` (viewer role), through the BFF route `fe/app/api/projects/[id]/snapshot-files/[asset]`.
- `fe/app/api/public/project/[id]/strata.json` is kept as an envelope: it serves the published `strata.json` and adds `metadata` and brand `assets` for SDK consumers, now passing through the 2.0 fields (`themes`, `contract`, `custom`). Its in-memory fallback remains for projects without a published snapshot.
- The other public formatter routes (`variables.css`, `variables.scss`, `tailwind.config.json`) and the unused authenticated ones (`fe/app/api/project/[id]/{variables.scss,tailwind.config.json}`) are deleted. Their URLs keep working through the `[...slug]` catch-all, which proxies the published files.
- Contract publishes record `Project.snapshotThemes`. The public project response then adds contract file URLs (`tokensJson`, `tokensShared`, `tokensByTheme`, `tailwindCss`, `tokenContract`, `manifest`), and the asset listing includes one `tokens.<theme>.json` per theme. Legacy projects list today's files only.

### Phase 5 validation

- For a seeded staging project with a custom theme, every file in D14 is on the CDN and in the versioned path. The `docs/export-types-guide` demos (updated in Phase 7) render the project correctly in light and dark when they load the CDN files.
- Golden tests guard every format.
- An old `@strata-ds/core` app pointed at a migrated project still renders, with the same light values as before. Check on staging with the version recorded in Task 0.4.

---

## Phase 6 — Editor UI

### Task 6.1 — Store and state

**Files.** `fe/hooks/useDesignSystemMutations.ts`, `fe/hooks/useDesignSystemState.ts`, `fe/context/DesignSystemContext.tsx`, `fe/services/project.service.ts`, `fe/services/patch-queue.ts`, `fe/__tests__/hooks.useDesignSystemMutations.test.ts`, `fe/__tests__/project-service-patch.test.ts`.

**Work.**

- Expose `themes` and `contract`.
- `updateVariable(key, { value?, values?, note? })`.
- `resetVariable(key)` calls the reset route.
- Add theme CRUD methods.
- Remove the `rename` op for primary keys from the client. The server rejects it anyway.
- `deleteVariable` refuses primary keys locally with a clear message.
- Map 422 `TOKEN_CONTRACT_VIOLATION` to a toast that lists the violations in plain English.

**Task validation.**

- Hook tests:
  - updating `values.dark` queues a `replace` for that path only
  - deleting a primary key queues nothing and returns an error
  - a 422 from flush rolls back the optimistic state
- Patch-service tests pass.

### Task 6.2 — Tokens section: primary and secondary

**Files.** `fe/components/sections/project/TokensSection.tsx`, `TokenTree.tsx`, `fe/components/sidebar/ProjectSidebar.tsx` (sub-groups), `fe/util/token.utils.ts` (`TokenUtils.getSubTab` reads `tier` first), `fe/__tests__/token-tree.labels.test.tsx`.

**Work.**

- Two top-level views: **Primary** (grouped by the contract groups, in contract order) and **Secondary** (grouped by category).
- Primary rows show:
  - a lock icon and the name
  - the description, plus the note if any
  - a value per theme as columns (Light, Dark, custom), with a swatch for colors
  - "Edited" when `userEdited` is set
  - Reset
- Primary rows have no delete, rename or regroup actions, and bulk select excludes them.
- Secondary rows keep today's actions.
- Deprecated aliases are shown in a collapsed "Deprecated aliases" group with their `aliasOf`.

**Task validation.**

- Component tests:
  - a primary row has no delete or rename buttons and has one value cell per theme
  - bulk delete with a mix of selected tokens sends only secondary keys
  - the deprecated group is collapsed by default
- Manual check on staging: a seeded project shows 120 primary tokens in contract order.

### Task 6.3 — Edit and add token modals

**Files.** `fe/components/modals/project/EditTokenModal.tsx`, `AddVariableModal.tsx`, `AddColorRampModal.tsx`, `AddColorFolderModal.tsx`, tests.

**Work.**

- Edit (primary):
  - per-theme value editors for themed tokens
  - one editor for non-themed tokens
  - a reference picker that lists tokens of the same type and warns when a semantic token is given a literal
  - read-only name, type and description
  - an editable note
- Edit (secondary): value, an optional per-theme toggle for colors, description, rename with "Keep old name as alias" (D9).
- Add:
  - creates secondary only
  - name rules from D9, with inline errors `NAME_RESERVED` ("`color-bg-surface` is a primary token. Edit its value instead." with a link that opens it) and `NAME_INVALID`
  - an optional description field with a hint
  - a category warning when the first segment is unknown
- Ramp and folder modals create secondary tokens, and reject ramps named `brand`, `accent`, `gray`, `red`, `amber`, `green` or `blue` with a hint to edit the primary ramp instead.

**Task validation.**

- Modal tests for each inline error.
- Edit with `values.dark` saves only dark.
- Rename with alias creates two tokens, and the alias has `deprecated.aliasOf`.
- `modals.edit-token.stacking` still passes.

### Task 6.4 — Theme manager

**Files.** New `fe/components/sections/project/ThemesPanel.tsx`, a placement in `TokensSection.tsx` header, `fe/services/theme.service.ts`, tests.

**Work.**

- List themes with completeness.
- Add a theme (name, copy from).
- Rename and delete custom themes. Built-in themes show a lock.
- An incomplete theme shows "N tokens need a value" and jumps to them.
- A theme switch in the Tokens header changes which column is highlighted and what the previews show.

**Task validation.**

- Tests: add a theme and see a new column. Delete asks for confirmation and removes the column. Built-in themes have no delete action.
- Staging: create `brand-b`, change one value, and see `[data-theme="brand-b"]` in the published `variables.css`.

### Task 6.5 — Generation report UI

**Files.** Where generation is triggered: `fe/services/onboarding.service.ts`, `fe/services/brand-context.service.ts`, Brand Bible refine flow, AI brief modal (`fe/components/modals/ai-brief/`). New `fe/components/modals/GenerationReportModal.tsx`.

**Work.**

- Before generating, ask "Also replace values you changed by hand?" (default no) when the project has `userEdited` values.
- After generating, show the report: primary changed, skipped, secondary added, conflicts.

**Task validation.**

- Test: given a report fixture, the modal lists each section with counts and names.
- The option is sent as `overwriteUserEdits`.

**As built (2026-11-12).**

- The editor writes through the patch upload, which did not set `userEdited`. Contract-store patch uploads now mark `userEdited` for each value or theme value a patch changes (`projectController.markUserEdits`), so "Edited" and generation protection work for editor edits.
- The project data sync dropped every contract field and `themes`/`contract`; it now keeps them (`fe/lib/contract-state.ts normalizeVariable`). This also turns on the Phase 4.6 import routing in the app.
- The reset route accepts the token key as well as the variableId. New BFF routes: `fe/app/api/projects/[id]/variables/[variableId]/reset`, `…/themes`, `…/themes/[themeId]`. Theme changes are made on main and reload the project.
- Contract projects are recognised by variables with `set: "primary"`. They get `ContractTokenView` (Primary / Secondary tabs, deprecated aliases collapsed at the end of Secondary), `ContractEditTokenModal`, and `ThemesPanel`; projects without the contract keep `TokenTree` and `EditTokenModal` unchanged. The sidebar shows Primary / Secondary for contract projects.
- `TokenUtils.getSubTab` does not exist in `fe/util/token.utils.ts`; the set and tier come from the server fields instead.
- The generation report is shown after the brand-context wizard, the AI brief (which gets a contract review step) and generate-engine. `onboarding.service.ts` does not trigger generation.

### Phase 6 validation

- On staging with the flag on, a person can do all of these from the UI alone:
  - edit light and dark values of a primary token
  - reset it
  - add, rename (with alias) and delete a secondary token
  - add and delete a custom theme
  - run brand generation and read its report
- No UI path offers rename or delete for a primary token.
- Flag-off projects show today's Tokens UI unchanged. Component test with the flag off.
- The full frontend suite, lint and build pass.

---

## Phase 7 — Quick starts and agent skill

Can start after Phase 5 and Task 6.1. Task 7.0 runs in the SDK repo (`sdk/`) and must ship before the `react-sdk` quick start and the agent skill's React path go live.

> **Revised 2026-11-14.** Rewritten for D22 (no themes) and D23 (ramp tokens), and for `@strata-ds/core` v3 (`sdk/`), which already has a CLI: `strata init`, `strata sync`, `strata doctor`, each with `--json`. The React SDK quick start and the agent skill use that CLI instead of a hand-written `<StrataProvider>` snippet.

### Task 7.0 — Align `@strata-ds/core` v3 with the contract

**Files (in `sdk/`).** `src/contract/token-contract.v1.json`, `src/contract/token-contract.v1.sha256`, `src/contract/names.ts` (via `scripts/sync-contract.ts`), `src/cli/snippets.ts`, `src/cli/generate/*`, `src/runtime/theme.ts`, `src/providers/StrataThemeScript.tsx`, a changeset, tests.

**Work.**

- Re-sync the contract from `be/contracts/token-contract/v1.json`. The SDK copy still has the old 120-token contract with `builtInThemes`; the backend has 47 primary tokens and 8 ramp tokens (D23). Regenerate `names.ts` so `PrimaryTokenName` includes the computed ramp steps (`color-brand-primary-50` … `-950`) as well as the ramp tokens themselves.
- Themes (D22). **Decided 2026-11-14: remove them.** `useStrataTheme`, `StrataThemeScript`, the `theme` key in `strata.json` (now ignored with an S012 warning), `ThemeName` / `StrataThemes`, and `tier` / `themed` in the SDK's token model are gone. `tokens.css` and the runtime `<style>` are one `:root` block. Strata never touches `<html>` or `localStorage`. Pre-D22 snapshots still load: per-theme values are ignored, and `values.light` is used when `value` is missing. `strata init` no longer prints `<StrataThemeScript>` or `suppressHydrationWarning`.
- `strata init --json` already returns `nextStep` / `nextSteps` (the framework edit). Add a test that keeps that shape stable, because the agent skill depends on it.
- Release v3 (`npm run release`). Write down the published version, because Task 7.1 pins it.

**Task validation.**

- `npm run check:contract` passes, and `token-contract.v1.sha256` equals the `hash` from `GET /v1/token-contract`.
- `npm test`, `npm run typecheck`, `npm run check:package` and `npm run e2e` pass.
- In a fresh Vite app and a fresh Next.js App Router app, `npm i @strata-ds/core && npx strata init --project <seeded staging id> --yes` followed by the printed edit gives a page where `--color-bg-surface` computes to `#FFFFFF` and `strata doctor` reports no failures.
- `tokens.css` generated for a contract project has no `[data-theme]` selector.

### Task 7.1 — Quick start definitions

**Files.** New `fe/lib/quickstarts.ts`, `fe/__tests__/lib.quickstarts.test.ts`.

**Work.** One entry per type in D15. `ctx = { projectId, projectName, isPrivate, urls: buildPublicAssetUrlMap(...), version?, sdkVersion }`. No `themes`.

| id | Steps (max 2) |
| :--- | :--- |
| `html-css` | 1. `<link rel="stylesheet" href="{variables.css}">` in `<head>`. 2. Use `var(--color-bg-surface)`, `var(--color-brand-primary-600)`, … |
| `react` | 1. `curl -o src/strata.css {variables.css}`. 2. `import "./strata.css"` in `main.tsx` / `app/layout.tsx`. |
| `tailwind-v3` | 1. `curl -o strata.tailwind.json {tailwind.config.json} && curl -o src/strata.css {variables.css}`. 2. In `tailwind.config.js`: `theme: { extend: require("./strata.tailwind.json").theme.extend }`, plus `import "./strata.css"`. |
| `tailwind-v4` | As in architecture §10, without the `data-theme` comment. |
| `scss` | 1. `curl -o _strata.scss {variables.scss} && curl -o strata.css {variables.css}`. 2. `@use "strata" as *;` and link `strata.css`. Use `$strata-tokens` for build-time literals. |
| `json` | 1. `curl -O {tokens.json}` (DTCG; ramp steps carry `rampOf`). 2. A short loader example (JS), plus a note for Style Dictionary and design tools. |
| `react-sdk` | 1. `npm i @strata-ds/core@^{sdkVersion}`. 2. `npx strata init --project {projectId}`, then paste the edit it prints. Private projects: `init` asks for the sync token and writes it to `.env.local` (the card says this and never shows the token). |
| `wordpress` | Use the existing WordPress docs content. Reduce it to two steps if possible; otherwise link to the docs tab. |

Each entry has an `aiPrompt(ctx)` (one paragraph) and a `verify` line ("Open devtools: `getComputedStyle(document.documentElement).getPropertyValue('--color-bg-surface')` should be `#FFFFFF`"). For `react-sdk`, the prompt tells the agent to run `npx strata init --project {projectId} --yes --json`, apply `nextSteps`, and finish with `npx strata doctor --json`. The `ctx` URLs come from `buildPublicAssetUrlMap`, including the version pin.

`fe/util/handoff.ts`: `buildSnippet` is no longer shown in the files tab. Keep it only if the Live Sync SDK tab still uses it; otherwise delete it. `installCommand` stays.

**Task validation.**

- Test: every entry has at most 2 steps.
- No step contains placeholder text such as `PROJECT_ID`, `YOUR_` or `<project-id>`. `react-sdk` contains the real project id.
- Every URL in the output is one of the published file URLs for the `ctx`.
- No step mentions `data-theme`, `tokens.shared.json`, `tokens.light.json` or `tokens.dark.json`.
- The `html-css` snippet, written to a temp file with a fixture `variables.css`, renders `--color-bg-surface` as `#FFFFFF` and `--color-brand-primary-500` as the brand value in jsdom.
- The `scss` snippet compiles with `sass` against the golden `variables.scss`.
- The `tailwind-v3` snippet builds with Tailwind against the golden JSON. The output contains `bg-brand-primary-600`.
- The `react-sdk` commands, run against a fresh Vite fixture with the Task 7.0 release, succeed (CI job in `sdk/` or a nightly job; not in the frontend unit suite).

### Task 7.2 — Handoff UI

**Files.** `fe/components/sections/project/HandoffSection.tsx`, new `handoff/QuickStartCard.tsx`, `handoff/AgentSkillPanel.tsx`, `ProjectExports.tsx` (reduce to the token dictionary and version pin), `fe/util/handoff.ts`, delete `fe/components/modals/handoff/SetupStepsModal.tsx`, tests (`handoff.mobile-layout`, new `handoff.quickstart-card`).

**Work.**

- The "files" tab shows a stack picker (chips) and the chosen `QuickStartCard`.
- Each card has a copy button per block and "Copy as AI prompt".
- `AgentSkillPanel` sits above the cards:
  - "Download agent skill" (`strata-skill.zip`) and "Copy SKILL.md"
  - install hints: Claude Code `.claude/skills/strata-design-system/`, and others via `AGENTS.md`
  - "Copy AGENTS.md snippet"
- The designer role view gets "Send to developer". It copies `buildDeveloperBrief`, updated to point to the agent skill and to `npx strata init --project {projectId}` instead of the hand-written provider snippet.

**Task validation.**

- Component tests: choosing a stack shows that card. Copy writes the exact snippet to the clipboard (mocked). The AI prompt contains the project's `variables.css` URL, or for `react-sdk` the `strata init --project {projectId}` command.
- The mobile layout test passes.
- No reference to `SetupStepsModal` remains.

### Task 7.3 — Agent skill generator

**Files.** New `be/templates/agent-skill/SKILL.md.hbs`, `be/templates/agent-skill/reference-tokens.md.hbs`, `be/utils/exporters/agentSkill.js`, wiring in `publishSnapshot.js`, `be/tests/unit/agent-skill.test.js`.

**Work.**

- Render the outline in architecture §10 from the store and the published URLs, with these changes:
  - Drop section 3 (Themes).
  - React apps (Next, Vite, CRA) use the SDK: `npm i @strata-ds/core`, `npx strata init --project <id> --yes --json`, apply `nextSteps`, then `npx strata doctor --json` and fix every failing check. Other stacks use the static files, the same as the quick starts.
  - Section 5 lists the primary tokens with descriptions. Ramp tokens appear once, with a note that `-50` … `-950` exist. `reference/tokens.md` has every token, including the ramp steps and secondary tokens.
  - Rules: use the interface tokens (`color-bg-*`, `color-text-*`, `color-action-*`) in components, not raw ramp steps where an interface token exists. Never rename or redefine primary names locally. New tokens are added in Strata, then `strata sync` (or a re-download).
- The Files section lists `@strata-ds/mcp` (Task 7.5) as an optional live source, with the `npx -y @strata-ds/mcp` config and `STRATA_SYNC_TOKEN` taken from the environment.
- Zip `strata-design-system/` with `SKILL.md`, `reference/tokens.md`, and `DESIGN.md` when it exists. Use the zip helper already used for prototypes (`zipStore`).
- Private projects: check how snapshot files are served (`Project.isPublic`, `publicController`). The skill says to use the public URL, or to put the sync token in `STRATA_SYNC_TOKEN` / `.env.local` (what `strata init` does). It never includes the token.

**Task validation.**

- Test: the front matter parses as YAML, `name` matches `^[a-z0-9-]+$` with at most 64 characters, and `description` has at most 1024 characters.
- Every URL in the body is a published file.
- Every token name in the body exists in the store or is a ramp step of a ramp token.
- No `pt_live_` or `strata_ik_` substring appears. No `data-theme` or `theme` instructions appear.
- The zip contains the expected paths.
- Manual check: install the skill in a fresh Vite app and a fresh Next.js + Tailwind v4 app. Ask Claude Code to "set up our Strata design system". Both apps end with `strata doctor` passing (Vite) or the computed `--color-bg-surface` matching the published value (Tailwind v4), and no hard-coded hex values in the files the agent wrote. Record a short log of each run in the PR.

### Task 7.4 — Repo guides and generic skill

**Files.**

- `docs/export-types-guide/README.md` and all demo folders
- new `docs/export-types-guide/4-tailwind-v4/`, `5-json/`, `6-react-sdk/`
- new `docs/export-types-guide/agent-skill/SKILL.md` (generic)
- `docs/export-types-guide/samples/*` regenerated from the golden exports

**Work.**

- Rewrite the guide around the quick starts: two steps per type, using contract names.
- Fix the broken absolute links (`/Users/oluwatobiloba/...`) to relative links.
- Every demo shows the interface tokens and one ramp strip (`color-brand-primary-50` … `-950`) from the sample. No theme toggle.
- `6-react-sdk/` is a minimal Vite app that `strata init` was run in, with the generated `strata.json` and `src/strata/` committed (`strata sync --offline` works without network).
- The generic skill asks for the project id or URL, then follows the same steps.

**Task validation.**

- `grep -r "/Users/" docs/export-types-guide` returns nothing.
- `grep -rE "data-theme|tokens\.(shared|light|dark)\.json" docs/export-types-guide` returns nothing.
- Every token name in the guide and samples exists in the contract, is a ramp step, or is a documented secondary token.
- Every demo opened in a browser shows the sample values. `6-react-sdk` passes `npx strata doctor --offline`.

### Task 7.5 — Update `@strata-ds/mcp`

The published MCP server (`mcp/`, v0.0.8) reads public projects, snapshot files and the sync API for agent hosts (Claude Desktop, Cursor). It is separate from the backend's `be/mcp/` (Task 4.5), which edits projects. It still describes the pre-contract system.

**Files (in `mcp/`).** `src/index.ts`, `src/strata-client.ts`, `README.md`, `docs/specs/tool-surface.md`, `docs/context/backend-api-surface.md`, a test setup (there are no tests today).

**Work.**

- `get_tokens` / `list_asset_formats`:
  - Add the D14 files: `tailwind.css`, `token-contract.json`, `manifest.json`, `DESIGN.md`, `SKILL.md`.
  - Map them to the project response keys Task 5.x adds (`tailwindCss`, `tokenContract`, `manifest`, …).
  - Accept only formats the project actually lists. A legacy project has no `tailwind.css`, and the tool should say so instead of returning a 404.
- New `get_token_contract` (public, `GET /v1/token-contract`): the 47 primary tokens with groups, descriptions and which are ramps.
- Replace `get_baseline_preset`, which returns the old 151-variable, 3-layer preset, with `get_token_contract`. Keep the old name for one release as an alias that returns the contract and a deprecation note.
- `list_variables`:
  - Describe the new fields from Task 5.x (`set`: primary or secondary, `ramp`, `description`, `deprecated`) instead of `layer`.
  - Add an optional `includeRampSteps` that expands ramp tokens into `-50` … `-950`.
  - `/custom` now returns the secondary tokens. Expose it as `list_secondary_tokens` or as a filter on `list_variables`.
- Tool descriptions tell the agent the rules from the agent skill: use interface tokens, don't redefine primary names, and add new tokens in Strata.
- Add `vitest` tests for the client (mocked `fetch`) and one test per tool's input schema. Release `0.1.0`, which also removes `STRATA_BASE_URL` as the README already says.

**Task validation.**

- Against a seeded staging project: `get_token_contract` returns 47 tokens. `get_tokens("tailwind.css")` returns the published file. `list_variables` marks primary tokens and expands ramps when asked.
- Against a legacy project: `get_tokens` lists only that project's files, and `list_variables` still works.
- `grep -rE "layer|3-layer|151" src README.md` finds nothing that describes the old preset.
- `npm run typecheck`, the tests and `npm pack --dry-run` pass.
- In Claude Desktop with `npx -y @strata-ds/mcp@0.1.0`, asking "which Strata tokens should I use for a card?" gets an answer that names `color-bg-surface` and the other interface tokens.

### As built (2026-11-14)

**7.0 (`sdk/`).** Themes removed (see Task 7.0). Contract re-synced from the backend: 47 tokens plus 88 computed ramp step names in `PRIMARY_TOKEN_NAMES` / `RAMP_TOKEN_NAMES`. Test fixtures come from the backend golden `custom/strata.json`. `npm run build` empties `dist/` first. The e2e setup clears `.next`, which was compiling an older SDK. A test pins the `strata init --json` shape. On macOS 13, run `PW_CHANNEL=chrome npm run e2e`. Not released.

**7.1.** `fe/lib/quickstarts.ts`: `buildQuickStarts(ctx)`, `publishedFileUrls(ctx)`, `buildAgentsMdSnippet(ctx)`, `resolveTokenValue()`.

- Public projects use the app's public asset URLs.
- The version pin is a select over `project.snapshotVersions`, which adds `?version=` to the URLs. `VersionPinSelector` deals in numeric project versions, which the asset routes do not accept.
- Private projects cannot use the public route, which refuses them. Their steps download from the snapshot CDN with `-H "Authorization: Bearer $STRATA_SYNC_TOKEN"`, as the SDK does.
- `STRATA_SDK_RANGE = "^3.0.0"`: update it if the v3 release number differs.
- `sass` was added as a frontend dev dependency for the SCSS compile test.
- The golden files the tests read are copied to `fe/__tests__/fixtures/contract-exports/`.

**7.2.**

- `HandoffSection`: the files tab shows `AgentSkillPanel`, the stack chips, the version select, `QuickStartCard`, then `ProjectExports`, which is now the token dictionary and brand assets only.
- The Live tab shows the `react-sdk` card; the package manager picker changes the install line.
- `buildSnippet` is deleted. It pasted the private access key into source code.
- The default CDN base is now `snapshot.strata.charisol.io`. The old default, `cdn.strata.charisol.io`, does not serve snapshots.
- The designer button is "Send to developer".
- Skill downloads go through the members-only route `/api/projects/{id}/snapshot-files/…`, so they work for private projects. Both proxies and both backend routes serve `strata-skill.zip` as bytes.

**7.3.**

- The templates are JS functions in `be/utils/exporters/agentSkill.js`, not `.hbs` files. Handlebars is not a declared backend dependency.
- The skill's `name` is the fixed `strata-design-system`, because Agent Skills require the name to match the folder.
- `SKILL.md` and `strata-skill.zip` are published with every contract snapshot when a snapshot CDN base is configured. Otherwise they are skipped and logged.
- Golden files are in `be/tests/fixtures/agent-skill/`.
- `DESIGN.md` is included once Phase 8 passes it in (`options.designMd`).

**7.4.**

- `docs/export-types-guide/` was rebuilt: README, six demos (`1`–`6`, with `4-tailwind-v4`, `5-json` and `6-react-sdk` new), `shared/demo.css`, and the generic skill `agent-skill/SKILL.md` (name `strata-setup`).
- `scripts/build-samples.mjs` regenerates `samples/` and the generated demo files from the backend golden `custom/` exports.
- All six demos were checked in Chrome: page, surface, action and ramp-600 colors match `tokens.json`, with no console errors. `6-react-sdk` passes `strata doctor --offline` and `vite build`.
- `docs/` is not under git. A copy from before the rewrite was kept outside the repo.

**7.5 (`mcp/`).**

- New tools: `get_token_contract` and `list_secondary_tokens`.
- `get_tokens` reads the project's file listing. Its formats are the files published today; `tokens.ts`, `.js`, `.swift` and `.dart` are dropped.
- `list_variables` gets `includeRampSteps`, which reads the steps from the published `strata.json`: the public URL, or the CDN with the token.
- `get_baseline_preset` is a deprecated alias of `get_token_contract`.
- `STRATA_BASE_URL` is no longer read.
- Version 0.1.0 with Vitest tests (18). Not released.

**Still open:**

- Publish `@strata-ds/core` v3 and `@strata-ds/mcp` 0.1.0.
- The Task 7.0 manual check against a staging project.
- The Task 7.3 manual agent runs (fresh Vite app; Next.js + Tailwind v4 app).
- The two-person timing test.
- The staging checks on three projects.

### Phase 7 validation

- A developer who has not seen the project can set up each stack from the Handoff card alone in under 5 minutes. Run it with two people, record times and any blocked step, and fix those steps.
- The agent-skill runs in Task 7.3 both succeed.
- Generated skills on staging pass the Task 7.3 checks for three different projects: seeded, migrated, and one with secondary ramp tokens.
- The published `@strata-ds/core` version is the one the `react-sdk` card pins.
- `@strata-ds/mcp` 0.1.0 is published, and the agent skill's Files section mentions it as an optional live source.

---

## Phase 8 — DESIGN.md generator

Can start after Phase 5.

### Task 8.1 — Generic Bedrock converse

*Done in Task 4.0 (D21). DESIGN.md uses `converse` from there.*

**Files.** `be/services/bedrockService.js`, `be/tests/unit/bedrock-service.test.js`.

**Work.** Export `converse({ system, messages, modelId, maxTokens, temperature })` on top of the existing client, error wrapping, mock mode and cost tracking. `generateScreenCode` keeps its behavior and is refactored to use `converse`.

**Task validation.**

- Existing bedrock-service tests pass.
- A new test with a stubbed client checks that `converse` sends the system prompt and messages and returns `{ text, inputTokens, outputTokens, stopReason, latencyMs }`.
- Throttling maps to the existing throttled error.

### Task 8.2 — Fact sheet and deterministic sections

**Files.** New `be/services/designDocService.js`, `be/templates/design-md/*.hbs`, `be/tests/unit/design-doc-facts.test.js`, golden file `be/tests/fixtures/design-md/seeded.deterministic.md`.

**Work.** `buildFactSheet(store, project)` and `renderDeterministic(factSheet)` cover the outline in architecture §11, sections 2, 4–9 (tables only), 11–13. Contrast uses the per-theme resolver. Secondary tokens past 400 are grouped (architecture §14).

**Task validation.**

- The golden test for a seeded store matches byte for byte.
- Every token in the store appears in the appendix.
- The contrast table matches Task 0.2's numbers for a seeded store.
- No email, member, key or token string appears in the fact sheet (a test with a project that has all of these set).

### Task 8.3 — Prose generation and validation

**Files.** `be/services/designDocService.js` (`generateProse`, `validateProse`), `be/templates/design-md/system-prompt.md`, `be/tests/unit/design-doc-prose.test.js`.

**Work.** Implement D17:

- the JSON-out prompt
- the validator (unknown token names, unknown hex values, sections missing)
- one retry with errors
- per-section deterministic fallback
- the `degraded` flag

**Task validation.**

- A stubbed model response that mentions `--color-made-up` fails validation. The retry is sent with that error. A second failure gives that section's fallback and `degraded: true`.
- A clean response passes on the first try.
- The prompt snapshot contains the fact sheet and the rules, and no project secrets.

### Task 8.4 — Worker, job model, API

**Files.**

- `be/models/DesignDocJob.js`
- `be/workers/designDoc/handler.js`
- `be/controllers/designDocController.js`, routes, `openapi.js`
- `be/cdk/lib/charisol-design-system-stack.ts`: new Lambda with a 5-minute timeout, Bedrock invoke permission, S3 access matching the generate workers, async invoke permission for the API Lambda
- `be/tests/integration/design-md.test.js`

**Work.**

- Endpoints in architecture §11.
- POST checks the editor role, creates the job, and invokes the worker with `InvocationType: Event`. Locally and in tests, it runs inline in mock mode.
- The worker follows the flow in architecture §11, writes the file, copies it to the snapshot as `DESIGN.md`, and updates the job.
- `stale` is true when the latest snapshot version is not the one the doc was built from.

**Task validation.**

- Integration test in mock mode: POST then poll GET job until succeeded. `GET /design-md/content` returns markdown starting with `# `, and the public `DESIGN.md` exists.
- After a token edit, `GET /design-md` reports `stale: true`.
- A viewer gets 403 on POST.
- CDK synth passes, and the new Lambda appears in the synthesized template with the Bedrock permission.
- On staging with real Bedrock, two projects generate successfully. Record the time and cost per document from `llmCostTracker`.

### Task 8.5 — Frontend DESIGN.md card

**Files.** New `fe/components/sections/project/DesignDocCard.tsx`, placement in `BrandBibleSection.tsx` and `HandoffSection.tsx`, `fe/services/design-doc.service.ts`, `fe/app/api/projects/[id]/design-md/**` proxy routes, tests.

**Work.**

- Generate / Regenerate, with a progress state (poll every 3 s, stop after 5 minutes with an error).
- Show the "Degraded" and "Out of date" badges.
- Rendered preview using the markdown renderer already in the app, or add one if there is none.
- Download, and Copy public URL.

**Task validation.**

- Component tests cover each state: none, running, succeeded, degraded, stale, failed.
- Staging: generate from the UI and download. The file matches `GET /design-md/content`.

### Task 8.6 — Automatic regeneration

**Files.**

- `be/utils/publishSnapshot.js` (send the message)
- `be/workers/designDoc/handler.js` (SQS event source)
- `be/models/DesignDocJob.js` (`trigger: "manual" | "auto"`)
- `be/models/Project.js` (`designDoc.autoRegenerate`, default true; the field is stored through `saveUnknown`, so declare it for clarity)
- `be/cdk/lib/charisol-design-system-stack.ts` (queue with a 10-minute delivery delay, DLQ, event source mapping, send permission for the API Lambda)
- project settings route and OpenAPI entry for the toggle
- `fe/components/sections/project/ProjectSettingsSection.tsx` (toggle), `DesignDocCard.tsx` (indicator)
- tests: `be/tests/unit/design-doc-auto.test.js`, frontend settings test

**Work.** Implement the automatic trigger in D17:

- After a publish that changed tokens, themes or components, and with `autoRegenerate` on, send `{ projectId, snapshotVersion }` with a 10-minute delay. Publishing must not fail if the send fails; log it and carry on.
- The worker skips the run when:
  - the version is no longer the latest
  - the project has had 10 automatic runs today
  - a job for the project is already running
  - the toggle is off
- A manual run supersedes a queued automatic one.
- The card shows "Updates automatically" when the toggle is on. When the cap is hit it shows "Automatic updates paused until tomorrow".

**Task validation.**

- Unit tests with a fake queue:
  - one publish sends one message
  - three publishes in a row lead to exactly one document (the last version), and two skipped messages are logged as superseded
  - the 11th automatic run in a day is skipped
  - with the toggle off, no message is sent
  - a publish that changed nothing token-related sends no message
  - a failing queue send does not fail the publish
- CDK synth shows the queue, the DLQ, the delay, and the event source mapping.
- Staging: edit a token, wait 10 minutes, and see `DESIGN.md` updated with `trigger: "auto"` and `stale: false`.
- Turn the toggle off, edit again, and see "Out of date" after the next publish.

### Phase 8 validation

- On staging, DESIGN.md generates for a seeded project, a migrated project, and a project with a custom theme and 30 secondary tokens.
- Each document: every token name it mentions exists, the contrast table is correct, and it is published at the public path.
- The generated `strata-skill.zip` includes `DESIGN.md` after generation.
- With Bedrock disabled, the job still succeeds as `degraded` with a full deterministic document.
- Both triggers work: a manual run from the UI, and an automatic run 10 minutes after a token change. A burst of edits produces one automatic document, and the daily cap holds.

---

## Phase 9 — Playground

Starts after Phase 6.

### Task 9.1 — Shared pure functions

**Files.** New `fe/lib/token-resolve.ts`, `fe/lib/color-ramp.ts`, `fe/lib/contrast.ts` (moved from `ColorPlayground.tsx`), tests `fe/__tests__/lib.token-resolve.test.ts`, `lib.color-ramp.test.ts`, `lib.contrast.test.ts`.

**Work.** Port the per-theme resolver and `buildRamp`. Move the WCAG math out of `ColorPlayground.tsx`, and delete that component if nothing else needs it.

**Task validation.**

- The resolver passes the backend fixture `theme-resolve.fixture.json` (copied, with its hash checked like the contract).
- `buildRamp` matches the backend golden file `color-ramp.golden.json` for all 20 colors.
- Contrast results match known WCAG pairs (`#FFFFFF`/`#000000` = 21).

### Task 9.2 — Draft hook

**Files.** New `fe/hooks/usePlaygroundDraft.ts`, `fe/__tests__/hooks.usePlaygroundDraft.test.ts`.

**Work.**

- State is `{ [name]: { value?: string, values?: { [themeId]: string } } }`.
- Persist to `localStorage["strata:playground:{projectId}"]`, debounced 300 ms.
- `set`, `resetStep(stepId)`, `discard`, `toOps()` (patch-queue ops for changed values only), `toHash()` / `fromHash()`.
- The draft is dropped for any token that no longer exists, or whose saved value now equals the draft value.

**Task validation.**

- Tests:
  - drafts for two project ids do not mix
  - a reload restores the draft
  - `toOps()` yields one `replace` per changed value and none for unchanged ones
  - a hash round trip restores the same draft
  - an oversized or invalid hash is ignored without throwing

### Task 9.3 — Preview

**Files.** New `fe/components/sections/project/playground/PlaygroundPreview.tsx` and sub-components, a test.

**Work.**

- Build the sample UI in D18 using only `var(--{primary name})`. No Chakra theme colors and no Tailwind color classes inside the preview.
- The root element gets the merged, resolved variables as inline style for the selected theme.
- The theme switcher lists project themes.

**Task validation.**

- A test renders the preview with a seeded store and asserts that the root style has `--color-bg-surface: #FFFFFF` in light and `#101828` in dark.
- A static check (a test reading the component source) finds no hex literals and no `--` names outside the contract.
- Changing one draft value re-renders with the new variable within one React update (test with `act`).

### Task 9.4 — Steps and controls

**Files.** New `PlaygroundSteps.tsx`, `controls/ColorControl.tsx`, `FontControl.tsx`, `PresetControl.tsx`, `SliderControl.tsx`, `ContrastBadges.tsx`, tests.

**Work.**

- Build the steps from contract `playground` metadata.
- Copy is plain English and comes from `label` and `description`, plus one instruction sentence per step, kept in `fe/data/playground-steps.ts`.
- Intent controls: brand color → ramp; corners → radius preset; spacing → base unit preset.
- "Show technical names" toggle.
- Contrast badges update on each change.
- The font list uses the font loading already in the app (`docs/brand-tokens-refine-fonts.md`).

**Task validation.**

- Tests:
  - "Brand color" sets all 11 brand tokens to `buildRamp(value)`
  - "Corners: round" sets the radius tokens to the preset values
  - with "technical names" off, no `--` or `color-` text is visible
  - a low-contrast text color shows a failing badge
- A non-technical user test: two people who are not developers follow the steps on staging to make the project "purple, rounder, roomier", and check dark mode, with no help. Record completion and any confusing step, and fix the copy.

### Task 9.5 — Project page section and save

**Files.**

- New `PlaygroundSection.tsx`
- `fe/components/sidebar/ProjectSidebar.tsx` (add `playground`)
- `fe/components/sections/project/ProjectDetailsScreen.tsx` (render it with the other sections)
- tests

**Work.**

- Layout: steps, then preview, then a save bar with the changed count, Save, Discard and Copy link.
- Save sends `toOps()` through the patch queue, on the active branch when one is active. On success the draft clears. On 422 the violations are shown and the draft is kept.
- Viewer mode disables Save with the D18 message.
- The Playground lives only in the individual project detail page, next to Tokens and Brand Bible. It uses the section selection `ProjectDetailsScreen` already has, so a link to the Playground opens the project page with that section selected. There is no separate route, and `explore/project/[id]` does not show it.
- The section is hidden when the flag is off.

**Task validation.**

- Tests: Save calls the patch queue with the right ops and clears the draft. A 422 keeps the draft. A viewer sees Save disabled. With the flag off, there is no sidebar entry. The public explore page renders no Playground.
- Staging: edit in the Playground, save, and confirm the Tokens tab and the CDN `variables.css` show the new values within one publish cycle. Open the Playground for two different projects and confirm their drafts are separate.

### Phase 9 validation

- A non-technical person completes the guided steps and saves (Task 9.4 test), and the change is live in the project's exports.
- The preview updates on the frame after each control change, with no network request. Check the devtools network panel during edits; there is no request until Save.
- Drafts are per project and survive a reload.
- Viewers cannot save. Editors on a branch save to that branch.

---

## Phase 10 — Docs page

Can start after Phase 1.

### Task 10.1 — Contract tables component

**Files.** New `fe/components/docs/ContractTable.tsx`, a test.

**Work.** Render from `fe/data/token-contract.v1.json`:

- the themed color table (group, token, light, dark, description)
- the foundation table (category, tokens, default, description)
- the primitive ramp swatches
- the theme mapping table

Light and dark values show a swatch, the reference, and the resolved hex.

**Task validation.**

- Test: every contract token name appears in the rendered output exactly once per table it belongs to.
- Changing the JSON fixture in the test changes the output, so nothing is hard-coded.

### Task 10.2 — "Token structure" tab

**Files.** `fe/components/docs/DocsTabsContent.tsx` (new first tab `structure`, TOC entry, `?tab=structure`), new `fe/components/docs/TokenStructureDocs.tsx`, `fe/components/docs/DocsSearch.tsx`, tests.

**Work.**

- Put the content of [05-foundations-and-tokens-v1.1.md](./05-foundations-and-tokens-v1.1.md) in TSX, matching the existing docs components and styles. Use `ContractTable` for every table of tokens.
- Add search entries for each section.
- Update the "Token files" tab:
  - per-theme files
  - the `data-theme` switch
  - Tailwind v4
  - DTCG JSON
  - DESIGN.md
  - agent skill
  - a link to the Handoff quick starts

**Task validation.**

- Test: `?tab=structure` renders the overview heading and all sections in the 05 TOC.
- Search for "primary token", "dark", "naming" and "secondary" finds the right sections.
- No token name appears in `TokenStructureDocs.tsx` outside of prose examples that exist in the contract. A test extracts backticked names and checks them.
- Lint and build pass. The page renders on mobile without horizontal scroll (the existing mobile audit lens).

### Phase 10 validation

- The docs page on staging shows the token structure, and its tables match the contract served by `GET /v1/token-contract`.
- A contract change in a test branch (one description edited and synced) changes the docs page with no TSX edit.

---

## Phase 11 — Rollout

### Task 11.1 — Internal projects

**Work.**

- Turn the flag on for internal and demo projects, and migrate each from project settings.
- Watch logs for `TOKEN_CONTRACT_VIOLATION` rates and migration summaries for 3 days.

**Task validation.**

- Zero unexpected 422s.
- No consumer site of an internal project changes visually (check with the Phase 3 screenshot diff).

### Task 11.2 — Notify integrators

**Work.**

- Email webhook subscribers and owners of connected surfaces (counts from Task 0.4).
- Say what changes:
  - the new files
  - deprecated aliases and their lifetime
  - `strata.json` 2.0
  - the agent skill
- Coordinate the `@strata-ds/core` v3 release (Task 7.0): the `strata` CLI, the synced contract, and no themes.
- Coordinate the `@strata-ds/mcp` 0.1.0 release (Task 7.5): `get_baseline_preset` is deprecated.

**Task validation.** The message is sent, and the SDK release (or a dated plan for it) is recorded.

### Task 11.3 — All projects

**Work.**

- Make the flag default `true`, so every owner sees the "Token contract" card. Owners migrate when they choose.
- Track adoption (projects with `contract.version === 1`) and undo counts.
- Legacy code paths (old formatters, `layer`-only reading in the frontend) stay while unmigrated projects remain. Removing them, or migrating the rest, is a later decision.

**Task validation.**

- New projects and migrated projects pass a scan for `contract.version === 1`; unmigrated projects still load and export as before.
- Undos, if any, are recorded with the reason.

### Phase 11 validation

- All projects are migrated. All new projects are seeded.
- Exports, Playground, DESIGN.md, quick starts and docs are live for everyone.
- Deprecated aliases are documented as kept until the user deletes them (D13).

---

## Done when

- Every project has the same 120 primary token names, with values in every theme, and nobody can rename or delete them through any path.
- New projects start with the contract and its defaults.
- Generation corrects the system, changes primary values, and adds described secondary tokens. It keeps every existing token.
- Every primary token has a contract description, and every generated secondary token has one.
- Exports carry themes in CSS (`data-theme`), per-theme JSON, Tailwind v3/v4, SCSS, DTCG and `strata.json` 2.0.
- Each export type has a two-step quick start with real URLs, and each project publishes an agent skill that set up two fresh apps successfully.
- DESIGN.md generates from the current design system with Bedrock, manually and automatically after changes, is validated against real token names, and is published.
- A non-technical user can change their design in the Playground on the project's own page, see it immediately, and save it to that project.
- The docs page explains the token structure, with tables generated from the contract.

## Later (not in this plan)

- Push the contract to Figma variables (D16).
- Component tokens as primary, with Component Specs (D4).
