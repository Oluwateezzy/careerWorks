# Strata token contract v1

> **Update 2026-11-13 (D22): themes and tiers were removed.** Every token has one value. There are no light/dark or custom themes, no per-theme `values`, no `themed` flag and no `tier` (primitive / semantic / component). Primary tokens are ordinary tokens whose names Strata defines; everything else is secondary. Text below that describes themes, tiers, dark values, `tokens.shared.json` / `tokens.<theme>.json`, the themes API or the theme switch is history, kept for context. See 02-decisions.md D22 for what replaced it.

## Goal

Every Strata project uses the same token names, so any app, agent, or integration can be wired to any Strata project without a mapping step.

- **Primary tokens** are a fixed contract. Every project has all of them, with defaults, from the moment it is created. Users change values only. They cannot rename, delete, or retype them. Themed primary tokens must have a value for every theme (light, dark, and any custom theme).
- **Secondary tokens** are anything a user, an import, or a generation adds beyond the contract. They follow the same naming rule but must not reuse a primary name. They do not need a value for every theme, and their description is optional (required only when Strata generates them).
- **Generating a design system** first corrects the system (missing primary tokens, missing theme values, broken values, legacy names, unreadable default color pairs), then updates primary values, and creates secondary tokens only when the result needs something the contract does not have. It keeps every existing token. It never renames or deletes.
- Every primary token has a description, written in the contract.

The same work also delivers:

1. A **DESIGN.md generator** that writes a detailed, grounded design document for the current design system, using the Bedrock client already in the backend. It runs on demand and automatically after changes.
2. **Copy-paste quick starts** for every distributed export type, plus an **AI agent skill** a user can hand to their coding agent to do the setup.
3. A **Playground** on each project's detail page, where a non-technical user follows plain-English steps, changes values, and sees a sample UI update immediately.
4. An updated **docs page** on token structure, rendered from the same contract file the backend enforces.

The product definition of the token system is the "Foundations and Tokens — Version 1" document. [05-foundations-and-tokens-v1.1.md](./05-foundations-and-tokens-v1.1.md) is that document revised to include primary and secondary tokens and the decisions in this folder. It is the text the docs page will show.

## What this folder is

| Document | Focus |
| :--- | :--- |
| [00-current-state.md](./00-current-state.md) | How tokens work in the code today, verified on 2026-11-10, and the gaps and bugs the plan has to deal with. |
| [01-architecture.md](./01-architecture.md) | The contract file, the store shape, enforcement, themes, generation, export, DESIGN.md, agent skill, playground, docs. |
| [02-decisions.md](./02-decisions.md) | Choices fixed before implementation, why, and what was set aside. Answered product questions at the end. |
| [03-implementation-plan.md](./03-implementation-plan.md) | Phases, tasks, task validation, and phase validation. |
| [04-primary-token-contract.md](./04-primary-token-contract.md) | The full list of primary tokens with default light and dark values and descriptions, and the legacy-name migration map. |
| [05-foundations-and-tokens-v1.1.md](./05-foundations-and-tokens-v1.1.md) | The revised product document. Source text for the docs page. |

## What exists today

Scanned 2026-11-10. Details and line numbers are in [00-current-state.md](./00-current-state.md).

| Capability | Status |
| :--- | :--- |
| Token storage | A `variables` array inside the project store, saved as JSON in S3 (`projects/{id}/vdraft.json`, `v{n}.json`). Not in DynamoDB. `Project.update` deliberately empties `designSystem.variables`. |
| Default tokens for a new project | Three different sets: backend `constants/baselinePreset.js` (257 tokens), legacy `constants/defaultDS.json` (404 tokens, other names), frontend `data/baseline-tokens.ts`. None match the v1 spec names. |
| Fixed names | None. Any token can be renamed (via the patch API) or deleted. |
| Themes / modes | None in project tokens. Only the Figma prototype pipeline keeps modes. |
| Descriptions | A free `comment` field. No `description`. Not required. |
| Generation | Several paths (`generate-engine`, `brand-context/generate`, `imports/ai-brief`, image and Figma imports). Some replace the whole store, some merge by key, one deletes stale tokens. |
| Exports | Published to S3/CloudFront on every save: `variables.css`, `strata.css`, `variables.scss`, `tailwind.config.json`, `strata.json`. No theme blocks. The frontend also has two more sets of formatters of its own. |
| Setup instructions | Handoff section shows step-by-step cards. `docs/export-types-guide` shows 2–4 steps per format, with sample names that differ from the baseline names. |
| Bedrock | `services/bedrockService.js` (Converse API) is used by prototype generation. Token generation uses `utils/llm.js` (Gemini first). |
| DESIGN.md, agent skill, llms.txt | None. |
| Playground | None. `ColorPlayground.tsx` and `InteractivePreview.tsx` exist but are not used anywhere. |
| Docs page on token structure | None. The docs "Token files" tab only explains how to fetch the files. |

## What has to be built

1. A single **contract file** (`token-contract/v1.json`) that lists every primary token: name, tier, group, type, themed or not, default values per built-in theme, label, and description. The backend owns it. The frontend gets a checked copy.
2. A **store shape** that records `set` (primary or secondary), `tier`, `description`, per-theme `values`, and the project's `themes`.
3. **Enforcement** in one backend module, called by every write path (REST, patch upload, bulk, imports, generation, MCP, branches).
4. **Seeding** of the contract into every new project, and a **migration** for existing projects that keeps their values and keeps old names working as deprecated aliases.
5. **Generation** rewritten to produce "primary values + new secondary tokens".
6. **Exports** with theme blocks, per-theme JSON, Tailwind v3 and v4, and a v2 `strata.json`.
7. **Editor UI** for primary versus secondary, and a theme manager.
8. **Quick starts**, **agent skill**, **DESIGN.md**, **Playground**, **docs page**.

## Order

Phase 0 (contract and baseline facts) → Phase 1 (contract core and seeding) → Phase 2 (enforcement and themes API) → Phase 3 (migration) → Phase 4 (generation) → Phase 5 (exports) → Phase 6 (editor UI) → Phase 7 (quick starts and agent skill) → Phase 8 (DESIGN.md) → Phase 9 (Playground) → Phase 10 (docs page) → Phase 11 (rollout).

Phase 10 can start as soon as Phase 1 lands, because it only needs the contract file. Phase 8 can start after Phase 5. Phase 9 needs Phase 6's frontend store types. Everything ships behind the `tokenContractV1` feature flag until Phase 11.
