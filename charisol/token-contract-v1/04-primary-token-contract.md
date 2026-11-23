# 04 — Primary token contract v1

This is the human-readable form of `be/contracts/token-contract/v1.json`. When this table and the JSON disagree, the JSON wins. Phase 0 turns this table into the JSON, and design signs it off before Phase 1 starts.

Names are written without the CSS `--` prefix. The stored key and the CSS variable are `--{name}`. References are written `{name}` here and stored as `var(--name)` (see D7).

**47 primary tokens:** 4 brand colors, white and black, 16 interface colors, 25 spacing, radius, type, shadow and motion tokens. The 4 brand colors and the 4 feedback colors are **ramp tokens** (D23). Every token has one default value. There are no themes and no tiers (D22): a primary token is an ordinary token whose name Strata defines.

## 1. Brand colors

Each brand color is one **ramp token** (D23): the user sets one color, and its 11 steps (`-50, -100, -200, -300, -400, -500, -600, -700, -800, -900, -950`) are computed from it with `buildRamp`. Step 500 is the color itself. The steps show as a preview in the editor, can be referenced (`var(--color-brand-primary-600)`) and are exported, but are never stored, set or created on their own.

| Token | Role | Default |
| :--- | :--- | :--- |
| `color-brand-primary` | The main brand color. Buttons, links and the focus ring use its ramp. | `#2563EB` |
| `color-brand-secondary` | A second brand color for supporting brand moments. | `#7C3AED` |
| `color-brand-accent` | Highlights and decoration. Not used by interface colors in v1. | `#0D9488` |
| `color-brand-neutral` | Backgrounds, text and borders use its ramp. | `#667085` |
| `color-white`, `color-black` | Absolutes (not ramps). | `#FFFFFF`, `#000000` |

The brand context generator sets the four values from the brand's primary, secondary and accent colors and its neutrals (the neutral closest to a mid tone). A secondary color token can be a ramp too ("Generate a ramp" when creating it).

## 2. Interface colors (the 16 from the spec)

| Group | Token | Default | Description |
| :--- | :--- | :--- | :--- |
| Background | `color-bg-page` | `{color-brand-neutral-50}` | The main page background. |
| | `color-bg-surface` | `{color-white}` | Cards, modals, panels. |
| | `color-bg-muted` | `{color-brand-neutral-100}` | Subtle areas, disabled fields. |
| Text | `color-text-primary` | `{color-brand-neutral-900}` | Main text and headings. |
| | `color-text-secondary` | `{color-brand-neutral-600}` | Supporting text, hints. |
| | `color-text-inverse` | `{color-white}` | Text on dark or colored backgrounds, including on color-action-primary. |
| Border | `color-border-default` | `{color-brand-neutral-200}` | Normal borders and dividers. |
| | `color-border-strong` | `{color-brand-neutral-400}` | Emphasis, inputs on hover. |
| Action | `color-action-primary` | `{color-brand-primary-600}` | Main buttons and links. |
| | `color-action-primary-hover` | `{color-brand-primary-700}` | Main action when hovered. |
| | `color-action-secondary` | `{color-brand-neutral-100}` | Secondary buttons. |
| Feedback | `color-feedback-success` | `#16A34A` (ramp) | Success messages and states. Its ramp gives tints for backgrounds and borders. |
| | `color-feedback-warning` | `#D97706` (ramp) | Warnings. |
| | `color-feedback-error` | `#DC2626` (ramp) | Errors and destructive actions. |
| | `color-feedback-info` | `#1D4ED8` (ramp) | Neutral information. |
| Focus | `color-focus-ring` | `{color-brand-primary}` | Outline shown on keyboard focus. |

The spec's example (`color-action-primary` = `blue-600`) maps to `color-brand-primary-600` here, because the brand primary defaults to blue.

Contrast the defaults must pass (checked by a unit test in Phase 1 and by the Playground in Phase 9):

| Pair | Minimum |
| :--- | :--- |
| `color-text-primary` on `color-bg-page`, `color-bg-surface` | 4.5:1 |
| `color-text-secondary` on `color-bg-surface` | 4.5:1 |
| `color-text-inverse` on `color-action-primary` | 4.5:1 |
| `color-action-primary` on `color-bg-surface` (links) | 4.5:1 |
| `color-focus-ring` on `color-bg-surface` | 3:1 |
| `color-feedback-*` on `color-bg-surface` | 3:1 (icons, borders, large text; body text uses text tokens) |

## 3. Spacing, radius, type, shadow and motion

| Category | Token | Default | Description |
| :--- | :--- | :--- | :--- |
| Spacing | `space-1` | `4px` | Gap between tightly related items, such as an icon and its label. |
| | `space-2` | `8px` | Default small gap; padding inside compact controls. |
| | `space-3` | `12px` | Padding inside inputs and buttons. |
| | `space-4` | `16px` | Default padding inside cards; gap between form fields. |
| | `space-5` | `20px` | Gap between related groups. |
| | `space-6` | `24px` | Padding inside large cards and modals. |
| | `space-7` | `28px` | Gap between sections inside a panel. |
| | `space-8` | `32px` | Gap between page sections. |
| Radius | `radius-sm` | `4px` | Small elements: checkboxes, tags. |
| | `radius-md` | `8px` | Buttons and inputs. |
| | `radius-lg` | `12px` | Cards, modals, popovers. |
| | `radius-full` | `9999px` | Pills and circles (avatars, badges). |
| Font family | `font-family-base` | `Inter, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif` | The one font family used for all text in v1. |
| Font size | `font-size-sm` | `14px` | Supporting text, labels, captions. |
| | `font-size-md` | `16px` | Body text. The default. |
| | `font-size-lg` | `20px` | Section headings, card titles. |
| | `font-size-xl` | `24px` | Page titles. |
| Font weight | `font-weight-regular` | `400` | Body text. |
| | `font-weight-bold` | `700` | Headings, emphasis, button labels. |
| Line height | `line-height-tight` | `1.25` | Headings. |
| | `line-height-normal` | `1.5` | Body text. |
| Shadow | `shadow-sm` | `0 1px 2px 0 rgb(16 24 40 / 0.06), 0 1px 3px 0 rgb(16 24 40 / 0.10)` | Cards. |
| | `shadow-md` | `0 4px 8px -2px rgb(16 24 40 / 0.10), 0 2px 4px -2px rgb(16 24 40 / 0.06)` | Popups, dropdowns, modals. |
| Motion | `duration-fast` | `150ms` | Hover and small state changes. |
| | `duration-normal` | `250ms` | Opening and closing panels, modals, menus. |

Spacing is a fixed formula in the spec: `space-N` = N × 4px. The defaults follow it. Users can still change the values (D6).

## 4. Contract JSON shape

```json
{
  "$schema": "https://strata.charisol.io/schema/token-contract/v1.json",
  "version": 1,
  "namingRule": "^[a-z][a-z0-9]*(-[a-z0-9]+)*$",
  "groups": [
    { "id": "background", "label": "Background", "category": "color" }
  ],
  "tokens": [
    {
      "name": "color-bg-surface",
      "category": "color",
      "group": "background",
      "type": "color",
      "default": "{color-white}",
      "label": "Card background",
      "description": "Cards, modals, panels.",
      "playground": { "step": "surfaces", "order": 2 }
    },
    {
      "name": "space-2",
      "category": "space",
      "group": "spacing",
      "type": "dimension",
      "default": "8px",
      "label": "Small gap",
      "description": "Default small gap; padding inside compact controls."
    }
  ],
  "reservedNames": [],
  "legacyAliases": { "color-bg-canvas": "color-bg-page" }
}
```

- Every token has one `default`. There is no `tier`, `themed` or `defaults` (D22).
- `label` is the plain-English name used by the Playground and non-technical views.
- `type` is one of `color`, `dimension`, `fontFamily`, `fontWeight`, `number`, `shadow`, `duration`.
- `reservedNames` lists names that no secondary token may take, beyond the primary names. Empty in v1.
- `category` is one of `color`, `space`, `radius`, `typography`, `shadow`, `motion`. `group` names an entry in `groups`. Color scales use `palette-{ramp}` groups, and `color-white` / `color-black` use `palette-base`.
- `playground.step` is one of `brand`, `surfaces`, `text`, `buttons`, `messages`, `font`, `text-size`, `corners`, `spacing`, `shadows`, `speed` (D18 steps 1–11). `order` is the position within the step. All 16 interface colors, all 25 spacing, radius, type, shadow and motion tokens, and `color-brand-primary` (the anchor of the "Brand color" step) have it.
- `legacyAliases` maps a legacy name, without `--`, to a primary name (§5). `legacyPrecedence` lists, for each primary token fed by more than one legacy name, the order in which migration looks for them.

## 5. Legacy migration map

Used by Phase 3. Left: name in today's baseline (`be/constants/baselinePreset.js`) or legacy `defaultDS.json`. Right: primary token whose value it supplies. After migration the left-hand name stays as a **deprecated secondary alias**: value `var(--{right})`, `deprecated: true`. So consumer CSS that uses the old name still works.

| Legacy name | Primary token |
| :--- | :--- |
| `--color-brand-primary-500`, `--primary-color`, `--color-brand-500` | `color-brand-primary` (its value; the ramp follows) |
| `--color-brand-secondary-500` | `color-brand-secondary` |
| `--accent-color`, `--color-accent-500` | `color-brand-accent` |
| `--color-neutral-500`, `--neutral-500`, `--gray-500`, `--color-gray-500` | `color-brand-neutral` |
| `--color-neutral-0`, `--white` / `--black` | `color-white` / `color-black` |
| `--color-raw-success` / `-warning` / `-error` / `-info` | `color-feedback-success` / `-warning` / `-error` / `-info` |
| Old step names that are now ramp steps (`--color-brand-primary-300`, `-700`, …) | Not aliased: the ramp provides the name, so code using it keeps working. The old and the ramp's value are listed in the migration report (`rampSteps`). |
| Other old steps (`--color-neutral-50`, `--gray-200`, …) | Kept as secondary tokens with their own values. |
| `--color-bg-canvas` | `color-bg-page` (light) |
| `--color-bg-surface` | `color-bg-surface` (light) — same name, becomes primary |
| `--color-bg-sunken` | `color-bg-muted` (light) |
| `--color-text-primary`, `--color-text-secondary`, `--color-text-inverse` | same names (light) |
| `--color-border-default`, `--color-border-strong` | same names (light) |
| `--color-action-primary-bg` | `color-action-primary` (light) |
| `--color-action-primary-hover` | same name (light) |
| `--color-action-secondary-bg` | `color-action-secondary` (light) |
| `--color-state-success` / `-warning` / `-error` / `-info` | `color-feedback-success` / `-warning` / `-error` / `-info` (light) |
| `--focus-ring-color` | `color-focus-ring` (light) |
| `--space-1` … `--space-4`, `--space-6`, `--space-8` | same names |
| `--font-family-body`, else `--font-family-sans` | `font-family-base` |
| `--font-size-sm`, `--font-size-lg`, `--font-size-xl` | same names |
| `--font-size-base` | `font-size-md` |
| `--font-weight-regular`, `--font-weight-bold` | same names |
| `--line-height-tight`, `--line-height-normal` | same names |
| `--radius-sm`, `--radius-md`, `--radius-lg`, `--radius-full` | same names |
| `--shadow-sm`, `--shadow-md` | same names |
| `--motion-duration-fast`, `--motion-duration-normal` | `duration-fast`, `duration-normal` |
| `--primary-color` (legacy `defaultDS.json`) | `color-brand-500` |
| `--gray-50` … `--gray-900` (legacy) | `color-gray-50` … `color-gray-900` |
| `--white`, `--black` (legacy) | `color-white`, `color-black` |
| `--neutral-500` (legacy) | `color-gray-500` |
| `--accent-color` (legacy) | `color-accent-500` |
| `--background-color` (legacy) | `color-bg-page` (light) |
| `--surface-color` (legacy) | `color-bg-surface` (light) |
| `--muted-color` (legacy) | `color-bg-muted` (light) |
| `--border-color` (legacy) | `color-border-default` (light) |
| `--text-color` (legacy) | `color-text-primary` (light) |
| `--text-muted-color` (legacy) | `color-text-secondary` (light) |
| `--primary-foreground-color` (legacy) | `color-text-inverse` (light) |
| `--primary-hover-color` (legacy) | `color-action-primary-hover` (light) |
| `--spacing-1` … `--spacing-4`, `--spacing-6`, `--spacing-8` (legacy) | `space-1` … `space-4`, `space-6`, `space-8` |
| `--border-radius-sm`, `-md`, `-lg`, `-full` (legacy) | `radius-sm`, `radius-md`, `radius-lg`, `radius-full` |

The rows from `--white` down were added in Phase 0 (Task 0.3). In `v1.json` the map is `legacyAliases`, keyed without the `--` prefix.

**Precedence.** When several legacy names feed one primary token, migration uses the first one present in the store, in the order given by `legacyPrecedence` in `v1.json`: baseline-v2 names first, then legacy `defaultDS.json` names. For example `font-family-base` takes `--font-family-body`, else `--font-family-sans`. A key with the same name as a primary token always wins over an alias (`--color-bg-surface` wins over `--surface-color`).

**Secondary on purpose.** These keys look close to a primary role but are not mapped. They stay secondary with name and value unchanged:

| Keys | Why |
| :--- | :--- |
| `--space-0`, `--space-12`, `--space-16`, `--spacing-0`, `--radius-xs`, `--radius-xl`, `--radius-2xl`, `--border-radius-xs`, `-xl`, `-2xl`, `-3xl`, `--font-size-xs`, `-2xl`, `-3xl`, `-4xl`, `--font-weight-medium`, `--font-weight-semibold`, `--line-height-relaxed`, `--shadow-xs`, `-lg`, `-overlay`, `-soft`, `-subtle`, `--motion-duration-slow`, `--duration-150`, `--duration-200` | Scale steps the contract does not have. |
| `--font-family-heading`, `--font-family-mono` | v1 has one font family. |
| `--color-bg-elevated`, `--color-text-muted`, `--color-text-link`, `--color-border-subtle`, `--color-action-primary-active`, `--color-action-primary-text`, `--color-action-secondary-hover`, `-border`, `-text`, `--color-action-ghost-*`, `--color-state-*-bg`, `--color-state-*-border` | Extra semantic roles. They reference palette tokens and keep working after migration. |
| `--color-raw-success-light`, `-warning-light`, `-error-light`, `-info-light` | Feedback tints. `info-light` is sky (`#E0F2FE`), not the contract blue ramp, so mapping them to `*-100` would change hues. |
| `--secondary-color` (+ `-hover`, `-active`, `-foreground`), `--primary-active-color`, `--accent-hover-color`, `--accent-active-color`, `--accent-foreground-color`, `--neutral-color`, `--text-light`, `--background-light` (legacy) | No matching primary role. `--secondary-color` is a dark gray button fill; `color-action-secondary` is a light fill, so mapping it would invert secondary buttons. |
| `--indigo-*`, `--blue-*`, `--red-*`, `--green-*`, `--success-*`, `--warning-*`, `--error-*`, `--info-*` (legacy) | Tailwind values, which sit one step off the contract ramps from 500 up (Tailwind `blue-600` = `#2563EB` = contract `color-blue-500`). Mapping by name would shift the ramps. |
| `--color-scheme`, `--shadow-soft-class`, `--shadow-subtle-class` | Not tokens of that kind (a `color-scheme` keyword and Tailwind class names). |

Everything else in both sets (component tokens, `--semantic-*`, `--z-*`, layout and Tailwind class-name strings) is plainly secondary. 18 legacy keys fail the naming rule (`--checked:bg-blue-600`, `--top-1/2`, `--focus:ring-blue-500/30`, ...). Migration keeps them as they are (D13); Phase 3 must not reject an existing store because of them.

Rules:

- A legacy value that is a `var(--x)` reference is resolved through the old store first. If `--x` maps to a color-scale step, the primary token gets a reference to that step. Otherwise it gets the resolved literal.
- Tokens with the same name as a primary token but the wrong type (for example a project whose `--space-4` is `"auto"`) keep the contract default, and the old value is reported in the migration report.
- Every other existing token (for example `--space-12`, `--semantic-space-md`, `--button-primary-bg`, `--color-figma-3`) becomes secondary with its name and value unchanged.
- Phase 0 checked the map against the full baseline (257 keys) and the legacy set (404 keys). Result: 69 mapped, 29 same name as a primary token, 104 secondary on purpose, 459 plainly secondary, 0 unclear.
- Legacy stores record types as `"font family"`, `"font weight"`, `"string"` (for shadows) and numbers without units plus a separate `unit` field (`--space-4` = `1`, `unit: "rem"`). The Phase 3 type check must normalize these first, so `--shadow-sm` of type `string` is not a type collision.
