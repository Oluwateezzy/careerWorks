# Phases 5 and 6 summary

Recorded 2026-11-13. Working tree of `strata-react` on top of `9de4414` (Phases 3–4), not yet committed. Changesets: `typed-names` (minor), `existing-app-fixes` (patch).

| Task | Status |
| :--- | :--- |
| 5.1 Contract copy and primary names | Done. Source: backend `contracts/token-contract/v1.json` at commit `b0b785e` (see decision 1) |
| 5.2 Generated `strata-env.d.ts` | Done. Descriptions don't appear in string completions (TypeScript limitation, decision 4) |
| 5.3 Typed components | Done |
| 5.4 Tailwind and CSS completion | Done in code. The VS Code screenshots are a manual step (below) |
| 6.1 `@strata-ds/core/chakra` | Done (the entry was added in Phase 4; tests added here) |
| 6.2 Existing-app compatibility fixtures | Done: 7 apps. **Tailwind v3 and v4 fail on a real conflict that needs a decision** (below) |

**Checks.**
- Lint: 0 errors. Typecheck, including the new `test:types`. `check:schema` and `check:contract`.
- Tests: 291 unit/React/CLI tests (23 files) and 45 package tests (adds compiling a consumer against the packed tarball under `bundler`, `node16` and `node10`).
- Playwright: 16 tests, stable over repeated runs (32/32). The two Tailwind "unchanged" tests are marked as expected failures.
- Package: publint clean; attw green for `.`, `./server` and `./chakra`.
- Size: typical app 9.89 kB (budget 12 kB), every export 14.65 kB (15 kB), `/server` 3.11 kB.

## Phase 5 validation

- **Fresh Vite + React 19 + TS app** (`npm create vite`, then the tarball, `npx strata init --project 019d3ce8… --yes` against the live CDN, and the printed edit):
  - `tsc -b` passes with `token("spacing-base")`, `useToken("color-brand-primary")`, `useComponents().ButtonPrimary` and `setTheme("dark")`.
  - `token("spacing-bse")` fails with `Argument of type '"spacing-bse"' is not assignable to parameter of type 'TokenName'`.
  - A misspelled component fails and lists the six real ones.
  - `vite build` passes, and `strata doctor` reports everything good.
- **Fresh Vite JS app** (TypeScript language service, the same engine VS Code uses): `token("` offers 138 names (contract plus project), `useComponents().` lists the 6 components, and a typo is not an error in `.jsx`.
- **Tailwind class completion** in an editor is the manual step that's left (needs VS Code with Tailwind IntelliSense, screenshot). The generated files are the ones the real Tailwind v3/v4 builds and the compat apps use.

## Phase 6 validation

| App | Own UI unchanged after adding Strata | Strata elements have Strata values | Console |
| :--- | :--- | :--- | :--- |
| existing-chakra-v2 (Chakra 2, framer-motion 11) | ✅ pixel-identical | ✅ | clean |
| existing-chakra-v2, 2.x-era page with `StrataChakraProvider` | n/a | ✅ Chakra keys `bg="color-action-primary"`, `p={2}`, `borderRadius="md"` give Strata values; `DefaultCard` renders | clean |
| existing-chakra-v3 | ✅ | ✅ | clean |
| existing-mui | ✅ | ✅ | clean |
| existing-css-modules (defines its own `--space-2`, `--radius-md`) | ✅. The app's own values win because `tokens.css` is imported first | ✅ | clean |
| existing-next-themes (Next 15, App Router) | ✅ in light and in dark | ✅ next-themes toggles Strata's tokens, Strata never rewrites `data-theme` or stores a theme | clean |
| existing-tailwind-v3 | ❌ (known conflict) | ✅ | clean |
| existing-tailwind-v4 | ❌ (known conflict) | ✅ | clean |

Not in the plan's list: Tailwind v4 was added because it's where the conflict is worst.

## Found and fixed in the SDK

1. **Install failed in existing Chakra v2 apps** (`ERESOLVE`): the SDK declared `framer-motion ^10` as an optional peer, and apps on framer-motion 11 couldn't install it. Chakra v3 apps would have hit the same error through `@chakra-ui/react ^2.10.9`.
   - The SDK never imports Emotion or framer-motion, so those peers are gone.
   - `@chakra-ui/react` is optional at `^2.8.0 || >=3.0.0`.
   - `/chakra` still needs v2. Without Chakra, Vite fails the build with `"extendTheme" is not exported by "__vite-optional-peer-dep:@chakra-ui/react…"`, checked in a scratch app outside the repo. The Phase 7 docs must say to install it.
2. **`import { strata } from "./strata"` loaded `strata.json`** in every app without `src/`: Next.js by default, the Pages Router, and plain apps. Bundlers try `strata` + `.json` before the folder's `index.js`. `strata init` printed exactly that import.
   - Without `src/`, the default folder is now `strata-ds/`.
   - `sync` warns, and `doctor` S003 fails, when any file shadows the configured `outDir`.
   - Docs 01, 02, 03 and 04 are updated.
3. **Published `.d.ts` used `import React from 'react'`**, which fails for consumers without `esModuleInterop` and with `skipLibCheck: false`. The sources now use `import * as React`.
4. **`token` from `/server` didn't see the generated types**: `server.d.ts` had its own copy of the registries. The dts build now imports them from `"@strata-ds/core"`, which also shrank `server.d.ts` from 22 kB to 6.5 kB.

## Decisions made while implementing

1. **Contract source: the backend's committed `v1.json` (`b0b785e`).** The backend working copy has uncommitted edits that drop `tier`, `themed` and `builtInThemes` and reword descriptions. The 120 names are identical. The drift job flags the difference once the endpoint is deployed. Re-run `node scripts/sync-contract.ts <path>` when that edit lands.
2. **`names.ts` is generated by `scripts/sync-contract.ts`**, not by a build step. `npm run check:contract` (in CI) and a unit test fail if the JSON, hash and `names.ts` disagree.
3. **Drift job** (`.github/workflows/contract-drift.yml`, daily):
   - Production answers 404 for `GET /v1/token-contract` (not deployed). The job then warns "could not check" instead of opening an issue.
   - Dry run against the backend's own `getContract()` served locally: it reported `drift`, correctly, because of decision 1's uncommitted edit.
4. **No descriptions in `token("` completion.** TypeScript shows no JSDoc for string-literal completions (checked with the language service: no docs, no hover, no go-to-definition).
   - Instead: deprecated aliases trigger a `@deprecated` overload of `token`, which is added only when the project has aliases, so editors strike through `token("color-bg-canvas")`. Covered by `test/types/editor.test.ts`.
   - Descriptions stay in `strata-env.d.ts` and `names.ts`, and show for component names.
5. **`token("--x")` works at runtime but isn't typed**, so each token has one completion entry.
6. **Any component name is allowed until `strata-env.d.ts` lists components**, so 2.x code compiles. After that, names are strict, including `useComponent("button")`. The 2.x lowercase lookup still works at runtime. This is noted in the changeset.
7. **The provider prop is `componentFallback`, not `fallback`**, so it isn't mistaken for a Suspense fallback.
   - It's read through a ref, so an inline element doesn't re-render every consumer.
   - The missing-component warning waits until data has loaded, so live-only apps don't warn on the first render.
8. **`useComponents()` is a `Proxy`**: only PascalCase keys get the fallback. `then`, `toJSON`, `in` and `Object.keys` behave as before, and the fallback keeps its identity across renders.
9. **A token is "secondary" in the types when it isn't a primary name of this package**, rather than when the snapshot says `set: "secondary"`. A primary token added by a newer contract is still typed.
10. **The Tailwind mapping now matches the backend export:**
    - colors by type, including legacy colors typed `"string"` whose value is a color;
    - project colors without the `color-` prefix (`bg-card-elevated-bg`);
    - no utilities for deprecated aliases;
    - 2.x `spacing-*` / `border-radius-*` names only fill gaps.
    - `init --vscode` recommends Tailwind IntelliSense when Tailwind is used.
11. **Type tests live in `test/types` as their own `tsc` programs** (`npm run test:types`, part of `typecheck`). One of them includes the v2 golden `strata-env.d.ts`, and augmentation is global per program. Vitest's typecheck excludes the folder.
12. **Compat apps are in `e2e/compat/apps/`, not `test/fixtures/apps/`** (those are CLI detection fixtures without installs).
    - `node e2e/compat/setup.mjs` packs the SDK, installs it into each app, runs `strata sync` against a local mock CDN serving `snapshot-v2.json`, and builds each app twice: as it was, and after adding Strata.
    - The spec compares a pixel-exact screenshot of the app's own region, plus the computed styles of every element in it, so a failure names what changed.
    - Favicon 404s are ignored.
    - CI job `compat` in `ci.yml`.
13. **The 2.x-era Chakra page uses `DefaultCard`**, which renders nothing because the fixture project has no `card` component, plus Chakra theme keys. Those keys are what 2.x apps actually relied on.
14. **Playwright locally uses the installed Chrome** (`PW_CHANNEL=chrome`): Playwright 1.65 has no Chromium build for macOS 13. CI uses Playwright's Chromium.
15. **Apps nested in the repo can resolve packages from the repo's `node_modules`.** That's why the "no Chakra" check ran in a scratch folder. It doesn't affect the compat results, since every app installs what it uses.

## Open decision: Tailwind apps

The contract's palette and scale names are Tailwind's default names with different values. The compat apps measured:
- `bg-blue-500`: Tailwind `#3B82F6` → contract `#2563EB`. The `gray-*`, `red-*` and `green-*` ramps change the same way.
- `rounded-sm/md/lg`: 2/6/8px → 4/8/12px.
- `shadow-sm/md`: different shadows.
- `text-lg/xl`: 18/20px → 20/24px.

In Tailwind v3 this comes from the preset. In v4 it happens as soon as `tokens.css` is imported, because v4 utilities read `var(--color-blue-500)` and `var(--radius-md)`.

| Option | What changes | Cost |
| :--- | :--- | :--- |
| **A. Strata yields to Tailwind (recommended for existing apps)** | <ul><li>`tokens.css` and the runtime `<style>` go in `@layer strata`, so the app's unlayered CSS and Tailwind's theme layer win for overlapping names.</li><li>Semantic tokens are written as resolved literals, so Strata's own colors stay exact.</li><li>The Tailwind files add only utilities Tailwind doesn't already define (semantic colors, brand/accent, `text-md`, `duration-*`, …).</li></ul> | <ul><li>SDK change to the CSS builder, tested by these fixtures.</li><li>In a Tailwind app, `var(--color-blue-500)` means Tailwind's blue.</li><li>The v4 `@theme` literal trick for themed colors has to change (`@theme inline reference`, to verify).</li></ul> |
| B. Document it | Adopting Strata in a Tailwind app adopts Strata's palette and scales. | v4 has no workaround short of not importing `tokens.css`. It breaks the "won't change your app" promise. |
| C. Rename in the contract | For example `color-neutral-*` and `radius-control`, so nothing overlaps. | Backend and design change, so outside this repo; the backend's Tailwind export has the same conflict. |

Until this is decided, the two tests are `test.fail` (Playwright reports it when they start passing), and `01-architecture.md` §3 records the conflict.

## Still to do

- **The open decision above.**
- **Manual VS Code screenshots** (5.2, 5.4): `token("color-` in `.tsx`/`.jsx`, Tailwind IntelliSense `bg-bg-`, `var(--color-` with the CSS variables extension.
- **README and docs still describe 2.x** (Phase 7). They must cover:
  - `strata-ds/` for apps without `src/`;
  - `componentFallback`;
  - "install Chakra v2 for `/chakra`";
  - the Tailwind outcome.
- **Bundle note:** an app's bundle grows by about 19 kB gzipped with Strata (Vite compat apps). Most of that is the generated `snapshot.json` inlined through `strata/index.js` (123 tokens with labels and descriptions), not SDK code (9.9 kB). Worth a look in Phase 8: trim descriptions out of the runtime copy.
- **`GET /v1/token-contract` isn't deployed in production**, so the drift job can't compare yet.
