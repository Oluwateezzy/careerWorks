# Phases 7 and 8 summary

Recorded 2026-11-15. Working tree of `strata-react` on top of `f08dddf` (themes removed, ramp tokens), not committed. Phase 7 had been started (README, five docs pages, `examples/`, `scripts/check-docs.ts`, `scripts/write-examples.mjs`); this pass validated that work against the current SDK and completed it.

Changesets added: `live-sync-layers` (patch).

## Phase 7 status

| Task | Status |
| :--- | :--- |
| 7.1 Example apps | Done. All 10 build against the packed tarball, and `strata doctor` passes in each. The theme toggle was dropped from the page contents (D22). |
| 7.2 End-to-end tests | Done: `e2e/examples.spec.ts`, 30 tests, all passing. Step 3 (theme toggle) dropped. The nightly real-CDN job is blocked: the demo project isn't published (see "Blocked"). |
| 7.3 README rewrite | Done: 139 lines, Themes row removed, `check:docs` passes. npm rendering gets checked on the first beta. |
| 7.4 `docs/` pages | Done. `themes.md` removed. Added `private-projects`, `offline`, `cli`, `troubleshooting`, `agents`, and the generated `strata-json` and `api`. `docs/` is in `files`. |
| 7.5 `scripts/check-docs.ts` | Done. Three bugs fixed (below). Runs in CI as `check:docs`, together with the check that generated docs are current. |
| 7.6 Migration guide | Done: `MIGRATION-v3.md`. The two internal app trials need people. |
| Phase 7 validation | Automated parts pass. The fresh-developer test (two people) and the AI agent test with `docs/agents.md` need people. |

## Found while validating

1. **Live sync never reached the screen in documented setups (fixed; D18).**
   - The runtime `<style id="strata-tokens">` is first in `<head>`, and the app's CSS bundle, which contains `tokens.css`, came after it with the same selector, so it won.
   - Earlier tests didn't catch it because both stylesheets held identical values. The new example e2e (publish on a mock CDN, expect the page to change) did.
   - Fix: cascade layers (`strata.snapshot` for `tokens.css`, `strata.live` for the runtime), and a single `@theme inline reference` block for Tailwind v4.
   - Side effects, both measured: the app's own variables win wherever `tokens.css` is imported, and importing `tokens.css` alone leaves a Tailwind v4 app's classes identical.
2. **Leftover theme content** in the started docs: `docs/themes.md`, the README Themes row, a link from `new-app.md`, and a long dark-mode step in `existing-app.md`.
   - `themes.md` and the README row are removed.
   - The existing-app step is now one short note: Strata never touches `data-theme`, so an app's own toggle keeps working.
   - The `existing-next-themes` example stays, as proof of that.
   - The note also corrects "a `theme` key is a 2.x leftover": the key only existed in a pre-release 3.0.
3. **Stale names in the docs:** `color-gray-900` and `color-brand-500` don't exist in the ramp contract. Replaced with ramp steps, and `tokens.md` now explains ramps.
4. **Wrong Tailwind claim in `existing-app.md`** ("Strata does not override utilities Tailwind already defines"). Measured with the compat apps:
   - Colors no longer collide (the ramps have their own names).
   - `rounded-sm/md/lg`, `shadow-sm/md` and `text-lg/xl` take Strata's values once Strata's Tailwind file is imported. The guide now says exactly that.
5. **`check-docs.ts` bugs:**
   - it crashed (`matchAll` with a non-global regex);
   - heading anchors were collapsed (`step-1-install` instead of GitHub's `step-1--install`);
   - `YOUR_PROJECT_ID` was reported twice.
   - Its 8 fixture tests now pass.
6. **Schema:** `outDir` still said the default without `src/` is `strata`. Fixed to `strata-ds`, and the schema regenerated.
7. **Undocumented exports:** 15 public exports had no doc comment, so `api.md` said "No description". All are documented now.

## Decisions

1. **`api.md` is generated with the TypeScript compiler API, not typedoc.** typedoc's markdown output was 4,042 lines, mostly React class internals from `StrataErrorBoundary`. `scripts/build-docs.ts` lists every export of the three entry points, with its signature and comment (343 lines). The `typedoc` and `typedoc-plugin-markdown` dev dependencies were removed.
2. **Example e2e copies each example outside the repo** (`$TMPDIR/strata-examples-e2e`), so nothing resolves from the SDK's own `node_modules`.
   - `@strata-ds/core` points at the tarball instead of `file:../..`.
   - `strata.json` points at the mock CDN with `live: true` and `pollInterval: 2000`.
   - The private example gets a private project id and a token in `.env.local`, which the mock enforces.
3. **The examples run on a mock CDN**, because the demo project isn't published (see "Blocked").
4. **Separate Playwright configs:** `playwright.config.ts` runs compat, `playwright.examples.config.ts` runs the examples. CI has a job for each.
5. **The schema is copied to the Strata app** at `charisol-design-system-fe/public/schema/strata.json` (the schema's `$id` URL). It needs refreshing from the package at the 3.0.0 release so the bytes match (Task 8.3).

## Checks

- Lint: 0 errors. Typecheck. 297 unit/React/CLI tests. 43 package tests.
- `check:docs` (D13 rules, plus generated docs current). `check:schema`, `check:contract`.
- publint clean, attw green.
- Size: typical app 8.76 kB, every export 13.53 kB, `/server` 3.06 kB.
- Compat e2e 16/16. Tailwind "unchanged" tests are still expected failures when Strata's Tailwind file is imported.
- Example e2e 30/30.
- Strata app (fe): quick start and handoff tests 52/52.

## Phase 8 status

| Task | Status |
| :--- | :--- |
| 8.1 Beta | Ready, not run: publishing is outward-facing. The release-gate blockers below should be cleared first. |
| 8.2 Dogfood | Needs two internal apps and a week. |
| 8.3 General release | After 8.2. Re-copy `strata.schema.json` to fe `public/schema/strata.json` at release. |
| 8.4 Strata app updates | Already done in fe before this pass: the React SDK quick start uses `npm install` + `npx strata init`, and the brief never contains a token. This pass fixed the folder note (`src/strata/` or `strata-ds/`). Not committed in fe. |
| 8.5 Notify users | Needs the Task 0.4 owner list, after release. |

## Blocked: needs the backend before release

1. **The demo project `01a1b1a5…` isn't published**: the CDN answers 403. Every README and docs command, and `npm run dev` in every example (which runs `strata sync`), fails for a real user until it is published with contract-shaped content. The examples' committed `snapshot.json` is what it should contain.
2. **The CDN sends no CORS headers for `Authorization`**, so private projects can't live-sync in the browser. `docs/private-projects.md` documents it and suggests `"live": false` until the CDN is fixed.
3. **`GET /v1/token-contract` isn't deployed**, so the drift job reports "could not check".

## Still open from Phase 6

The scale-name overlap with Tailwind (`rounded-md`, `shadow-md`, `text-lg`) when Strata's Tailwind file is imported. It's narrower than in Phase 6: the colors were fixed by the ramp contract, and `tokens.css` alone no longer changes anything. It's documented in `existing-app.md`. Fixing it fully means renaming those contract tokens or not mapping them.
