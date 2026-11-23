# 02 — Decisions

These are fixed for [03-implementation-plan.md](./03-implementation-plan.md). Each one gives the choice, why it fits the code and the v1 spec, and what was set aside. The product questions raised with the first draft are answered at the end.

## D1. One contract file. The backend owns it.

**Choice.** `be/contracts/token-contract/v1.json` is the only definition of primary tokens: names, tiers, types, defaults per built-in theme, labels, descriptions, playground metadata, and the legacy alias map. The backend:

- loads it in `be/utils/tokenContract.js`,
- serves it at `GET /v1/token-contract` (public, cacheable),
- copies it into every published snapshot as `token-contract.json`.

The frontend keeps a checked copy at `fe/data/token-contract.v1.json`. `yarn contract:sync` in the frontend copies it from the backend repo. A frontend Jest test compares the copy's `sha256` to `fe/data/token-contract.v1.sha256`, and the backend publishes the same hash in `GET /v1/token-contract`. CI fails on drift. This follows the `audits/openapi-snapshot.json` pattern already in use.

**Why.** Enforcement, seeding, migration, exports, DESIGN.md, the agent skill, the Playground, and the docs page all need the same list. Today there are three default sets with three naming styles (00 §2). One file ends that.

**Set aside.**

- Contract in DynamoDB, editable by admins. The contract is a promise to integrators. It should change only through a reviewed PR and a version bump.
- Frontend fetches the contract at runtime only. The docs page and Playground should render without a backend round trip, and tests need a fixed copy.

## D2. Primary tokens are the 41 spec tokens plus a 79-token palette.

**Choice.** 120 primary tokens ([04](./04-primary-token-contract.md)):

- 16 themed semantic colors, exactly the spec's list
- 25 foundation tokens, exactly the spec's "other tokens"
- 79 primitives: `color-brand-*`, `color-accent-*`, `color-gray-*`, `color-red-*`, `color-amber-*`, `color-green-*`, `color-blue-*` (steps 50–950), `color-white`, `color-black`

**Why the primitives are primary.** The spec's semantic tokens are defined as references to primitives (`color-action-primary = blue-500`), and dark mode works by pointing the same names at other primitives. If primitives were secondary, a user could delete `color-gray-900`, and the dark theme of every themed token that uses it would break. Making the palette primary means default light and dark mappings always resolve, in every project. It also gives integrators a fixed palette to read.

**Set aside.** Only the 41 spec tokens as primary, with raw hex defaults. That works for light, but each project would then need its own dark-mode hex values, and generation would have to write 32 colors instead of a few ramps.

## D3. "Variants" means per-theme values.

> **Superseded by D22 (2026-11-13).** There are no themes. Every token has one value.

**Choice.** A themed primary token has a value for every theme in the project. "Secondary tokens are not required to have variants" means a secondary token may have one value, used by every theme. If a secondary color token does have per-theme values, a theme it does not list falls back to the token's default-theme value.

Scale steps (`space-1..8`, `color-gray-50..950`) are separate tokens, not variants.

**Why.** It matches spec §4: "Every theme fills every color token. Strata checks this." The requirement applies to the contract, so it applies to primary tokens. Secondary tokens are the user's own and are allowed to be simpler.

## D4. Keep the spec's three tiers. Foundation tokens are semantic.

> **Superseded by D22 (2026-11-13).** There are no tiers. Tokens are primary or secondary, nothing else.

**Choice.** `tier` is `primitive | semantic | component`.

- The 25 foundation tokens (spacing, radius, type, shadow, motion) are `semantic` with `themed: false`. Components may use them directly, as the spec's CSS example does (`--space-2`, `--radius-md`).
- No primary token is `component` in v1. Component tokens are defined by Component Specs, the next document. Today's 56 baseline component tokens (`--button-primary-bg` and so on) become secondary with `tier: "component"`, and Phase 3 points them at primary semantic tokens.
- Today's `layer` (`brand | semantic | component`) maps to `tier` as `brand → primitive`. `layer` is still written as a mirror for one release, so `fe` `TokenUtils.getSubTab` and classification code keep working while they move to `tier`.

**Why.** The spec rule "components never use primitives" has to allow spacing and radius, or no component could be built. Calling them semantic keeps the rule simple and keeps three tiers. A fourth "foundation" tier would have to be explained in the docs and in every export.

## D5. Primitive names follow the naming rule. The brand ramp is separate from blue.

**Choice.** Primitives are `color-{ramp}-{step}`, not the spec's short `blue-500`. The ramps are hue names (`gray`, `red`, `amber`, `green`, `blue`) plus two brand ramps, `brand` and `accent`. Semantic defaults point at `brand` for actions and focus, and at hue ramps for feedback. `accent` is the brand's second color. It defaults to violet, and generation rebuilds it from the brand's secondary color. No v1 themed token points at it; secondary and component tokens use it for highlights, illustrations and charts. The brand ramp defaults to the blue values, so the spec's example (`color-action-primary` = blue-600 light, blue-400 dark) is still what a new project shows.

The revised product doc ([05](./05-foundations-and-tokens-v1.1.md)) writes `color-blue-500` everywhere the spec wrote `blue-500`.

**Why.**

- `blue-500` breaks the spec's own naming rule (`category-role-variant`) and would collide with any `blue-*` name a user makes for something else.
- A purple brand stored in a ramp named `blue` is wrong for every reader. A `brand` ramp lets generation write one ramp from the brand color without changing what `color-blue-*` means. Info stays blue.

**Set aside.** Role-only primitives (`color-error-500`). That blurs the line between primitives and semantic tokens, which the tier rule depends on.

## D6. Users change values, never names, types, or contract descriptions.

**Choice.** For a primary token:

| Field | Editable by the user |
| :--- | :--- |
| `name`, `key`, `tier`, `type`, `themed`, `category`, `group` | No |
| `description`, `label` | No. They come from the contract. |
| `note` (new, optional) | Yes. A project-specific usage note, shown under the contract description. |
| value / per-theme values | Yes. Validated against `type`. |
| delete | No. "Reset to default" sets the contract default instead. |

Values are validated by type: `color` is a hex, `rgb()`, `hsl()` or a reference to a color token; `dimension` is `px` or `rem`; `duration` is `ms` or `s`; `fontWeight` is 100–900; `number` is a positive number; `shadow` parses as a CSS box-shadow list; references must point at an existing token of the same type.

Spacing values are editable like every other value. The docs say the defaults follow N × 4px. They do not promise the user's values do.

Semantic values may be a reference (preferred) or a literal. A literal gets today's `SEMANTIC_LITERAL_VALUE` warning, not an error. That keeps the Playground simple: a user can pick any color for a background without first creating a primitive.

**Why.** This is the request: a standard name the user cannot change, with values they can. The description is part of the contract because its job is to tell every integrator the same thing about the same name.

## D7. Keep the S3 store. Extend the variable record.

**Choice.** No new table. The store JSON in S3 gets:

```text
store.contract = { version: 1, migratedAt?, migratedFrom? }
store.themes   = [{ id: "light", name: "Light", builtIn: true, default: true },
                  { id: "dark",  name: "Dark",  builtIn: true },
                  { id: "brand-b", name: "Brand B", builtIn: false }]
```

Each variable gets:

```text
set:          "primary" | "secondary"
tier:         "primitive" | "semantic" | "component"
themed:       boolean            // true only for color tokens
value:        string             // non-themed value, or the default theme's value (mirror)
values?:      { [themeId]: string }   // themed tokens only
description?: string             // primary: from contract (read-only). secondary: optional
note?:        string             // primary only, user-written
origin:       "contract" | "user" | "generated" | "import" | "migration"
userEdited?:  { value?: string, values?: { [themeId]: string } }   // ISO timestamps of last manual edit
deprecated?:  { aliasOf: string, since: "contract-v1" }
```

- `key` keeps the `--` prefix, as all code does today. `name` becomes the token name without `--` (today `name` is a display label such as "Brand Primary 300"; that label moves to `label` for secondary tokens).
- References are stored as `var(--x)`, which `be/utils/tokenResolver.js` already resolves. The `{x}` form in the contract file is converted when seeding.
- `value` is always written: the non-themed value, or the default theme's value. Every existing reader (`publishSnapshot`, `tokenResolver`, MCP, the sync API, the frontend) keeps working before it learns about `values`.
- `comment` is copied into `description` for secondary tokens during migration and kept as a mirror for one release.

**Why.** Tokens deliberately do not live in DynamoDB (`be/models/Project.js:74-147`). Every reader already loads the S3 store. Extra fields on the same objects are the smallest change that keeps every path working.

**Set aside.** A separate `primary` map and `secondary` array in the store. Every reader and writer that iterates `variables` would need two loops, and patch paths (`/variables/{key}`) would split.

## D8. Enforce at the store-write boundary, and validate early in routes.

**Choice.** `be/utils/tokenContract.js` exports:

- `assertContractTransition(beforeStore, afterStore, { actor, allowContractUpgrade })` — throws `ContractViolationError` with a list of `{ code, key, themeId?, message }`.
- `validateVariableInput(store, input, { mode: "create" | "update" })` — the same rules for a single token, used by routes for early, specific errors.
- `buildContractStore(overrides)`, `ensureContractTokens(store)`, `migrateStoreToContract(store)`.

`assertContractTransition` is called in every function that writes a store to S3:

- `syncStoreToDraftData` in `frontendContractController.js`, `brandContextEngineController.js`, `designSystemController.js` (Phase 2 merges the three into one shared helper first)
- `be/mcp/projectStore.js` version writes
- branch writes (`ProjectBranch` JSON) and merges (`mergeController`)
- `designSystemSyncController` bulk upsert

Error codes:

| Code | When |
| :--- | :--- |
| `PRIMARY_RENAME_FORBIDDEN` | a primary key disappears and a new key with its `variableId` appears, or a `rename` patch op targets a primary key |
| `PRIMARY_DELETE_FORBIDDEN` | a primary key is missing after the write |
| `PRIMARY_FIELD_READONLY` | `type`, `tier`, `themed`, `category`, `group`, `description` or `label` of a primary token changed |
| `THEME_INCOMPLETE` | a themed primary token lacks a value for a theme in `store.themes` |
| `THEMED_NON_COLOR` | a non-color token has `values` |
| `PRIMITIVE_THEMED` | a primitive has `values` |
| `NAME_INVALID` | a secondary name fails `^[a-z][a-z0-9]*(-[a-z0-9]+)*$` |
| `NAME_RESERVED` | a secondary name equals a primary name or a contract `reservedNames` entry |
| `VALUE_INVALID` | value does not parse for the token `type` |
| `REFERENCE_UNKNOWN` | `var(--x)` where `--x` does not exist |
| `REFERENCE_TYPE_MISMATCH` | a color token references a dimension token, and so on |
| `CIRCULAR_REFERENCE` | already detected by `tokenClassificationValidator.js:257` |
| `BUILT_IN_THEME_DELETE` | `light` or `dark` removed from `store.themes` |

HTTP mapping: 422 with `{ error, code: "TOKEN_CONTRACT_VIOLATION", violations: [...] }`. The integration bulk upsert returns the full violation list.

**Why.** There are at least eleven write paths (00 §4, §5), and three copies of `syncStoreToDraftData`. Route-level checks alone would miss one. A before/after check at the write boundary catches every path, including ones added later. Route checks remain for good error messages.

**Set aside.** A JSON Schema on the store. It cannot express "this key existed before and is gone now".

## D9. Secondary names: same rule, no prefix, no primary names.

**Choice.** Secondary tokens use the same `category-role-variant` rule and lowercase-hyphen regex. They do not get a prefix. They may not take a primary name. The editor warns, but does not block, when the first segment is not a known category (`color`, `space`, `radius`, `font`, `line`, `shadow`, `duration`, `z`, `opacity`, `size`, `border`, or a component name in the project).

Renaming a secondary token is allowed. The editor offers "Keep the old name as an alias" (default on), which creates a deprecated secondary alias pointing at the new name.

**Contract upgrades.** When a later contract version adds a primary name that a project already has as a secondary token, the upgrade promotes that token to primary and keeps its value, if the type matches. If the type differs, the secondary token is renamed to `{name}-custom` with a deprecated alias, and the upgrade report lists it. `assertContractTransition` permits these changes only with `allowContractUpgrade: true`.

**Why.** A prefix such as `x-` would mark custom tokens forever in every consumer's code. Promotion on upgrade gives the user's existing value to the new contract token, which is almost always what they meant.

## D10. Themes are a project list. Light and dark are built in.

> **Superseded by D22 (2026-11-13).** Themes were removed. The rules below no longer apply.

**Choice.**

- `store.themes` lists themes. `light` (default) and `dark` always exist and cannot be deleted or renamed. Their display names are fixed.
- A custom theme is created by copying the values of an existing theme. Its id follows the naming rule. Editors and owners can add, rename and delete custom themes. Viewers cannot.
- Only `type: "color"` tokens can be themed. Primitives cannot be themed (spec: "primitives never change").
- Saving fails with `THEME_INCOMPLETE` if any themed primary token is missing a value for any theme.
- Secondary color tokens may list values for some themes. Missing themes fall back to `value`.
- CSS: shared and default-theme values go in `:root, [data-theme="light"]`, so a page with no attribute renders light. Other themes go in `[data-theme="{id}"]`. A `prefers-color-scheme: dark` block is emitted only in `strata.css`, guarded by `:root:not([data-theme])`, so the plain `variables.css` behaves exactly as the spec describes.

**Why.** This is spec §4. The `:root` default avoids a blank page when someone forgets the attribute. That is the most common setup mistake.

## D11. Descriptions are required for primary, and for anything Strata generates.

**Choice.**

| Token | Description |
| :--- | :--- |
| Primary | Required. Comes from the contract. Read-only. Users can add a `note`. |
| Secondary created by a user | Optional. The add-token form shows the field and a hint. |
| Secondary created by generation, AI brief, or AI import | Required. The generation output schema requires it, and generation rejects a secondary token without one. |
| Secondary created by file import | Optional. A `$description` (DTCG) or comment in the file is kept. |
| Deprecated aliases from migration | Generated: "Deprecated alias of `{name}`. Use `{name}`." |

**Why.** That is the request. Generated tokens are created without a person who knows why they exist, so the generator has to say why.

## D12. Generation writes primary values and adds secondary tokens. Nothing else.

**Choice.** Every generator returns:

```json
{
  "primary": {
    "color-brand-500": "#7C3AED",
    "color-accent-500": "#F97316",
    "color-bg-page": { "light": "var(--color-gray-50)", "dark": "var(--color-gray-950)" },
    "font-family-base": "\"Manrope\", system-ui, sans-serif"
  },
  "secondary": [
    {
      "name": "color-hero-gradient-end",
      "tier": "semantic",
      "type": "color",
      "value": "var(--color-accent-400)",
      "description": "End stop of the marketing hero gradient. Pair with color-brand-500 as the start stop."
    }
  ],
  "rationale": { "color-brand-500": "From the logo's dominant color." }
}
```

**Every generation run corrects the system first, and keeps existing tokens.** Before applying the result, `correctStore(store)` runs. It repairs, and never removes:

| Problem | Correction |
| :--- | :--- |
| A primary token is missing | Added with the contract default (`ensureContractTokens`). |
| A built-in theme is missing, or a themed primary token lacks a theme value | Theme added. Value filled from the contract default mapping. |
| A primary value does not parse for its type, or its reference does not resolve | Reset to the contract default. Listed in the report. |
| A brand or accent ramp step is missing or out of order (lighter than the step before) | That ramp is rebuilt from its `500` with `buildRamp`, unless the step is user-edited. |
| Legacy names (00 §2) are present and not yet aliases | Migrated by the 04 §5 map. The old name stays as a deprecated alias (D13). |
| A secondary token references a token that no longer exists | Its value is kept, and it is listed in the report. Strata does not guess a replacement. |
| A default contrast pair (04 §2) fails on a primary token that is not user-edited | The semantic token is pointed at the nearest step of the same ramp that passes. A failing pair on a user-edited token is reported, not changed. |

Existing tokens are kept: every secondary token, every deprecated alias, and every user-edited value (unless `overwriteUserEdits`). The correction is listed in the run report under "Corrected".

`applyGenerationResult(store, result, { overwriteUserEdits })` then applies the result:

- `primary` keys must be contract names. Unknown keys are moved to `secondary` if they have a description, otherwise dropped and reported.
- A primary value whose `userEdited` timestamp is set is skipped unless `overwriteUserEdits` is true. The UI asks: "Also replace values you changed by hand?" (default no).
- `secondary` entries must pass D9. If the name already exists as a secondary token with `origin: "generated"` and no `userEdited`, its value is updated. If it exists with `origin: "user"`, generation leaves it alone and reports the conflict.
- Generation never deletes and never renames. The `--color-palette-N` cleanup in `brandContextEngineController.js:2240` is removed. Generated secondary tokens that the latest run did not produce are listed in the run report as "no longer produced" and kept.
- The brand and accent ramps are computed by one shared function (`buildRamp(baseHex)` in `be/utils/colorRamp.js`) from `color-brand-500` and `color-accent-500`, whether the color came from a person, an LLM, or a logo. If a brand has no second color, the accent ramp keeps its current values.
- The response includes a report: corrected, primary values changed, skipped (user-edited), secondary created, secondary updated, conflicts.

This applies to `generate-engine`, `brand-context/generate`, `imports/ai-brief`, image and Figma-link imports, `designSystemRepair`, and the MCP `execute_instruction` planner. The LLM prompts (`contextEngine.js`, `promptII.md`, `promptv.md`, `prompt-image-imports.md`, `prompt-figma-compact.md`) are given the contract names and this output schema instead of `defaultDS.json`.

**Why.** "Generating a design system should only update primary token and create new ones when needed as secondary", and regeneration should correct the system while keeping existing tokens. Today some generators replace the store and one deletes tokens. With one correction function and one apply function, there is one place to test both promises.

**Set aside.** LLM-returned RFC 6902 patches (today's `generate-engine`). A patch can `remove` or `move`. The new output shape cannot express either.

## D13. The owner migrates a project from project settings. Keep old names as aliases.

*Revised 2026-11-11: no lazy migration on load and no batch backfill. Migration happens only when the project owner clicks it.*

**Choice.** `migrateStoreToContract(store)` (`be/utils/tokenContractMigration.js`) is pure and deterministic, and returns a store that already has the contract unchanged. It follows the map in [04 §5](./04-primary-token-contract.md):

1. Seed all 120 primary tokens from the contract.
2. Fill primary tokens from existing data. A key with the primary's own name wins, then the legacy names in `legacyPrecedence` order. A reference is kept when it points at a primary primitive with the same value; otherwise the resolved literal is used, with the legacy `unit` folded in (`"1"` + `rem` → `1rem`). Brand and accent steps without data are regenerated from step 500.
3. Turn each legacy name that fed a primary token into a deprecated secondary alias (`value: var(--{primary})`), **only when it still resolves to the same light value**. Otherwise it stays a plain secondary token with its own value, listed under `conflicts`.
4. Mark every other token secondary, set `tier` from `layer`, copy `comment` into `description`. A same-named value the contract cannot take (type collision or invalid value) is kept as `--{name}-custom`, and references to it follow it.
5. Re-point secondary tokens that referenced an aliased legacy name at the primary token (generic, no fixed map).
6. Add `themes` (light, dark; dark values from contract defaults) and `store.contract = { version: 1, migratedAt, migratedFrom: "baseline-v2" | "legacy" | "empty" | "unknown" }`.

`checkMigration(before, after)` runs the D8 rules. Violations on primary tokens, themes or created aliases block the migration. Problems that secondary tokens already had (dangling references, invalid values, names the naming rule rejects) are listed as `preExisting` and do not block.

It runs only from **Project settings → Token contract**:

- `GET /v1/projects/{id}/token-contract/migration` previews the report and writes nothing (editor).
- `POST /v1/projects/{id}/token-contract/migration` migrates (owner, needs `FF_TOKEN_CONTRACT_V1`). It backs up the draft to `projects/{id}/vdraft.pre-contract-v1.json` and each active branch head and base to `branches/{name}[.base].pre-contract-v1.json`, writes the migrated draft and branches, records `Project.tokenContractMigration`, and publishes the snapshot.
- `POST /v1/projects/{id}/token-contract/migration/undo` restores those backups (owner, works with the flag off). Edits made since the migration are lost; the dialog says so.

Nothing migrates on load, and there is no batch script.

**Aliases are kept.** Strata never removes deprecated aliases on its own: not in migration, not in regeneration, not in a later contract version. They are secondary tokens, so the user can delete them once nothing uses them. The editor shows them in a "Deprecated aliases" group, and the docs, DESIGN.md and agent skill tell people to use the primary names.

**Why.** Consumers today use `--color-bg-canvas` and friends. If those names vanish, their sites lose styles the day we ship. Aliases keep them working while the docs and the agent skill point people to the contract names. An explicit, previewed, undoable step lets each owner choose when their tokens change, instead of a page load changing them.

**Set aside.** Lazy migration in `loadStore` and the `tokens:migrate` batch backfill (the original D13).

## D14. The backend snapshot is the only producer of distributed files.

**Choice.** `publishProjectSnapshot` writes:

| File | Content |
| :--- | :--- |
| `variables.css` | `:root, [data-theme="light"]` with shared and light values, then one `[data-theme="{id}"]` block per other theme. Primary first, then secondary. Deprecated aliases last, with a comment. |
| `strata.css` | `variables.css` plus the `prefers-color-scheme` block (D10) and today's rich extras from `buildRichCss`. |
| `tokens.shared.json` | Flat `{ "space-2": "8px", ... }`. Non-themed tokens, resolved. |
| `tokens.{themeId}.json` | Flat, themed tokens for that theme, resolved. One file per theme. |
| `tokens.json` | DTCG (`$value`, `$type`, `$description`, `$extensions.strata.{set,tier,themes}`). For design tools and Style Dictionary. |
| `tailwind.config.json` | Tailwind v3 `theme.extend`, values are `var(--…)` so themes switch at runtime. |
| `tailwind.css` | Tailwind v4 `@theme inline { --color-bg-surface: var(--color-bg-surface); ... }` to import after `variables.css`. |
| `variables.scss` | `$name: var(--name)` for every token, plus `$strata-themes` map with literal values per theme for build-time use. |
| `strata.json` | Schema `2.0`. Keeps `variables` (keyed by `--name`, `value` = default theme) so old `@strata-ds/core` versions work. Adds `themes`, `contract`, and per-variable `set`, `tier`, `description`, `values`. |
| `token-contract.json` | The contract this project satisfies. |
| `DESIGN.md` | Latest generated DESIGN.md (Phase 8). |
| `SKILL.md`, `strata-skill.zip` | Agent skill (Phase 7). |

The frontend public asset map (`fe/lib/public-assets.ts`, `fe/app/api/public/projects/[id]/assets/[asset]/route.ts`) lists the new names. The frontend's own copies of CSS, SCSS, Tailwind and JSON formatters are deleted. `ExportDesignSystemModal` downloads published files for those formats. Mobile formats (Swift, Android, Flutter, Less) stay frontend-only and move into `fe/lib/token-transforms.ts`, which becomes theme-aware. The unused `fe/app/api/project/[id]/tokens.{ts,js,swift,dart}` routes are deleted.

**Why.** Today four formatter sets can disagree (00 §7). The CDN files are what integrations actually use, so they are the ones to make correct.

**Dependency.** `@strata-ds/core` lives in its own repo (`/Users/user/Desktop/charisol/charisol-design-system/strata-react`). It keeps working with `strata.json` 2.0 because `variables` keeps its shape. Theme switching in the SDK is a separate change in that repo.

## D15. Quick starts are two steps at most. The agent skill is generated per project.

**Choice.**

- Every export type gets one card with at most two copyable blocks, with the project's real URL already filled in. No placeholders the user has to replace. The types are:
  - HTML / CSS
  - React (Vite or Next.js)
  - Tailwind v3
  - Tailwind v4
  - SCSS
  - JSON (design tools, native apps)
  - React SDK (live sync)
  - WordPress
- Each card has "Copy" for each block and "Copy as AI prompt". The prompt is one paragraph for any coding agent that says what to install and where.
- The **agent skill** is a `SKILL.md` in the Agent Skills format (YAML front matter with `name` and `description`, then instructions). It is generated per project at publish time:
  - It contains the project's URLs, theme ids, and the primary token list.
  - It covers how to detect the stack (package.json, tailwind config, Next or Vite, WordPress), pick the export, install it, wire theme switching, and check the result.
  - It states the usage rules: use semantic tokens; never primitives in components; never rename or redefine primary tokens locally; ask the user to add secondary tokens in Strata.
- It is published as `SKILL.md` and as `strata-skill.zip` (a `strata-design-system/` folder with `SKILL.md`, `reference/tokens.md`, and `DESIGN.md` when present).
- The Handoff section has "Download agent skill" and shows where to put it (for example `.claude/skills/` for Claude Code). It also offers "Copy AGENTS.md snippet" for agents that read `AGENTS.md`.
- A project-independent version lives in the docs page and in `docs/export-types-guide/agent-skill/SKILL.md`. It asks for the project id.

**Why.** The request is to set things up "without having to do too much step by step". The skill lets a user hand the whole job to their agent. Generating it at publish time means it never lists stale names.

**Set aside.** An `npx @strata-ds/cli init` command. It would be the shortest path, but it is a new published package with its own release process. It is listed under "Later" in the plan.

> **Update 2026-11-14.** This exists now, inside `@strata-ds/core` v3 rather than as a new package: `npx strata init --project <id>` (with `sync` and `doctor`, all with `--json`). The React SDK quick start and the agent skill's React path use it (Task 7.0, 7.1, 7.3).

## D16. The Figma plugin is out of scope for v1.

**Choice.** No plugin changes. The plugin does not write project variables today (00 §11).

**Later.** "Push contract to Figma": create a `Strata` variable collection with `light` and `dark` modes, named `color/bg/surface` and so on, so designers pick the same names. That is a separate plan.

## D17. DESIGN.md: facts from code, prose from Bedrock, checked before saving.

**Choice.**

- `be/services/designDocService.js` builds a **fact sheet** from the store:
  - every token with its set, tier, values per theme, resolved values, description and note
  - themes, and contrast results for the pairs in [04 §2](./04-primary-token-contract.md)
  - components, and `brandContext` / `brandIdentity` (name, voice, audience) when present
  - counts and the snapshot version
- It renders the **deterministic sections** itself:
  - token tables for each group
  - theme table
  - contrast table
  - export URLs
  - rules for AI agents
- It asks Bedrock for the **prose sections** only, through a new generic `converse({ system, messages, modelId, maxTokens })` in `be/services/bedrockService.js`. The prose sections are overview and principles, color usage, typography, spacing and layout, shape and depth, motion, components, and do/don't.
  - The prompt passes the fact sheet as JSON and says to mention only names that appear in it.
  - Output is one JSON object of section id → markdown.
- **Validation before saving.** Every `--name` or backticked token-shaped string in the prose must exist in the store. Hex values must match a token value. One retry with the error list. If it still fails, the offending section is replaced with the deterministic text and the job is marked `degraded`.
- Model: `DESIGN_DOC_MODEL_ID` env, default `us.anthropic.claude-sonnet-5-5`. Cost goes through `llmCostTracker`.
- It runs in a new worker Lambda (`design-doc-worker`, 5-minute timeout), invoked asynchronously from the API. Job state is on a new `DesignDocJob` item (pk `PROJECT#{id}`, sk `DESIGNDOC#{jobId}`).
- **Two triggers: manual and automatic.**
  - **Manual:** "Generate" / "Regenerate" in the UI, or `POST /design-md`.
  - **Automatic:** after a publish that changed tokens, themes or components, `publishProjectSnapshot` sends `{ projectId, snapshotVersion }` to an SQS queue with a 10-minute delivery delay. When the message arrives, the worker regenerates only if that snapshot version is still the latest. A later publish sends its own message, so a burst of edits produces one document. That is the debounce.
  - Automatic runs are capped at 10 per project per day, counted on `DesignDocJob` items with `trigger: "auto"`. Past the cap the document shows "Out of date" until the next day or a manual run.
  - A project setting "Keep DESIGN.md up to date automatically" (on by default) lets an owner turn automatic runs off. It is stored on the project as `designDoc.autoRegenerate`.
  - A manual run while an automatic run is queued replaces it. Only one job per project runs at a time.
- Output is saved to `projects/{id}/design-md/{jobId}.md`. The newest successful one is published as `DESIGN.md` in the snapshot. It records the snapshot version it was built from, so the UI can say "Out of date: tokens changed since this was generated."
- Without Bedrock (local, tests, outage), the deterministic-only document is produced and marked `degraded`.

**Why.** "Leverage Bedrock" for the detail, but a design document that names tokens that do not exist is worse than none, because agents will follow it. Facts from code make the tables exact. The validator makes the prose honest. The API Lambda has a 30-second limit (`cdk/lib/charisol-design-system-stack.ts:379`), and a long document can take longer, so it runs in a worker.

**Set aside.** Gemini through `utils/llm.js`. The request names Bedrock, and the Bedrock client, IAM, and cost tracking are already in place for prototypes.

## D18. The Playground is a guided, local-first editor of primary values.

**Choice.**

- It lives in the individual project detail page: a new section `playground` in `ProjectSidebar.tsx`, rendered by `ProjectDetailsScreen.tsx` like Tokens and Brand Bible (`/project/{id}?section=playground`, following how the screen already selects sections). There is no separate route, and it is not shown on public `explore/project/[id]` pages. Only project members see it.
- The left panel is a list of plain-English steps, built from the contract's `playground` metadata:
  1. Brand color
  2. Backgrounds
  3. Text
  4. Buttons
  5. Messages
  6. Font
  7. Text size
  8. Corners
  9. Spacing
  10. Shadows
  11. Speed
  12. Check dark mode

  Each step says what to do ("Pick your main brand color. Buttons and links will use it.") and shows only the controls for that step: color swatches with a picker, a font list, sliders, three-option presets. Token names are hidden unless "Show technical names" is on.
- Intent controls write to several tokens at once:
  - "Brand color" rebuilds `color-brand-50..950` with the same `buildRamp` as the backend (shared as a pure function in `fe/lib/color-ramp.ts`, with a test that it matches the backend output for 20 colors).
  - "Corners: sharp / soft / round" sets the four radius tokens.
  - "Spacing: compact / comfortable / roomy" sets `space-1..8` from a 3 / 4 / 5 px base.
- The right panel is a sample product UI built only from primary tokens via `var(--…)`:
  - app header
  - sign-in form
  - stat cards
  - pricing card
  - alerts for the four feedback colors
  - buttons
  - a text sample
  It is scoped to one container, so the Strata UI is not affected. It has a light / dark / custom theme switcher.
- **Real time:** each change sets the CSS variable on the preview container. There is no network call, and the update shows on the next frame.
- Edits are a local draft, saved in `localStorage` under `strata:playground:{projectId}`, so a refresh keeps them. Each project has its own draft.
- "Save to project" writes all changed values in one batch, through the same patch queue the Tokens editor uses (`fe/services/patch-queue.ts`), and to the active branch when one is active. "Discard" clears the draft. "Reset step" restores the saved values for that step.
- Viewers can use the Playground, but "Save" is disabled with "Ask an editor to save these changes". There is also "Copy link to these changes", which encodes the draft in the URL hash.
- Contrast badges (reusing the math in `ColorPlayground.tsx`) show pass or fail for the pairs in [04 §2](./04-primary-token-contract.md) as the user edits. Saving with a failure is allowed after a confirmation.

**Why.** Non-technical users think in "the brand color" and "rounder corners", not in 120 names. Local-first editing gives instant feedback and makes saving explicit. Reusing the patch queue means one save path, one set of permission checks, and one enforcement point (D8).

**Set aside.** Editing secondary tokens in the Playground. They have no labels or defined meaning, so plain-English steps cannot be written for them. They stay in the Tokens editor.

## D19. The docs page gets a "Token structure" tab. Reference tables come from the contract.

**Choice.** A new first tab `structure` in `fe/components/docs/DocsTabsContent.tsx`, with its content in a new `fe/components/docs/TokenStructureDocs.tsx`. The text is [05-foundations-and-tokens-v1.1.md](./05-foundations-and-tokens-v1.1.md). Every token table (themed colors, foundation tokens, primitive ramps, default theme mappings) is rendered from `fe/data/token-contract.v1.json`, not written by hand. The "Token files" tab is updated for themes and the new files. `DocsSearch.tsx` gets entries for each section.

**Why.** A hand-written table drifts from the enforced list on the first contract change.

## D20. Ship behind `FF_TOKEN_CONTRACT_V1`.

**Choice.** Add `FF_TOKEN_CONTRACT_V1: false` to `DEFAULT_FLAGS` in `be/services/featureFlagsService.js`. Unlike the other flags, it defaults off. Per-project override goes through `PrototypeConfig.flags`, as today. The frontend reads it from the existing flags endpoint.

With the flag off: no migration, no enforcement, old exports. With it on: everything in this plan. New projects get the contract as soon as Phase 1 lands, whatever the flag says, because they have no legacy consumers.

## D21. Generation runs on Bedrock only, with the output schema enforced by forced tool use.

*Added 2026-11-12.*

**Choice.** Every LLM call in Phase 4 (`generate-engine`, AI brief, image import, Figma link import, the MCP `execute_instruction` planner) goes through one module, `be/services/bedrockService.js`:

- `converse({ system, messages, modelId, maxTokens, temperature, cacheSystem, toolConfig, caller })` is the generic call (Task 8.1, moved forward to Task 4.0). `generateScreenCode` is refactored onto it.
- `converseStructured({ ..., schema, toolName })` sends the `GenerationResult` JSON schema (`be/utils/generationResultSchema.js`) as the only tool, with `toolChoice: { tool: { name } }`. The model must answer with a tool call whose input matches the schema. It cannot emit an RFC 6902 array, an `op`, or prose. The result is still validated by `applyGenerationResult` (D12); a schema failure gets one retry with the errors, then 502.
- **Prompt caching.** The contract block (names, types, descriptions, rules: about 3.5k tokens, above the 512-token minimum for Claude Haiku 5.5) is identical for every project and every generator. It goes first in `system`, followed by a `cachePoint`. Project-specific content (current values, brief, images) comes after. Cache reads and writes are logged and costed.
- **Images.** Logos, image imports and Figma frames are sent as Converse `image` blocks (png, jpeg, webp, gif), not described in text.
- **Model.** `GENERATION_MODEL_ID`, default `us.anthropic.claude-haiku-5-5`, overridable per path (`CONTEXT_ENGINE_MODEL_ID`, `IMAGE_IMPORT_MODEL_ID`, `FIGMA_IMPORT_MODEL_ID`, `AI_BRIEF_MODEL_ID`, `MCP_INSTRUCTION_MODEL_ID`). Runs stay synchronous inside the 30-second API Lambda: the output is primary values and secondary additions only (never the whole store), capped by `maxTokens` (default 8,000).
- **Cost.** Every call records `{ caller, modelId, inputTokens, outputTokens, cacheReadTokens, cacheWriteTokens, latencyMs, cost }` through `llmCostTracker.recordLlmCall`, with per-model prices.
- **Mock mode.** `MOCK_BEDROCK=true` (local, tests, CI) returns a fixture `GenerationResult` per caller. This replaces the "no `GEMINI_API_KEY`" mock.
- **IAM.** The API Lambda gets `bedrock:InvokeModel` on foundation models and inference profiles, and the marketplace-subscription grant, like the screen generator role.
- The private Bedrock clients in `projectInstructionRunner.js` and `imageImportLlm.js` are removed in favor of `converse`.

No fallback to Gemini, Anthropic API or OpenAI on these paths. A Bedrock failure answers 502 `GENERATION_UNAVAILABLE` and writes nothing. The brand-context generator (Task 4.2) is deterministic and needs no LLM.

**Why.** "Leverage Bedrock fully." Forced tool use makes the D12 promise (no deletes, no renames) a property of the output format, not only of a validator. One client gives one place for IAM, retries, throttling, cost, logs and mock mode. Caching the contract block cuts input cost on every run after the first in a five-minute window.

**Set aside.** Gemini-first `utils/llm.js` for token generation (it stays for callers outside Phase 4 until they move). An async worker with Sonnet for generation: higher quality, but it changes the API to 202 + polling. Revisit if Haiku quality or the 30-second limit becomes a problem; `GENERATION_MODEL_ID` already allows Sonnet.

## D22. No themes and no tiers. A primary token is an ordinary token Strata defines.

Decided on 2026-11-13. Replaces D3, D4 and D10, and the theme parts of D14.

**Choice.**

- Every token has one `value`. There are no themes, no per-theme `values`, no `themed` flag, no built-in light and dark themes, and no themes API.
- There is no `tier` (`primitive | semantic | component`). A token is **primary** (its name is defined by Strata and every project has it; it can be edited, not deleted or renamed) or **secondary** (the team's own). The contract's `groups` (Brand palette, Background, Spacing, …) only order the list.
- The contract file gives each token one `default`. The 16 tokens that had light and dark defaults keep their light value.
- Stores saved before this change are read as if they never had themes: `value` is kept (it always mirrored the default theme; `values.light` is used when `value` is missing) and `themes`, `values`, `themed` and `tier` are dropped. The next save writes the store without them. Nothing is migrated in bulk.
- Exports: `variables.css` has one `:root` block. `strata.css` has no `prefers-color-scheme` block. `tokens.shared.json` and `tokens.<theme>.json` are no longer published. `tokens.json` (DTCG) has no `themes` extension. `variables.scss` has `$strata-tokens` (resolved literals) instead of `$strata-themes`. Swift, Flutter, Android and Less have one value per token.
- Generation: a primary entry is a string or `{ value, description? }`. Secondary entries have no `tier` or `values`.
- Imports: dark-mode blocks, `[data-theme]` blocks and DTCG `$extensions.modes` are ignored. Each token takes its default value.
- `PATCH /v1/projects/:id/variables/:variableId` and `POST …/variables` answer 400 when sent `values`.

**Why.** Themes and tiers added concepts people had to learn before they could edit a token. The product needs one idea: some tokens are predefined, the rest are yours. Dark mode can come back later as its own feature if a customer needs it.

**Set aside.** Keeping themes in the data and hiding them in the UI: exports would still ship dark blocks nobody can edit.

## D23. Brand and feedback colors are ramp tokens: one color, computed 50–950 steps.

Decided on 2026-11-14. Replaces the seven 11-step palettes of D2 and D5.

**Choice.**

- The primary colors are four brand ramp tokens (`color-brand-primary`, `-secondary`, `-accent`, `-neutral`), `color-white` and `color-black`, the 16 interface colors and the 25 other tokens: **47 primary tokens**. The red, amber, green and blue palettes are folded into `color-feedback-error/warning/success/info`, which are ramp tokens too.
- A ramp token (`"ramp": true`, color only) stores **one value**. Its steps `{name}-50` … `{name}-950` are computed from it with `buildRamp` (step 500 = the value). The editor shows them as a preview strip. Steps can be referenced (`var(--color-brand-primary-600)`) and every export writes them (CSS, SCSS, Tailwind, DTCG with `rampOf`, strata.json, Swift, Flutter, Android, Less), but they are never stored, and can't be set, created or imported on their own (`NAME_RESERVED`, `RAMP_STEP_DERIVED`, import "Skipped").
- Interface colors point at ramp steps: `color-text-primary` → `{color-brand-neutral-900}`, `color-action-primary` → `{color-brand-primary-600}`, `color-focus-ring` → `{color-brand-primary}`. Changing a brand color moves everything that uses its ramp.
- Secondary color tokens can be ramps: "Generate a ramp (50–950)" when creating a color token, and on/off in its edit dialog. A primary ramp token's `ramp` is read-only. The editor's old "Create Color Ramp" (11 separate tokens) is hidden on contract projects.
- The brand context generator sets the four brand values (primary, secondary, accent; neutral = `colors.neutral`, else the brand neutral closest to a mid tone) and adds secondary tokens such as feedback tints (`var(--color-feedback-success-50)`). Generation output can mark a secondary color `"ramp": true`.
- Migration: an old name that is now a ramp step (`--color-brand-primary-300`) is provided by the ramp; its old and new value are reported (`rampSteps`).

**Why.** People think of a brand color as one color. Eleven step tokens per palette made the Primary list long (79 of 120 tokens) and suggested each step should be edited by hand. One token per color with a computed ramp keeps the list short and the steps consistent.

## Resolved questions

Answered on 2026-11-10.

| # | Question | Answer | Where it is applied |
| :--- | :--- | :--- | :--- |
| 1 | Should `accent` be a primary palette ramp? | Yes. | D2, D5, 04 §1, 04 §5 (`--color-brand-secondary-500` → `color-accent-500`). 120 primary tokens. |
| 2 | How long do deprecated aliases stay? Regeneration behavior. | Regeneration corrects the system while keeping existing tokens. | D12 correction pass; D13 aliases are never removed by Strata. |
| 3 | Who can add custom themes? | Editors (and owners). | D10, Task 2.5. Viewers cannot. |
| 4 | Where does the Playground live? | In the individual project detail page. | D18, Task 9.5. No separate route and no public Playground. |
| 5 | DESIGN.md: manual or automatic? | Both. | D17, Task 8.6. |
