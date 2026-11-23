# Token contract — QA test guide (phases 1–6)

**What changed in this release.** Every design system now has a fixed set of **primary tokens** (colors, spacing, type, radius, shadow, motion), 47 in all. They are ordinary tokens whose names Strata defines: they can be edited but not deleted or renamed. Every token has **one value**. There are no themes (no light/dark values) and no token tiers. The four brand colors (primary, secondary, accent, neutral) and the four feedback colors are **ramp tokens**: one color whose 50–950 steps are worked out from it and shown as a preview. Everything else a team adds is a **secondary token**, which works as before.

- New projects start with the primary tokens.
- Existing projects keep working as they are. The project owner can move them to the new setup from **Settings → Token Contract**, and undo that.
- Generators (brand context, AI brief, image and Figma import) now change primary values and add secondary tokens. They never delete or rename anything, and they show a report of what changed.
- Published files now include Tailwind v4 and design-token (DTCG) JSON.

Everything below is done in the app or in a browser tab. You don't need a terminal.

---

## Before you start

### Environment

Test on the environment the developer gives you (staging or a PR preview). Note the URL and build here: ____________________

Part H (generation) needs the AI service (Bedrock) switched on for that environment. Ask the developer before you start Part H.

### Accounts

- **Owner** — used for most tests. Account: ____________________
- **Editor** — used for TC-23, TC-55. Account: ____________________
- **Viewer** — used for TC-23, TC-55. Account: ____________________

### Test projects

- **NEW** — A project you create during the tests, in TC-01.
- **OLD-1** and **OLD-2** — Projects created **before** this release, with tokens in them. Pick existing ones, or ask the developer to prepare two. Don't use real customer projects.
- **PRIVATE** — A project with public asset access turned off. Create one, then turn off public access in **Settings**.

### Feature switch

Part of this release is behind a switch called **Token contract** (`FF_TOKEN_CONTRACT_V1`). Only a developer can turn it on or off. The tests are grouped so you need it changed only twice:

1. **Parts A–C and E–I:** switch **OFF** (new projects use the new setup whatever the switch says)
2. **Part D (TC-19 to TC-35):** switch **ON**
3. **TC-36:** switch **OFF** again

### Saving

The token editor saves on its own about 10 seconds after a change. Before you reload to check a change, wait until the save indicator says everything is saved.

### How to record results

Tick the box when a test is done, and write **Pass**, **Fail** or **Blocked** after **Result**. For a failure, add a screenshot and the time. The developer can find the request in the logs from that.

---

## Part A — New projects (switch OFF)

- [ ] **TC-01** — On the dashboard, create a new project called "QA New". Open it → **Tokens**
  - **Expected:** The page shows two tabs, **Primary 47** and **Secondary**. The sidebar shows **Token sets: Primary 47, Secondary 0**
  - **Result:** ____

- [ ] **TC-02** — In the **Primary** tab, scroll through the list
  - **Expected:** Tokens are grouped in this order: Brand colors, White and black, Background, Text, Border, Action, Feedback, Focus, Spacing, Radius, Typography, Shadow, Motion. Each row has a lock icon, the name and a short description. **Brand colors** has 4 rows: `color-brand-primary`, `-secondary`, `-accent`, `-neutral`, each with one value and a strip of 11 swatches labelled 50 to 950 under it. There are no separate rows for the steps
  - **Result:** ____

- [ ] **TC-03** — Look at the `color-bg-surface` row
  - **Expected:** It has one **Value** column showing `var(--color-white)` with a white swatch. There are no **Light** or **Dark** columns, and no theme switch above the list
  - **Result:** ____

- [ ] **TC-04** — Reload the page. Open **Tokens** again
  - **Expected:** Everything from TC-01 to TC-03 is still there
  - **Result:** ____

- [ ] **TC-05** — Go to **Branch & Publish** and publish a version. Then go to **Handoff**, find the `variables.css` link and open it in a new tab
  - **Expected:** A CSS file opens. It starts with a `/* Strata · QA New · contract v1 … */` line, then `:root {`. It contains `--color-bg-page`, `--space-4` and `--color-action-primary`. There is **no** `[data-theme` block anywhere in the file
  - **Result:** ____

---

## Part B — Primary tokens are protected (project NEW, switch OFF)

- [ ] **TC-06** — In **Primary**, click the pencil on `space-4`. Change the value to `18px` and save. Wait for the save, then reload
  - **Expected:** `space-4` shows `18px` and an **Edited** badge
  - **Result:** ____

- [ ] **TC-07** — Hover over any primary row
  - **Expected:** There is a pencil (edit) and, for edited tokens, a reset arrow. There is **no** delete button, **no** checkbox and no "move to group" option
  - **Result:** ____

- [ ] **TC-08** — Open the edit dialog for `space-4`
  - **Expected:** The name, type and description are shown but **can't be changed**. Only the value and a **Note** can be edited
  - **Result:** ____

- [ ] **TC-09** — Click **Add token**. Type the name `space-4`
  - **Expected:** A red message: "space-4 is a primary token. Edit its value instead." with an **Open space-4** link. **Create token** is disabled. Click the link: the edit dialog for `space-4` opens
  - **Result:** ____

- [ ] **TC-10** — Click **Add token**. Name it `Color Hero`, value `#FF0000`, add a description "Hero background". Click **Create token**
  - **Expected:** The token is created as `color-hero`. It appears in the **Secondary** tab with a red swatch, not in Primary
  - **Result:** ____

- [ ] **TC-11** — Click **Add token** and type `hero_color!`
  - **Expected:** A red message says it isn't a valid token name (lowercase words joined by hyphens). **Create token** is disabled
  - **Result:** ____

- [ ] **TC-12** — Click **Add token** and type `hero-glow`
  - **Expected:** An orange note says "hero" isn't a known category. **Create token** still works
  - **Result:** ____

- [ ] **TC-13** — In **Secondary**, delete `color-hero`. Reload
  - **Expected:** It is gone. Your own tokens can be deleted as before
  - **Result:** ____

- [ ] **TC-14** — In **Settings**, turn on **Multi-Branch Engine** and save. Create a branch `qa-branch`. On the branch, change `space-4` to `20px`. Merge the branch into main
  - **Expected:** The merge succeeds. On main, `space-4` is `20px`
  - **Result:** ____

- [ ] **TC-15** — Open **Settings**
  - **Expected:** There is **no** "Token Contract" card (the switch is off)
  - **Result:** ____

---

## Part C — Old projects behave as before (OLD-1, switch OFF)

- [ ] **TC-16** — Open OLD-1. Take screenshots of **Tokens** (a few categories) and **Components** (one or two component previews). Write down a few token names and values
  - **Expected:** **Nothing looks different from before the release.** There are no Primary/Secondary tabs, no theme switch, and the sidebar shows the usual **Token Categories** (Color, Typography, Spacing …)
  - **Result:** ____

- [ ] **TC-17** — In OLD-1, edit one token's value, then change it back. Reload
  - **Expected:** Saving works as before
  - **Result:** ____

- [ ] **TC-18** — Open **Settings**
  - **Expected:** No "Token Contract" card
  - **Result:** ____

---

## Part D — Moving an old project to the new setup (switch ON)

Ask the developer to turn the switch **ON** for the test environment (or for OLD-1 and OLD-2). Then sign out and back in.

### Before migrating

- [ ] **TC-19** — Open OLD-1 → **Tokens**. Compare with your TC-16 screenshots
  - **Expected:** **Nothing has changed.** Opening a project never migrates it
  - **Result:** ____

- [ ] **TC-20** — In OLD-1, turn on **Multi-Branch Engine** if it's off. Create a branch called `before-migration`
  - **Expected:** Branch created
  - **Result:** ____

- [ ] **TC-21** — In **Handoff**, open the `variables.css` link and save the page (Cmd/Ctrl + S) as `before.css`
  - **Expected:** File saved
  - **Result:** ____

- [ ] **TC-22** — Open **Settings** as the owner
  - **Expected:** A **Token Contract** card shows the status **Not migrated**, a short explanation, a list of what will happen, "1 open branch is migrated too", and a **Migrate to token contract…** button
  - **Result:** ____

The list in TC-22 has lines like these (the numbers depend on the project):
- "… primary tokens filled from your existing tokens"
- "… existing tokens are kept as secondary tokens"
- "… old names keep working as aliases of their primary tokens"

Lines in **orange** are warnings, not errors. Example: "… values don't fit their primary tokens and are kept under "-custom" names". Write down any orange lines you see.

### Permissions

- [ ] **TC-23** — Invite the Editor and Viewer accounts to OLD-1. Sign in as each and open **Settings**
  - **Expected:** **Editor:** sees the card but **no** Migrate button. **Viewer:** doesn't see the card
  - **Result:** ____

### Migrate

- [ ] **TC-24** — As the owner, click **Migrate to token contract…**, then **Cancel**
  - **Expected:** Nothing happens. Status stays **Not migrated**
  - **Result:** ____

- [ ] **TC-25** — Click **Migrate to token contract…** again. Read the note ("A backup of your current tokens is saved first, so you can undo this."). Click **Migrate now**
  - **Expected:** The button shows "Migrating…", then the message **"Project moved to the token contract"**. The card shows **Migrated**, today's date, and **Undo migration…**
  - **Result:** ____

- [ ] **TC-26** — Go to **Tokens**
  - **Expected:** The page now has **Primary** and **Secondary** tabs. Open **Secondary**: every old token is still there by name (except old names that became aliases, see TC-27). Open **Components**: previews look the same as in TC-16
  - **Result:** ____

- [ ] **TC-27** — In **Secondary**, scroll to the bottom and open the collapsed **Deprecated aliases** group
  - **Expected:** Old names such as `color-bg-canvas` or `color-neutral-50` are listed with an arrow to the primary token they point at (for example `→ --color-bg-page`)
  - **Result:** ____

- [ ] **TC-28** — In **Handoff**, open `variables.css` again. Compare a few old names with `before.css` (search with Cmd/Ctrl + F)
  - **Expected:** Each old name is still in the file, now near the end under "deprecated aliases". The colors and sizes they produce are unchanged
  - **Result:** ____

- [ ] **TC-29** — In **Primary**, look for a delete button on `space-4`
  - **Expected:** There is none. OLD-1 is now protected
  - **Result:** ____

### Branch made before migrating

- [ ] **TC-30** — Switch to the branch `before-migration`. Change `space-4` to `20px`. Merge into main
  - **Expected:** The branch opens without errors and the merge succeeds. On main, `space-4` is `20px`
  - **Result:** ____

### Undo

- [ ] **TC-31** — In **Settings**, click **Undo migration…**. Read the note ("Changes made since then are lost."). Click **Undo migration**
  - **Expected:** The message **"Migration undone"** appears. The card shows **Not migrated** again
  - **Result:** ____

- [ ] **TC-32** — Go to **Tokens** and compare with the TC-16 screenshots
  - **Expected:** The project is exactly as it was before TC-25: no Primary/Secondary tabs, and the TC-30 change to `space-4` is gone, as the note warned
  - **Result:** ____

- [ ] **TC-33** — Open `variables.css` in **Handoff**
  - **Expected:** It matches `before.css` again
  - **Result:** ____

### Other cases

- [ ] **TC-34** — Open OLD-2 → **Settings** in **two browser tabs**. In both, click **Migrate to token contract…**, then click **Migrate now** in both as quickly as you can
  - **Expected:** One tab says "Project moved to the token contract". The other shows an error ("already on the token contract" or "changed while migrating"). After a reload, both tabs show **Migrated**
  - **Result:** ____

- [ ] **TC-35** — Open NEW (from Part A) → **Settings**
  - **Expected:** The card shows **Migrated**, with **no** Undo button (new projects start on the contract)
  - **Result:** ____

- [ ] **TC-36** — Ask the developer to turn the switch **OFF**. Reload OLD-2 → **Settings**
  - **Expected:** The card is still visible, with only **Undo migration…** (an owner can always undo). Click it: **"Migration undone"**
  - **Result:** ____

---

## Part E — Editing tokens (project NEW, switch OFF)

- [ ] **TC-37** — In **Primary**, edit `color-bg-surface`. The dialog shows one **Value** field. Change it to `var(--color-brand-neutral-100)` and save. Reload
  - **Expected:** The row shows `var(--color-brand-neutral-100)` and **Edited**. The dialog never showed Light or Dark fields
  - **Result:** ____

- [ ] **TC-38** — Edit `color-bg-surface` again. Next to the **Value** field, use the **Use a token…** list
  - **Expected:** The list shows only color tokens, including each ramp's steps in order (`color-brand-primary-50` … `-950`). Pick `color-brand-neutral-50`: the field becomes `var(--color-brand-neutral-50)`
  - **Result:** ____

- [ ] **TC-39** — Edit `color-bg-surface` and type a raw color such as `#FAFAFA` in **Value**. Save
  - **Expected:** It saves. No warning appears (there are no "semantic" or "palette" rules to follow)
  - **Result:** ____

- [ ] **TC-40** — Edit `color-bg-surface` and add a note "Matches print guide". Save
  - **Expected:** The note shows under the description in the row
  - **Result:** ____

- [ ] **TC-41** — Click the reset arrow on `color-bg-surface`
  - **Expected:** A message says it is back to its default. The value is `var(--color-white)` and **Edited** is gone
  - **Result:** ____

- [ ] **TC-42** — Edit `radius-md` and type `banana` as the value. Save, then wait about 15 seconds
  - **Expected:** A red message: "Your change wasn't saved. That value isn't valid for --radius-md." The row goes back to its previous value
  - **Result:** ____

- [ ] **TC-43** — Add a secondary token `color-hero` (`#FF0000`). In **Secondary**, edit it, rename it to `color-hero-bg`. Leave **Keep the old name as an alias** ticked. Save
  - **Expected:** `color-hero-bg` is in the list with the red value. In **Deprecated aliases**, `color-hero` points to `--color-hero-bg`
  - **Result:** ____

- [ ] **TC-44** — Rename `color-hero-bg` to `color-banner` with the alias box **unticked**
  - **Expected:** `color-banner` exists; no new alias is added
  - **Result:** ____

- [ ] **TC-45** — Edit `color-banner`
  - **Expected:** There is one **Value** field and **no** "Different value per theme" option
  - **Result:** ____

- [ ] **TC-46** — Try to rename `color-banner` to `color-bg-surface`
  - **Expected:** A red message says it is a primary token; **Save** is disabled
  - **Result:** ____

- [ ] **TC-47** — In **Secondary**, open the add menu. Then try **Add folder** named "brand-neutral"
  - **Expected:** There is no **Create Color Ramp** item (ramps come from "Generate a ramp", TC-50). The folder name is refused with a hint to edit `color-brand-neutral` in Primary tokens instead
  - **Result:** ____

- [ ] **TC-48** — In **Secondary**, select several tokens and delete them in bulk
  - **Expected:** Only the selected secondary tokens are deleted. Primary tokens can't be selected
  - **Result:** ____

- [ ] **TC-49** — In **Primary**, edit `color-brand-primary`. Change the value to `#E63946` and watch the ramp under the field, then save
  - **Expected:** The dialog has one **Value** field and a ramp strip that turns red as you type. There is no option to turn the ramp off. After saving, the row's ramp strip is red, and buttons that use `color-action-primary` (it points at `color-brand-primary-600`) turn darker red in component previews
  - **Result:** ____

- [ ] **TC-50** — Click **Add token**. Name it `color-banner`, pick a color, tick **Generate a ramp (50–950) from this color**. Create it
  - **Expected:** A ramp preview appears under the color as soon as the box is ticked. In **Secondary**, `color-banner` shows one value and its ramp strip. Publish and open `variables.css`: it has `--color-banner` followed by `--color-banner-50` … `--color-banner-950`
  - **Result:** ____

- [ ] **TC-51** — Click **Add token** and type `color-brand-primary-600`
  - **Expected:** A red message says it is step 600 of the color-brand-primary ramp; **Create token** is disabled
  - **Result:** ____

---

## Part F — No themes (switch OFF)

- [ ] **TC-52** — On NEW, open **Tokens**
  - **Expected:** There is **no** Theme switch and **no** "Manage themes" link. The edit dialog of any token shows one **Value** field
  - **Result:** ____

- [ ] **TC-53** — Open a project that was on the token contract **before** this release and had a Dark value changed (ask the developer for one, or use a project from earlier QA). Open **Tokens**
  - **Expected:** Every token shows one value: the value it had in **Light**. Edit and save one token, then reload: it saves normally, and no Dark value or theme comes back
  - **Result:** ____

---

## Part G — Published files and exports

- [ ] **TC-54** — On NEW, publish. Open **Brand Bible → Code packages**
  - **Expected:** It lists exactly: CSS, SCSS, Tailwind, Strata JSON, Tailwind v4, Design tokens (DTCG). There is **no** Shared tokens, Light theme or Dark theme JSON. The sentence above the cards names the same formats
  - **Result:** ____

- [ ] **TC-55** — Open the **export** dialog (Download / Export design system) on NEW. Tick CSS, SCSS, Tailwind v3, Tailwind v4 and JSON. Click **Download**
  - **Expected:** Five files download: `variables.css`, `variables.scss`, `tailwind.config.json`, `tailwind.css`, `tokens.json`. `variables.css` matches the published file from TC-05
  - **Result:** ____

- [ ] **TC-56** — In the export dialog, tick iOS (Swift), Flutter, Android and Less. Download
  - **Expected:** `StrataTokens.swift` has one `StrataTokens` enum with a constant per token (no `StrataTheme`). `strata_tokens.dart` has one `StrataTokens` class. The Android zip has only `res/values/strata_tokens.xml` (no `values-night`). The Less file has `@strata-tokens` and no `@strata-theme-…`
  - **Result:** ____

- [ ] **TC-57** — Open the export dialog on OLD-1 (not migrated)
  - **Expected:** There is no **Tailwind v4** option, and JSON is labelled `strata.json`. Brand Bible shows only the 4 original formats
  - **Result:** ____

- [ ] **TC-58** — Open the export dialog on PRIVATE and download CSS
  - **Expected:** The download works even though public access is off
  - **Result:** ____

- [ ] **TC-59** — In **Handoff**, pin an older version and open its `variables.css`
  - **Expected:** It shows the content of that version, not the latest
  - **Result:** ____

- [ ] **TC-60** — Open the old-style link `<host>/api/public/project/<NEW id>/variables.css`
  - **Expected:** It still works and shows the same file as TC-05
  - **Result:** ____

---

## Part H — Generators (project NEW and a migrated project, switch OFF; needs the AI service)

Before each run, note the counts in the sidebar (**Primary 47**, **Secondary N**). After each run, check that **Primary is still 47** and **Secondary is the same or higher**. Nothing is ever deleted.

- [ ] **TC-61** — On NEW, edit `radius-md` to `3px` (so it shows **Edited**). Open the **Brand Context** wizard, add a brand color and fonts, generate a preview
  - **Expected:** Above the Approve button there is a box **"Also replace values you changed by hand"**, unticked
  - **Result:** ____

- [ ] **TC-62** — Leave the box unticked and click Approve
  - **Expected:** A **"What changed"** report opens with sections such as "Primary values changed" (for example `color-brand-primary`), "Secondary tokens added" and "Skipped (changed by hand)" listing `radius-md`. It says nothing was deleted or renamed. Click **Done**
  - **Result:** ____

- [ ] **TC-63** — Check the tokens
  - **Expected:** `radius-md` is still `3px`. `color-brand-primary` has the new brand color and its ramp strip changed with it; secondary, accent and neutral follow the wizard's other colors. `color-action-primary-hover` still points to `var(--color-brand-primary-700)`
  - **Result:** ____

- [ ] **TC-64** — Run the wizard again with the same inputs and the box **ticked**
  - **Expected:** The report lists `radius-md` under "Primary values changed", and its **Edited** badge is gone
  - **Result:** ____

- [ ] **TC-65** — Run the wizard a third time with exactly the same inputs
  - **Expected:** The report shows no primary changes and no new secondary tokens (same input, same result)
  - **Result:** ____

- [ ] **TC-66** — Open **AI brief**, describe the brand, click **Preview my design system**
  - **Expected:** A "Review the changes" screen lists what would change. Reload the page: nothing has changed yet
  - **Result:** ____

- [ ] **TC-67** — Run the AI brief again and click **Save**
  - **Expected:** The "What changed" report appears; after **Done**, the changes are in the Tokens page
  - **Result:** ____

- [ ] **TC-68** — Open **Brand context** (update mode) and run **Update design system**
  - **Expected:** The "What changed" report appears when it finishes
  - **Result:** ____

- [ ] **TC-69** — Import design images (or a Figma link) into NEW. Wait for processing to finish, then open **Tokens**
  - **Expected:** Primary is still 47. New values show in Primary; any new names are in Secondary with a description
  - **Result:** ____

- [ ] **TC-70** — Run TC-62 on OLD-1 after migrating it again (Part D, switch ON)
  - **Expected:** The report may include a **Corrected** section. Everything in **Deprecated aliases** is still there
  - **Result:** ____

---

## Part I — Importing a token file (project NEW, switch OFF)

Ask the developer for the test files `plexo-ds.css` and `plexo-ds.json`.

- [ ] **TC-71** — **Import tokens** → CSS → upload `plexo-ds.css` → review
  - **Expected:** At the top, three expandable groups: **Updates primary token**, **New secondary token**, **Skipped**, each with a count and a reason per line
  - **Result:** ____

- [ ] **TC-72** — Paste this CSS and review: `:root { --color-bg-surface: #FFFDF8; } [data-theme="dark"] { --color-bg-surface: #111827; }`
  - **Expected:** `--color-bg-surface` is under **Updates primary token** ("Contract name.") with the value `#FFFDF8`. The dark block is ignored
  - **Result:** ____

- [ ] **TC-73** — Approve the import from TC-72
  - **Expected:** `color-bg-surface` keeps its name and its value is `#FFFDF8`. `#111827` appears nowhere
  - **Result:** ____

- [ ] **TC-74** — Paste `:root { --primary-color: #0F766E; --color-brand-primary-600: #000000; --radius-lg: #ff0000; }` and review
  - **Expected:** `--primary-color` shows "→ --color-brand-primary · Old name for color-brand-primary". `--color-brand-primary-600` is under **Skipped** ("computed from --color-brand-primary"). `--radius-lg` is under **Skipped** ("is a dimension token; this value is a color")
  - **Result:** ____

- [ ] **TC-75** — Import `plexo-ds.json`
  - **Expected:** Each token imports with one value (its `$value`). Dark-mode values in the file are ignored
  - **Result:** ____

---

## Not testable in the UI

Developers cover these with automated tests:

- **MCP and agent tools** (`set_primary_value`, `get_token_contract`, refusing "delete all colors").
- **The format of each published file** in detail (CSS, Tailwind v3/v4, SCSS, DTCG, sync API). Golden-file tests check them byte for byte.
- **AI output that tries to delete or rename tokens.** It is rejected before anything is written.
- **Phase 0 checks:** the contract file, color contrast, the old-name map and the production data audit.
