# Phase 0 summary

Recorded 2026-11-12 on branch `phase-0-harness` of `strata-react`. Attach to the Phase 1 PR.

| Task | Status |
| :--- | :--- |
| 0.1 Harness | Done, waiting for the first CI run on GitHub |
| 0.2 Release workflow | Done, waiting for the first CI run on GitHub |
| 0.3 CDN host and demo project | Measured. **Blocked** on two answers from the backend team (below) |
| 0.4 Usage | npm numbers done. Connected-apps numbers need production read access (queries below) |
| 0.5 Fixtures | Done |
| 0.6 Baseline developer test | Not started. Needs two developers (protocol below) |

---

## 0.1 Harness

Added: Vitest 5 (jsdom 31, Testing Library, `expect-type`, v8 coverage), ESLint 10 flat config with `typescript-eslint` and `react-hooks`, `publint`, `@arethetypeswrong/cli`, `size-limit` 14, `.github/workflows/ci.yml`. Removed: `test-provider-url.js` (cases moved to `test/unit/snapshot-url.test.ts`), `chardes-1.0.0.tgz`.

To give the URL test real code to test, the snapshot-URL logic was moved out of `StrataProvider.tsx` and `cli/retrieve.ts` into `src/utils/snapshot-url.ts` (`buildSnapshotUrl`), and both files now call it. Behavior is unchanged.

**Deviation from the plan: Node versions.** The plan said CI on Node 18 and 22. Node 18 (April 2025) and Node 20 (April 2026) are end-of-life, and the current versions of the tools need Node 22+: Vitest 5 `^22.12 || ^24`, jsdom 31 `^22.22.2 || ^24.15`, size-limit 14 `^22.19 || ^24.5`, Changesets 3 `^22.11 || ^24`. CI runs on **Node 22 and 24**. This applies to developing the package only. Consumers' Node version for the CLI is decided in Phase 3 (`engines`).

**Correction to 00-current-state §1.** `dist/` was already in `.gitignore` and not tracked (`git ls-files dist` was already empty). Only the old tarball was committed.

Local results:

| Check | Result |
| :--- | :--- |
| `npm test` | 2 files, 24 tests pass; type tests: no errors |
| `npm run typecheck` | Pass (src and test) |
| `npm run lint` | 0 errors, 108 warnings (see below) |
| `npm run build` | Pass |
| `npx size-limit` | 14.24 kB brotli for `dist/index.esm.js`, React and Chakra/Emotion/Framer excluded. Limit set to 15 kB to stop growth; Phase 4 target is 12 kB |

**Lint baseline.** The existing code breaks 7 recommended rules 108 times: `no-explicit-any` 73, `no-unused-vars` 18, `no-empty` 9, `no-useless-escape` 3, `ban-ts-comment` 3, `prefer-const` 1, `preserve-caught-error` 1. None are hook or correctness rules. They are set to `warn` in `eslint.config.js`, with a comment saying to raise each back to `error` as files are rewritten in Phases 1–4. `react-hooks/rules-of-hooks` is an error and passes.

**`check:package` baseline (expected failures, fixed in Task 1.2).** The CI job runs with `continue-on-error: true` until then.

- publint error: `exports["."].types` must be first.
- publint warnings: `import` has no types for `moduleResolution: "bundler"`; `main` and `exports["."].require` are CJS files read as ESM because of `"type": "module"`.
- publint suggestions: no `engines.node`, no `sideEffects`.
- attw: `node10` ok; `node16 (from CJS)` resolves to ESM (dynamic import only) and has unexpected module syntax; `node16 (from ESM)` and `bundler` use a fallback condition.

Still to confirm on GitHub: CI green on the PR, and `git ls-files dist` empty (it is locally).

## 0.2 Release workflow

`.github/workflows/publish.yml` replaced with Changesets (`changesets/action@v1`), plus `.changeset/config.json` (`access: public`, `baseBranch: main`, `@changesets/changelog-git`), `.changeset/README.md`, and `CONTRIBUTING.md` (adding a changeset, the release flow, entering and leaving prerelease mode).

- Release runs `ci.yml` first (as a reusable workflow), then opens or updates a "chore: version packages" PR, or publishes when that PR is merged.
- Publishing still uses npm trusted publishing (OIDC): the old workflow ran `npm install -g npm@latest` and passed no token, and the new one does the same. The file keeps the name `publish.yml`, because the trusted-publisher entry on npm names the workflow file. **Check on npmjs.com that the trusted publisher is configured for `publish.yml` in this repository.** If the package used a token instead, add `NODE_AUTH_TOKEN: ${{ secrets.STRATA_NPM_TOKEN }}` to the release step.
- `ci.yml` no longer runs on `push` to `main` (the Release workflow runs it), so it doesn't run twice.
- The "Changeset present" job runs `changeset status --since=origin/<base>` on PRs. It is skipped for PRs labeled `no-release` and for the version PR itself. **Create the `no-release` label in the GitHub repository.**

Validation:

| Check | Result |
| :--- | :--- |
| PR without a changeset fails | Locally: `npx changeset status` exits 1 ("Some packages have been changed but no changesets were found") |
| Dry run with a `minor` changeset | In a scratch copy: version `2.2.1` → `2.3.0`, CHANGELOG gets "## 2.3.0 / ### Minor Changes" |
| Push to `main` no longer publishes | By construction: publishing only happens through `changeset publish` when there are no pending changesets, i.e. after the version PR merges. Confirm after merge. |

Notes:

- Changesets puts new CHANGELOG entries right under the `# Changelog` heading, above the existing intro line. Cosmetic; leave it or move the intro line when the first version PR lands.
- **`.github/workflows/maildrip-releases.yml` emails `all_contacts` for every merged PR**, not only releases. With Changesets that includes every "chore: version packages" PR and internal PRs like this one. Consider limiting it to the version PR (`if: github.event.pull_request.head.ref == 'changeset-release/main'`) or to the GitHub release event.
- Prereleases in Changesets are named after the tag, so betas will be `3.0.0-next.0`, not `3.0.0-beta.0`. Either accept this or run `changeset pre enter beta` and publish under the `beta` tag. D15 and Phase 8 say `next` / `beta.N`; pick one before Phase 8.

## 0.3 CDN host and demo project

### Hosts

Requested `/snapshots/<id>/strata.json` with `Origin: https://example.com`.

**Demo id `01a1b1a5-d584-72bc-9bb0-6f6ed37be5ed` (from the Handoff snippet):**

| Host | Status | Body |
| :--- | :--- | :--- |
| `snapshot.strata.charisol.io` | 403 | S3 `AccessDenied` (CloudFront) |
| `dx2nhw7wqn4nn.cloudfront.net` | 403 | S3 `AccessDenied` (CloudFront) |
| `cdn.strata.charisol.io` | 200 | **An HTML page** ("Strata Project Demo - Multi-Environment Support"), served by Cloudflare |

The same 403 comes back for `manifest.json` and `variables.css`. S3 returns 403 rather than 404 for keys that don't exist, so this id has **never been published to this bucket**. The production API `GET /v1/public/projects/01a1b1a5…/tokens` returns 404 `{"error":"Snapshot CDN base is not configured"}`.

**Project `019d3ce8-f0a5-75bd-8c9c-ebfdd646a5d9` (the id in the old `test-provider-url.js`):**

| | `snapshot.strata.charisol.io` | `dx2nhw7wqn4nn.cloudfront.net` | `cdn.strata.charisol.io` |
| :--- | :--- | :--- | :--- |
| Status | 200 | 200 | 200, but HTML |
| `Content-Type` | `application/json` | `application/json` | `text/html` |
| `ETag` | `"27fac6fca7d87851a82a7efb7c410c2b"` | same | — |
| `Cache-Control` | `no-cache, no-store, must-revalidate` | same | — |
| `Access-Control-Allow-Origin` | `*` | `*` | `*` |
| Second request with `If-None-Match` | 304 | 304 | — |
| sha256 of body | `d5493b71…7f124841` | same | different (HTML) |
| Preflight, `Access-Control-Request-Headers: if-none-match` | 200, allow-origin `*`, allow-headers `*` | same | — |
| Preflight, `Access-Control-Request-Headers: authorization` | **200 with no `Access-Control-*` headers** | same | — |

The production API returns 404 "Project not found" for `019d3ce8…`, even though the CDN serves it. The CDN bucket and the production API may not belong to the same environment.

### Findings that change the plan

1. **`cdn.strata.charisol.io` never served snapshots.** It is the default in the README (6 places), in the provider's JSDoc, and in **four fallbacks in the frontend**: `components/sections/project/HandoffSection.tsx:33`, `components/sections/project/ProjectSetup.tsx:8`, `util/snapshot-utils.ts:8` (`SNAPSHOT_CDN_BASE_FALLBACK`, used by `ProjectExports.tsx` and `VersionPinSelector.tsx`). Anyone who copied the README's first example got HTML, failed JSON parsing, and saw "Sync failed". This is probably the single biggest cause of "the package is difficult". Fix the README in Task 1.6, and fix the frontend fallbacks now (no SDK release needed).
2. `snapshot.strata.charisol.io` and `dx2nhw7wqn4nn.cloudfront.net` are the same distribution (identical bytes, ETag, headers). **Recommended default: `https://snapshot.strata.charisol.io`** (D4), pending backend agreement. The frontend gets the host from `project.snapshotCdnBase`, which the backend fills from `SNAPSHOT_CDN_BASE_URL` / `SNAPSHOT_CDN_BASE_URL_FRIENDLY` (`be/controllers/frontendContractController.js:149`).
3. **Private projects cannot sync from the CDN in a browser.** The SDK sends `Authorization: Bearer` when `syncToken` is set. That header needs a CORS preflight, and the bucket's CORS answers the preflight with no `Access-Control-*` headers, so browsers block the request. Note that `Access-Control-Allow-Headers: *` would not cover `Authorization` either (the CORS spec excludes it from the wildcard), so the fix has to name it. More basic still: S3 behind CloudFront does not check bearer tokens. Whether private projects are kept off the CDN, or protected some other way, is unknown. This affects D2 open question 5, D4, Task 2.5 and `S010`. **Ask the backend team how private projects are served.**
4. **`01a1b1a5…` cannot be the demo project as things stand** (D14, open question 2). It isn't published to this CDN. Either publish it (if it's a team-owned public project), or create `Strata Demo`. Until then, examples and tests can use `019d3ce8…`, which is published but has test-quality content (18 tokens such as `--bs`, `--new-test-variable`, and one component property with `resolvedValue: "ms"`).

### Still needed from the backend team

| # | Question | Blocks |
| :--- | :--- | :--- |
| A | Is `snapshot.strata.charisol.io` the long-term snapshot host? Which environment (production or staging) does that bucket hold, given that the production API doesn't know `019d3ce8…`? | Task 2.1 default |
| B | Is `01a1b1a5…` a team-owned public project in production, and why isn't it on the CDN? If not, create `Strata Demo` (D14 content) and publish it. | Task 7.1, all docs examples |
| C | How are private projects served? What do the CDN path and the public API return with no token, a wrong token, and a right token? (I couldn't measure this without a private project id and token.) | Task 2.5, `S002`/`S010` messages |
| D | Should the bucket's CORS rule allow `Authorization` explicitly, or should private projects use another path? | Task 2.5 |

## 0.4 Usage

### npm (public API, last 7 days to 2026-11-12)

| Version | Downloads |
| :--- | :--- |
| 2.2.1 | 42 |
| 2.1.21 | 13 |
| 2.1.0–2.1.3 | 1 each |
| **Total** | **60**, all major 2 |

14 published versions. `latest` = `2.2.1`. There is no `next` tag yet.

### Connected apps (needs production read access)

Table: the `ConnectedSurface` DynamoDB model (`be/models/ConnectedSurface.js`), `pk = PROJECT#<projectId>`, `sk = SURFACE#<surfaceId>`; fields `sdkVersion`, `syncMode`, `syncInterval`, `environment`, `origin`, `lastSeenAt`, `metadata.framework`, `source`.

Run a read-only scan and record:

1. Count of surfaces with `lastSeenAt` in the last 30 days, grouped by `sdkVersion` and by `syncMode` (`cdn` / `legacy` / `static`). If any are `legacy`, the migration guide keeps its `syncUrl` section (it does already).
2. Count with `metadata.framework = "nextjs"`.
3. Count by `environment`. Expect many `localhost` origins, because 2.x reports heartbeats from development (00 §9).
4. For the 10 surfaces with the highest `heartbeatCount` and a non-localhost `origin`: open the site and check whether its JS contains `@chakra-ui` chunks other than the copy `@strata-ds/core` brings in (look for `ChakraProvider` usage outside Strata, or a Chakra version other than 2.10). This answers open question 4.

## 0.5 Fixtures

| File | Source | Content |
| :--- | :--- | :--- |
| `test/fixtures/snapshot-v1.json` | Real CDN snapshot of `019d3ce8…` (schema 1.0, published 2026-06-30) | 18 variables, 6 components. Components use `props` (not `properties`), and one has `resolvedValue: "ms"` for `var(--spacing-base)`, a real data bug worth keeping as a test case |
| `test/fixtures/snapshot-v2.json` | Generated by `test/fixtures/build-fixtures.mjs` from `be/contracts/token-contract/v1.json` (branch `token-restructuring`, sha256 `040f4749…ff78`) | Schema 2.0: all 120 primary tokens with `set`, `tier`, `description`, per-theme `values` for the 16 themed tokens; themes `light`, `dark`, `brand-b` (copies light, `color-action-primary` → `var(--color-green-600)`); secondary `color-hero-gradient-end` (no `brand-b` value, to test fallback) and `card-elevated-bg` (component tier); deprecated `color-bg-canvas` → `color-bg-page`; one `Button` component with variants. All light values resolve (`color-bg-surface` = `#FFFFFF`) |
| `test/fixtures/snapshot-legacy-names.json` | Generated from `be/constants/baselinePreset.js` `buildBaselinePreset()` | All 257 baseline-v2 tokens, resolved |
| `test/fixtures/snapshot-hostile.json` | Hand-written | `}` break-out, `</style><script>`, `url(javascript:…)`, unbalanced `{`, quote and parenthesis, trailing backslash, truncated `url(\`, plus a `data:` URL and an `https:` URL that must be kept |

`snapshot-v2.json` is hand-built until the backend's exporter golden files exist (token-contract-v1 Task 5.1). Then replace it and drop the v2 half of the script. Regenerate with:

```bash
node test/fixtures/build-fixtures.mjs \
  --contract ../../design_system/charisol-design-system-be/contracts/token-contract/v1.json \
  --baseline ../../design_system/charisol-design-system-be/constants/baselinePreset.js
```

`test/unit/fixtures.test.ts` checks each fixture's `schemaVersion`, the 2.x provider's shape check, the 120 primary names, every themed token having all three themes, the secondary and deprecated tokens, and the hostile cases.

**Facts found while building them:**

- 26 of the 257 baseline-v2 names are already contract names (`space-1..4,6,8`, `radius-sm/md/lg/full`, `font-size-sm/lg/xl`, `font-weight-*`, `line-height-*`, `shadow-sm/md`, `color-bg-surface`, `color-text-primary/secondary/inverse`, `color-border-default/strong`, `color-action-primary-hover`).
- The 2.x Chakra theme reads `--spacing-1..8`, `--border-radius-*` and `--text-xl/2xl`. **None of those names exist in the baseline or the contract**, so Chakra spacing, radii and those font sizes have always used the hard-coded fallbacks in `StrataProvider.tsx`. Only `--font-family-sans`, `--font-size-base` and `--shadow-sm` ever matched. This matters for Task 6.1: `toChakraTheme` should read contract names first and baseline names (`--space-N`, `--radius-*`) as fallbacks, not the names 2.x reads.

## 0.6 Baseline developer test

Not run yet. Protocol, so the Phase 7 repeat is comparable:

- Two developers who have not used Strata. Each gets the npm README for 2.2.1 and a project id. Use one that is actually published (`019d3ce8…`), because the README's CDN URL does not work (0.3 finding 1). Record whether they find out themselves that the URL is wrong.
- Task (a): a new Vite + React + TS app. Task (b): an existing internal Next.js App Router app.
- "Done" means a visible element styled by a Strata token, plus the live update seen after changing that token in Strata.
- Record for each: start and done times, every point where they got stuck and for how long, every search they made, and whether they finished at all (stop at 30 minutes).

| Developer | (a) new Vite | (b) existing Next.js | Blockers |
| :--- | :--- | :--- | :--- |
| | | | |
| | | | |

## Phase 0 validation

| Check | Status |
| :--- | :--- |
| CI runs on every PR | Workflow added; confirm on the first PR |
| `dist/` not committed | Yes (it already wasn't) |
| Release workflow no longer publishes on every push | Yes, by construction; confirm after merge |
| Summary records CDN results and chosen default | Results yes; default recommended (`snapshot.strata.charisol.io`), **backend agreement pending (A)** |
| Demo project id | **Pending (B)**. `01a1b1a5…` isn't published; `019d3ce8…` works as a stand-in |
| Private-project status codes | **Pending (C)**. CORS problem for `Authorization` found |
| Usage numbers | npm done; connected apps **pending production access** |
| Baseline developer times | **Pending (0.6)** |
| Fixtures for 1.0, 2.0, legacy names, hostile | Yes |

Phase 1 can start now. Tasks 1.1–1.5 don't depend on the open items. Task 1.6 (README corrections) needs answer A for the CDN URL.
