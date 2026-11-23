# Phase 1 summary

Recorded 2026-11-12. Working tree of `strata-react` on top of `phase-0-harness` (`1f6a1cd`), not yet committed. Changeset: `minor` → **2.3.0**.

| Task | Status |
| :--- | :--- |
| 1.1 Keep `"use client"` | Done |
| 1.2 Exports and module formats | Done |
| 1.3 Hydration-safe initial state | Done |
| 1.4 Console noise and dead code | Done (one deviation) |
| 1.5 `postinstall` fixes | Done |
| 1.6 README corrections | Done (CDN host still needs backend confirmation, open item A) |
| Phase validation | Local checks pass. Publishing 2.3.0, testing the published tarball, and the internal-app upgrade come after merge |

## 1.1 `"use client"`

- `rollup.config.js` rewritten: `preserveModules` (ESM in `dist/esm/*.js`, CJS in `dist/cjs/*.cjs`) plus `rollup-preserve-directives`. Externals are now a function over `dependencies` + `peerDependencies` + subpaths + Node built-ins (the old list contained a broken string, `"/@chakra-ui\/.*/,"`).
- The `@/data` alias to `../data` and the `/^@\/data\//` external are gone. Nothing in `src` used them. `tsconfig.json` lost the `../data` paths and the commented-out old config.
- **Deviation:** `@rollup/plugin-typescript` is no longer used in the build. It refuses two output folders (`esm` and `cjs`). Babel already had `preset-typescript`, so Babel strips types, and type checking is the separate `npm run typecheck` step (run in CI). Library output keeps the same Babel targets as 2.2.1. The CLI files now target Node 18 (previously ES2020 through TypeScript).
- `test/package/use-client.test.ts`: all 11 client modules start with `'use client'` in ESM and CJS; the barrel `index.js` has no directive.
- `test/fixtures/next-app` + `scripts/test-next-fixture.sh`: Next.js 15.5 App Router, `app/layout.tsx` with `metadata` and no `"use client"`, built against the packed tarball. CI job `next-app`.
  - Working tree: `next build` passes.
  - **Negative control:** with published `@strata-ds/core@2.2.1` the same app fails: `TypeError: (0 , e.createContext) is not a function`. That is the error 2.x users hit.
- A clean-clone build has no `../data` dependency left. CI checks out a clean clone, so the CI build covers this.

## 1.2 Exports and module formats

```json
"main": "./dist/cjs/index.cjs",
"module": "./dist/esm/index.js",
"types": "./dist/types/index.d.ts",
"exports": {
  ".": {
    "import":  { "types": "./dist/types/index.d.ts",  "default": "./dist/esm/index.js" },
    "require": { "types": "./dist/types/index.d.cts", "default": "./dist/cjs/index.cjs" }
  },
  "./package.json": "./package.json"
},
"sideEffects": false
```

- Root import `@strata-ds/core` is unchanged. Deep imports were already blocked by `exports` in 2.2.1, so moving files inside `dist/` breaks nothing.
- publint: no errors, no warnings. One suggestion (`engines.node`) left for 3.0 because adding `engines` can break installs.
- attw: green for node10, node16 (CJS), node16 (ESM), bundler, and for `./package.json`.
- `test/package/pack.test.ts`: `npm pack`, extract, then `require()` and `import` from plain Node. Both load and expose the expected exports. The tarball contains the bin, both type files, and no `src/`.
- The CI `package` job no longer has `continue-on-error`.
- Size: 14.28 kB (was 14.24 kB).

## 1.3 Hydration

- `useState` initializers use only `userDesignSystem` / `initialData` / empty. The cache, `lastSynced` and the data timestamp are applied in a mount effect. `cacheAge` is `null` until mounted.
- 2.2 behavior kept: the cache is applied only when no `initialData`/`userDesignSystem` is passed; `lastSynced` is still restored from the cached timestamp.
- `test/react/hydration.test.tsx` (4 tests): server render with no cache, hydrate with a cache: no hydration errors, then `dataSource = "cache"` with the cached tokens; `initialData` wins over the cache; server render doesn't call `localStorage`; a corrupt cache is ignored.
- **Negative control:** all 4 tests fail against the 2.2.1 provider.
- React 18.3.1 is now an explicit dev dependency, so tests run on the lowest supported React.

## 1.4 Console noise and dead code

- New `src/runtime/log.ts`: `warn`, `error`, `warnOnce(key, …)`, `debug` (only with `localStorage["strata:debug"] === "1"`), all prefixed `[strata]`.
- Every runtime `console.*` call goes through it. Repeating warnings (missing component on every render, sync failure on every poll, cycles, validation errors) use `warnOnce`. The two per-render `console.log` calls in `useCardData` are now `debug`.
- Removed: the commented-out copies at the top of `Card.tsx` (635 lines) and `useComponent.ts`, the whole commented-out `useDesignSystemSync.ts` (not exported anywhere), and the module-level `setTimeout` that ran the registry self-test.
- `strataRegistry.testPascalCaseConversion()` is reachable through the exported singleton, so it stays as a deprecated method that returns the mapping and logs only in debug mode. Remove in 3.0.
- The self-test's cases became `test/unit/registry-names.test.ts`. It also locks a 2.x quirk: the last `.segment` is stripped as if it were a file extension (`form.input.email` → `FormInput`, `component.v2` → `Component`). Revisit in Task 5.3.
- `test/react/console-quiet.test.tsx`: rendering the provider and every component of the v1 fixture produces no `log`/`info`/`warn`/`error`/`debug` output.
- **Deviation:** the plan's check `grep -rn "console\." src | grep -v runtime/log.ts` would also flag `src/cli/`, where the terminal output is the CLI's interface. The check used is `grep -rn "console\." src | grep -v "^src/cli/\|^src/runtime/log.ts"`, which returns nothing.
- Lint warnings: 108 → 97.

## 1.5 `postinstall`

- Start directory is `INIT_CWD` (falls back to `cwd`). Version from `fileURLToPath(new URL("../../package.json", import.meta.url))`. The `hostname` field and the `os` import are gone.
- `test/package/postinstall.test.ts` runs the built script with `cwd` elsewhere, `INIT_CWD` at a temp app and a `fetch` mock preloaded with `--import`: it finds `strata.json`, writes the CSS fallback, and registers with `{ sdkVersion: <package version>, environment: "build" }` and no hostname. Without `strata.json` it makes no requests.

## 1.6 README

- Removed every `dist/styles.css` reference (checklist and troubleshooting).
- Replaced the made-up console messages with what 2.3 actually prints, plus the `strata:debug` switch and `onSyncError`.
- Removed `"use client"` from the three layout examples, and added a note: not needed from 2.3, remove it if added for Strata, keep it on components that use hooks.
- One CDN host everywhere: `https://snapshot.strata.charisol.io` (9 occurrences). `cdn.strata.charisol.io` and the `your-cdn-base-url.cloudfront.net` placeholder are gone. The `npx strata init` default prompt changed from `dx2nhw7wqn4nn.cloudfront.net` to the same host (same CloudFront distribution, Phase 0).
- "Components are converted to PascalCase" in the components example and troubleshooting.
- Added troubleshooting rows for the `createContext` error and hydration warnings ("upgrade to 2.3.0").
- Provider JSDoc examples now show the same host.

Validation: `grep -n "styles.css\|Starting design system sync\|Components available" README.md` → nothing. Hosts in the README: `snapshot.strata.charisol.io` (CDN), plus the API host in the legacy-sync example and the website.

**Still open:** backend confirmation that `snapshot.strata.charisol.io` is the long-term host (Phase 0, item A). It is the only host verified to serve snapshots, so it is used now. Change it in one commit if the answer differs. The frontend's four `cdn.strata.charisol.io` fallbacks are not part of this repo and still need fixing.

## Phase validation, after merge

| Check | How |
| :--- | :--- |
| 2.3.0 published through the new workflow | Merge, then merge the "chore: version packages" PR |
| Next.js fixture builds against the published 2.3.0 | `scripts/test-next-fixture.sh @strata-ds/core@2.3.0` |
| publint and attw clean | Already clean locally; CI `package` job |
| An internal Next.js app upgrades, drops `"use client"` from its layout, no hydration warnings | Manual, record the app and result here |
