# 01 — Architecture

> **Update 2026-11-15: no themes (token-contract-v1 D22) and ramp tokens (D23).** Every token has one value; the SDK has no `useStrataTheme`, `StrataThemeScript`, `theme` key or `data-theme` handling. Text below about theme toggles, dark values, `StrataThemeScript` or switching themes is history. Phase 7 drops the theme-toggle items (Task 7.1 page contents, Task 7.2 step 3) and `docs/themes.md`. Live values and `tokens.css` use CSS cascade layers (D18). See phase-7-8-summary.md.


## 1. Shape

```text
                         strata.json   (hand-written, committed, no secrets)
                              |
          +-------------------+--------------------+
          |                                        |
   npx strata init / sync  (CLI, Node)        import via src/strata/index.js
          |                                        |
          |  fetch https://snapshot.strata.charisol.io/snapshots/{id}/strata.json
          v                                        |
   src/strata/  (generated, committed)             |
     index.js + .d.ts  ── config + snapshot ───────+──> <StrataProvider config={strata}>
     snapshot.json                                          |
     tokens.css        ── first paint, no JS                |  live poll (ETag), cache
     strata-env.d.ts   ── autocompletion                    |  one <style id="strata-tokens">
     tailwind.css      ── only if Tailwind v4                |  data-theme on <html>
     tailwind.preset.cjs ─ only if Tailwind v3               v
                                                    hooks: useStrataTheme, useToken,
                                                    useComponents, useStrata
                                                    helpers: token()
```

Three kinds of files, each with one owner:

| File | Written by | Edited by hand | Committed |
| :--- | :--- | :--- | :--- |
| `strata.json` | `strata init`, then the developer | Yes | Yes |
| `src/strata/*` | `strata sync` | No (header says so) | Yes (so builds work offline and CI needs no network) |
| `.env.local` (`STRATA_SYNC_TOKEN`, framework-prefixed copy) | The developer | Yes | No |

## 2. `strata.json`

### Schema

Published as `strata.schema.json` in the package root (JSON Schema draft-07; structure in `src/config/schema.ts`, descriptions in `src/config/schema-docs.ts`). `strata init` writes `"$schema": "./node_modules/@strata-ds/core/strata.schema.json"`, so VS Code, WebStorm and Zed autocomplete and validate the file offline.

```jsonc
{
  "$schema": "./node_modules/@strata-ds/core/strata.schema.json",

  // Required. The only field most projects set.
  "projectId": "01a1b1a5-d584-72bc-9bb0-6f6ed37be5ed",

  // Everything below is optional. Values shown are the defaults.
  "cdn": "https://snapshot.strata.charisol.io",
  "version": "latest",              // or a snapshot version id to pin
  "outDir": "src/strata",            // where `strata sync` writes generated files;
                                     // default is "strata-ds" when the app has no src/ folder
                                     // ("strata" would sit next to strata.json, which bundlers
                                     // resolve first for `import "./strata"`)
  "live": true,                      // poll for updates in the browser
  "pollInterval": 10000,             // ms, minimum 2000
  "components": true,                // include components in the snapshot
  "theme": {
    "default": "light",              // theme used before the user picks one
    "followSystem": false,           // use prefers-color-scheme when no theme is stored
    "attribute": "data-theme",       // attribute set on <html>
    "storageKey": "strata-theme"     // localStorage key for the chosen theme
  },
  "tailwind": "auto",                // "auto" | "v3" | "v4" | false
  "telemetry": {
    "enabled": true,                 // never sends from localhost or NODE_ENV=development
    "appName": null
  },
  "private": false                   // true: CLI and provider require STRATA_SYNC_TOKEN
}
```

- `additionalProperties: false`, except the legacy keys below, so a typo such as `"projectID"` is an editor error and a `strata doctor` error.
- No secrets. A `syncToken` key is a schema error with the message "Move the sync token to the STRATA_SYNC_TOKEN environment variable."

### Legacy keys (v2 `strata.json`)

Accepted in v3 with one warning per key from the CLI (and in development from the provider). `strata init` on a folder with a v2 file rewrites it to v3 keys after asking.

| v2 key | v3 key |
| :--- | :--- |
| `snapshotCdnBase` | `cdn` |
| `output`, `outputCss` | `outDir` (files get fixed names inside it) |
| `variablesOnly: true` | `components: false` |
| `reportUsage` | `telemetry.enabled` |
| `appName` | `telemetry.appName` |
| `syncToken` | error (D9): read from `STRATA_SYNC_TOKEN`. `strata init` moves it to `.env.local`; `strata sync` refuses to run until it is moved, because the app would otherwise fail in `defineStrata` |

### One normalizer for CLI and runtime

`src/config/normalize.ts` is pure (no `fs`, no `window`):

```ts
normalizeConfig(raw: unknown): { config: ResolvedStrataConfig; warnings: ConfigWarning[]; errors: ConfigError[] }
snapshotUrl(config): string     // the only copy of the URL logic (replaces 3 copies today)
```

The CLI, the provider and `strata doctor` all call it, so a field means the same thing everywhere. `ResolvedStrataConfig` has every default filled in.

## 3. The generated folder `src/strata/`

`strata sync` writes these files. Each starts with a header: `Generated by @strata-ds/core <version> from strata.json. Do not edit. Run "npx strata sync" to update.`

### `index.js` and `index.d.ts`

```js
// index.js — Generated by @strata-ds/core 3.0.0 from strata.json. Do not edit.
import { defineStrata } from "@strata-ds/core/server";
import config from "../../strata.json";
import snapshot from "./snapshot.json";

export const strata = defineStrata(config, snapshot);
```

```ts
// index.d.ts — Generated. Do not edit.
import type { StrataBundle } from "@strata-ds/core";
export declare const strata: StrataBundle;
```

- Always JavaScript plus a declaration file, for TypeScript and JavaScript apps alike. A `.ts` file importing JSON needs `resolveJsonModule` in `tsconfig.json`, which the Vite template does not set; every bundler resolves a JSON import from a `.js` file, and TypeScript reads the types from `index.d.ts`. So the CLI never has to edit `tsconfig.json`.
- The relative path to `strata.json` is computed from `outDir`. `strata.json` stays the single source; nothing is copied out of it.
- Create React App forbids imports outside `src/`. When the CLI detects `react-scripts`, it writes the normalized config inline in `index.js` instead of importing it, and `strata sync` (at the start of `start` and `build`) keeps it current. `strata doctor` reports this mode.
- `defineStrata(config, snapshot?)` validates with `normalizeConfig`, returns a frozen `StrataBundle = { config: ResolvedStrataConfig; snapshot?: Snapshot }`. It is also the escape hatch for apps that do not use the CLI: `defineStrata(require("./strata.json"))`.
- Next.js examples import it as `@/strata`, which resolves for both `src/strata` and `strata` with the default `@/*` alias.

### `snapshot.json`

The CDN snapshot as fetched (schema 1.0 or 2.0), sanitized (§7.4). Used for the first render, offline, and in tests. Includes components unless `components: false`.

The CDN file is also called `strata.json`. To avoid two different files with the same name in the user's project, the local copy is always `snapshot.json`, and the docs always call the CDN file "the snapshot".

### `tokens.css`

```css
/* Generated by @strata-ds/core 3.0.0 ... */
:root, [data-theme="light"] {
  --color-brand-500: #2563EB;
  --space-2: 8px;
  --color-bg-surface: var(--color-white);
}
[data-theme="dark"] {
  --color-bg-surface: var(--color-gray-900);
}
```

Same structure as the backend `variables.css` (token-contract-v1 D14), built from the snapshot by the same SDK function the runtime uses (§5.2). Imported once in the app entry, it gives correct colors before React runs and when JavaScript fails.

### `strata-env.d.ts`

Module augmentation that turns on autocompletion for this project's secondary tokens, components and themes (§6).

### Tailwind files (only when Tailwind is detected or configured)

| Tailwind | File | Use |
| :--- | :--- | :--- |
| v4 | `tailwind.css` | Colors: `@theme { --color-bg-surface: #FFFFFF; ... }` with the default-theme literal, which registers the utility (`bg-bg-surface`). Tailwind puts theme variables in `@layer theme`; `tokens.css` is unlayered, so its `:root` and `[data-theme]` values win at runtime and themes switch. Other tokens map to Tailwind namespaces under different names: `@theme inline { --spacing-2: var(--space-2); --radius-md: var(--radius-md) ... }`. A variable is never defined as a reference to itself. Import after `tailwindcss`. |
| v3 | `tailwind.preset.cjs` | `module.exports = { theme: { extend: { colors: { bg: { surface: "var(--color-bg-surface)" } }, spacing: { 2: "var(--space-2)" }, ... } } }`. Add to `presets`. |

Values are `var(--…)`, so theme switching works at runtime, and Tailwind IntelliSense autocompletes `bg-bg-surface`, `p-2`, `rounded-md`. Name mapping is the same as the backend's Tailwind export (`utils/exporters/tailwind.js`, token-contract-v1 Task 5.1): colors by type (a project color without the `color-` prefix keeps its name: `bg-card-elevated-bg`; 2.x stores that type colors as `"string"` count when the value is a color), deprecated aliases get no utility, and 2.x `spacing-*` / `border-radius-*` names only fill keys the contract names leave free.

**Known conflict (Phase 6).** The contract's palette and scale names are Tailwind's default names with different values (`color-blue-500`, `color-gray-*`, `radius-sm/md/lg`, `shadow-sm/md`, `font-size-lg/xl`). In an existing Tailwind app, Strata's values replace Tailwind's for `bg-blue-500`, `rounded-md`, `shadow-md`, `text-lg`…: in v3 through the preset, in v4 already through `tokens.css` (v4 utilities read `var(--color-blue-500)`). Open decision; see phase-5-6-summary.md.

## 4. The provider

### API

```tsx
<StrataProvider
  config={strata}                      // required in v3: StrataBundle from defineStrata
  syncToken={process.env.NEXT_PUBLIC_STRATA_SYNC_TOKEN} // only for private projects
  onSyncError={(e) => ...}             // optional callbacks (functions cannot live in JSON)
  onSyncSuccess={(data) => ...}
  onSyncStart={() => ...}
>
```

Everything else comes from `config`.

Legacy props (`syncEnabled`, `projectId`, `snapshotCdnBase`, `syncUrl`, `syncInterval`, `initialData`, `userDesignSystem`, `persistCache`, `injectCssVars`, `reportUsage`, `appName`, `environment`) still work in 3.x:

- Without `config`, the provider builds one from them exactly as 2.x does, including `syncEnabled` defaulting to `false`. A v2 app upgrades with no code change.
- With `config`, a legacy prop overrides the matching config field.
- Each legacy prop logs one `console.warn` in development naming the `strata.json` key to use. Production logs nothing.
- `userDesignSystem` stays as the supported way to render a fixed design system in Storybook and tests, under the new name `snapshot` (prop), with `userDesignSystem` as an alias.

### Internal structure

`StrataProvider.tsx` (581 lines today) is split:

```text
src/providers/StrataProvider.tsx   composition only, < 120 lines
src/runtime/store.ts               external store (useSyncExternalStore): snapshot, status, source, lastSynced
src/runtime/sync.ts                fetch + ETag + validation + polling + backoff; no React
src/providers/useProviderRuntime.ts  the provider's effects (cache, sync, <style>, themes, telemetry)
src/providers/context.ts           context + useStrata (2.x fields, read from the store)
src/runtime/cache.ts               localStorage last-known-good, read in an effect only
src/runtime/styles.ts              build CSS text from a snapshot; mount/update one <style>
src/runtime/theme.ts               theme state, data-theme attribute, storage, system preference
src/config/normalize.ts            §2
src/telemetry/heartbeat.ts         unchanged contents, new start conditions (§8)
```

`useSyncExternalStore` lets `useToken` and `useComponents` subscribe to slices without re-rendering the whole tree on each poll, and has a `getServerSnapshot` for SSR.

### Render and hydration rules

1. Server render and first client render use only `config.snapshot` (or the empty snapshot). Never `localStorage`, never `Date.now()`. Server HTML and first client render match.
2. After mount, an effect reads the `localStorage` cache. If it is newer than `config.snapshot` (by `_meta.generatedAt`), it is applied.
3. If `config.live`, polling starts after mount. First fetch immediately, then every `pollInterval`. Polling pauses while `document.visibilityState === "hidden"` and resumes with an immediate fetch on `visibilitychange`.
4. On network errors, the interval backs off (×2, max 5 minutes) and resets on the next success. 4xx errors stop polling for `401`/`403`/`404` and call `onSyncError` once, with a message that names the fix (§9).

### `"use client"`

Every entry module the provider and hooks live in is emitted with `"use client"` as its first line (Rollup `output.banner` for the client entry, and `preserveModules` so the directive stays per module). A server component can import `StrataProvider` and render it directly. `token()` and `defineStrata` live in a server-safe entry (§10) so they can run in server components.

## 5. Tokens and themes at runtime

### 5.1 Snapshot model

```ts
type Snapshot = SnapshotV1 | SnapshotV2;     // _meta.schemaVersion "1.0" | "2.0"
function readSnapshot(s: Snapshot): NormalizedSnapshot;

interface NormalizedSnapshot {
  themes: { id: string; name: string; default?: boolean }[];   // V1: [{ id: "light", default: true }]
  tokens: Map<string, {
    name: string;                 // "color-bg-surface" (no --)
    value: string;                // default-theme value, may be var(--x)
    values?: Record<string, string>;   // per theme, color tokens only
    type: string;
    set?: "primary" | "secondary";
    tier?: "primitive" | "semantic" | "component";
    description?: string;
    deprecated?: { aliasOf: string };
  }>;
  components: Record<string, ComponentNode>;
  meta: { projectId: string; generatedAt?: string; contractVersion?: number };
}
```

The rest of the SDK reads only `NormalizedSnapshot`. The 2.x `DesignSystemData` shape is still produced for `useStrata().designSystem`, so existing code keeps working.

### 5.2 One stylesheet, not inline styles

`buildTokenCss(snapshot, { attribute })` returns the text in §3 `tokens.css`. The CLI writes it to a file; the runtime puts it into one element:

```html
<style id="strata-tokens" data-strata-version="3.0.0">…</style>
```

- Inserted at the start of `<head>` so the app's own CSS, loaded later, can override a token on purpose.
- Updated in place on each sync that changes tokens. Removed tokens disappear. No inline styles on `<html>`, so `[data-theme]` selectors work.
- When the app also imports `src/strata/tokens.css`, both define the same variables; the runtime element only matters after a live update. No flash.
- `injectCssVars: false` (legacy prop) and `config.injectStyles: false` (hidden key, for apps that only want data) turn it off.

### 5.3 Themes

```ts
const { theme, setTheme, themes, resolvedTheme } = useStrataTheme();
// theme: "light" | "dark" | "system" | custom ids, typed from StrataThemes (§6)
```

- Sets `config.theme.attribute` (default `data-theme`) on `document.documentElement`.
- Stores the choice in `localStorage[config.theme.storageKey]`.
- `"system"` follows `prefers-color-scheme` and updates on change.
- To avoid a flash of the wrong theme on server-rendered pages, the SDK exports `<StrataThemeScript />`, a tiny inline script for `<head>` that sets the attribute before paint (the same approach as `next-themes`). The Next.js examples use it; Vite apps do not need it.
- If the app already uses `next-themes` or its own toggle with the same attribute, the docs say to keep it and skip `useStrataTheme`; the Strata CSS only reads the attribute.

### 5.4 Token helpers

```ts
token("color-bg-surface")            // "var(--color-bg-surface)" — works in server and client code
token("space-2", "8px")              // "var(--space-2, 8px)"
useToken("color-bg-surface")         // "#FFFFFF" — resolved for the current theme, re-renders on change
useTokens()                          // ReadonlyMap of all resolved values for the current theme
```

`token()` is the recommended way to use tokens in inline styles, CSS-in-JS and component libraries. `useToken()` is for places that need a literal (canvas, charts, `<meta name="theme-color">`).

Resolution (`resolveToken(snapshot, name, themeId)`): take `values[themeId]`, else `value`, then follow `var()` references in the same theme with cycle detection. It replaces the resolver copies in `hook/useCardData.ts` and `registry/ComponentFactory.ts:138`.

## 6. Autocompletion

### 6.1 Types the package ships

```ts
// src/contract/names.ts, generated by scripts/sync-contract.ts from token-contract.v1.json
// (a byte-for-byte copy of the backend contract; its sha256 equals GET /v1/token-contract's hash)
export interface StrataPrimaryTokens { /** Card background. Cards, modals, panels. */ "color-bg-surface": true; ... }
export type PrimaryTokenName = keyof StrataPrimaryTokens;   // 120 names

// Empty registries the app fills by augmentation
export interface StrataSecondaryTokens {}
export interface StrataDeprecatedTokens {}
export interface StrataComponents {}
export interface StrataThemes { light: true; dark: true }

export type TokenName =
  | PrimaryTokenName
  | Extract<keyof StrataSecondaryTokens, string>
  | Extract<keyof StrataDeprecatedTokens, string>;
export type ThemeName = Extract<keyof StrataThemes, string>;            // setTheme takes ThemeName | "system"
export type ComponentName = [keyof StrataComponents] extends [never] ? string : Extract<keyof StrataComponents, string>;
```

Primary tokens are a fixed contract (token-contract-v1 D1), so they autocomplete in every project with no generation step. `token("color-bg-surfce")` is a type error. The `--color-bg-surface` form still works at runtime but is not in the types (one completion per token). Until `strata-env.d.ts` lists components, any component name is allowed, so 2.x code keeps compiling.

`token` has a second, `@deprecated` overload for deprecated aliases, added only when the project has some: editors then strike through `token("color-bg-canvas")`, and typo errors stay a single message otherwise.

The registries are declared once, in the `.` declarations. The `/server` and `/chakra` declaration bundles import `token`, the registries and the name types from `"@strata-ds/core"` (a rollup plugin in the dts build), so one `declare module "@strata-ds/core"` also types `token` from `/server`. Checked against the packed tarball under `bundler`, `node16` and `node10` resolution (`test/package/types.test.ts`).

**Editor limitation.** TypeScript shows no JSDoc for string-literal completions, so `token("` lists names without descriptions, and hovering the string shows nothing. Descriptions are in `strata-env.d.ts` and `names.ts` for reading. Checked with the language service in `test/types/editor.test.ts`.

### 6.2 Generated augmentation

```ts
// src/strata/strata-env.d.ts — Generated. Do not edit.
import type { StrataComponentProps } from "@strata-ds/core";

declare module "@strata-ds/core" {
  interface StrataSecondaryTokens {
    /** Gradient end color for the hero banner. */
    "color-hero-gradient-end": true;
  }
  interface StrataDeprecatedTokens {
    /** @deprecated Use color-bg-page. */
    "color-bg-canvas": true;
  }
  interface StrataComponents {
    /** Primary call-to-action button. Variants: primary, secondary. */
    Button: StrataComponentProps<"button", "primary" | "secondary">;
    Navbar: StrataComponentProps<"nav">;
  }
  interface StrataThemes { light: true; dark: true; "brand-b": true }
}
export {};
```

- Descriptions become JSDoc (`*/` escaped, line breaks folded). Editors show them for component names (`useComponents().Button`), not for token strings (§6.1).
- `@deprecated` on aliases documents the replacement; the deprecated `token` overload makes editors strike through the call.
- A token goes in `StrataSecondaryTokens` when its name is not one of the package's primary names, so a primary token added by a newer contract is still typed.
- `StrataComponentProps<Tag, Variant>` = the intrinsic props of `Tag` plus `variant?: Variant` and `children`.

With the augmentation:

```tsx
const { Button } = useComponents();     // Button: ComponentType<StrataComponentProps<"button", ...>>
<Button variant="primary">Save</Button> // variant autocompletes
<StrataComponent name="Navbar" />       // name autocompletes
```

`useComponents()` returns a typed object whose entries are always defined: a missing component renders the provider's `componentFallback` (nothing by default; named `componentFallback`, not `fallback`, so it is not mistaken for a Suspense fallback) and warns once in development with the available names, once data has loaded. It is a `Proxy` over the registry: only PascalCase keys get the fallback, `in` and `Object.keys` still list only real components, and the fallback component keeps its identity across renders. `useComponent(name)` still returns `null` for a missing name. `DynamicComponent` is `StrataComponent`.

### 6.3 Where autocompletion appears

| Where | How | Needs |
| :--- | :--- | :--- |
| `token("…")`, `useToken("…")` in TS/JS | Types above | Nothing for primary; `strata-env.d.ts` for secondary |
| `useComponents().…`, `<StrataComponent name>` | Types above | `strata-env.d.ts` |
| `useStrataTheme().setTheme("…")` | Types above | Nothing for light/dark |
| Tailwind classes (`bg-bg-surface`) | Tailwind IntelliSense reads `tailwind.css` / preset | Tailwind IntelliSense extension (`strata init --vscode` recommends it when the app uses Tailwind) |
| `var(--…)` in `.css` files | VS Code's CSS service only completes variables from the same file, so `strata init` offers to add the `vunguyentuan.vscode-css-variables` recommendation and `"cssVariables.lookupFiles": ["src/strata/tokens.css"]` to `.vscode/` | That extension (optional) |
| `strata.json` fields | `$schema` | Nothing |

JS projects get the same completion: VS Code's TypeScript service reads `strata-env.d.ts` for `.js`/`.jsx` files when it is inside the project. `strata init` adds a `jsconfig.json` `include` entry when the project has neither `tsconfig.json` nor `jsconfig.json`.

## 7. CLI

Bin names stay `strata` and `strata-ds`. One file per command under `src/cli/commands/`. Arguments parsed with Node's `util.parseArgs` (no new dependency). Every command supports `--help`, `--cwd`, `--json` (machine output for agents and CI), and exits non-zero on failure.

### 7.1 `strata init`

```text
npx strata init                  # asks for the project id only
npx strata init --project <id>   # no questions (CI, AI agents, Handoff copy-paste)
```

1. Find the app root (nearest `package.json`). Refuse to run inside `node_modules`.
2. Detect: framework (`next` + App/Pages Router by folder, `vite`, `react-scripts`, `@remix-run/*`, `astro`), TypeScript, Tailwind version, package manager (lockfile), existing UI libraries (Chakra, MUI, Mantine), existing `strata.json` (v2 → offer upgrade).
3. Ask for the project id if not given. Validate it by fetching the snapshot. A `401`/`403` means private: ask for the sync token (masked), offer to write it to `.env.local` with the right prefix (`NEXT_PUBLIC_`, `VITE_`, `REACT_APP_`), and add `.env.local` to `.gitignore` if missing.
4. Write `strata.json` with only `$schema` and `projectId` (plus `private: true` when needed).
5. Run `sync` (§7.2).
6. Prefix the `dev` and `build` scripts (`start` and `build` for CRA) with `strata sync && `, for example `"dev": "strata sync && next dev"`. `pre*` scripts are not used because Yarn 2+ never runs them. Scripts that already contain `strata sync` are left alone. The change is printed as a diff. `--no-scripts` skips this step.
7. Print the remaining code change for the detected framework: the exact file path and the exact lines to add (from the examples in [04](./04-docs-and-examples.md)), and a "you should see" check.

`init` never edits the user's source files. A `--write-provider` flag that applies the change with a codemod is listed under "Later".

### 7.2 `strata sync`

```text
npx strata sync            # fetch and write src/strata/*
npx strata sync --check    # CI: exit 1 if the published snapshot differs from snapshot.json
npx strata sync --offline  # regenerate files from the existing snapshot.json only
```

- Token from `STRATA_SYNC_TOKEN`, or the framework-prefixed variable, read from the environment and from `.env`, `.env.local` (simple parser, no dependency).
- On network failure with an existing `snapshot.json`: warn, regenerate the other files from it, exit 0. With no existing snapshot: exit 1 with the fix.
- Writes files only when their content changed, so running it before `dev` does not trigger a dev-server reload every time.
- Prints a one-line summary: `Strata: 132 tokens (120 primary, 12 secondary), 2 themes, 9 components → src/strata/`.

### 7.3 `strata doctor`

Runs the checks below, prints each as pass, warn or fail with a fix, and exits 1 on any fail. Each check has a stable code that the docs troubleshooting table and `onSyncError` messages use.

| Code | Check |
| :--- | :--- |
| `S001` | `strata.json` exists and is valid against the schema |
| `S002` | Project reachable at the configured CDN; `401`/`403` → token problem; `404` → wrong id or not published |
| `S003` | `src/strata/` exists, was generated by a compatible SDK version, and no file (`strata.json`, `strata.ts`, …) shadows it for imports |
| `S004` | `snapshot.json` matches the published snapshot (warn only) |
| `S005` | `StrataProvider` is imported somewhere in the source (grep) |
| `S006` | `tokens.css` is imported somewhere (grep), or the app intentionally relies on runtime injection |
| `S007` | One copy of `react` and of `@strata-ds/core` in `node_modules` |
| `S008` | `react` ≥ 18 |
| `S009` | Next.js App Router: no `"use client"` on `app/layout.*` added for Strata (warn) |
| `S010` | Private project and no token in the environment |
| `S011` | Tailwind detected but `tailwind.css` / preset not referenced (warn) |
| `S012` | Legacy `strata.json` keys or legacy provider props in source (warn, with the replacement) |

### 7.4 Sanitizing

Values written to CSS are checked with one function, `sanitizeCssValue`: reject `}`, `{`, `;`, `<`, unbalanced quotes and parentheses, and `url(` with a non-`https:`/`data:` scheme. A rejected value is skipped with a warning naming the token. This replaces the two special cases in `cli/retrieve.ts:39-73` and applies to the runtime `<style>` as well, so a malformed or hostile value cannot break out of the stylesheet.

### 7.5 Old commands

- `strata run`, `strata snapshot`: run `sync` and print "renamed to `strata sync`" once.
- Unknown commands: print help and exit 1. No silent fetch.
- `postinstall` is removed from `package.json`. The `strata sync &&` prefix on `dev` and `build` replaces it, and it runs under every package manager.

## 8. Telemetry

Contents unchanged (`telemetry/heartbeat.ts`). Start conditions:

- `config.telemetry.enabled` and `config.live` are true, and
- not `localhost`, `127.0.0.1`, `*.local`, or `process.env.NODE_ENV === "development"` (statically replaced by bundlers), and
- `environment !== "development"` when the legacy prop is passed.

`sdkVersion` comes from the build-time constant only. The build-time registration in `postinstall` moves to `strata sync` and runs only when `CI=true` and telemetry is enabled, with no `hostname` (the CI provider name instead, from env such as `GITHUB_ACTIONS`, `VERCEL`, `NETLIFY`). The docs list exactly what is sent and how to turn it off in `strata.json`.

## 9. Errors a developer sees

Every user-facing message names what happened and the fix, and carries a doctor code:

```text
[strata] S002 Project 01a1b1a5… returned 404 from https://snapshot.strata.charisol.io.
         Check "projectId" in strata.json, and that the project has been published.
         Run: npx strata doctor
```

`onSyncError` receives `{ code, message, source, doctorCode }`. `code` and `source` keep their 2.x meaning.

## 10. Packaging

```text
@strata-ds/core
  .                  provider, hooks, components ("use client" modules)
  ./server           defineStrata, token, readSnapshot, buildTokenCss, types (no React, no "use client")
  ./chakra           StrataChakraProvider, toChakraTheme, Card, DefaultCard (needs @chakra-ui/react as a peer)
  ./strata.schema.json
  ./package.json
```

`token` and `defineStrata` are also re-exported from `.` for convenience. The server entry exists so server components and Node scripts can use them without pulling in React context code.

`package.json`:

```jsonc
{
  "type": "module",
  "main": "./dist/cjs/index.cjs",
  "module": "./dist/esm/index.js",
  "types": "./dist/types/index.d.ts",
  "exports": {
    ".":        { "types": "./dist/types/index.d.ts",  "import": "./dist/esm/index.js",  "require": "./dist/cjs/index.cjs" },
    "./server": { "types": "./dist/types/server.d.ts", "import": "./dist/esm/server.js", "require": "./dist/cjs/server.cjs" },
    "./chakra": { "types": "./dist/types/chakra.d.ts", "import": "./dist/esm/chakra.js", "require": "./dist/cjs/chakra.cjs" },
    "./strata.schema.json": "./strata.schema.json",
    "./package.json": "./package.json"
  },
  "sideEffects": false,
  "bin": { "strata": "./dist/cli/index.js", "strata-ds": "./dist/cli/index.js" },
  "peerDependencies": {
    "react": ">=18", "react-dom": ">=18",
    "@chakra-ui/react": "^2.8", "@emotion/react": "^11", "@emotion/styled": "^11", "framer-motion": ">=10"
  },
  "peerDependenciesMeta": {
    "@chakra-ui/react": { "optional": true }, "@emotion/react": { "optional": true },
    "@emotion/styled": { "optional": true }, "framer-motion": { "optional": true }
  },
  "dependencies": {}
}
```

Core has no runtime dependencies besides React. CJS files use `.cjs` so `"type": "module"` is correct for both formats.

## 11. Repository layout after the work

```text
src/
  index.ts  server.ts  chakra.ts
  config/      normalize.ts  schema.ts (source of strata.schema.json)
  contract/    token-contract.v1.json  token-contract.v1.sha256  names.ts (generated)
  runtime/     store.ts  sync.ts  cache.ts  styles.ts  theme.ts  resolve.ts  snapshot.ts
  providers/   StrataProvider.tsx  StrataThemeScript.tsx
  hooks/       useStrata.ts  useStrataTheme.ts  useToken.ts  useComponents.ts  useComponent.ts
  components/  StrataComponent.tsx  StrataDebug.tsx  StrataErrorBoundary.tsx
  registry/    ComponentRegistry.ts  ComponentFactory.ts
  chakra/      StrataChakraProvider.tsx  toChakraTheme.ts  Card.tsx  DefaultCard.tsx
  cli/         index.ts  commands/{init,sync,doctor}.ts  detect.ts  env.ts  generate/{index,css,dts,tailwind}.ts
  telemetry/   heartbeat.ts
test/          unit (vitest), types (tsd / expect-type), fixtures/{snapshot-v1,snapshot-v2,...}.json
examples/      vite-react-ts  next-app-router  next-pages-router  existing-next-tailwind-v4
               existing-vite-chakra  private-project  javascript-vite
e2e/           playwright tests run against every example with a mock CDN
docs/          getting-started  new-app  existing-app  tokens  themes  components  offline
               strata-json  cli  troubleshooting  migrate-to-v3  api
scripts/       check-docs.ts  sync-contract.ts  build-schema.ts
```

## 12. Testing

| Layer | Tool | What |
| :--- | :--- | :--- |
| Unit | Vitest + jsdom | normalizer, snapshot reader, resolver, CSS builder, sanitizer, sync state machine (fake timers, mocked fetch), cache, theme |
| React | Vitest + Testing Library | provider render/hydration (`renderToString` then `hydrateRoot`, assert no mismatch warning), hooks, legacy props |
| Types | `expect-type` in `test/types/*.test-d.ts`, run by `vitest --typecheck` | `token()` accepts primary names and rejects typos; augmentation adds secondary and components; legacy props still type-check |
| CLI | Vitest with temp directories and a local HTTP server | init in fixture apps (Next, Vite, CRA, plain), sync, `--check`, offline, doctor codes |
| Package | `publint`, `@arethetypeswrong/cli`, `size-limit` | exports correct for ESM, CJS, `node16`, `bundler`; core ≤ 12 kB min+gzip |
| Examples | `npm run build` in every `examples/*` against the packed tarball (`npm pack`) | the published artifact works, not the source |
| E2E | Playwright against each example, served with a mock CDN (`e2e/mock-cdn.ts`) | first paint colors, live update, theme toggle, offline fallback, no console errors, no hydration warnings |
| Docs | `scripts/check-docs.ts` | every code block marked `<!-- example: path -->` in `README.md` and `docs/` is byte-identical to that file in `examples/`; no `YOUR_`, `PROJECT_ID`, `<project-id>` placeholders; every link resolves |

CI (`.github/workflows/ci.yml`) runs all of these on every pull request. The publish workflow requires them to pass.
