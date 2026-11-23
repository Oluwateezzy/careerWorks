# Phase 2 summary

Recorded 2026-11-13. Working tree of `strata-react` on top of `e9721fe` (Phase 1), not yet committed. Changeset: `minor`.

| Task | Status |
| :--- | :--- |
| 2.1 Schema and normalizer | Done. VS Code screenshot still to take (manual) |
| 2.2 `defineStrata` and `@strata-ds/core/server` | Done |
| 2.3 Provider reads `config` | Done |
| 2.4 Legacy props mapping | Done |
| 2.5 Private project without a token | Done |
| Phase validation | Done, except the VS Code screenshot |

Checks: lint 0 errors · typecheck · 130 unit/React tests · 33 package tests · `check:schema` · publint no errors or warnings · attw green for `.`, `./server`, `./strata.schema.json`, `./package.json` on node10/node16/bundler · size 14.3 kB (limit 15 kB) · Next.js fixture builds with both setups.

## Decisions made while implementing

1. **`syncToken` in `strata.json` is an error, not a warning.** 01 §2's legacy table said "the CLI still uses it for one major version, with a warning". Task 2.1 and D9 said reject it. Followed the task. No running app breaks: the 2.x provider never reads `strata.json`, and the 2.x CLI (still in the package until Phase 3) reads the raw file, not the normalizer.
2. **`output` / `outputCss` are kept, not mapped.** Two file paths in different folders cannot become one `outDir` without guessing. They are accepted with an `S012` warning and passed through as `config.legacy.{output,outputCss}` for the CLI until Phase 3 rewrites it.
3. **`outDir` resolves to `null` when not set**, meaning "decide automatically" (`src/strata` or `strata`). The normalizer is pure and can't look at the file system; the CLI decides in Phase 3.
4. **Which props warn.** Only props with a `strata.json` replacement or a better path: `syncEnabled`, `projectId`, `snapshotCdnBase`, `syncInterval`, `initialData`, `reportUsage`, `appName`. Not `syncUrl`, `persistCache`, `injectCssVars`, `userDesignSystem`, `environment` (the 3.0 migration table in 04 §10 keeps them). The deprecated props are also marked `@deprecated` in the types, so editors strike them through.
5. **Schema split into structure and docs.** `src/config/schema.ts` (types, defaults, limits; shipped and used by the validator) and `src/config/schema-docs.ts` (descriptions, examples, VS Code `deprecationMessage`/`errorMessage`; used only by `scripts/build-schema.ts`). Keeping the descriptions in the runtime schema cost about 2 kB in every app bundle. `buildJsonSchema` throws if any field lacks a description. A test checks that the runtime schema contains no description text, and that the committed `strata.schema.json` equals the build output. CI runs `npm run check:schema`.
6. **Schema dialect: draft-07** instead of 2020-12. Uses only draft-07 features, and draft-07 has full support in VS Code, WebStorm and Zed.
7. **Babel targets: browsers with ES modules** (`targets: { esmodules: true }`) instead of ES5. With ES5 output the bundle was 17.5 kB after Phase 2 (over the 15 kB limit), mostly helpers (`regenerator`, object spread). With the new targets it is 14.3 kB, including the new config code. It drops only browsers without ES module support (IE11, Safari ≤ 10), which React 18 doesn't support either. Noted in the changeset.
8. **`tsconfig.json`: `noEmit: true` + `allowImportingTsExtensions: true`.** `scripts/build-schema.ts` runs on Node's built-in type stripping (Node 22.18+, no extra tool), which needs explicit `.ts` import extensions. `tsc` only type-checks since Phase 1 (Babel builds).
9. **node10 support for `@strata-ds/core/server`:** a `server/package.json` stub pointing into `dist/`, added to `files`. attw showed `node10` resolution failing without it.
10. **`onSyncError` gets `doctorCode`:** `S010` for 401/403 and for a private project without a token, `S002` for other CDN 4xx. `code` and `source` keep their 2.x meaning.

## 2.1 Schema and normalizer

- `normalizeConfig(raw)` → `{ config, warnings, errors }`, pure. Fills every default from 01 §2. Maps the six v2 keys, each with an `S012` warning (the new key wins if both are present). Rejects `syncToken` with the D9 message. Unknown keys, nested too, are errors with the closest valid key (`Unknown key "projectID". Did you mean "projectId"?`, `"theme.atribute"` → `"theme.attribute"`, plus hints such as `syncInterval` → `pollInterval`, `syncEnabled` → `live`). All errors are reported at once.
- `snapshotUrl(config)` handles `version`: `"latest"` → `/snapshots/{id}/strata.json`; anything else → `/snapshots/{id}/versions/{version}/strata.json` (the path `be/utils/publishSnapshot.js` writes). `buildSnapshotUrl` in `src/utils/snapshot-url.ts` stays the one implementation underneath; the provider now gets its URL through `resolveProviderSettings`. The CLI copy goes in Task 3.2.
- Tests (`test/unit/config.normalize.test.ts`, 46): every validation item in the task, plus types, URL, enum, nested keys, a full 2.x `strata init` file, the Task 0.1 URL cases, pinned versions, and Ajv (dev only) checking that `strata.schema.json` accepts the minimal config and a v2 file and rejects every error case.
- **To do by hand:** open a `strata.json` with the `$schema` line in VS Code, screenshot completions and hover, attach to the PR.

## 2.2 `defineStrata`

- Returns a frozen bundle (config deep-frozen). Throws `StrataConfigError` (`code: "S001"`, `errors[]`, message lists every problem and ends with "run: npx strata doctor"). Accepts snapshot schema 1.0 and 2.0. Fills in `components` for 2.x variables-only files. Drops an invalid snapshot with one `S003` warning. Warnings only in development (`isDevelopment()` reads `process.env.NODE_ENV` in a try/catch, so bundlers can replace it and plain browser use stays quiet).
- `src/server.ts` → `@strata-ds/core/server` (ESM, CJS, types for both). Also re-exported from `.`.
- `test/package/server-entry.test.ts` follows the built module graph from `dist/esm/server.js` and `dist/cjs/server.cjs`: no package imports at all (so no React), no `"use client"` in any file.

## 2.3 Provider reads `config`

- All settings go through one pure function, `resolveProviderSettings(props, bundle)` (`src/config/fromLegacyProps.ts`). The provider no longer reads individual props for settings.
- With `config`: live on, 10 s polling, default CDN, `config.snapshot` as initial data, `useStrata().config` exposed. Every 2.x context field is kept and filled from the resolved settings.
- Tests (`test/react/provider.config.test.tsx`): first render shows fixture tokens; one request to `https://snapshot.strata.charisol.io/snapshots/<id>/strata.json`; polling follows `pollInterval` (with `If-None-Match` on the second request); `live: false` → no request; pinned version URL; context fields; no warnings with `config` + callbacks.

## 2.4 Legacy props

- `test/react/provider.legacy.test.tsx` renders all five `<StrataProvider>` examples from the 2.2.1 README with their exact values, and checks URLs, `Authorization` headers and the interval, plus the expected warnings. Also: `syncEnabled` still defaults to false without `config`; props without a replacement don't warn; one warning per prop per page load (re-renders and second providers don't repeat it); none in production; with `config`, `syncInterval={5000}` polls at 5000 ms with one warning, `syncEnabled={false}` stops polling, and `snapshotCdnBase` overrides `cdn`.
- **Equivalence check:** the same matrix run against the committed 2.3 provider fails only on the new warning assertions (the last assertion in each case). URLs, headers and intervals are identical.

## 2.5 Private projects

- `"private": true` and no `syncToken` → no snapshot request and no heartbeat, one `S010` warning naming the env variables, `syncStatus: "error"`, `onSyncError` once with `doctorCode: "S010"`. With a token → `Authorization: Bearer`. A CDN 401 → `doctorCode: "S010"`.
- Reminder from Phase 0: the CDN's CORS preflight currently rejects `Authorization`, so private projects can't sync from the CDN in a browser yet (open item C/D). The SDK side is ready; the backend side isn't.

## Next.js fixture

Added `/with-config`: a server page imports `strata.json` (only `$schema`, `projectId`, `telemetry.enabled: false`), calls `defineStrata` from `@strata-ds/core/server`, and passes the bundle to `StrataProvider`. `next build` prerenders it with `projectId`, `live: true` and the default CDN. The frozen bundle survives RSC serialization. The original `/` route still uses the 2.x props.

## Phase validation

| Check | Result |
| :--- | :--- |
| `strata.json` with only `$schema` + `projectId`, `config={defineStrata(json, snapshot)}`, syncs from the default CDN | Yes: React test, and the Next.js fixture route |
| Every 2.x prop combination from the old README works, with a development warning | Yes: legacy matrix, plus the equivalence run against 2.3 |
| `strata.schema.json` gives completions and validation in VS Code | Schema validated with Ajv; **screenshot pending** |
