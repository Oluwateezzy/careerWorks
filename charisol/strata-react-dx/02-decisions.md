# 02 — Decisions

These are fixed for [03-implementation-plan.md](./03-implementation-plan.md). Each one gives the choice, why, and what was set aside. Open questions are at the end.

## D1. `strata.json` is the single source of configuration.

**Choice.** Everything that configures a project lives in `strata.json` at the app root: project id, CDN, version pin, output folder, live sync, poll interval, themes, Tailwind, telemetry, private flag ([01 §2](./01-architecture.md)). The CLI reads it directly. The provider reads it through the generated `src/strata/index.js`, which imports it. The only provider props in the documented setup are `config`, `syncToken` (private projects) and the three callbacks.

**Why.**

- Today the same `projectId` and CDN URL are written in `strata.json` and again in provider props (00 §2), and the two can disagree. With one file they cannot.
- JSON is readable by the CLI, the provider, CI, `strata doctor`, AI agents and the Strata Handoff page. Props are readable only by React.
- A `$schema` gives editor autocompletion and validation for free (D9).

**Set aside.**

- `strata.config.ts`. Typed and can hold functions, but needs a TypeScript loader in the CLI (`jiti`, `tsx`) and cannot be read by tools that are not Node. The callbacks are the only functions, and they belong in React anyway.
- Reading `strata.json` with a bundler plugin (Vite/Next/Webpack). Zero imports for the user, but one plugin per bundler to write, test and keep working across bundler majors, and it fails silently in bundlers we did not cover. A plain `import` works in every bundler.
- Keep props as the primary API and make `strata.json` optional. That is today's situation.

## D2. Props keep working through 3.x, with warnings in development.

**Choice.** A v2 app upgrades to 3.0 with no code change. Legacy props map to config fields ([01 §4](./01-architecture.md)). Without `config`, 2.x behavior including `syncEnabled = false` is preserved exactly. With `config`, a prop overrides the field. Each legacy prop warns once in development, naming the `strata.json` key. 4.0 removes them.

**Why.** There are connected apps in production on 2.x (counted in Task 0.4). A major version is already needed for D5, and it should not also force every app to rewrite its provider on the same day.

**Set aside.** Removing props in 3.0. Cleaner, but turns a dependency bump into a code change for every consumer.

## D3. The generated folder `src/strata/` is committed.

**Choice.** `strata sync` writes `index.js` (with `index.d.ts`), `snapshot.json`, `tokens.css`, `strata-env.d.ts` and the Tailwind file into `outDir` (default `src/strata`, or `strata-ds` when the app has no `src/` folder: a root `strata/` folder sits next to `strata.json`, and bundlers resolve `./strata` to `strata.json` before the folder's `index.js`; changed in Phase 6). The files are committed. Every file has a "generated, do not edit" header.

**Why.**

- Builds and CI work offline and are reproducible: the build uses what was reviewed, not what the CDN serves at build time.
- Types are present right after `git clone`, before anyone runs a command, so autocompletion works immediately.
- A design change shows up as a reviewable diff in `snapshot.json` and `tokens.css`.

**Set aside.**

- Generating into `node_modules/.strata` (Prisma style). No noise in the repo, but types disappear on clean installs and CI needs network for every build.
- Gitignoring `src/strata/`. Same problems.

## D4. The CDN default is built in. Live sync is on by default.

**Choice.** `cdn` defaults to `https://snapshot.strata.charisol.io`, the value the Handoff page already generates. `live` defaults to `true` when `config` is used. `pollInterval` defaults to 10 000 ms, with a 2 000 ms minimum, and polling pauses while the tab is hidden.

**Why.**

- A user should never need to know or type the CDN URL. Today there are three different ones (00 §3).
- The product promise is "change it in Strata, see it in the app". An SDK that does nothing until `syncEnabled={true}` breaks that promise for anyone who copies a partial example.
- 3 s polling across many tabs and apps is mostly `304`s, but it is still a request every 3 s per tab. 10 s keeps the "live" feel in development and costs a third. Pausing hidden tabs removes most of the rest.

**Condition.** Task 0.3 must confirm `snapshot.strata.charisol.io` serves `/snapshots/{id}/strata.json` with `ETag`, CORS for any origin, and the same content as the CloudFront URL. If it does not, the default is whichever host does, and the Handoff page is changed to match. The other hosts keep working when passed as `cdn`.

**Set aside.** No default (today). Per-environment defaults (adds a field nobody asked for).

## D5. Core has no UI framework. Chakra moves to `@strata-ds/core/chakra`.

**Choice.**

- `StrataProvider` no longer renders `ChakraProvider`. Core depends only on React.
- `@strata-ds/core/chakra` exports `StrataChakraProvider` (the 2.x Chakra theme, now built from contract names with legacy-name fallbacks), `toChakraTheme(snapshot)`, `Card`, `DefaultCard`.
- Chakra, Emotion and Framer Motion become optional peer dependencies.
- This is the breaking change that makes the release 3.0.0.

**Why.** "Use on an existing application" is the main request. An SDK that replaces the host's Chakra theme, or installs Chakra into a MUI or Tailwind app, cannot be added safely to an existing app (00 §6). CSS variables work with every styling approach.

**Migration.** Apps that relied on Chakra theme keys from Strata (`colors["bg-surface"]`, `space[2]`) wrap their tree in `StrataChakraProvider` instead. `strata doctor` (`S012`) finds Chakra usage together with `StrataProvider` and says so. [04 §9](./04-docs-and-examples.md) has the example.

**Set aside.** Keep Chakra in core behind a prop (`chakra={false}`). The dependency and bundle cost stay for everyone.

## D6. Tokens reach the page through one `<style>` element and `data-theme`.

**Choice.** The runtime writes `:root`/`[data-theme]` blocks into `<style id="strata-tokens">` at the start of `<head>` and updates it on sync ([01 §5.2](./01-architecture.md)). Theme switching sets `data-theme` on `<html>`. Inline styles on `<html>` are no longer written.

**Why.**

- Inline styles beat every stylesheet, so the backend's `[data-theme="dark"]` blocks (token-contract-v1 D14) could never apply (00 §6).
- Same structure as `variables.css` and the generated `tokens.css`, so all three paths agree.
- At the start of `<head>`, the app's own CSS can still override a token deliberately.
- Removed tokens disappear on the next update.

**Set aside.** Constructable stylesheets (`adoptedStyleSheets`). Cleaner API, but not visible in "view source", harder to debug, and no SSR story.

## D7. Primary token names ship in the package. Everything else is generated.

**Choice.** The package includes a checked copy of `token-contract/v1.json` and builds `PrimaryTokenName` (120 names) from it. Secondary tokens, deprecated aliases, components and custom themes come from `strata-env.d.ts`, written by `strata sync` with module augmentation ([01 §6](./01-architecture.md)).

The copy is checked like the frontend's (token-contract-v1 D1): `scripts/sync-contract.ts` copies it from the backend repo, and a test compares its sha256 to `src/contract/token-contract.v1.sha256` and to `GET /v1/token-contract` in a scheduled CI job.

**Why.**

- Primary names are a fixed contract, the same in every project. Shipping them means `token("color-bg-surface")` autocompletes the moment the package is installed, even before `strata init`.
- Module augmentation is the standard TypeScript way to let an app add names to a library's types (used by MUI, styled-components, Next.js). It needs no build plugin and works in `.js` files through the TypeScript language service.

**Set aside.**

- Generating all names, including primary. Works, but nothing autocompletes until the CLI has run.
- A TypeScript language service plugin. More powerful, but needs per-editor setup and does not affect `tsc`.

## D8. Strict names, with an explicit escape hatch.

**Choice.** `token()`, `useToken()` and `setTheme()` accept only known names. A typo is a type error. `token.unsafe(name: string)` exists for names built at runtime and is documented as such.

**Why.** Autocompletion is only half the value. The other half is that a renamed or removed token fails the build, not production. With `string & {}` widening, a typo would compile.

**Set aside.** Accepting any string with suggestions (`TokenName | (string & {})`). Better for quick prototyping, worse for the "not vague" goal.

## D9. `strata.json` has a published JSON Schema.

**Choice.** `strata.schema.json` ships in the package root, generated from `src/config/schema.ts` (the same source the normalizer validates against). `strata init` writes `"$schema": "./node_modules/@strata-ds/core/strata.schema.json"`. The schema is also published at a stable URL (`https://strata.charisol.io/schema/strata.json`, Task 8.4) for people who prefer a URL.

**Why.** Autocompletion and validation of the config file itself, offline, in every major editor, with descriptions on hover. The local path always matches the installed SDK version.

## D10. The CLI does the setup. It never edits the user's source code.

**Choice.** `strata init` writes `strata.json`, `src/strata/*`, the `dev`/`build` script prefix, `.env.local` (private projects, with consent), `.gitignore` (adds `.env.local` if missing), and optionally `.vscode/` recommendations. It prints the one remaining source edit (wrap the app) for the detected framework, with the file path. `--project <id>` makes it non-interactive. It asks one question for a public project.

**Why.**

- Codemods on someone's `layout.tsx` or `main.tsx` are where setup tools go wrong in existing apps (custom providers, unusual file names, monorepos). A printed three-line edit is predictable and the developer sees it.
- One question replaces seven (00 §8). Every other value has a default.
- `--project` lets the Handoff page and AI agents give one copy-paste command.

**Set aside.** `--write-provider` codemod (listed under "Later" in the plan). A separate `create-strata-app` template (D15 of token-contract-v1 set aside a separate CLI package for the same reasons).

## D11. No network calls during install.

**Choice.** Remove the `postinstall` script. `strata sync` runs at the start of `dev` and `build` (D10) instead. Build-time registration for connected apps moves into `strata sync`, runs only in CI with telemetry enabled, and does not send the hostname.

**Why.** pnpm 10 and Bun skip dependency install scripts by default, Yarn Berry can be configured to, `npm ci --ignore-scripts` is common in CI, and supply-chain scanners flag install scripts that call the network (00 §8). Today the feature silently fails for many users and looks suspicious to the rest. The `__dirname` bug also means it never reported a correct version.

**Set aside.** Keeping `postinstall` as a best-effort extra. It would still be flagged by scanners and still fail silently.

## D12. Server-safe by default.

**Choice.**

- Client modules keep `"use client"` in the published build (Rollup `preserveModules` plus a check in CI that greps the output).
- Server render and the first client render use only `config.snapshot`. The `localStorage` cache is read after mount ([01 §4](./01-architecture.md)).
- `token()` and `defineStrata` are server-safe and also exported from `@strata-ds/core/server`.
- `<StrataThemeScript />` prevents a theme flash on server-rendered pages.

**Why.** Next.js App Router is the default for new React apps. Users must be able to render `<StrataProvider>` from `app/layout.tsx` without making the layout a client component (00 §4), and without hydration warnings (00 §5).

## D13. Every documented example is a tested file.

**Choice.**

- Each example in `README.md` and `docs/` is the content of a file in `examples/`, marked with `<!-- example: examples/<app>/<path> -->` above the code block.
- `scripts/check-docs.ts` fails CI when a block differs from its file, when a block has no marker (except one-line shell commands), when a placeholder (`YOUR_`, `PROJECT_ID`, `<project-id>`, `xxx`) appears, or when a link is broken.
- CI builds every example against the packed tarball and runs Playwright against it ([01 §12](./01-architecture.md)).
- Examples use a real public demo project (D14), so they work when copied, with no edits.

**Why.** "Copy the example and achieve their expected result" is only true if the examples are run. Today the README references a file that does not exist and console messages the code never prints (00 §11). This decision makes that kind of drift a failing build.

## D14. A public demo project backs every example.

**Choice.** Strata keeps one public project, `Strata Demo`, owned by the Strata team, used by every example and the e2e tests' "live" job. It has: all 120 primary tokens, two secondary tokens, the light and dark themes plus one custom theme, and three components (`Button`, `Card`, `Navbar`). Its id is written in the examples. Changes to it go through the same review as code.

The demo keeps the contract default values for the 16 themed color tokens, so the docs can state exact expected values (`color-bg-surface` = `#FFFFFF` light, `#101828` dark). The pasted snippet's id `01a1b1a5-d584-72bc-9bb0-6f6ed37be5ed` is used in these docs as that id. Task 0.3 confirms it is suitable (public, owned by the team) or replaces it everywhere in one commit.

**Why.** A copied example with a real id renders real tokens on the first try. The developer then changes one value in `strata.json` to switch to their own project. Examples with placeholders fail until edited, which is the "not straightforward" complaint.

The Handoff page in the Strata app already generates the same snippets with the user's own id filled in (token-contract-v1 D15), so users coming from there never see the demo id.

**Set aside.** Placeholders. Mock data in the package (`<StrataProvider demo>`): it would not show the real network path.

## D15. Release as 3.0.0 through a beta, with a workflow that can do it.

**Choice.**

- Phase 1 fixes ship as 2.3.x (no breaking changes).
- Phases 2 to 7 ship as `3.0.0-beta.N` on the `next` dist-tag, then `3.0.0` on `latest`.
- The publish workflow is replaced by Changesets (`@changesets/cli`, `changesets/action`): each PR adds a changeset with its bump type; merging the "Version Packages" PR publishes. Prereleases use `changeset pre enter next`.
- `CHANGELOG.md` is generated from changesets. `MIGRATION-v3.md` is written by hand (Task 7.6).

**Why.** The current workflow bumps the patch on every push to `main` (00 §1). It cannot publish a major or a beta, and it publishes changes nobody meant to release yet.

**Set aside.** A manual `workflow_dispatch` with a bump input. Simpler, but no record per change of what the bump is for.

## D16. Error messages carry a doctor code and the fix.

**Choice.** Runtime warnings, `onSyncError`, CLI output and `strata doctor` share codes `S001`–`S012` ([01 §7.3](./01-architecture.md)). The troubleshooting page has one row per code. Messages name the file and field to change.

**Why.** "Sync failed: 401" today gives no hint whether the id, the token, the CDN, or the project's publish state is wrong. One code per cause, one fix per code.

## D17. Size and dependency budget.

**Choice.** Core (`.` entry, min+gzip, React excluded) ≤ 12 kB, enforced by `size-limit` in CI. Zero runtime `dependencies`. The CLI may use only Node built-ins (Node ≥ 18.17 for `fetch` and `util.parseArgs`).

**Why.** Dropping Chakra, Emotion and Framer Motion removes well over 100 kB from consumer bundles. The budget keeps it from coming back.

## Open questions

| # | Question | Default if not answered | Needed by |
| :--- | :--- | :--- | :--- |
| 1 | Is `https://snapshot.strata.charisol.io` the long-term snapshot host? | Yes (D4), subject to Task 0.3. | Task 2.1 |
| 2 | Is `01a1b1a5-d584-72bc-9bb0-6f6ed37be5ed` a public, team-owned project that can be the demo (D14)? | Create a new `Strata Demo` project and use its id. | Task 7.1 |
| 3 | Minimum React version: keep `>=18`? | Yes. React 17 is not supported (needs `useSyncExternalStore`). | Task 4.2 |
| 4 | Are Chakra theme keys from Strata used by any connected app? (Task 0.4 lists apps that have Chakra in their bundle.) | Ship D5 as planned; `StrataChakraProvider` covers them. | Phase 6 |
| 5 | Should a private project's token be usable in the browser at all? A `pt_live_` token in a client bundle is readable by anyone who opens the site. | Yes, as today: it is a read-only token for published tokens. The docs say so plainly and recommend public projects for public sites. | Task 7.4 |

## D18. Token stylesheets use cascade layers.

**Context.** Phase 7's example e2e showed that live sync never reached the screen in apps that import `tokens.css`: the runtime `<style id="strata-tokens">` is first in `<head>` (so the app's CSS can override a token), and the app's CSS bundle, which contains `tokens.css`, comes after it and won.

**Choice.** `tokens.css` declares its values in `@layer strata.snapshot`; the runtime style uses `@layer strata.live`. Both start with `@layer strata.snapshot, strata.live;`. The Tailwind v4 file is one `@theme inline reference` block (utilities read `var(--token)`, and Tailwind emits no copy of the variable).

**Consequences.**

- Live values win over the snapshot whatever the order in the page.
- The app's unlayered CSS wins over both, wherever `tokens.css` is imported.
- In a Tailwind v4 app, Tailwind's own theme variables (`--radius-md`, `--shadow-md`) win over Strata's until the Strata Tailwind file is imported, so `tokens.css` alone changes no Tailwind class.
- Browsers without cascade layers (before Chrome 99, Safari 15.4, Firefox 97) ignore the token rules.

**Rejected.** Inserting the runtime style last in `<head>` (the app could no longer override a token). Raising the runtime rule's specificity (same problem).

