# Phases 3 and 4 summary

Recorded 2026-11-13. Working tree of `strata-react` on top of `9e4031f` (Phase 2), not yet committed. Changesets: two `major` (CLI, runtime).

The two phases share code (snapshot reader, resolver, sanitizer, CSS builder), so they were built together in this order: shared runtime core → CLI → provider rework.

| Task | Status |
| :--- | :--- |
| 3.1 CLI skeleton and detection | Done |
| 3.2 `strata sync` and generators | Done |
| 3.3 `strata init` | Done (snippets live in `src/cli/snippets.ts` until Phase 7 creates `examples/`) |
| 3.4 `strata doctor` | Done (troubleshooting docs generated from it in Phase 7) |
| 3.5 Remove `postinstall`, CI registration | Done |
| 4.1 Snapshot reader and resolver | Done |
| 4.2 Store and sync engine | Done |
| 4.3 `<style id="strata-tokens">` | Done |
| 4.4 Themes | Done |
| 4.5 Token helpers | Done (typed names in Phase 5) |
| 4.6 Chakra out of core | Done; `@strata-ds/core/chakra` added now rather than in Phase 6 |

Checks: lint 0 errors · typecheck · 265 unit/React/CLI tests (19 files) · 42 package tests · real Tailwind v3 and v4 builds of the generated files · publint clean · attw green for `.`, `./server`, `./chakra` · size: typical app 9.59 kB (budget 12 kB), every export 14.35 kB, `/server` 3.11 kB · Next.js fixture builds (both routes) with no Chakra/Emotion/Framer installed · a fresh Vite 7 + React 19 + TS app builds after `npx strata init` and the printed edit, and `strata doctor` passes.

## Decisions made while implementing

1. **`syncToken` in `strata.json` blocks `sync`** (not "used with a warning" as 01 §2 said). The generated `index.js` imports `strata.json`, so a token in it would make `defineStrata` throw inside the app. `strata init` migrates it to `.env.local`. Architecture doc updated.
2. **Generated `index.js` imports `defineStrata` from `@strata-ds/core/server`**, not `.`. It then works in server components, Node and tests without loading React. Architecture doc updated.
3. **2.x CLI usage keeps working**: `strata run` / `strata snapshot` (renamed notice), the 2.x flags (`--project-id`, `--cdn-base`, `--output`, `--output-css`, `--variables-only`, `--sync-token`) with an `S012` warning, flags-only mode without `strata.json`, and `output`/`outputCss` from a 2.x `strata.json` are still written. No `--token` flag was added (shell history).
4. **4xx from the CDN fails `sync`** (exit 1) even when a snapshot exists; only network errors and 5xx fall back to the committed snapshot. A wrong id or token should be loud.
5. **`init` drops `variablesOnly` when migrating a v2 file** (with a note) instead of turning it into `components: false`. 2.x wrote `variablesOnly: true` by default, and it never affected the running app. The normalizer still maps it faithfully for files that aren't migrated.
6. **Init snippet import path**: `@/…` when a `"@/*"` alias in `tsconfig`/`jsconfig` covers the output folder, otherwise relative. The "check" line uses a real token and value from the synced snapshot.
7. **Component types follow what renders.** The tag inference from `ComponentFactory` moved to `src/utils/component-tag.ts` and is used by both the factory and the type generator, after `normalizeComponentNode` (real snapshots use the `props`/`nodes` format). The name conversion moved to `src/utils/component-name.ts` for the same reason.
8. **Sanitizer allows `;` and `<` inside `url(data:…)`**, but not `</`, backslashes or line breaks there, and only `https:`/`data:` schemes. Also rejects `/*` comments and anything that could end the declaration, rule or `<style>` element.
9. **Empty token values are left out of CSS** (2.x `setProperty("--x", "")` removed them too).
10. **Theme blocks list only what changes**, so a token without a value for a theme falls back to the default (D3).
11. **The provider leaves `<html>` alone unless Strata owns the choice** (a stored choice, `followSystem`, or a `theme.default` other than the snapshot's default). An attribute set by another tool (next-themes) is read, not overwritten.
12. **Sync engine uses a `setTimeout` chain** (next poll after the previous finishes), not `setInterval`, for backoff and to avoid overlapping requests. Phase 2 interval tests still pass unchanged.
13. **Cache vs generated snapshot**: with `config`, a cached copy newer than the snapshot's `_meta.publishedAt` is applied after mount; with `initialData` props, the 2.2 rule (props always win) is kept.
14. **`@strata-ds/core/chakra` now, not in Phase 6.** Leaving `Card` in `.` would have kept Chakra as a hard import. The entry has `StrataChakraProvider` (2.x theme keys, values as `var(--…)`, contract → baseline → 2.x names, the app's theme applied last), `toChakraTheme`, `Card`, `DefaultCard`. Phase 6 adds the compatibility fixtures.
15. **Size budget measures a typical import**, not `import *`. `useCardData` (10.7 kB minified) is still exported from `.` but tree-shaken when unused (`sideEffects: false`). Three budgets in `.size-limit.json`.
16. **New hooks in `src/hook/`** (the existing folder), not a new `src/hooks/`.
17. **Babel targets**: the CLI is built for Node 18; the library keeps the Phase 2 ES-module targets.

## What was built

### Shared runtime core
`src/runtime/{snapshot,resolve,sanitize,styles}.ts`. One model for snapshot schema 1.0 and 2.0; per-theme resolution with fallbacks, chains, `var(--x, y)` and cycle detection; the CSS builder used by both `tokens.css` and the runtime `<style>`. `ComponentFactory` and `useCardData` now use the shared resolver (fixes the 2.x `"8px" + "px"` → `"8pxpx"` bug in the factory). Against the real v1 snapshot, every token resolves like the backend's `resolvedValue` except `--padding`, where the backend wrote `"1pxrem"` (backend bug, recorded in the test).

### CLI (`src/cli/`)
`index.ts` (bin) → `run.ts` (`util.parseArgs`, strict flags, `--json`) → `commands/{init,sync,doctor}.ts`. `detect.ts`, `env.ts` (dotenv parser, token variables), `project.ts`, `register.ts`, `snippets.ts`, `generate/{entry,dts,tailwind,header}.ts`. Fully injectable `CliIO`, so tests call `runCli` directly.

Tests (`test/cli/`, fixture apps in `test/fixtures/apps/{next-app,next-pages,vite-ts,vite-js,cra,plain}`): detection for every fixture; sync golden files for v1 (Tailwind v3) and v2 (Tailwind v4) in `test/fixtures/generated/`; dark/brand-b blocks parse with postcss; idempotent second run with `If-None-Match`; `--check`; `--offline`; network fallback; 404/401; hostile values; token from `.env.local`; private without token; 2.x flags and outputs; CI registration (body, no hostname, not outside CI, not with telemetry off, failure ignored). Init for all five frameworks (strata.json exactly `{ $schema, projectId }`, files, scripts, `nextStep`), jsconfig for JS apps, `--no-scripts`, idempotent prefix, `--vscode`, interactive id prompt, private flow for Next and Vite (`.env.local` prefix, `.gitignore`, `private: true`, no token in strata.json), v2 migration with and without `--yes`, project switch, node_modules, no package.json. Doctor: passes on a correctly set up app; S001, S002, S003, S004, S005, S006, S007, S008, S009, S010, S011, S012 each triggered by a fixture with the expected status and fix; `--offline`. Real Tailwind builds (`test/cli/tailwind-build.test.ts`): v4 output has `bg-bg-surface`, `p-2 → var(--space-2)`, `rounded-md`, `font-base`, no custom property defined as itself, and the unlayered `[data-theme="dark"]` override intact; v3 preset gives `bg-brand-primary`, `p-base`.

Live check against `snapshot.strata.charisol.io` with `019d3ce8…`: init, sync and doctor work end to end.

### Provider (Phase 4)
`StrataProvider.tsx` (74 lines) creates the store and calls `useProviderRuntime` (cache, sync engine, `<style>`, themes, deprecation warnings, telemetry). `context.ts` keeps `useStrata()` with every 2.x field (plus `snapshotUrl`). New: `useStrataTheme`, `useToken`, `useTokens`, `token` (also from `/server`), `StrataThemeScript` (no `"use client"`, same HTML on server and client, `</` escaped). `StrataDebug` now shows the real snapshot URL (2.x printed a doubled `/snapshots/` for some bases).

Tests: sync engine (interval, hidden-tab pause and resume, ×2 backoff to 5 min and reset, 304, 401/403/404 stop with `S010`/`S002`, inline callbacks don't restart polling, provider < 120 lines); `<style>` (one element, first in `<head>`, no inline styles, light/dark rules, identical to the CLI's `tokens.css`, in-place update, removed tokens disappear, hostile values left out, `injectCssVars={false}`, removed on unmount); themes (lists, `setTheme` + storage + remount, `"system"` and its changes, `class` attribute, next-themes left alone, `theme.default: "dark"`, `StrataThemeScript` same HTML and applies before React); token helpers (`token`, `/server`, `useToken` re-renders only when its value changes, `useTokens`); Chakra (app's ChakraProvider untouched, `StrataChakraProvider` extends it, contract/baseline names). All Phase 1 and 2 tests pass unchanged.

## Still to do (not in these phases, or needs people)

- **README and docs** still describe 2.x setup (`npx strata init` with seven questions, `postinstall`, `Card` from `.`). Phase 7 rewrites them; don't release 3.0 before that.
- **Typed names** (`token("…")` checked, typed `useComponents()`) are Phase 5. The registries and `StrataComponentProps` exist and `strata-env.d.ts` fills them.
- **Browser e2e** (Phase 4 validation's Vite app with a mock CDN) is Phase 7.2 with Playwright. Here it's covered with jsdom tests plus a real `vite build`.
- **Phase 3 validation in every framework with a real build**: done for Vite (fresh app) and Next.js App Router (fixture). Pages Router and CRA have CLI tests but no real build yet.
- **Private projects in the browser** still blocked by the CDN's CORS (Phase 0 items C/D).
