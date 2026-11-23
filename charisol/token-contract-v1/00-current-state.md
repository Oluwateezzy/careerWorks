# 00 — Current state

Scanned 2026-11-10. `be/` is `charisol-design-system-be`, `fe/` is `charisol-design-system-fe`, `plugin/` is `charisol-figma-plugin`. Line numbers are approximate where marked `~`.

## 1. Where tokens live

There is no DynamoDB model for tokens or themes.

- `be/models/Project.js:4-66`: the project item. `saveUnknown: true`, so `designSystem`, `brandIdentity`, `designSystemInsights` and so on are stored without being declared.
- `be/models/Project.js:74-147`: `Project.update` and `Project.create` are wrapped. If the payload has `designSystem`, it is replaced with `{ variables: [], components: [], imports }`. Only `figmaSync` and `brandContext` are kept. This is on purpose: tokens must not land in DynamoDB.
- The real store is JSON in S3:
  - draft: `projects/{id}/vdraft.json`, written by `syncStoreToDraftData` (`be/controllers/frontendContractController.js:332-378`). There are copies in `brandContextEngineController.js:2456` and `designSystemController.js:145`.
  - versions: `projects/{id}/v{n}.json` (`be/utils/index.js:1492`, `be/mcp/projectStore.js:213-240`).
  - branches: `projects/{id}/branches/{name}.json` plus `.base.json` (`be/models/ProjectBranch.js`).
- Read path: `hydrateProjectDesignSystemFromS3` (`frontendContractController.js:229-280`, duplicated in `projectController.js:77-128`). It tries the draft first, then the latest `projectData` version.

Store shape today:

```text
{ variables: Variable[], components: Component[], imports: {...}, figmaSync?, brandContext? }
```

Variable record (`frontendContractController.js:1028-1046`, serializer `mapVariable` `:162-178`):

```text
{ variableId, key: "--x", name, value, type, unit, comment,
  layer: "brand" | "semantic" | "component", category?,
  classification: { confidence, rule, autoClassified, componentRef? },
  warnings[], createdAt, updatedAt }
```

There is no `description`. The `comment` field plays that role and is optional. `category` is free text (`be/utils/tokenCategory.js`). The frontend type (`fe/data/mock.types.ts:3-52`) adds `layer: "foundation"`, and keys `variables` by CSS name rather than holding an array.

## 2. Default tokens: three sets, three naming styles

| Set | Where | Size | Example names |
| :--- | :--- | :--- | :--- |
| Baseline preset v2 | `be/constants/baselinePreset.js` | 257 tokens: 97 brand, 104 semantic, 56 component, plus 13 components | `--color-brand-primary-500`, `--color-neutral-0..900`, `--color-raw-success`, `--color-bg-canvas`, `--color-state-error`, `--focus-ring-color`, `--semantic-space-md`, `--button-primary-bg` |
| Legacy default | `be/constants/defaultDS.json`, served at `GET /v1/constant/ds.json` and used by the Figma and image import prompts | 404 tokens | `--primary-color`, `--gray-500`, `--spacing-4` |
| Frontend fallback | `fe/data/baseline-tokens.ts`, `fe/data/baseline.ts` | ~same as backend v2 | Only used by `fe/util/default-component.ts:279` |
| Onboarding template | `fe/lib/template-tokens.ts:35-84` | fixed set | `--color-bg-canvas`, `--color-action-primary-bg`, `--spacing-1..8`, `--radius-pill` |

None of them match the v1 spec. Examples:

| v1 spec | Baseline today |
| :--- | :--- |
| `color-bg-page` | `--color-bg-canvas` |
| `color-bg-muted` | `--color-bg-sunken` |
| `color-action-primary` | `--color-action-primary-bg` |
| `color-feedback-error` | `--color-state-error` |
| `color-focus-ring` | `--focus-ring-color` |
| `font-family-base` | `--font-family-sans` / `--font-family-body` |
| `font-size-md` | `--font-size-base` |
| `duration-fast` | `--motion-duration-fast` |
| `space-5`, `space-7` | missing (baseline has 0,1,2,3,4,6,8,12,16) |

The export guide samples (`docs/export-types-guide/samples/variables.css`) use a fourth style: `--color-text-main`, `--spacing-xs`, `--transition-fast`. `sample-brand.css` uses `--font-display`.

## 3. Seeding a new project

- `POST /v1/projects?preset=base` (`createProjectForUser`, `frontendContractController.js:610-636`) builds the baseline and calls `Project.update({ designSystem })`, then `publishProjectSnapshot`.
- **Bug, verified by reading:** that path never calls `syncStoreToDraftData`. The `Project.update` wrapper empties `variables`. The snapshot is published (so the CDN files have the baseline), but the draft in S3 is never written. Hydration reads only the draft or `projectData` (default `{1: ""}`), so the editor loads an empty store. Phase 1 fixes this as part of seeding.
- Without `preset`, nothing is seeded. The legacy `POST /v1/project/create-new` (`projectController.js:275-515`), which the frontend calls today (`fe/services/project.service.ts:389`), never seeds.
- In the frontend, a new project gets tokens when onboarding calls `brandContextService.generateDesignSystem` → `POST /api/projects/{id}/brand-context/generate`.
- `POST /v1/projects/:id/baseline` (`be/controllers/baselineController.js`) adds missing baseline keys with `mergeBaselineIntoStore` (`baselinePreset.js:1603-1631`).

## 4. Generation and import paths

Every one of these writes tokens. The contract has to be enforced in all of them.

| Path | Code | Effect on the store |
| :--- | :--- | :--- |
| `POST /v1/projects/:id/generate-engine` | `frontendContractController.js:1932-2176` → `be/utils/contextEngine.js` | Empty store: **replaces** `variables` with a starter. Otherwise the LLM returns RFC 6902 patches, which are applied with `applyProjectDataPatch`. Patches can `remove`. |
| `POST /v1/projects/:id/imports/ai-brief` | `importAiBriefV2` `:1642-1928`, `be/utils/aiBriefGenerator.js` | Empty store: replace. Otherwise merge by key. May write to an `ai-brief-xxxx` branch. |
| `POST /v1/projects/:id/brand-context/generate` | `be/controllers/brandContextEngineController.js:2514`, `applyBrandContextToProject` `:2248-2310` | Deterministic builders. Merges by key. **Deletes** stale `--color-palette-N` (`:2240`). Uses a branch when collaboration is on. |
| Figma link import | `be/utils/index.js:891-960` (Gemini, `promptII.md`) | The LLM invents names. |
| Image import | `be/utils/imageImportLlm.js:327-339` (`prompt-image-imports.md`, `promptv.md`, `prompt-figma-compact.md`) | Patch against legacy `defaultDS.json` names. |
| Brand-context Figma | `extractDirectTokensFromFigmaDocument` `brandContextEngineController.js:639` | Creates `--color-figma-N`. |
| Store repair | `be/utils/designSystemRepair.js:42` | Repairs against the baseline. |
| Style Dictionary import | `be/utils/processors/styleDictionaryProcessor.js` | Imports names as given. |
| Frontend file import | `fe/lib/token-import.ts`, `TokenImportModal.tsx` | Imports names as given. Skips dark blocks (`:99-100, :282`). |

LLM layer: `be/utils/llm.js` `callLLMWithUsage` (`:248`) tries Gemini, then Anthropic API, then OpenAI. Bedrock is in `be/services/bedrockService.js` (`ConverseCommand`, `BEDROCK_MODEL_ID`, default `us.anthropic.claude-haiku-5-5`), used by prototype screen generation, `prototypeEditService`, and `utils/projectInstructionRunner.js` (MCP planner). Cost tracking: `be/services/llmCostTracker.js`.

## 5. Write paths that can rename or delete

| Path | Code |
| :--- | :--- |
| v2 variables CRUD | `routes/v1/index.js:401-408` → `frontendContractController` |
| Reclassify | `PATCH .../variables/:variableId/reclassify`, `POST .../variables/reclassify-all` |
| Bulk operations | `POST /projects/:id/bulk-operations` → `be/services/bulkOperationService.js` |
| Integration bulk upsert | `PUT /projects/:id/design-system` → `be/controllers/designSystemSyncController.js:86-440` (`deleteVariables`) |
| Editor patch upload | `PATCH /project/:queryId/upload` (`projectController.js`). Frontend ops `add`, `replace`, `rename`, `remove` from `fe/services/patch-queue.ts` |
| v1 legacy variables | `be/controllers/designSystemController.js` |
| Branch upload and merge | `branchController`, `mergeController` |
| MCP | `be/mcp/projectFunctions.js` `create_variable`, `execute_instruction`; HTTP `POST /v1/projects/:id/mcp-instructions` |

Name validation today:

- Backend: `key` and `name` are required (`frontendContractController.js:989`). The `--` prefix is checked only on engine patches (`:2082`). Classification checks are in `be/utils/tokenClassificationValidator.js`. Nothing protects a name.
- Frontend: `sanitizeTokenName` and `isValidTokenKey` (`fe/util/token.utils.ts:67, :124`). `EditTokenModal.tsx:347-378` already makes the name read-only. Rename lives only in the unused `components/sections/settings/Settings.tsx:966-990`, but the patch API still accepts `rename`.

## 6. Tiers

- Backend `layer` is `brand | semantic | component`. `be/utils/tokenClassifier.js` guesses it with rules (`:217-321`) when not explicit.
- Frontend has `layer`, `category`, and (template only) `tier`. `TokenUtils.getSubTab` falls back to name heuristics (`fe/docs/token-classification.md`). `category` is overloaded: `TokensSection.tsx:139-144` writes a group id into it.

## 7. Exports and distribution

- `publishProjectSnapshot` (`be/utils/publishSnapshot.js:177-384`) runs on every save (`saveProjectDesignSystem`, `frontendContractController.js:380-398`). It writes `snapshots/{id}/` and `snapshots/{id}/versions/{vid}/`:
  - `strata.json`: per variable `value`, `resolvedValue`, `type`, `unit`, `comment`, `layer`, `category`, `classification`. `_meta.schemaVersion: "1.0"`.
  - `variables.css` and `strata.css` (`be/utils/cssFormatters.js` `buildRichCss`)
  - `tailwind.config.json` (`be/utils/tokenFormatters.js:169`), `variables.scss` (`:249`)
  - `manifest.json`
  - It keeps 20 versions, invalidates CloudFront, and sends `snapshot.published` to `project.webhookUrl`.
- Pull channels:
  - Public CDN: `GET /v1/public/projects/:projectId/tokens[/:assetName]` and `/assets` (`be/routes/publicRoutes.js`). The frontend wraps these at `fe/app/api/public/projects/[id]/assets/[asset]/route.ts`.
  - Sync API: `GET /v1/sync/:projectId/{variables,components,custom,insights}` with `pt_live_*` tokens (`be/middlewares/authenticateSync.js`). `/custom` returns `{}` (`be/controllers/syncController.js:124`).
  - Integration API: `GET /v1/projects/:id/design-system` with `strata_ik_*` keys.
  - MCP server: `be/mcp/server.js`.
  - Published MCP server `@strata-ds/mcp` 0.0.8, in its own repo `/Users/user/Desktop/charisol/charisol-design-system/strata-mcp`. It is read-only: public project, `/assets`, snapshot files (10 fixed formats), `/v1/sync/*`, `GET /v1/baseline/preset` (151 vars, 3 layers).
- Frontend formatters exist in three more places: `fe/util/export.utils.ts`, `fe/lib/token-transforms.ts` (used by `fe/app/api/project/[id]/tokens.{ts,js,swift,dart}` routes, which nothing links to), and inline in `fe/components/modals/export-design-system/ExportDesignSystemModal.tsx` (CSS, SCSS, Less, Android, iOS, Flutter, JSON, Tailwind).
- No theme blocks are produced anywhere.
- The React SDK `@strata-ds/core` is in its own repo, `/Users/user/Desktop/charisol/charisol-design-system/strata-react` (`fe/util/handoff.ts` `PACKAGE_NAME`). Published: 2.2.1. Unreleased v3 (changesets) adds the `strata init | sync | doctor` CLI, themes, and a copied token contract.

## 8. Setup instructions shown today

- `fe/components/sections/project/HandoffSection.tsx`: Live Sync SDK tab and "Static Distributions & Files" tab.
- `fe/components/sections/project/ProjectExports.tsx`: `AssetCard[]` with step lists for CSS, Tailwind, SCSS and Strata, shown in `SetupStepsModal.tsx`.
- `fe/util/handoff.ts`: `installCommand`, `buildSnippet` (a `<StrataProvider>`), `buildDeveloperBrief`.
- `docs/export-types-guide/README.md`: 4 steps for CSS, 2 options for Tailwind, 3 steps for SCSS. Its links point at another user's machine (`/Users/oluwatobiloba/...`, L5-7). Its CSS example uses `--spacing-sm` but its short sample does not define it.
- `fe/components/sections/project/BrandBibleSection.tsx:1089` claims "CSS, SCSS, W3C Tokens, Tailwind, TypeScript, Swift, & Flutter". `EXPORT_KINDS` at `:118` is only css, scss, tailwind, strata.

## 9. Docs page

- `fe/app/docs/page.tsx` renders `fe/components/docs/DocsTabsContent.tsx` (532 lines, all content inline in TSX). Tabs: react, web, wordpress, tokens (`?tab=`).
- The "Token files" tab (`:327-455`) covers fetching CSS, Tailwind, SCSS and `strata.json`. It does not explain tiers, naming, themes or rules.
- The search index in `fe/components/docs/DocsSearch.tsx` is hard-coded and has no token entries.

## 10. Preview pieces that can be reused

- `fe/components/sections/project/ColorPlayground.tsx` (WCAG contrast checks and accessible color suggestions). Unused.
- `fe/components/sections/project/InteractivePreview.tsx` (component examples with dark mode and variant controls). Unused.
- `fe/lib/component-preview.ts` (`tokensToVars`, `resolveVars`), `fe/util/preview-utils.ts` (`buildTokenStyleObject`). Used.

## 11. Figma plugin

- `plugin/src/walker/variableExtractor.ts` turns `Color/Brand/Primary` into `--color-brand-primary` (`sanitizeTokenKey`, L15-21). It keeps the mode name per value.
- The plugin uploads a snapshot for prototype generation (`plugin/src/uploader/uploadOrchestrator.ts`). The ingest worker does **not** write project variables.
- The plugin never creates Figma variables.

So the plugin is not a write path for project tokens. It is out of scope for v1 (see [02-decisions.md](./02-decisions.md) D16).

## 12. Tests that touch this area

- Backend (`node --test`, `be/tests/unit`, `be/tests/integration`, Postman in `be/docs/*.collection.json`): `baseline-preset`, `baseline-diff`, `baseline-lint`, `tokenClassifier`, `tokenClassificationValidator`, `token-category*`, `tokenFormatters`, `publish-snapshot`, `projectDataPatch`, `brandContextEngineController`, `design-system-repair`, `bedrock-service`, `mcp-*`; integration `design-system-sync`, `public-projects`, `snapshots`.
- Frontend (Jest, `fe/__tests__`): `util.token-utils`, `lib.token-transforms`, `lib.template-tokens`, `lib.token-import*` (uses `plexo-ds.json` and `plexo-ds.css` fixtures, which already have light and dark modes), `api.public-strata-tokens`, `lib.public-assets`, `util.handoff`, `token-tree.labels`, `hooks.useDesignSystemMutations`, `project-service-patch`.
