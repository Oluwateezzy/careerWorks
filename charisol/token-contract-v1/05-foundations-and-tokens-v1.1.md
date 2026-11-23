# Foundations and Tokens | Version 1.1

> **Update 2026-11-13 (D22): themes and tiers were removed.** Every token has one value. There are no light/dark or custom themes, no per-theme `values`, no `themed` flag and no `tier` (primitive / semantic / component). Primary tokens are ordinary tokens whose names Strata defines; everything else is secondary. Text below that describes themes, tiers, dark values, `tokens.shared.json` / `tokens.<theme>.json`, the themes API or the theme switch is history, kept for context. See 02-decisions.md D22 for what replaced it.

This is the text the docs page "Token structure" tab will show (Phase 10). It revises Version 1 to add primary and secondary tokens, the fixed palette, and the export files. Token tables marked *(rendered from the contract)* are generated from `token-contract/v1.json` on the page. The rows shown here are for review.

**Changes from Version 1**

- New §4: primary and secondary tokens.
- Primitives are named `color-blue-500`, not `blue-500`, so they follow the naming rule. A `color-brand-*` ramp holds the brand color, and a `color-accent-*` ramp holds the brand's second color.
- Spacing, radius, type, shadow and motion tokens are semantic tokens that are not themed. Components may use them.
- Every token has a description. Primary descriptions are fixed. Secondary descriptions are optional, except for tokens Strata generates.
- Export adds per-theme JSON, Tailwind, SCSS, DTCG JSON, DESIGN.md and an agent skill.
- Light is the default theme, so a page without `data-theme` still works.

---

## 1. Overview

Strata is a design system builder. It helps you define the visual rules of a product once, then use them consistently in design and code.

This document explains the foundation of every system built in Strata: Foundations and Tokens. Designers and developers can both use it.

### How the pieces connect

- **Foundations** are the basic design decisions: color, type, spacing and so on.
- **Tokens** give those decisions names, so design and code use the same words.
- **Components** are built from tokens. Buttons, inputs and cards are examples. (Covered in the next document.)

### Every Strata project uses the same names

Every project in Strata has the same set of **primary tokens**, with the same names. Only the values differ. That means:

- code written for one Strata project works with another,
- tools and AI agents can rely on `color-bg-surface` existing in every project,
- switching a product to a new brand means changing values, not code.

### What Strata outputs in v1

- Tokens, as CSS variables, JSON, Tailwind and SCSS files.
- A DESIGN.md that describes your system for people and AI agents.
- An agent skill that sets up your tokens in a codebase.
- Component specs: a written definition of how each component looks and behaves. Developers build from these.

Keep it small. If something is not in this document, it is left out of v1 on purpose. We add it only when a real component needs it.

## 2. Foundations

Foundations are the raw design decisions. Each one answers a simple question.

| Foundation | What it decides | Example |
| :--- | :--- | :--- |
| Color | The palette, and what each color means | Brand color for main actions, red for errors |
| Typography | Font, sizes, weights and line spacing | Base font, 4 text sizes |
| Spacing | The gaps between and inside elements | A scale based on 4px |
| Radius | How rounded corners are | Small, medium, large, full |
| Shadow | How elevated an element looks | Small, medium |
| Motion | How long animations take | Fast, normal |

Not in v1: grid and icons. They are useful, but nothing else depends on them yet.

## 3. Tokens

A token is a named value. Instead of writing `#2563EB` in ten places, you write `color-action-primary`. Change the token once and every place that uses it updates.

### The three tiers

Tokens come in three tiers. Each tier points to the one before it.

| Tier | What it is | Example |
| :--- | :--- | :--- |
| Primitive | A raw value. The palette. | `color-blue-500` = `#2563EB` |
| Semantic | A value given a meaning. | `color-action-primary` = `color-brand-600` |
| Component | A semantic token used by one component. | `button-bg` = `color-action-primary` |

Spacing, radius, type, shadow and motion tokens (`space-2`, `radius-md`, `font-size-md`) are semantic tokens. They already say what they are for, so components use them directly.

**The rule:** Components only use semantic or component tokens. They never use primitives directly. This is what makes themes (like dark mode) work without touching any component.

### Naming rule

Use `category-role-variant`. All lowercase, words joined with hyphens.

| Token | Category | Role | Variant |
| :--- | :--- | :--- | :--- |
| `color-bg-surface` | color | bg | surface |
| `color-action-primary-hover` | color | action | primary-hover |
| `color-gray-900` | color | gray | 900 |
| `space-2` | space | | 2 |
| `font-size-md` | font | size | md |

In CSS every token is a variable with `--` in front: `var(--color-bg-surface)`.

## 4. Primary and secondary tokens

### Primary tokens

Primary tokens are the shared contract. Every Strata project has all of them, from the day it is created, filled with sensible defaults.

- **You can change their values.** In the Tokens editor, in the Playground, or by generating a design system.
- **You cannot rename, delete, or change their type.** "Reset to default" puts the default value back.
- **Each has a fixed description** that says what it is for. You can add a project note under it.
- **Themed primary tokens need a value in every theme.** Strata will not save a theme with a missing value.

There are 120 primary tokens:

| Group | Count | Examples |
| :--- | :--- | :--- |
| Palette (primitives) | 79 | `color-brand-500`, `color-accent-500`, `color-gray-900`, `color-red-600`, `color-white` |
| Themed colors | 16 | `color-bg-surface`, `color-text-primary`, `color-action-primary` |
| Foundation | 25 | `space-1`…`space-8`, `radius-md`, `font-size-md`, `shadow-sm`, `duration-fast` |

The full list is in §6.

### Secondary tokens

Secondary tokens are the ones you add for your own project: a hero gradient stop, a third brand color, a wider spacing step, a token for one component.

- They follow the same naming rule.
- They cannot use a primary token's name. To change `color-bg-surface`, edit its value.
- They can have one value for all themes. If a secondary color needs a different value in dark mode, you can add one, but you don't have to. A theme without its own value uses the main value.
- A description is optional, and recommended. Tokens that Strata generates always have one.
- You can rename and delete them. When you rename, Strata can keep the old name working as an alias.

### When Strata generates a design system

Generating from a brief, a logo, a website, images or Figma:

- first corrects the system: it adds any missing primary token, fills missing theme values, fixes values that are broken, and fixes default color pairs that are hard to read,
- updates the values of primary tokens, including the brand and accent ramps,
- adds secondary tokens only when your brand needs something the primary set does not have (for example a third brand color), each with a description,
- keeps every existing token. It never renames or deletes one,
- does not overwrite values you changed by hand, unless you ask it to.

After each run Strata shows what changed.

## 5. Themes

A theme is a named set of values for the themed color tokens. Light and dark are two themes. Both use the same token names but point them at different primitives.

*(rendered from the contract)*

| Semantic token | Light | Dark |
| :--- | :--- | :--- |
| `color-bg-surface` | `color-white` | `color-gray-900` |
| `color-text-primary` | `color-gray-900` | `color-gray-50` |
| `color-action-primary` | `color-brand-600` | `color-brand-400` |

### Theme rules

- **Primitives never change.** They are the shared palette for every theme.
- **Every theme fills every primary color token.** Strata checks this. A theme with a missing token cannot be saved.
- **Themes only change color tokens.** They cannot change spacing, radius, component structure or anything else. This keeps components predictable.
- **Light and dark are built in.** Light is the default. Editors can add their own themes using the same rules, such as a second brand. A new theme starts as a copy of an existing one.

## 6. Token reference

### Palette (primitives, not themed)

*(rendered from the contract)*

Seven ramps with steps 50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950, plus `color-white` and `color-black`.

| Ramp | Use |
| :--- | :--- |
| `color-brand-*` | Your brand color. Generating from a brand rebuilds this ramp. |
| `color-accent-*` | Your brand's second color, for highlights, illustrations and charts. Not for buttons, focus or messages. |
| `color-gray-*` | Neutrals for surfaces, text and borders. |
| `color-red-*` | Errors and destructive actions. |
| `color-amber-*` | Warnings. |
| `color-green-*` | Success. |
| `color-blue-*` | Information. |

Use these through semantic tokens, never directly in components.

### Color tokens (themed)

These 16 tokens are the contract. Every theme must define all of them.

*(rendered from the contract)*

| Group | Token | Use it for |
| :--- | :--- | :--- |
| Background | `color-bg-page` | The main page background |
| | `color-bg-surface` | Cards, modals, panels |
| | `color-bg-muted` | Subtle areas, disabled fields |
| Text | `color-text-primary` | Main text and headings |
| | `color-text-secondary` | Supporting text, hints |
| | `color-text-inverse` | Text on dark or colored backgrounds |
| Border | `color-border-default` | Normal borders and dividers |
| | `color-border-strong` | Emphasis, inputs on hover |
| Action | `color-action-primary` | Main buttons and links |
| | `color-action-primary-hover` | Main action when hovered |
| | `color-action-secondary` | Secondary buttons |
| Feedback | `color-feedback-success` | Success messages and states |
| | `color-feedback-warning` | Warnings |
| | `color-feedback-error` | Errors and destructive actions |
| | `color-feedback-info` | Neutral information |
| Focus | `color-focus-ring` | Outline shown on keyboard focus |

### Other tokens (not themed)

These have one set of values shared by all themes. Strata fills them with the defaults below, and you can change them.

*(rendered from the contract)*

| Category | Tokens | Default | Notes |
| :--- | :--- | :--- | :--- |
| Spacing | `space-1` to `space-8` | 4px to 32px | Each default step is its number times 4px. `space-2` is 8px. |
| Radius | `radius-sm`, `radius-md`, `radius-lg`, `radius-full` | 4px, 8px, 12px, 9999px | `radius-full` makes pills and circles. |
| Font family | `font-family-base` | Inter, system fonts | One font family in v1. |
| Font size | `font-size-sm`, `md`, `lg`, `xl` | 14, 16, 20, 24px | Four sizes. |
| Font weight | `font-weight-regular`, `font-weight-bold` | 400, 700 | Two weights. |
| Line height | `line-height-tight`, `line-height-normal` | 1.25, 1.5 | Tight for headings, normal for body text. |
| Shadow | `shadow-sm`, `shadow-md` | | Small for cards, medium for popups. |
| Motion | `duration-fast`, `duration-normal` | 150ms, 250ms | Fast for hover, normal for open and close. |

## 7. Export

Strata publishes your tokens every time you save. Every file covers every theme.

| File | Use it for |
| :--- | :--- |
| `variables.css` | Any website. Link it and use `var(--…)`. |
| `tailwind.config.json` / `tailwind.css` | Tailwind v3 / Tailwind v4. |
| `variables.scss` | Sass projects. |
| `tokens.shared.json`, `tokens.light.json`, `tokens.dark.json` | Design tools and platforms that are not CSS. One file per theme. |
| `tokens.json` | Design tools that read the W3C design token format. |
| `strata.json` | The Strata React SDK. |
| `DESIGN.md` | A written guide to your system, for people and AI agents. It updates automatically after you change tokens, and you can regenerate it at any time. |
| `SKILL.md` | An agent skill that sets your tokens up in a codebase. |

The Handoff page shows a two-step setup for each of these, with your project's links filled in.

### CSS variables

Light is the default. Other themes are scoped with a `data-theme` attribute. Set the attribute on the page to switch themes.

```css
:root,
[data-theme="light"] {
  --space-2: 8px;
  --radius-md: 8px;
  --color-bg-surface: #FFFFFF;
  --color-text-primary: #101828;
}

[data-theme="dark"] {
  --color-bg-surface: #101828;
  --color-text-primary: #F9FAFB;
}
```

Using a token in code: `background: var(--color-bg-surface);`

(In the published file, themed values are written as references, for example `--color-bg-surface: var(--color-white);`. The browser resolves them to the same colors.)

### JSON

One file per theme, plus one for the shared tokens. Useful for design tools and any platform that is not CSS.

```json
{
  "color-bg-surface": "#101828",
  "color-text-primary": "#F9FAFB"
}
```

### Older token names

Projects created before Version 1.1 used other names, such as `color-bg-canvas`. Those names still work. They now point at the primary tokens (`color-bg-canvas` → `color-bg-page`) and are marked deprecated. Move to the primary names. Strata keeps the old names until you delete them yourself, so nothing breaks while you switch.

## 8. Rules for changing tokens

- **Change values, not names.** Primary token names are fixed.
- **Follow the naming rule** for secondary tokens: `category-role-variant`, lowercase, hyphenated.
- **Add only what is needed.** A new secondary token needs a real use. Give it a description.
- **Adding a themed color means thinking about every theme.** Primary color tokens must have a value in every theme. Secondary color tokens fall back to their main value.
- **Never use primitives in components.** Use semantic or component tokens.

## 9. Try it: the Playground

Each project has a Playground on its project page, next to Tokens and Brand Bible. It walks you through your design in plain steps (brand color, backgrounds, text, buttons, font, corners, spacing, dark mode) and shows a sample app that changes as you go. Nothing is saved until you choose "Save to project". You do not need to know any token names to use it.

## 10. What comes next

The next document covers Component Specs. Every component will use the same format:

- **Purpose:** what it is for
- **Anatomy:** its parts
- **Variants:** its types and sizes
- **States:** hover, focus, disabled and so on
- **Do and don't:** correct and incorrect use
- **Accessibility:** what is needed so everyone can use it
- **Code example:** how to build it with tokens
