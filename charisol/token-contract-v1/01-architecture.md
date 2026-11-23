# 01 — Architecture

> **Update 2026-11-13 (D22): themes and tiers were removed.** Every token has one value. There are no light/dark or custom themes, no per-theme `values`, no `themed` flag and no `tier` (primitive / semantic / component). Primary tokens are ordinary tokens whose names Strata defines; everything else is secondary. Text below that describes themes, tiers, dark values, `tokens.shared.json` / `tokens.<theme>.json`, the themes API or the theme switch is history, kept for context. See 02-decisions.md D22 for what replaced it.

## 1. Product shape

```text
                    token-contract/v1.json  (120 primary tokens, defaults, descriptions)
                               |
         +---------------------+----------------------+-------------------+
         |                     |                      |                   |
   seed new project     enforce every write     migrate old store    docs page, Playground,
         |                     |                      |              agent skill, DESIGN.md
         v                     v                      v
                    Project store (S3 JSON)
          themes: light, dark, custom...
          variables: primary (fixed names, values editable, every theme filled)
                     secondary (user/generated/imported, optional themes)
                               |
                    publishProjectSnapshot
                               |
   variables.css  strata.css  tokens.*.json  tokens.json  tailwind.*  variables.scss
   strata.json v2  token-contract.json  DESIGN.md  SKILL.md  strata-skill.zip
                               |
          CDN / public assets / sync API / integration API / MCP
```

- A new project has all 120 primary tokens and the light and dark themes from the first save.
- Users and the Playground change values. Users add, rename and delete secondary tokens.
- Generators change primary values and add secondary tokens.
- Every write is checked against the contract before it reaches S3.
- Every save publishes theme-aware files. The agent skill and the docs point at those files.

## 2. Systems

```text
Browser (Strata app: Tokens, Playground, Handoff, Brand Bible, Docs)
    |  cookie session
    v
Next.js (fe)  app/api/**  — proxies, public asset wrapper
    |
    v
Express API Lambda (be, 30s)
    |  routes → controllers → utils/tokenContract.js
    |                       → utils/applyGenerationResult.js
    |                       → shared store IO (hydrate / write) with assertContractTransition
    |  async invoke (manual)             SQS design-doc queue, 10-min delay (automatic, after publish)
    +----------------------------> design-doc-worker Lambda (5 min) <-------+
    |                                  |  Bedrock Converse
    v                                  v
S3 builds bucket: projects/{id}/vdraft.json, v{n}.json, branches/*, design-md/*
S3 snapshots bucket + CloudFront: snapshots/{id}/... , snapshots/{id}/versions/{vid}/...
DynamoDB: Project (no tokens), DesignDocJob (new), PrototypeConfig.flags
```

MCP (`be/mcp/server.js`) uses the same store IO module, so it is enforced the same way.

## 3. The contract file

`be/contracts/token-contract/v1.json`. Shape in [04 §4](./04-primary-token-contract.md).

`be/utils/tokenContract.js` loads it once per Lambda container and builds lookups:

```text
CONTRACT.version                    1
CONTRACT.byName                     Map<name, ContractToken>
CONTRACT.byKey                      Map<"--name", ContractToken>
CONTRACT.themedNames                Set (16)
CONTRACT.builtInThemes              [light, dark]
CONTRACT.legacyAliases              { legacyName: primaryName }
CONTRACT.hash                       sha256 of the file bytes
```

`GET /v1/token-contract` returns `{ version, hash, contract }` with `Cache-Control: public, max-age=300`. The frontend's copy is checked against `hash` in CI (D1).

## 4. Store shape

```text
Store {
  contract: { version: 1, migratedAt?, migratedFrom? }
  themes: Theme[]
  variables: Variable[]
  components: Component[]          // unchanged
  imports, figmaSync, brandContext // unchanged
}

Theme { id, name, builtIn: boolean, default?: true, createdAt }

Variable {
  variableId, key: "--color-bg-surface", name: "color-bg-surface",
  set: "primary" | "secondary",
  tier: "primitive" | "semantic" | "component",
  type, unit, category, group?,
  themed: boolean,
  value: "var(--color-white)",                       // default theme / only value
  values?: { light: "var(--color-white)", dark: "var(--color-gray-900)" },
  description?, note?, label?,
  origin: "contract" | "user" | "generated" | "import" | "migration",
  userEdited?: { value?: ISO, values?: { [themeId]: ISO } },
  deprecated?: { aliasOf: "color-bg-page", since: "contract-v1" },
  layer, comment,                                     // mirrors for one release (D4, D7)
  classification, warnings, createdAt, updatedAt
}
```

Invariants (enforced by `assertContractTransition`, D8):

1. For every contract token there is exactly one variable with that key and `set: "primary"`.
2. A primary variable's `type`, `tier`, `themed`, `category`, `group`, `description` and `label` equal the contract's.
3. If `themed`, `values` has a key for every `store.themes[].id`, and `value === values[defaultThemeId]`.
4. No secondary variable has a primary key or a reserved name.
5. Only color variables have `values`. Primitives never have `values`.
6. `store.themes` contains `light` and `dark`, ids are unique, and exactly one is `default`.
7. Every `var(--x)` resolves, there are no cycles, and the referenced type matches.

### Serialization to the frontend

`mapVariable` (`frontendContractController.js:162-178`) adds `set`, `tier`, `themed`, `values`, `description`, `note`, `label`, `origin`, `deprecated`. The v2 project response adds `themes` and `contract`. The frontend `DesignToken` type (`fe/data/mock.types.ts`) gets the same fields, and `DesignSystemData` gets `themes` and `contract`. Fields stay optional in the type until Phase 11, because flag-off projects do not send them.

## 5. Store IO and enforcement

Today there are three `syncStoreToDraftData` copies and two hydrate copies (00 §1). Phase 2 replaces them with one module:

```text
be/services/projectStoreIO.js
  loadStore(projectId, { branch?, version? })    → hydrate (never migrates, D13)
  writeDraft(projectId, nextStore, { actor, project, allowContractUpgrade? })
      1. before = loadStore(...)        (cached from the same request when available)
      2. if flag on: assertContractTransition(before, nextStore, opts)
      3. normalize: mirror value/values, layer/tier, comment/description
      4. put projects/{id}/vdraft.json
      5. update Project.draftData pointer
  writeBranch(projectId, branch, nextStore, opts)   same check
  writeVersion(projectId, n, nextStore, opts)       same check (MCP)
```

All controllers, `mcp/projectStore.js`, `bulkOperationService`, `designSystemSyncController`, `branchController` and `mergeController` call these. A unit test greps the codebase for direct `PutObject` calls on `projects/{id}/vdraft.json` / `branches/` keys outside `projectStoreIO.js`, and fails if it finds one.

Route-level checks (`validateVariableInput`) run before the write. They give a single, specific error for a single-token request:

| Request | Result for a primary token |
| :--- | :--- |
| `POST /projects/:id/variables` with a primary name | 409 `NAME_RESERVED`, message names the existing token and says to edit its value |
| `PATCH .../variables/:variableId` with `key`/`name`/`type` change | 422 `PRIMARY_FIELD_READONLY` |
| `PATCH .../variables/:variableId` with `value` / `values` | 200. `userEdited` timestamps are set. |
| `DELETE .../variables/:variableId` | 422 `PRIMARY_DELETE_FORBIDDEN` |
| `POST .../variables/:variableId/reset` (new) | 200, contract defaults restored, `userEdited` cleared |
| Editor patch upload op `rename` or `remove` on a primary path | 422, whole batch rejected, nothing written |
| `PUT /projects/:id/design-system` with `deleteVariables` containing primary keys | 422 with every violation listed |
| Reclassify on a primary token | 422 `PRIMARY_FIELD_READONLY` |

## 6. Themes

API (new, all under `/v1/projects/:projectId`):

| Method | Path | Body | Notes |
| :--- | :--- | :--- | :--- |
| GET | `/themes` | | `[{ id, name, builtIn, default, complete, missing: [names] }]` |
| POST | `/themes` | `{ id, name, copyFrom: "light" }` | Copies `values[copyFrom]` into `values[id]` for every themed variable. Editor role. |
| PATCH | `/themes/:themeId` | `{ name }` | Not for built-in. |
| DELETE | `/themes/:themeId` | | Not for built-in. Removes `values[themeId]` from all variables. |
| PATCH | `/variables/:variableId` | `{ values: { dark: "..." } }` | Partial per-theme update. Missing themes untouched. |

Resolution (`tokenResolver.resolveAllVariables(store, { themeId })`): for each variable, take `values[themeId]`, else `value`, then resolve `var()` chains in the same theme. Exports, DESIGN.md contrast checks and the Playground all use this. The Playground uses the frontend port in `fe/lib/token-resolve.ts`, and a shared fixture test keeps the two in step.

## 7. Seeding and migration

```text
buildContractStore({ brandPrimary? })
  → themes [light, dark]
  → 120 primary variables from contract defaults ({x} → var(--x))
  → if brandPrimary: color-brand-* = buildRamp(brandPrimary)
  → contract { version: 1 }
```

Used by:

- `createProjectForUser` (v2) and `create-new` (legacy). Both now write the draft through `projectStoreIO.writeDraft`. This fixes the lost-seed bug (00 §3).
- `POST /projects/:id/baseline`. It now restores missing primary tokens (`ensureContractTokens`) and stops merging the 257-token baseline.
- `buildAiGeneratedStarter` in `generate-engine`, in place of the store replacement.

`constants/baselinePreset.js` stays only as the source of the migration map and the 13 baseline components. Its `buildBaselinePreset` is no longer used for seeding. `constants/defaultDS.json` and `GET /v1/constant/ds.json` stay for old clients and are marked deprecated in OpenAPI.

Migration (D13) is `migrateStoreToContract(store) → { store, report }`. It is pure, and is called only from `be/services/tokenContractMigrationService.js`, when the project owner clicks "Migrate" in project settings.

The 13 baseline components reference legacy token names in their properties (for example `var(--button-primary-bg)`). Because legacy names stay as aliases, components keep resolving without edits. Phase 3 also re-points the 56 secondary component tokens at primary tokens (`--button-primary-bg: var(--color-action-primary)`), so components follow the theme.

## 8. Generation

```text
generator (deterministic or LLM)
        |  GenerationResult { primary, secondary, rationale }
        v
validateGenerationResult(result)      // schema, names, descriptions on secondary
        |
correctStore(store)                   // repair contract, themes, ramps, legacy names, contrast; never removes (D12)
        |
applyGenerationResult(store, result, { overwriteUserEdits })
        |  → nextStore, report
        v
projectStoreIO.writeDraft / writeBranch   // assertContractTransition still runs
        |
publishProjectSnapshot
```

| Generator | Change |
| :--- | :--- |
| `brand-context/generate` (`brandContextEngineController.js`) | `generateBrandTokens`, `generateFoundationTokens`, `generateSemanticTokens`, `generateTypographyTokens` are rewritten to fill `primary` (brand ramp from `buildRamp`, font family, sizes, radius, mappings). The brand's second color fills the primary accent ramp (`color-accent-*` from `buildRamp`). Further palette colors go in `secondary` with descriptions. `generateComponentTokens` output goes to secondary `tier: "component"`. The stale-palette delete is removed. |
| `generate-engine` (`contextEngine.js`) | The LLM prompt returns `GenerationResult` JSON, not RFC 6902. The prompt lists the contract names, types, descriptions and current values. An empty store is seeded with `buildContractStore`, not replaced. |
| `imports/ai-brief` (`aiBriefGenerator.js`, `importAiBriefV2`) | `analyze` returns a `GenerationResult` preview with the report. `apply-*` call `applyGenerationResult`. |
| Image import (`imageImportLlm.js` + prompts) | Prompts get contract names instead of `defaultDS.json`. Output is `GenerationResult`. |
| Figma link (`utils/index.js` `processFigmaNode`, `promptII.md`) | Same. Extracted names that sanitize to a contract name or a legacy alias go to `primary`. The rest go to `secondary`. |
| `designSystemRepair.js` | Repairs against the contract with `ensureContractTokens`. |
| MCP `create_variable` | Creates secondary only. New tools `get_token_contract` and `set_primary_value({ name, value | values })`. `execute_instruction` plans in `GenerationResult` terms. |
| Style Dictionary and frontend file import | Same name routing: contract names → primary values, the rest → secondary. DTCG `$extensions.modes` and CSS `[data-theme]` blocks fill `values` (today they are skipped). |

The run report is returned by the API and shown in the UI after every generation: what changed, what was skipped because the user edited it, which secondary tokens were added.

## 9. Export

`publishSnapshot.js` gets a per-theme resolver and one formatter module per family:

```text
be/utils/exporters/
  css.js         variables.css, strata.css
  json.js        tokens.shared.json, tokens.{theme}.json, tokens.json (DTCG)
  tailwind.js    tailwind.config.json (v3), tailwind.css (v4)
  scss.js        variables.scss
  strata.js      strata.json 2.0
  agentSkill.js  SKILL.md, strata-skill.zip
```

Example `variables.css` for a project with a custom theme:

```css
/* Strata · Acme · contract v1 · snapshot 2026-11-10T10:00:00Z */
:root,
[data-theme="light"] {
  /* primary · primitive */
  --color-brand-500: #7C3AED;
  --color-accent-500: #F97316;
  --color-gray-900: #101828;
  /* primary · foundation */
  --space-2: 8px;
  --radius-md: 8px;
  /* primary · themed */
  --color-bg-surface: var(--color-white);
  --color-text-primary: var(--color-gray-900);
  /* secondary */
  --color-hero-gradient-end: var(--color-accent-400);
  /* deprecated aliases (kept for older code; delete in Strata when unused) */
  --color-bg-canvas: var(--color-bg-page);
}

[data-theme="dark"] {
  --color-bg-surface: var(--color-gray-900);
  --color-text-primary: var(--color-gray-50);
}

[data-theme="brand-b"] {
  --color-action-primary: var(--color-green-600);
}
```

Per-theme JSON follows spec §6 (flat, resolved literals):

```json
{ "color-bg-surface": "#101828", "color-text-primary": "#F9FAFB" }
```

Distribution channels do not change: CDN snapshot paths, the public asset wrapper, versioned URLs (`VersionPinSelector`), the sync API, and the integration API. `/v1/sync/:projectId/custom` starts returning secondary tokens instead of `{}`. `/v1/sync/:projectId/variables` adds `set`, `tier`, `values` and `themes`.

## 10. Quick starts and agent skill

Frontend:

```text
fe/lib/quickstarts.ts
  QUICKSTARTS: QuickStart[]  // { id, title, audience, steps: [{ label, language, code(ctx) }], aiPrompt(ctx), verify }
  ctx = { projectId, projectName, urls: buildPublicAssetUrlMap(...), themes, version? }
fe/components/sections/project/handoff/QuickStartCard.tsx
fe/components/sections/project/handoff/AgentSkillPanel.tsx
```

`HandoffSection` "files" tab renders `QuickStartCard` for each entry, in place of `ProjectExports`' step lists. `SetupStepsModal` is removed. The version selector is kept and changes `ctx.version`.

Example: Tailwind v4, two blocks.

```bash
curl -o src/strata.css https://<cdn>/snapshots/<projectId>/variables.css \
  && curl -o src/strata-tailwind.css https://<cdn>/snapshots/<projectId>/tailwind.css
```

```css
/* src/index.css */
@import "tailwindcss";
@import "./strata.css";
@import "./strata-tailwind.css";
/* <html data-theme="dark"> switches theme. Use: bg-bg-surface text-text-primary */
```

The backend generates the agent skill (D15) in `be/utils/exporters/agentSkill.js` from a template in `be/templates/agent-skill/SKILL.md.hbs`, at publish time. Outline of the generated `SKILL.md`:

```markdown
---
name: strata-design-system-<project-slug>
description: Install and use the <Project> design tokens from Strata in this codebase. Use when setting up styling or theming, adding UI, or when asked to connect Strata.
---
# <Project> design system (Strata)
## Files                — URLs for each export
## 1. Detect the stack  — how to tell Next/Vite/Tailwind v3/v4/SCSS/WordPress/plain HTML
## 2. Install           — one block per stack (same as quick starts)
## 3. Themes            — data-theme values: light, dark, <custom>; how to toggle
## 4. Rules             — semantic tokens only; no primitives in components; never redefine primary names; secondary tokens come from Strata
## 5. Token reference   — the 16 themed + 25 foundation tokens with descriptions; link to reference/tokens.md
## 6. Verify            — check computed --color-bg-surface; toggle data-theme; grep for hard-coded hex
```

## 11. DESIGN.md

```text
POST /v1/projects/:id/design-md            → 202 { jobId }        (editor)
GET  /v1/projects/:id/design-md            → { latest: { jobId, createdAt, snapshotVersion, status, degraded, url }, stale: bool }
GET  /v1/projects/:id/design-md/jobs/:jobId→ { status: queued|running|succeeded|failed, degraded, error? }
GET  /v1/projects/:id/design-md/content    → text/markdown (latest)
Public: snapshots/{id}/DESIGN.md
```

Triggers (D17):

```text
manual:     POST /design-md ───────────────────────────────> worker (InvocationType: Event)
automatic:  publishProjectSnapshot (tokens/themes/components changed, autoRegenerate on)
               └─> SQS { projectId, snapshotVersion }, delay 10 min ─> worker
                      worker: skip if snapshotVersion != latest, or 10 auto runs today, or a job is running
```

Worker flow (`be/workers/designDoc/handler.js`):

```text
load store (projectStoreIO.loadStore) → buildFactSheet → renderDeterministicSections
→ bedrock converse (prose sections, JSON out) → validateProse (names, hex values)
→ retry once with errors → fallback per section → assemble markdown
→ S3 put design-md/{jobId}.md → copy to snapshot DESIGN.md → DesignDocJob succeeded
```

Document outline:

1. Overview: product, brand personality, who it is for
2. How to use this file (for people and for AI agents)
3. Principles
4. Color: palette (primitive tables), semantic roles with light / dark values, contrast results, usage do / don't
5. Typography: family, scale, weights, line heights, examples
6. Spacing and layout
7. Shape and depth: radius, shadow
8. Motion
9. Themes: list, how to switch, custom themes
10. Components: from `store.components`, with the tokens each uses
11. Project-specific tokens: secondary tokens with descriptions
12. Rules (from spec §7) and rules for AI agents
13. Token reference (appendix): every token, set, tier, values, description

Frontend: a "DESIGN.md" card in Brand Bible and in Handoff with Generate / Regenerate, status, "Out of date" badge, "Updates automatically" indicator, preview (rendered markdown), Download, and the public URL. Project settings get the "Keep DESIGN.md up to date automatically" toggle.

## 12. Playground

The Playground is a section of the project detail page (`ProjectDetailsScreen.tsx`), next to Tokens and Brand Bible. It has no route of its own and is not on public explore pages.

```text
fe/components/sections/project/playground/
  PlaygroundSection.tsx        layout, permission, save / discard
  PlaygroundSteps.tsx          steps from contract.playground metadata
  controls/ColorControl.tsx, FontControl.tsx, PresetControl.tsx, SliderControl.tsx
  PlaygroundPreview.tsx        sample UI, scoped container, theme switcher
  ContrastBadges.tsx           reuses ColorPlayground math (moved to fe/lib/contrast.ts)
fe/hooks/usePlaygroundDraft.ts  localStorage draft per project, URL-hash import/export
fe/lib/color-ramp.ts            port of be/utils/colorRamp.js
fe/lib/token-resolve.ts         per-theme resolver
```

Data flow:

```text
project tokens (DesignSystemContext) ──┐
                                       ├─ merged view ─→ resolve(themeId) ─→ style vars on preview root
local draft (usePlaygroundDraft) ──────┘
control change ─→ draft.set(name, themeId?, value) ─→ re-render preview (no network)
Save ─→ patch-queue ops (replace /variables/{key} value|values) ─→ flush ─→ backend enforce ─→ publish
```

## 13. Docs page

```text
fe/components/docs/DocsTabsContent.tsx    tab "structure" first; "tokens" tab updated
fe/components/docs/TokenStructureDocs.tsx sections from 05 doc
fe/components/docs/ContractTable.tsx      renders contract groups (themed, foundation, primitives, theme map)
fe/components/docs/DocsSearch.tsx         new index entries
```

## 14. Security and limits

- `GET /v1/token-contract` is public. It contains no project data.
- The agent skill and DESIGN.md are published only to the project's snapshot path, with the same visibility rules as the other snapshot files. Task 7.3 confirms what those rules are for private projects (`Project.isPublic`, `publicController`). The skill must not include a sync token (`pt_live_*`). When the project is private, it tells the agent to read the token from an environment variable.
- The Bedrock prompt includes only the fact sheet: no user emails, no member list, no integration keys.
- The URL-hash Playground share contains only token names and values.
- The design-doc worker caps the fact sheet at 400 tokens of detail. Larger projects get grouped summaries for secondary tokens, so the prompt stays within the model's context window and the cost stays predictable.
