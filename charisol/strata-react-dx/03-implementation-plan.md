# 03 — Implementation plan

> **Update 2026-11-15: no themes (token-contract-v1 D22) and ramp tokens (D23).** Every token has one value; the SDK has no `useStrataTheme`, `StrataThemeScript`, `theme` key or `data-theme` handling. Text below about theme toggles, dark values, `StrataThemeScript` or switching themes is history. Phase 7 drops the theme-toggle items (Task 7.1 page contents, Task 7.2 step 3) and `docs/themes.md`. Live values and `tokens.css` use CSS cascade layers (D18). See phase-7-8-summary.md.


Build in order. Each task lists files, work, and the checks that mark the task done. Each phase ends with checks that mark the phase done. Do not start a phase while the previous phase has open checks, except where "Can start after" says otherwise.

Repository: `/Users/user/Desktop/charisol/charisol-design-system/strata-react` (`@strata-ds/core`). Frontend references: `fe/` = `/Users/user/Desktop/charisol/design_system/charisol-design-system-fe`.

Standing rules for every task:

- Every behavior change has a Vitest test in `test/` in the same PR. Type-level behavior has a `test/types/*.test-d.ts` test.
- `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `npm run check:package` (publint + attw + size-limit) pass. After Phase 7, `npm run check:docs` and `npm run e2e` pass too.
- Every PR adds a changeset (D15) after Task 0.2.
- No new runtime `dependencies` (D17).
- Code in `examples/` and `docs/` follows D13: no placeholders.

```text
Phase 0  Baseline, harness, facts
Phase 1  Packaging fixes            → release 2.3.x
Phase 2  strata.json single source
Phase 3  CLI v3                    ─┐ parallel after Phase 2
Phase 4  Runtime: tokens, themes   ─┘
Phase 5  Autocompletion              (after 3 and 4)
Phase 6  Chakra adapter, existing apps (after 4)
Phase 7  Examples and tested docs     (after 5 and 6)
Phase 8  Release 3.0.0               (after all)
```

---

## Phase 0 — Baseline, harness, facts

No product behavior changes. This phase puts tests and CI in place and checks the assumptions in [00-current-state.md](./00-current-state.md).

### Task 0.1 — Test, lint and package-check harness

**Files.** `package.json` (scripts, devDependencies), new `vitest.config.ts`, `test/setup.ts`, `eslint.config.js`, `.size-limit.json`, `.github/workflows/ci.yml`. Delete `test-provider-url.js` (replaced by a unit test), `chardes-1.0.0.tgz`. Add `dist/` to `.gitignore` and remove it from git.

**Work.**

- devDependencies: `vitest`, `@vitest/coverage-v8`, `jsdom`, `@testing-library/react`, `expect-type`, `eslint`, `typescript-eslint`, `eslint-plugin-react-hooks`, `publint`, `@arethetypeswrong/cli`, `size-limit`, `@size-limit/preset-small-lib`.
- Scripts: `test`, `test:watch`, `typecheck` (`tsc --noEmit`), `lint`, `check:package` (`publint && attw --pack . && size-limit`).
- `ci.yml` runs lint, typecheck, test, build, check:package on every PR and on `main`, Node 18 and 22.
- Move the URL cases from `test-provider-url.js` into `test/unit/snapshot-url.test.ts`.

**Task validation.**

- `npm test` runs and passes with the snapshot-url test.
- CI is green on a PR that only adds the harness.
- `npm run check:package` runs and its current failures are recorded in the PR (expected: types condition order, CJS in a `type: module` package). They are fixed in Task 1.2, not here.
- `git ls-files dist` is empty after the PR.

### Task 0.2 — Release workflow (D15)

**Files.** `.github/workflows/publish.yml` (replace), new `.changeset/config.json`, `.changeset/README.md`, `package.json` (`@changesets/cli`, `release` script).

**Work.** Changesets with `changesets/action`. On `main`: open or update a "Version Packages" PR; when it merges, run the full CI and `npm publish --provenance`. The npm token and `id-token: write` stay as today. Document in `CONTRIBUTING.md` how to add a changeset and how to enter and exit prerelease mode.

**Task validation.**

- A PR without a changeset fails a `changeset status` check (except PRs labeled `no-release`).
- Dry run: `npx changeset version` on a branch with a `minor` changeset produces `2.3.0` and a CHANGELOG entry.
- Pushing to `main` no longer publishes on its own.

### Task 0.3 — Confirm the CDN host and demo project

**Files.** None committed. Findings go in the Phase 0 summary (see Phase 0 validation).

**Work.**

1. For each host (`snapshot.strata.charisol.io`, `cdn.strata.charisol.io`, `dx2nhw7wqn4nn.cloudfront.net`), request `/snapshots/<demo id>/strata.json` and record: status, `ETag`, `Cache-Control`, `Access-Control-Allow-Origin`, and whether a second request with `If-None-Match` returns `304`.
2. Confirm the three return identical bytes.
3. Confirm with the backend team which host is long-term (open question 1). Check where `fe` gets its `cdnBase` (`fe/util/handoff.ts` callers).
4. Confirm whether `01a1b1a5-d584-72bc-9bb0-6f6ed37be5ed` is public and team-owned (open question 2). If not, create `Strata Demo` with the content in D14 and record its id.
5. For a private test project, record the status code for no token, a wrong token and a right token, on the CDN path.

**Task validation.**

- A table with the results for every host. One host is chosen as the default, with the backend team's agreement noted.
- The demo id is recorded, and its snapshot returns `200` without a token.
- The private-project status codes are recorded (they decide the `S002` messages in Task 3.4).

### Task 0.4 — Measure who uses what

**Files.** None committed. Read-only queries against the connected-apps data (`/v1/connect/*` heartbeat store) and npm download stats.

**Work.** Record:

- connected apps by `sdkVersion` and `syncMode` (`cdn`, `legacy`, `static`)
- apps whose heartbeat `framework` is `nextjs` (affected by the `"use client"` fix)
- for the 10 largest apps, whether their bundle includes their own Chakra (check the site's JS for `@chakra-ui` chunks) — answers open question 4
- weekly npm downloads per major version

**Task validation.** The numbers are in the Phase 0 summary. If any app uses `syncUrl` (legacy mode), Task 2.4 keeps `syncUrl` working (it does by default) and the migration guide has a section for it.

### Task 0.5 — Fixture snapshots

**Files.** New `test/fixtures/snapshot-v1.json` (today's format, from the demo project), `snapshot-v2.json` (token-contract-v1 schema 2.0, with a custom theme `brand-b`, two secondary tokens, one deprecated alias), `snapshot-legacy-names.json` (baseline-v2 names only), `snapshot-hostile.json` (values containing `}`, `</style>`, `url(javascript:…)`).

**Work.** If token-contract-v1 Task 5.1 golden files exist, derive `snapshot-v2.json` from them. Otherwise hand-write it from token-contract-v1 [01 §9](../token-contract-v1/01-architecture.md) and replace it when the golden files land.

**Task validation.** A test loads each fixture and checks its `_meta.schemaVersion`. `snapshot-v2.json` has every one of the 120 primary names.

### Task 0.6 — Baseline developer test

**Files.** None committed. Notes in the Phase 0 summary.

**Work.** Two developers who have not used Strata each set up (a) a new Vite app and (b) an existing Next.js App Router app (any internal app), using only today's README. Record time to first Strata-styled render, every place they got stuck, and what they searched for.

**Task validation.** Times and blockers are recorded. They are the numbers Phase 7 must beat.

### Phase 0 validation

- CI runs on every PR. `dist/` is no longer committed. The release workflow no longer publishes on every push.
- The Phase 0 summary (a markdown file attached to the Phase 1 PR) records: CDN host results and the chosen default, the demo project id, private-project status codes, usage numbers, and baseline developer times.
- Fixtures exist for snapshot 1.0, 2.0, legacy names and hostile values.

---

## Phase 1 — Packaging fixes (2.3.x)

Non-breaking. Ships on its own so 2.x users get the fixes.

### Task 1.1 — Keep `"use client"` in the build

**Files.** `rollup.config.js`, `test/package/use-client.test.ts`.

**Work.** Build the client entry with `output.preserveModules: true` (ESM and CJS), and a small Rollup plugin that re-adds `"use client";` as the first line of each output module whose source started with it (or use `rollup-preserve-directives`). Stop suppressing `MODULE_LEVEL_DIRECTIVE` only after the plugin handles it. Remove the `@/data` alias to `../data` and the `/^@\/data\//` external (00 §10); point `@/data` at `src/data`.

**Task validation.**

- A test reads `dist/esm/providers/StrataProvider.js` and asserts its first statement is `"use client"`.
- A fixture Next.js 15 App Router app (temporary, in `test/fixtures/next-app`, built in CI) imports `StrataProvider` in a `layout.tsx` with no `"use client"` and a `metadata` export, and `next build` passes.
- `npm run build` on a clean clone with no sibling `data/` folder passes.

### Task 1.2 — Exports map and module formats

**Files.** `package.json`, `rollup.config.js`.

**Work.** Output CJS as `.cjs`. `exports` with `types` first, `./package.json` exported. `"sideEffects": false`. Keep the same entry point names so 2.x imports keep working.

**Task validation.**

- `publint` reports no errors. `attw --pack .` reports no problems for `node10`, `node16-cjs`, `node16-esm`, `bundler`.
- A Node script `require("@strata-ds/core")` and one with `import` both load the packed tarball.

### Task 1.3 — Hydration-safe initial state

**Files.** `src/providers/StrataProvider.tsx`, `test/react/hydration.test.tsx`.

**Work.** `useState` initializers use only `userDesignSystem` / `initialData` / empty. Read `localStorage` in a `useEffect` after mount and apply the cache if present. Compute `cacheAge` from state set in effects, not `Date.now()` during render.

**Task validation.**

- Test: render to string with a cache present in jsdom `localStorage`, then `hydrateRoot`; `console.error` receives no hydration warning; after effects run, `dataSource` is `"cache"`.
- Existing behavior: with no `initialData` and a cache present, the cached tokens are applied after mount (test).

### Task 1.4 — Remove console noise and dead code

**Files.** `src/registry/ComponentRegistry.ts:88-91`, `src/hook/useComponent.ts`, `src/hook/useDesignSystemSync.ts`, `src/components/card-ui/Card.tsx:1-635`, `src/providers/StrataProvider.tsx` (`console.error("❌ Sync failed")`).

**Work.** Delete the "TESTING PASCAL CASE CONVERSION" output and the commented-out duplicate code. Route remaining logs through `src/runtime/log.ts` (`warn`/`error` with the `[strata]` prefix; `debug` only when `localStorage["strata:debug"] === "1"`).

**Task validation.**

- `grep -rn "console\." src | grep -v runtime/log.ts` returns nothing.
- Rendering the provider with the v1 fixture in a test produces zero console output.

### Task 1.5 — `postinstall` fixes for 2.x

**Files.** `src/cli/postinstall.ts`.

**Work.** For 2.x only (3.0 removes the script, D11): use `process.env.INIT_CWD` as the start directory, replace `__dirname` with `fileURLToPath(new URL("../../package.json", import.meta.url))`, and stop sending `hostname`.

**Task validation.** Test with a temp directory: `INIT_CWD` points at a fixture app with `strata.json`; the script finds it and reports the real package version (mocked `fetch` receives it); the body has no `hostname`.

### Task 1.6 — README corrections for 2.x

**Files.** `README.md`.

**Work.** Smallest set of corrections, without the full rewrite (Phase 7):

- remove every `dist/styles.css` reference
- remove the console messages the code does not print
- replace the `"use client"` layout advice with "not needed from 2.3"
- use one CDN URL (the Task 0.3 default) everywhere
- say "components are converted to PascalCase"

**Task validation.** `grep -n "styles.css\|Starting design system sync\|Components available" README.md` returns nothing. Exactly one CDN host appears in the README.

### Phase 1 validation

- `2.3.0` is published through the new workflow.
- The Task 1.1 Next.js fixture builds against the published `2.3.0` tarball.
- `publint` and `attw` are clean.
- One internal Next.js app upgrades to 2.3.0, removes `"use client"` from its root layout, and builds with no hydration warnings in the browser console.

---

## Phase 2 — `strata.json` as the single source of configuration

### Task 2.1 — Schema and normalizer

**Files.** New `src/config/schema.ts`, `src/config/normalize.ts`, `src/config/types.ts`, `scripts/build-schema.ts`, generated `strata.schema.json` (package root, in `files`), `test/unit/config.normalize.test.ts`.

**Work.** Implement [01 §2](./01-architecture.md):

- The schema is a TypeScript object that both emits `strata.schema.json` (build step) and drives a small hand-written validator in `normalize.ts` (no Ajv in runtime code; D17).
- `normalizeConfig(raw)` returns `{ config, warnings, errors }`. It fills defaults, maps legacy keys with a warning each, and rejects `syncToken` with the D9 message.
- `snapshotUrl(config)` is the only copy of the URL logic. Delete the two others in Task 2.3 and Task 3.2.
- Every field in the schema has a `description` and, where useful, `examples`.

**Task validation.**

- Unit tests for: minimal config (only `projectId`) gives every default from 01 §2; each legacy key maps and warns; unknown key is an error naming the closest valid key ("Unknown key "projectID". Did you mean "projectId"?"); `syncToken` errors; `pollInterval: 500` errors with the 2000 minimum; `projectId` must be non-empty.
- The URL cases from Task 0.1 pass against `snapshotUrl`.
- `strata.schema.json` validates the minimal config and rejects the error cases above when checked with Ajv in a test (dev dependency only).
- In VS Code, a `strata.json` with the `$schema` line shows completions for every key and hover descriptions. Screenshot in the PR.

### Task 2.2 — `defineStrata`

**Files.** New `src/config/defineStrata.ts`, `src/server.ts` (new entry), `src/index.ts`, `rollup.config.js` (second entry), `test/unit/defineStrata.test.ts`.

**Work.** `defineStrata(config: unknown, snapshot?: unknown): StrataBundle`. Normalizes the config; throws a `StrataConfigError` listing every error (with doctor code `S001`) when invalid; prints warnings once in development; validates the snapshot shape (1.0 or 2.0) and drops it with a warning when invalid; returns a frozen object. Export from `.` and `./server`.

**Task validation.**

- Tests: valid input returns a frozen bundle with defaults; invalid config throws with all errors listed; invalid snapshot is dropped with one warning; in production mode (`NODE_ENV=production`) warnings are silent.
- `@strata-ds/core/server` has no `"use client"` and no React import (test reads the built file).

### Task 2.3 — Provider reads `config`

**Files.** `src/providers/StrataProvider.tsx`, `test/react/provider.config.test.tsx`.

**Work.** Add the `config` prop. When present, all settings come from `config`; `live` defaults to `true`; `syncToken` and callbacks stay props. `config.snapshot` is the initial data. `useStrata()` adds `config` to its return value and keeps every 2.x field.

**Task validation.**

- Test with the v1 fixture as `config.snapshot` and a mocked `fetch`: the first render shows fixture tokens; one request goes to `https://snapshot.strata.charisol.io/snapshots/<id>/strata.json`; polling uses `pollInterval`.
- With `config.live: false`, no request is made.
- `useStrata().projectId` equals `config.projectId`.

### Task 2.4 — Legacy props mapping

**Files.** New `src/config/fromLegacyProps.ts`, `src/providers/StrataProvider.tsx`, `test/react/provider.legacy.test.tsx`.

**Work.** Implement D2. Without `config`: build the config from props with 2.x defaults (`live` = `syncEnabled ?? false`, `pollInterval` = `syncInterval ?? 3000`, `cdn` = `snapshotCdnBase`, `syncUrl` mode kept). With `config`: a legacy prop overrides its field. Warn once per prop per page load in development: `[strata] S012 Prop "snapshotCdnBase" is deprecated. Set "cdn" in strata.json instead.`

**Task validation.**

- The 2.x test matrix passes unchanged: each README example from 2.2.1 rendered in a test makes the same requests as before (same URLs, same headers, same interval).
- With `config` plus `syncInterval={5000}`, polling is 5000 ms and one warning is logged.
- In production mode, no warnings.

### Task 2.5 — Token from the environment

**Files.** `src/providers/StrataProvider.tsx`, `src/config/normalize.ts`, tests.

**Work.** For `config.private: true` and no `syncToken` prop, the provider logs `S010` once and does not poll (no point fetching a guaranteed `401`). The docs' examples pass `syncToken` from the framework's public env variable.

**Task validation.** Tests: private without token → no fetch, one `S010` warning, `syncStatus` `"error"`, `onSyncError` called with `doctorCode: "S010"`; private with token → `Authorization: Bearer` header sent.

### Phase 2 validation

- An app can be configured with `strata.json` containing only `$schema` and `projectId`, plus `<StrataProvider config={defineStrata(json, snapshot)}>`, and it syncs from the default CDN.
- Every 2.x prop combination from the old README still works, with a development warning.
- `strata.schema.json` gives completions and validation in VS Code.

---

## Phase 3 — CLI v3

Can start after Phase 2. Runs in parallel with Phase 4.

### Task 3.1 — CLI skeleton and project detection

**Files.** New `src/cli/index.ts`, `src/cli/detect.ts`, `src/cli/env.ts`, `src/cli/output.ts`, `rollup.config.js` (CLI entry `dist/cli/index.js`), `package.json` `bin`, tests with fixture apps in `test/fixtures/apps/{next-app,next-pages,vite-ts,vite-js,cra,plain}`.

**Work.**

- `util.parseArgs`; commands `init`, `sync`, `doctor`, `help`; aliases `run` and `snapshot` → `sync` with a rename notice; unknown command → help and exit 1.
- Global flags `--cwd`, `--json`, `--help`, `--version`.
- `detect(cwd)` returns `{ root, framework: "next-app" | "next-pages" | "vite" | "cra" | "remix" | "astro" | "unknown", typescript, tailwind: "v3" | "v4" | null, packageManager, uiLibraries: string[], entryFile, strataJson: "none" | "v2" | "v3" }`.
- `env.ts` reads `STRATA_SYNC_TOKEN` and its prefixed forms from `process.env`, `.env`, `.env.local`.

**Task validation.**

- `detect` returns the expected object for every fixture app (one test per fixture).
- `npx strata innit` exits 1 and prints help.
- `--json` output parses as JSON for every command.
- `strata --version` prints the package version.

### Task 3.2 — `strata sync` and generators

**Files.** New `src/cli/commands/sync.ts`, `src/cli/generate/{index,css,dts,tailwind,entry}.ts`, `src/runtime/sanitize.ts` (shared with Phase 4), delete `src/cli/retrieve.ts`, `src/cli/snapshot.ts`, tests with golden files in `test/fixtures/generated/`.

**Work.** [01 §3, §7.2, §7.4](./01-architecture.md):

- Fetch with token and `ETag` (stored in `snapshot.json` `_meta.etag`).
- Write `index.js` + `index.d.ts` (relative import of `strata.json`, or inline for CRA), `snapshot.json`, `tokens.css`, `strata-env.d.ts`, Tailwind file per detection or `tailwind` config.
- Only write changed files. `--check` and `--offline` modes. One-line summary.
- Graceful offline behavior as specified.
- `buildTokenCss` and `sanitizeCssValue` are imported from `src/runtime` so CLI and runtime output are identical.

**Task validation.**

- Golden tests: v1 fixture and v2 fixture each produce byte-identical files to `test/fixtures/generated/{v1,v2}/*`.
- `tokens.css` from the v2 fixture has a `[data-theme="dark"]` block and a `[data-theme="brand-b"]` block, and parses with `postcss`.
- The hostile fixture produces a `tokens.css` with the bad tokens skipped and one warning each; no `}` or `</style>` from a value appears in the output.
- Running `sync` twice leaves every file's mtime unchanged on the second run.
- `--check` exits 1 when the mock CDN serves a different snapshot and 0 when it serves the same.
- Network down + existing snapshot → exit 0 with a warning; network down + no snapshot → exit 1 with `S002`.
- `index.js` + `index.d.ts` generated into `src/strata` of the Vite fixture (stock `create-vite` tsconfig, no `resolveJsonModule`) type-check with `tsc -b` and build with `vite build`. Without a `src/` folder, files go to `strata-ds/` (Phase 6: `strata/` was shadowed by `strata.json`).
- The built CSS from `tailwind.css` has no custom property whose value references itself (test parses the output), and in Playwright `bg-bg-surface` is `#FFFFFF` in light and `#101828` in dark.
- `tailwind.css` builds with Tailwind v4 and `bg-bg-surface` resolves to `var(--color-bg-surface)`; `tailwind.preset.cjs` builds with Tailwind v3 (tests run the Tailwind CLI on a one-line HTML fixture).

### Task 3.3 — `strata init`

**Files.** New `src/cli/commands/init.ts`, `src/cli/snippets.ts` (the per-framework "next step" text, loaded from `examples/` at build time so it matches the docs), tests.

**Work.** [01 §7.1](./01-architecture.md) and D10:

- One question (project id) when interactive; none with `--project`.
- Private-project flow: masked token prompt, `.env.local` with the right prefix, `.gitignore` entry.
- v2 `strata.json`: show the rewritten file and ask; `--yes` accepts.
- Script prefixing with a printed diff; `--no-scripts`.
- Optional `.vscode/extensions.json` and `.vscode/settings.json` for CSS variable completion (asked once; `--vscode` / `--no-vscode`).
- Runs `sync`.
- Prints the remaining edit for the detected framework: file path, the exact lines, and the "you should see" check.

**Task validation.**

- For each fixture app, `strata init --project <demo id> --yes` (mock CDN) produces `strata.json` equal to `{ "$schema": "./node_modules/@strata-ds/core/strata.schema.json", "projectId": "<demo id>" }`, the `src/strata/` files, and prefixed scripts.
- The printed snippet for each framework equals the corresponding file in `examples/` (test compares).
- Private flow (mock CDN returns `401` without token): `.env.local` contains `NEXT_PUBLIC_STRATA_SYNC_TOKEN=…` for Next, `VITE_STRATA_SYNC_TOKEN=…` for Vite; `.gitignore` contains `.env.local`; `strata.json` has `"private": true` and no token.
- v2 file is migrated to v3 keys with `--yes`; without `--yes` in non-interactive mode, the command exits 1 and says what it would change.
- Running `init` in `node_modules/` or a folder with no `package.json` exits 1 with a clear message.

### Task 3.4 — `strata doctor`

**Files.** New `src/cli/commands/doctor.ts`, `src/cli/checks/*.ts` (one per code), tests.

**Work.** Checks `S001`–`S012` ([01 §7.3](./01-architecture.md)). Each check returns `{ code, status: "pass" | "warn" | "fail", message, fix }`. Exit 1 on any fail. `--json` prints the array.

**Task validation.**

- For each code, a fixture app that triggers it, and a test that asserts the code, status and fix text.
- On a correctly set up fixture, every check passes.
- The message texts match the troubleshooting table in [04 §11](./04-docs-and-examples.md) (test reads both).

### Task 3.5 — Remove `postinstall`, add CI registration

**Files.** `package.json` (remove `scripts.postinstall`), delete `src/cli/postinstall.ts`, `src/cli/commands/sync.ts` (registration), tests.

**Work.** D11. After a successful `sync`, when `CI=true` and telemetry is enabled, `POST /v1/connect/{projectId}/register` with `{ sdkVersion, environment: "build", ci: <provider> }`, no hostname, 3-second timeout, errors ignored.

**Task validation.**

- `npm pack` then `npm install <tarball>` in a fixture app runs no lifecycle script (check `npm install --foreground-scripts` output).
- Tests: with `CI=true`, one register request with the expected body; without `CI`, none; with `telemetry.enabled: false`, none; a failing request does not change the exit code.

### Phase 3 validation

- In each fixture app (Next App Router, Next Pages, Vite TS, Vite JS, CRA), `npm install <tarball> && npx strata init --project <demo id>` followed by the printed edit gives a building app.
- `npx strata doctor` passes on each of them.
- `npm install` of the package makes no network calls (verified with the network disabled: install from the tarball succeeds).

---

## Phase 4 — Runtime: tokens, themes, no Chakra

Can start after Phase 2. Runs in parallel with Phase 3. Needs `test/fixtures/snapshot-v2.json` (Task 0.5).

### Task 4.1 — Snapshot reader and resolver

**Files.** New `src/runtime/snapshot.ts`, `src/runtime/resolve.ts`, tests. Replace the resolvers in `src/hook/useCardData.ts:24-53` and `src/registry/ComponentFactory.ts:138`.

**Work.** `readSnapshot` for 1.0 and 2.0 ([01 §5.1](./01-architecture.md)). `resolveToken(snapshot, name, themeId)` with per-theme values, `var()` chains, fallbacks inside `var(--x, y)`, cycle detection. The 2.x `DesignSystemData` view is derived from it.

**Task validation.**

- v2 fixture: `resolveToken(s, "color-bg-surface", "dark")` = `#101828`; `"light"` = `#FFFFFF`; `"brand-b"` falls back to the default value for a token with no `brand-b` value.
- A cycle (`a → b → a`) returns the raw value and warns once.
- v1 fixture: one theme `light`; every token resolves as `resolvedValue` did in 2.x (compare all tokens).
- `ComponentFactory` and `useCardData` tests (new) pass using the shared resolver.

### Task 4.2 — External store and sync engine

**Files.** New `src/runtime/store.ts`, `src/runtime/sync.ts`, `src/runtime/cache.ts`; `src/providers/StrataProvider.tsx` reduced to composition; tests with fake timers.

**Work.** Move fetch, ETag, validation, polling, visibility pause, backoff and cache out of the component ([01 §4](./01-architecture.md)). `useSyncExternalStore` with `getServerSnapshot`. 4xx handling with doctor codes.

**Task validation.**

- Fake-timer tests: polling interval; pause when `visibilityState` is `hidden` and immediate fetch on return; backoff doubles to 5 minutes on network errors and resets after success; `304` keeps data and sets status `idle`; `401`/`403`/`404` stop polling and call `onSyncError` once with `S002` or `S010`.
- Inline callback props do not restart polling (render the provider 10 times with new arrow functions; one interval).
- `StrataProvider.tsx` is under 120 lines.
- All Phase 2 provider tests still pass.

### Task 4.3 — `<style id="strata-tokens">` injection

**Files.** New `src/runtime/styles.ts` (`buildTokenCss`, `mountTokenStyle`), `src/providers/StrataProvider.tsx` (remove `setProperty` loop `:529-538`), tests.

**Work.** D6. One element at the start of `<head>`, updated in place, `sanitizeCssValue` applied. Honors `injectCssVars: false`.

**Task validation.**

- After render with the v2 fixture: exactly one `#strata-tokens` element, first child of `<head>`; `document.documentElement.getAttribute("style")` is null.
- With `data-theme="dark"` on `<html>`, `getComputedStyle(document.documentElement).getPropertyValue("--color-bg-surface")` resolves to the dark value (jsdom resolves custom properties set by stylesheets; if not, assert on the stylesheet rules via `document.styleSheets`).
- A sync that removes a token removes it from the element.
- The hostile fixture's bad values do not appear in the element.
- Output equals `tokens.css` generated by the CLI for the same snapshot (shared golden).

### Task 4.4 — Themes

**Files.** New `src/runtime/theme.ts`, `src/hooks/useStrataTheme.ts`, `src/providers/StrataThemeScript.tsx`, tests.

**Work.** [01 §5.3](./01-architecture.md). Stored choice, `"system"`, attribute name from config, `themes` list from the snapshot. `StrataThemeScript` renders an inline `<script>` (a constant string plus the JSON-encoded config values) that sets the attribute before paint.

**Task validation.**

- `setTheme("dark")` sets `data-theme="dark"` on `<html>` and stores it; a remount reads it back.
- `"system"` with `matchMedia` mocked dark sets `dark`; changing the mock updates it.
- `themes` from the v2 fixture is `["light", "dark", "brand-b"]`; from v1 it is `["light"]`.
- `StrataThemeScript` output, run in jsdom before React, sets the stored theme; its HTML is identical on server and client (render twice, compare).
- With `theme.attribute: "class"`, the class is set instead.

### Task 4.5 — Token helpers

**Files.** New `src/tokens/token.ts`, `src/hooks/useToken.ts`, `src/hooks/useTokens.ts`, exports in `src/index.ts` and `src/server.ts`, tests.

**Work.** `token(name, fallback?)`, `token.unsafe(name, fallback?)`, `useToken(name)`, `useTokens()` ([01 §5.4](./01-architecture.md)). Types come in Task 5.1; here they accept `string`.

**Task validation.**

- `token("space-2")` = `"var(--space-2)"`; `token("space-2", "8px")` = `"var(--space-2, 8px)"`.
- `useToken("color-bg-surface")` returns `#FFFFFF`, then `#101828` after `setTheme("dark")`, and re-renders only components that use it (render counter test).
- `token` works in a Node script importing `@strata-ds/core/server` (no DOM).

### Task 4.6 — Remove Chakra from core

**Files.** `src/providers/StrataProvider.tsx` (remove `ChakraProvider` and `extendTheme`), `package.json` (Chakra, Emotion, Framer Motion → optional peers), move `src/components/card-ui/*` to `src/chakra/` (Phase 6 finishes the entry), tests.

**Work.** D5. The provider renders only the context provider and children.

**Task validation.**

- `grep -rn "@chakra-ui\|@emotion\|framer-motion" src | grep -v "^src/chakra/"` returns nothing.
- `npm ls --omit=dev --omit=peer` in a fixture app that installs the tarball lists no Chakra, Emotion or Framer Motion.
- `size-limit` for `.` is ≤ 12 kB (D17).
- A fixture app with its own `ChakraProvider` and a custom theme color renders that color inside `<StrataProvider>` (test).

### Phase 4 validation

- With the v2 fixture served by the mock CDN, a fixture Vite app shows light colors, switches to dark and `brand-b` with `useStrataTheme`, and updates live when the mock CDN serves a changed snapshot, with no reload.
- No inline styles on `<html>`. No Chakra in the dependency tree.
- All 2.x behavior tests (Phase 2) still pass.

---

## Phase 5 — Autocompletion

Needs Phases 3 and 4.

### Task 5.1 — Contract copy and primary names

**Files.** New `src/contract/token-contract.v1.json`, `src/contract/token-contract.v1.sha256`, `scripts/sync-contract.ts`, generated `src/contract/names.ts`, `src/tokens/types.ts`, `test/types/token.test-d.ts`, `.github/workflows/contract-drift.yml` (scheduled, daily).

**Work.** D7. `sync-contract.ts` copies `charisol-design-system-be/contracts/token-contract/v1.json` (path argument) and writes the hash. A build step writes `names.ts` with `export type PrimaryTokenName = ...` and a `PRIMARY_TOKEN_NAMES` array. Registries and `TokenName`, `ThemeName`, `ComponentName` per [01 §6.1](./01-architecture.md). Type `token`, `useToken`, `setTheme`.

**Task validation.**

- Type tests: `token("color-bg-surface")` compiles; `token("color-bg-surfce")` is an error (`@ts-expect-error`); `token.unsafe("anything")` compiles; `setTheme("dark")` compiles, `setTheme("darkk")` errors.
- `PRIMARY_TOKEN_NAMES.length === 120`.
- A unit test recomputes the sha256 of the JSON copy and compares it with the `.sha256` file.
- The scheduled job compares the hash with `GET /v1/token-contract` and opens an issue on mismatch (dry run recorded in the PR).
- If token-contract-v1 Phase 0 has not merged the contract yet, the task uses the [04](../token-contract-v1/04-primary-token-contract.md) table and is re-run when it merges. Record which source was used.

### Task 5.2 — Generated `strata-env.d.ts`

**Files.** `src/cli/generate/dts.ts`, golden files, `test/types/augmentation.test-d.ts` (uses a fixture `strata-env.d.ts`).

**Work.** [01 §6.2](./01-architecture.md). Descriptions as JSDoc (escaped `*/`), deprecated aliases with `@deprecated Use <name>.`, components with tag and variants from the component definition, custom themes.

**Task validation.**

- Golden test for the v2 fixture.
- Type tests with the fixture augmentation: `token("color-hero-gradient-end")` compiles; `token("color-bg-canvas")` compiles and is marked deprecated (checked by running `tsc` with a lint rule, or by asserting the JSDoc tag in the generated file); `setTheme("brand-b")` compiles; `useComponents().Button` has `variant?: "primary" | "secondary"`.
- A description containing `*/` does not break the file (`tsc` passes).
- Manual check in VS Code: in a `.tsx` file and a `.jsx` file of the Vite fixture, typing `token("color-` lists primary and secondary names with descriptions on hover. Screenshots in the PR.

### Task 5.3 — Typed components

**Files.** `src/hooks/useComponents.ts`, `src/hooks/useComponent.ts`, new `src/components/StrataComponent.tsx` (replaces `DynamicComponent`, which stays as an alias), `src/registry/ComponentRegistry.ts`, tests.

**Work.** `useComponents()` returns an object typed by `StrataComponents`. Missing components render `fallback` (prop on the provider, default `null`) instead of `undefined`, and warn once in development with the list of available names. `useComponent(name)` and `<StrataComponent name>` typed by `ComponentName`.

**Task validation.**

- Type tests as in Task 5.2.
- Runtime: `const { Missing } = useComponents(); <Missing />` renders nothing and warns once with available names; no crash.
- `useComponent("button")` still finds `Button` (2.x PascalCase fallback kept).

### Task 5.4 — Tailwind and CSS completion

**Files.** `src/cli/generate/tailwind.ts`, `src/cli/commands/init.ts` (VS Code files), docs in Phase 7.

**Work.** Confirm Tailwind IntelliSense completes classes from the generated files. Utility names follow the contract names (`bg-bg-surface`, `text-text-primary`, `p-2`, `rounded-md`), the same mapping as token-contract-v1 Task 5.1, so the SDK's Tailwind files and the CDN's Tailwind files produce the same classes.

**Task validation.**

- Manual check in VS Code with Tailwind IntelliSense in the `existing-next-tailwind-v4` fixture: `bg-bg-` lists the background tokens with color swatches. Screenshot in the PR.
- With the CSS variables extension and the `.vscode/settings.json` from `init`, `var(--color-` in a `.css` file lists the tokens. Screenshot in the PR.

### Phase 5 validation

- In a new Vite TS app after `strata init`, without any other setup, `token("` autocompletes all primary and project tokens, `useComponents().` autocompletes the project's components, and a misspelled token fails `tsc`.
- The same works in a JavaScript Vite app (completion, no type error).
- Tailwind class completion works in the Tailwind fixture.

---

## Phase 6 — Chakra adapter and existing-app compatibility

Needs Phase 4.

### Task 6.1 — `@strata-ds/core/chakra`

**Files.** New `src/chakra.ts` (entry), `src/chakra/StrataChakraProvider.tsx`, `src/chakra/toChakraTheme.ts`, `src/chakra/Card.tsx`, `src/chakra/DefaultCard.tsx`, `rollup.config.js`, tests.

**Work.** `toChakraTheme(snapshot)` reads contract names first (`font-family-base`, `space-N`, `radius-*`, `font-size-*`, `shadow-*`) and the 2.x names as fallbacks (00 §6 table), with values as `var(--…)` so themes work. `StrataChakraProvider` = `ChakraProvider` with `extendTheme(appTheme ?? {}, toChakraTheme(snapshot))`, so an app's own Chakra theme is extended, not replaced. `Card`, `DefaultCard` re-exported from `.` with a deprecation warning pointing at `/chakra` (removed in 4.0).

**Task validation.**

- Test: `toChakraTheme(v2 fixture).space[2]` = `"var(--space-2)"`; with the legacy-names fixture it is `"var(--spacing-2)"`.
- Test: an app theme with `colors.brand.500 = "#ff0000"` keeps that value under `StrataChakraProvider`.
- Importing `@strata-ds/core` (not `/chakra`) in a fixture app without Chakra installed builds.
- Importing `@strata-ds/core/chakra` without Chakra installed gives the bundler's "cannot resolve @chakra-ui/react" error, and the docs say to install it.

### Task 6.2 — Existing-app compatibility fixtures

**Files.** `test/fixtures/apps/{existing-chakra-v2,existing-chakra-v3,existing-mui,existing-tailwind-v3,existing-next-themes,existing-css-modules}`, `e2e/compat.spec.ts`.

**Work.** For each, a small app that already has its own styling and a page using it. Add Strata following the "existing app" docs. Playwright asserts:

- the app's own styles are unchanged (screenshot diff of a region that does not use Strata, threshold 0)
- the Strata-styled element has the Strata values
- no console errors

For `existing-next-themes`: Strata reads the same `data-theme` attribute; toggling with `next-themes` switches Strata tokens; `useStrataTheme` is not used.

**Task validation.** All six pass in CI. Any failure is fixed in the SDK, or documented as a known limitation with a workaround in `docs/existing-app.md`.

### Phase 6 validation

- No fixture app changes appearance in areas that do not use Strata after adding it.
- 2.x apps that relied on Chakra theme keys work by switching to `StrataChakraProvider`, shown by the `existing-chakra-v2` fixture using a 2.x-era component.

---

## Phase 7 — Examples and tested documentation

Needs Phases 5 and 6. The target texts are in [04-docs-and-examples.md](./04-docs-and-examples.md).

### Task 7.1 — Example apps

**Files.** `examples/vite-react-ts`, `examples/next-app-router`, `examples/next-pages-router`, `examples/javascript-vite`, `examples/existing-next-tailwind-v4`, `examples/existing-tailwind-v3`, `examples/existing-css-modules`, `examples/existing-next-themes`, `examples/existing-vite-chakra`, `examples/private-project` (the `existing-*` ones grow out of the Task 6.2 fixtures), each with `README.md` (three lines: what it shows, `npm install`, `npm run dev`). Root `examples/README.md`.

**Work.**

- Each example is the smallest app that shows the documented setup, using the demo project id (D14), with committed `src/strata/` output.
- Each example's page shows: a heading in `font-family-base`, a card using `color-bg-surface`, `space-4`, `radius-lg`, `shadow-sm`, a button from `useComponents()`, a theme toggle, and a status line from `useStrata()`.
- Examples depend on `"@strata-ds/core": "file:../.."` for local development; CI installs the packed tarball instead.
- `private-project` uses a test private project; its token comes from a CI secret, and the example's README explains `.env.local`.

**Task validation.**

- Every example builds in CI against the tarball.
- `grep -rn "YOUR_\|PROJECT_ID\|<project-id>\|xxx" examples docs README.md` returns nothing.
- Every example passes `npx strata doctor`.

### Task 7.2 — End-to-end tests

**Files.** `e2e/mock-cdn.ts`, `e2e/examples.spec.ts`, `playwright.config.ts`, CI job.

**Work.** A local HTTP server that serves fixture snapshots with ETags and can be told to change content. For each example, Playwright:

1. Loads the page with JavaScript disabled: the card background equals the light `color-bg-surface` (from `tokens.css`).
2. Loads with JavaScript: no console errors, no hydration warnings, `#strata-tokens` exists.
3. Clicks the theme toggle: background becomes the dark value; reload keeps dark; no flash (screenshot at first paint for Next examples, using `StrataThemeScript`).
4. Mock CDN switches to a snapshot with a different `color-action-primary`: the button changes within `pollInterval` + 1 s, without reload.
5. Mock CDN goes down, page reloads: last-known values still show.

A separate nightly job runs steps 2 and 3 against the real CDN and the demo project.

**Task validation.** All steps pass for every example in CI. The nightly job passes for three consecutive nights before Phase 8.

### Task 7.3 — README rewrite

**Files.** `README.md`.

**Work.** Replace with the text in [04 §1](./04-docs-and-examples.md). Under 200 lines. Code blocks carry `<!-- example: ... -->` markers. Everything else moves to `docs/`.

**Task validation.**

- `npm run check:docs` passes.
- Line count ≤ 200.
- The README renders correctly on npmjs.com (check the `next` tag page after the first beta).

### Task 7.4 — `docs/` pages

**Files.** `docs/new-app.md`, `docs/existing-app.md`, `docs/tokens.md`, `docs/themes.md`, `docs/components.md`, `docs/private-projects.md`, `docs/offline.md`, `docs/strata-json.md`, `docs/cli.md`, `docs/troubleshooting.md`, `docs/api.md`, `docs/agents.md`, and `files` in `package.json` includes `docs/`.

**Work.** Texts in [04 §2–§11](./04-docs-and-examples.md). `docs/strata-json.md` is generated from `src/config/schema.ts` (descriptions, defaults, examples). `docs/api.md` is generated from the TSDoc comments with `typedoc --plugin typedoc-plugin-markdown`. `docs/agents.md` is a short page an AI coding agent can follow: one command (`npx strata init --project <id> --yes`), then the edit for the detected framework, then `npx strata doctor --json`.

Every page follows the same template:

1. What you get (one sentence)
2. Steps, numbered, each with one code block and a "You should see" line
3. Verify (a command or a devtools check with the exact expected value)
4. If it does not work (links to troubleshooting codes)

**Task validation.**

- `check:docs` passes for all pages.
- `docs/strata-json.md` and `docs/api.md` are regenerated in CI and the job fails if the committed copies differ.
- Every page has a "You should see" line for every step (lint rule in `check-docs.ts`).

### Task 7.5 — `scripts/check-docs.ts`

**Files.** New `scripts/check-docs.ts`, `package.json` script `check:docs`, CI step. (Built before Tasks 7.3 and 7.4 so they can use it; listed here for reading order.)

**Work.** D13 rules: marked blocks equal their files (whole file, or a `#region name` marked range in the file); unmarked blocks allowed only for one-line shell commands; no placeholders; relative links resolve; every step heading in `docs/*.md` is followed by a "You should see" line.

**Task validation.** Tests with small markdown fixtures for each rule: each violation is reported with file and line; a clean file passes.

### Task 7.6 — Migration guide

**Files.** New `MIGRATION-v3.md` (linked from README and CHANGELOG).

**Work.** Text in [04 §10](./04-docs-and-examples.md): one table of prop → `strata.json` key, the Chakra change, `postinstall` removal, the `strata.json` v2 → v3 key table, `npx strata init` upgrading an existing v2 file, and what `strata doctor` reports.

**Task validation.** Two internal 2.x apps follow it to 3.0.0-beta, and the time and any missing step are recorded and fixed in the guide.

### Phase 7 validation

- Fresh-developer test (repeat of Task 0.6) with two different developers, each doing a new Vite app, a new Next.js app, and an existing internal app, using only the README and `docs/`:
  - each new app reaches a Strata-styled page with theme toggle in **under 5 minutes**
  - each existing app in **under 10 minutes**
  - no step needs help from the Strata team
  - times and blockers are recorded next to the Task 0.6 baseline; any blocker is fixed and the step re-tested
- An AI coding agent given only `docs/agents.md` and a project id sets up the `vite-react-ts` starter and the `existing-next-tailwind-v4` app, ending with `strata doctor` passing. Logs attached.
- CI: examples build, e2e passes, `check:docs` passes.

---

## Phase 8 — Release 3.0.0

### Task 8.1 — Beta

**Work.** `changeset pre enter next`, publish `3.0.0-beta.0`. Announce to internal teams with the migration guide.

**Task validation.** `npm view @strata-ds/core dist-tags` shows `next: 3.0.0-beta.0` and `latest` unchanged. Every example installs `@strata-ds/core@next` from the registry and passes e2e.

### Task 8.2 — Dogfood

**Work.** Two internal apps (one Next.js, one Vite) run the beta in production for one week. Watch heartbeats (version, error rates from `onSyncError` if the app reports them) and bundle size.

**Task validation.**

- Both apps live for 7 days with no Strata-related incident.
- Bundle size of each app drops by at least the Chakra/Emotion/Framer Motion size, unless the app uses them itself (record before and after).
- Heartbeats from both apps show `3.0.0-beta.*`.

### Task 8.3 — General release

**Work.** `changeset pre exit`, publish `3.0.0`. Publish `strata.schema.json` at `https://strata.charisol.io/schema/strata.json`. Update `CHANGELOG.md`.

**Task validation.** `latest` is `3.0.0`. The schema URL returns the same bytes as the package file.

### Task 8.4 — Strata app updates

**Files.** `fe/util/handoff.ts` (`buildSnippet`, `buildDeveloperBrief`), `fe/__tests__/util.handoff.test.ts`, token-contract-v1 Phase 7 `react-sdk` quick start (`fe/lib/quickstarts.ts`), the docs page React tab (`fe/components/docs/DocsTabsContent.tsx`).

**Work.**

- `buildSnippet` returns the three-step setup: `npm install @strata-ds/core`, `npx strata init --project <id>`, and the provider edit for the chosen framework (Next.js App Router by default, Vite as a second tab). No token in source: for private projects, a line that says to put the token in `.env.local`, and the env-variable form of the prop.
- `buildDeveloperBrief` says: run the one command, then follow what it prints.
- The `react-sdk` quick start in token-contract-v1 Task 7.1 uses the same steps (two copyable blocks: the commands, then the provider edit).
- The React docs tab links to the package README sections.

**Task validation.**

- `fe` tests: snippet for a public project contains the project id once (in the `init` command) and no `snapshotCdnBase`, `syncEnabled` or `syncToken="`; snippet for a private project contains `STRATA_SYNC_TOKEN` and no token value.
- The snippet's provider code equals `examples/next-app-router/app/layout.tsx` (a test in `fe` imports a copy synced by script, or compares against the published README section).

### Task 8.5 — Notify users

**Work.** Email owners of connected apps on 2.x (Task 0.4 list): what 3.0 changes, that 2.x props keep working, the migration guide, and the one breaking change (Chakra). Update the Strata changelog page.

**Task validation.** Sent; the list of recipients' app count is recorded. Two weeks after release, the share of heartbeats on 3.x is recorded.

### Phase 8 validation

- `3.0.0` is `latest`. The Handoff page in the Strata app generates the new setup.
- The two dogfood apps are on `3.0.0`.
- No open issue labeled `regression` against 3.0.0 for 7 days after release, or each one fixed in a patch.

---

## Done when

- `strata.json` with only `projectId` configures a project. The provider gets everything else from it, and the CDN URL never appears in user code.
- `npm install @strata-ds/core && npx strata init` plus one printed edit sets up a new or existing Next.js, Vite or CRA app. `npx strata doctor` explains anything that is wrong, with a fix.
- Every code block in the README and `docs/` is a file in `examples/` that CI builds and tests in a browser. Copying any of them gives a working result with no edits.
- Token names, component names, theme names and `strata.json` fields autocomplete in the editor; a misspelled token fails `tsc`.
- The SDK works in the Next.js App Router without `"use client"` in the user's layout, has no hydration warnings, does not depend on Chakra, does not override the host app's styles, makes no network calls on install, and supports themes from token-contract-v1.
- A developer new to Strata sets up a new app in under 5 minutes and an existing app in under 10, measured.

## Later (not in this plan)

- `strata init --write-provider`: codemod that applies the provider edit (D10).
- `npm create strata@latest`: starter template package.
- Vite and Next.js plugins that run `strata sync` in watch mode during development, so changes in Strata update `snapshot.json` and types without restarting.
- Server-side fetch of the snapshot in Next.js (`fetch` with `revalidate`) so production pages render the newest tokens without the committed snapshot.
- React Native support (tokens only).
