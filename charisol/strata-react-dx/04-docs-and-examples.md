# 04 — Documentation and examples (target text)

> **Update 2026-11-15: no themes (token-contract-v1 D22) and ramp tokens (D23).** Every token has one value; the SDK has no `useStrataTheme`, `StrataThemeScript`, `theme` key or `data-theme` handling. Text below about theme toggles, dark values, `StrataThemeScript` or switching themes is history. Phase 7 drops the theme-toggle items (Task 7.1 page contents, Task 7.2 step 3) and `docs/themes.md`. Live values and `tokens.css` use CSS cascade layers (D18). See phase-7-8-summary.md.


This is what Phase 7 publishes. Every code block here becomes a file in `examples/` (D13), and the published docs embed those files. When this text and an example file disagree after Phase 7, the example file wins, because CI tests it.

All examples use the Strata demo project `01a1b1a5-d584-72bc-9bb0-6f6ed37be5ed` (D14), so they work when copied as they are. To use your own project, change `projectId` in `strata.json`. The Handoff page in Strata gives you the same commands with your own id already filled in.

Expected values in "You should see" lines are the demo project's: `color-bg-surface` is `#FFFFFF` in light and `#101828` in dark.

---

## 1. README.md

````markdown
# @strata-ds/core

Use your Strata design system in a React app. Tokens, themes and components stay in sync with what your team publishes in Strata.

Works with Next.js (App Router and Pages Router), Vite, and Create React App. React 18 or newer.

## Set up in 3 steps

### 1. Install

```bash
npm install @strata-ds/core
```

### 2. Connect your project

```bash
npx strata init --project 01a1b1a5-d584-72bc-9bb0-6f6ed37be5ed
```

This uses the Strata demo project. Use your own project id from the Handoff page in Strata, or run `npx strata init` and paste it when asked.

It creates:

- `strata.json`: your configuration. The only file you edit.
- `src/strata/` (or `strata-ds/` if your app has no `src` folder): generated tokens, types and an offline copy of your design system. Commit it. Do not edit it.

It also adds `strata sync` to your `dev` and `build` scripts, so the generated files stay up to date.

**You should see:** `Strata: 132 tokens (120 primary, 12 secondary), 3 themes, 3 components → src/strata/`

### 3. Wrap your app

The command above prints this step for your framework. For Next.js (App Router):

<!-- example: examples/next-app-router/app/layout.tsx -->
```tsx
import type { Metadata } from "next";
import { StrataProvider, StrataThemeScript } from "@strata-ds/core";
import { strata } from "@/strata";
import "@/strata/tokens.css";
import "./globals.css";

export const metadata: Metadata = { title: "My app" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <StrataThemeScript config={strata} />
      </head>
      <body>
        <StrataProvider config={strata}>{children}</StrataProvider>
      </body>
    </html>
  );
}
```

For Vite and Create React App, see [docs/new-app.md](./docs/new-app.md#vite).

**You should see:** run `npm run dev` and open the page. In the browser console, run:

```js
getComputedStyle(document.documentElement).getPropertyValue("--color-bg-surface").trim()
```

It prints `#FFFFFF` (with the demo project).

## Use your tokens

<!-- example: examples/next-app-router/app/page.tsx#region card -->
```tsx
import { token } from "@strata-ds/core";

export function Card({ children }: { children: React.ReactNode }) {
  return (
    <div
      style={{
        background: token("color-bg-surface"),
        color: token("color-text-primary"),
        padding: token("space-4"),
        borderRadius: token("radius-lg"),
        boxShadow: token("shadow-sm"),
      }}
    >
      {children}
    </div>
  );
}
```

Your editor autocompletes token names, and a misspelled name is a type error. In CSS, use `var(--color-bg-surface)`. With Tailwind, use `bg-bg-surface`.

## Switch themes

<!-- example: examples/next-app-router/app/theme-toggle.tsx -->
```tsx
"use client";
import { useStrataTheme } from "@strata-ds/core";

export function ThemeToggle() {
  const { resolvedTheme, setTheme } = useStrataTheme();
  return (
    <button onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}>
      {resolvedTheme === "dark" ? "Light mode" : "Dark mode"}
    </button>
  );
}
```

## Use your components

<!-- example: examples/next-app-router/app/components-demo.tsx -->
```tsx
"use client";
import { useComponents } from "@strata-ds/core";

export function ComponentsDemo() {
  const { Button } = useComponents();
  return <Button variant="primary">Save</Button>;
}
```

## Check your setup

```bash
npx strata doctor
```

It checks your config, your connection to Strata, and your app, and tells you how to fix anything that is wrong.

## Guides

| I want to | Read |
| :--- | :--- |
| Start a new app | [docs/new-app.md](./docs/new-app.md) |
| Add Strata to an app I already have | [docs/existing-app.md](./docs/existing-app.md) |
| Use tokens in CSS, Tailwind, CSS-in-JS | [docs/tokens.md](./docs/tokens.md) |
| Add light/dark and custom themes | [docs/themes.md](./docs/themes.md) |
| Use components from Strata | [docs/components.md](./docs/components.md) |
| Connect a private project | [docs/private-projects.md](./docs/private-projects.md) |
| Know every `strata.json` option | [docs/strata-json.md](./docs/strata-json.md) |
| Know every CLI command | [docs/cli.md](./docs/cli.md) |
| Fix a problem | [docs/troubleshooting.md](./docs/troubleshooting.md) |
| Upgrade from 2.x | [MIGRATION-v3.md](./MIGRATION-v3.md) |
| Let an AI agent set it up | [docs/agents.md](./docs/agents.md) |

Working apps for each setup are in [examples/](./examples).

## License

MIT © Charisol
````

---

## 2. New app — Vite (docs/new-app.md)

What you get: a new React app with your Strata tokens, light and dark themes, and your components.

### Step 1 — Create the app and install

```bash
npm create vite@latest my-app -- --template react-ts
cd my-app
npm install
npm install @strata-ds/core
```

**You should see:** `added 1 package` for the last command. (No Chakra or other UI library is installed.)

### Step 2 — Connect your project

```bash
npx strata init --project 01a1b1a5-d584-72bc-9bb0-6f6ed37be5ed
```

**You should see:** `strata.json` in the project root, a `src/strata/` folder, and `strata sync &&` at the start of the `dev` and `build` scripts in `package.json`.

<!-- example: examples/vite-react-ts/strata.json -->
```json
{
  "$schema": "./node_modules/@strata-ds/core/strata.schema.json",
  "projectId": "01a1b1a5-d584-72bc-9bb0-6f6ed37be5ed"
}
```

### Step 3 — Wrap your app

Replace `src/main.tsx` with:

<!-- example: examples/vite-react-ts/src/main.tsx -->
```tsx
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { StrataProvider } from "@strata-ds/core";
import { strata } from "./strata";
import "./strata/tokens.css";
import App from "./App";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <StrataProvider config={strata}>
      <App />
    </StrataProvider>
  </StrictMode>,
);
```

**You should see:** `npm run dev` starts with a `Strata:` summary line and no errors.

### Step 4 — Use tokens, a theme toggle and a component

Replace `src/App.tsx` with:

<!-- example: examples/vite-react-ts/src/App.tsx -->
```tsx
import { token, useComponents, useStrataTheme } from "@strata-ds/core";

export default function App() {
  const { Button } = useComponents();
  const { resolvedTheme, setTheme } = useStrataTheme();

  return (
    <main
      style={{
        minHeight: "100vh",
        background: token("color-bg-page"),
        color: token("color-text-primary"),
        fontFamily: token("font-family-base"),
        padding: token("space-8"),
      }}
    >
      <div
        style={{
          background: token("color-bg-surface"),
          padding: token("space-6"),
          borderRadius: token("radius-lg"),
          boxShadow: token("shadow-sm"),
          maxWidth: 480,
        }}
      >
        <h1 style={{ fontSize: token("font-size-xl"), marginTop: 0 }}>Hello from Strata</h1>
        <p style={{ color: token("color-text-secondary") }}>
          These colors, sizes and fonts come from your Strata project.
        </p>
        <Button variant="primary" onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}>
          Switch to {resolvedTheme === "dark" ? "light" : "dark"} mode
        </Button>
      </div>
    </main>
  );
}
```

**You should see:** a white card on a light gray page, with a blue button. Clicking the button turns the card dark (`#101828`) and the text light. Reloading the page keeps the theme you chose.

### Verify

In the browser console:

```js
getComputedStyle(document.documentElement).getPropertyValue("--color-bg-surface").trim()
```

Prints `#FFFFFF` in light mode and `#101828` in dark mode.

In `src/App.tsx`, change `token("color-bg-surface")` to `token("color-bg-surfac")`. Your editor underlines it, and `npx tsc -b` fails. Change it back.

### If it does not work

Run `npx strata doctor`. Each problem has a code, explained in [troubleshooting](./troubleshooting.md).

---

## 3. New app — Next.js App Router (docs/new-app.md#nextjs)

### Step 1 — Create the app and install

```bash
npx create-next-app@latest my-app --ts --app --eslint --no-tailwind --no-src-dir --import-alias "@/*"
cd my-app
npm install @strata-ds/core
```

**You should see:** `added 1 package`.

### Step 2 — Connect your project

```bash
npx strata init --project 01a1b1a5-d584-72bc-9bb0-6f6ed37be5ed
```

**You should see:** `strata.json` and a `strata-ds/` folder in the project root (there is no `src/` folder, so Strata uses the root), and `"dev": "strata sync && next dev"` in `package.json`.

### Step 3 — Wrap your app

Replace `app/layout.tsx` with:

<!-- example: examples/next-app-router/app/layout.tsx -->
```tsx
import type { Metadata } from "next";
import { StrataProvider, StrataThemeScript } from "@strata-ds/core";
import { strata } from "@/strata";
import "@/strata/tokens.css";
import "./globals.css";

export const metadata: Metadata = { title: "My app" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <StrataThemeScript config={strata} />
      </head>
      <body>
        <StrataProvider config={strata}>{children}</StrataProvider>
      </body>
    </html>
  );
}
```

Do not add `"use client"` to this file. `StrataProvider` is already a client component.

`StrataThemeScript` sets the saved theme before the page paints, so a dark-mode user never sees a flash of light colors. `suppressHydrationWarning` is needed because that script changes `<html>` before React loads.

**You should see:** `npm run dev` starts, the page loads, and the browser console has no hydration warnings.

### Step 4 — Use tokens, a theme toggle and a component

<!-- example: examples/next-app-router/app/theme-toggle.tsx -->
```tsx
"use client";
import { useStrataTheme } from "@strata-ds/core";

export function ThemeToggle() {
  const { resolvedTheme, setTheme } = useStrataTheme();
  return (
    <button onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}>
      {resolvedTheme === "dark" ? "Light mode" : "Dark mode"}
    </button>
  );
}
```

<!-- example: examples/next-app-router/app/page.tsx -->
```tsx
import { token } from "@strata-ds/core";
import { ThemeToggle } from "./theme-toggle";
import { ComponentsDemo } from "./components-demo";

export default function Home() {
  return (
    <main
      style={{
        minHeight: "100vh",
        background: token("color-bg-page"),
        color: token("color-text-primary"),
        fontFamily: token("font-family-base"),
        padding: token("space-8"),
      }}
    >
      <div
        style={{
          background: token("color-bg-surface"),
          padding: token("space-6"),
          borderRadius: token("radius-lg"),
          boxShadow: token("shadow-sm"),
          maxWidth: 480,
        }}
      >
        <h1 style={{ fontSize: token("font-size-xl"), marginTop: 0 }}>Hello from Strata</h1>
        <ThemeToggle />
        <ComponentsDemo />
      </div>
    </main>
  );
}
```

`page.tsx` is a server component. `token()` works there because it only returns `var(--…)` text.

<!-- example: examples/next-app-router/app/components-demo.tsx -->
```tsx
"use client";
import { useComponents } from "@strata-ds/core";

export function ComponentsDemo() {
  const { Button } = useComponents();
  return <Button variant="primary">Save</Button>;
}
```

**You should see:** a white card on a light gray page, a theme toggle, and a blue Save button. Toggling switches the card to `#101828`.

### Verify

Same as Vite. Also run `npm run build`: it passes, and the build output lists `/` as static.

---

## 4. Next.js Pages Router (docs/new-app.md#pages-router)

After steps 1 and 2 above (with `--no-app` instead of `--app`):

<!-- example: examples/next-pages-router/pages/_app.tsx -->
```tsx
import type { AppProps } from "next/app";
import { StrataProvider } from "@strata-ds/core";
import { strata } from "@/strata";
import "@/strata/tokens.css";

export default function App({ Component, pageProps }: AppProps) {
  return (
    <StrataProvider config={strata}>
      <Component {...pageProps} />
    </StrataProvider>
  );
}
```

<!-- example: examples/next-pages-router/pages/_document.tsx -->
```tsx
import { Html, Head, Main, NextScript } from "next/document";
import { StrataThemeScript } from "@strata-ds/core";
import { strata } from "@/strata";

export default function Document() {
  return (
    <Html lang="en" suppressHydrationWarning>
      <Head>
        <StrataThemeScript config={strata} />
      </Head>
      <body>
        <Main />
        <NextScript />
      </body>
    </Html>
  );
}
```

**You should see:** the same result as the App Router example.

---

## 5. Existing app (docs/existing-app.md)

What you get: Strata tokens and components in an app that already has its own styles, without changing how the rest of the app looks.

Strata only adds CSS variables (`--color-bg-surface`, `--space-4`, ...) and a `data-theme` attribute on `<html>`. It does not reset styles, does not add a UI library, and does not replace your theme provider. You can adopt tokens one component at a time.

### Step 1 — Install and connect

```bash
npm install @strata-ds/core
npx strata init --project 01a1b1a5-d584-72bc-9bb0-6f6ed37be5ed
```

`init` does not edit your source files. It writes `strata.json`, the generated folder, and the script prefix, and prints the one edit for your framework.

**You should see:** the printed edit names your app's entry file (for example `app/layout.tsx` or `src/main.tsx`).

### Step 2 — Add the provider next to your existing providers

Put `<StrataProvider>` around your app, inside or outside your other providers. Order does not matter, because Strata does not provide a theme context that could override yours.

<!-- example: examples/existing-next-tailwind-v4/app/layout.tsx -->
```tsx
import type { Metadata } from "next";
import { StrataProvider, StrataThemeScript } from "@strata-ds/core";
import { strata } from "@/strata";
import { AuthProvider } from "./auth-provider";
import "@/strata/tokens.css";
import "./globals.css";

export const metadata: Metadata = { title: "Acme dashboard" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <StrataThemeScript config={strata} />
      </head>
      <body>
        <AuthProvider>
          <StrataProvider config={strata}>{children}</StrataProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
```

Import `tokens.css` **before** your own CSS, so your styles can still override a token on purpose.

**You should see:** the app looks exactly as before. Nothing uses Strata tokens yet.

### Step 3 — Use tokens in new or updated code

#### With Tailwind v4

`strata init` detected Tailwind and generated `tailwind.css`. Import it after Tailwind:

<!-- example: examples/existing-next-tailwind-v4/app/globals.css -->
```css
@import "tailwindcss";
@import "../strata/tailwind.css";
```

<!-- example: examples/existing-next-tailwind-v4/app/billing/plan-card.tsx -->
```tsx
export function PlanCard() {
  return (
    <div className="bg-bg-surface text-text-primary p-6 rounded-lg shadow-sm">
      <h2 className="text-lg font-bold">Pro plan</h2>
      <p className="text-text-secondary">Billed monthly.</p>
      <button className="bg-action-primary text-text-inverse px-4 py-2 rounded-md">Upgrade</button>
    </div>
  );
}
```

**You should see:** the card uses Strata colors and switches with the theme. Tailwind IntelliSense lists `bg-bg-surface` and the other tokens with color swatches.

#### With Tailwind v3

`strata init` generated `strata-ds/tailwind.preset.cjs` (`src/strata/` if your app has a `src` folder). Add it to your config:

<!-- example: examples/existing-tailwind-v3/tailwind.config.js -->
```js
/** @type {import('tailwindcss').Config} */
module.exports = {
  presets: [require("./strata/tailwind.preset.cjs")],
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
};
```

#### With CSS or CSS Modules

<!-- example: examples/existing-css-modules/src/PlanCard.module.css -->
```css
.card {
  background: var(--color-bg-surface);
  color: var(--color-text-primary);
  padding: var(--space-6);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-sm);
}
```

#### With Chakra UI, MUI, styled-components or Emotion

Pass `token()` wherever the library accepts a CSS value. Keep your own theme provider as it is.

<!-- example: examples/existing-vite-chakra/src/PlanCard.tsx -->
```tsx
import { Box, Button, Heading } from "@chakra-ui/react";
import { token } from "@strata-ds/core";

export function PlanCard() {
  return (
    <Box bg={token("color-bg-surface")} p={token("space-6")} borderRadius={token("radius-lg")}>
      <Heading size="md" color={token("color-text-primary")}>Pro plan</Heading>
      <Button bg={token("color-action-primary")} color={token("color-text-inverse")}>
        Upgrade
      </Button>
    </Box>
  );
}
```

**You should see:** the rest of the Chakra app keeps its own theme. Only `PlanCard` uses Strata values.

### Step 4 — If your app already has a dark mode

If you use `next-themes` or your own toggle that sets `data-theme="dark"` on `<html>`, keep it. Strata's CSS reads the same attribute, so your toggle switches Strata tokens too. Do not use `useStrataTheme` or `StrataThemeScript` in that case.

If your toggle uses a class (`<html class="dark">`), tell Strata in `strata.json`:

<!-- example: examples/existing-next-themes/strata.json -->
```json
{
  "$schema": "./node_modules/@strata-ds/core/strata.schema.json",
  "projectId": "01a1b1a5-d584-72bc-9bb0-6f6ed37be5ed",
  "theme": { "attribute": "class" }
}
```

Then run `npx strata sync`.

### Verify

```bash
npx strata doctor
```

All checks pass. Then compare a page you did not change before and after: it looks the same.

---

## 6. Tokens (docs/tokens.md)

| Where | Write | Example |
| :--- | :--- | :--- |
| TS/JS (inline styles, CSS-in-JS, component props) | `token(name)` | `token("color-bg-surface")` → `"var(--color-bg-surface)"` |
| CSS, SCSS, CSS Modules | `var(--name)` | `var(--space-4)` |
| Tailwind | utility classes | `bg-bg-surface`, `p-4`, `rounded-lg`, `shadow-sm` |
| Code that needs the literal value (canvas, charts) | `useToken(name)` | `useToken("color-action-primary")` → `"#1D4ED8"` |

Token names are the same in every Strata project (the primary tokens), plus the ones your team adds (secondary tokens). The full list with descriptions is in your editor's autocompletion and on the Tokens page in Strata.

Rules:

- Use semantic tokens (`color-bg-surface`, `color-action-primary`) in components. They change with the theme.
- Do not use palette tokens (`color-gray-900`, `color-brand-500`) in components. They do not change with the theme.
- Do not define a Strata token name yourself in CSS. Change the value in Strata, then run `npx strata sync`.

<!-- example: examples/vite-react-ts/src/Chart.tsx -->
```tsx
import { useToken } from "@strata-ds/core";

export function ChartBar({ value }: { value: number }) {
  const color = useToken("color-action-primary");
  return (
    <svg width={200} height={20}>
      <rect width={value * 2} height={20} fill={color} />
    </svg>
  );
}
```

A token built from a variable (for example a name read from your CMS) is not checked at compile time. Use `token.unsafe(name)` for it.

---

## 7. Themes (docs/themes.md)

Your Strata project has `light` and `dark`, plus any custom themes your team adds. `useStrataTheme()` reads and changes the current theme:

| Field | Meaning |
| :--- | :--- |
| `theme` | What the user chose: a theme id or `"system"` |
| `resolvedTheme` | The theme in use now (`"system"` resolved to `light` or `dark`) |
| `themes` | Every theme in your project |
| `setTheme(id)` | Switch, and remember the choice in this browser |

<!-- example: examples/vite-react-ts/src/ThemePicker.tsx -->
```tsx
import { useStrataTheme } from "@strata-ds/core";

export function ThemePicker() {
  const { theme, themes, setTheme } = useStrataTheme();
  return (
    <select value={theme} onChange={(e) => setTheme(e.target.value as typeof theme)}>
      <option value="system">System</option>
      {themes.map((t) => (
        <option key={t.id} value={t.id}>{t.name}</option>
      ))}
    </select>
  );
}
```

To follow the operating system's setting until the user picks a theme, set `"theme": { "followSystem": true }` in `strata.json`.

---

## 8. Components (docs/components.md)

Components your team builds in Strata are available by name. Names are converted to PascalCase (`primary-button` becomes `PrimaryButton`). Your editor lists them after `npx strata sync`.

<!-- example: examples/vite-react-ts/src/Toolbar.tsx -->
```tsx
import { useComponents, StrataComponent } from "@strata-ds/core";

export function Toolbar() {
  const { Button, Navbar } = useComponents();
  return (
    <>
      <Navbar />
      <Button variant="secondary">Cancel</Button>
      <StrataComponent name="Button" variant="primary">Save</StrataComponent>
    </>
  );
}
```

If a component is not in your project yet, it renders nothing, and the browser console lists the components that are available. Components accept the normal props of their HTML element (`onClick`, `className`, `style`, `aria-*`), so you can override styles locally.

---

## 9. Private projects (docs/private-projects.md)

A private project needs a sync token. Get it from Strata → your project → Handoff → Sync token.

```bash
npx strata init
```

Paste your project id when asked. When the project is private, `init` asks for the token, writes it to `.env.local`, and makes sure `.env.local` is in `.gitignore`. Then pass it to the provider from the environment:

<!-- example: examples/private-project/app/layout.tsx#region provider -->
```tsx
<StrataProvider config={strata} syncToken={process.env.NEXT_PUBLIC_STRATA_SYNC_TOKEN}>
  {children}
</StrataProvider>
```

For Vite, use `import.meta.env.VITE_STRATA_SYNC_TOKEN`.

The token is read-only, but a token used in the browser can be seen by anyone who opens your site. For public websites, keep the project public instead.

---

## 10. Migrating from 2.x (MIGRATION-v3.md)

Your 2.x code keeps working on 3.0. You get development warnings that tell you what to move. To move fully:

### Step 1 — Upgrade and run init

```bash
npm install @strata-ds/core@3
npx strata init
```

If you already have a 2.x `strata.json`, `init` shows the new version and asks before rewriting it.

### Step 2 — Replace the provider props

Before:

```tsx
<StrataProvider
  syncEnabled={true}
  projectId="01a1b1a5-d584-72bc-9bb0-6f6ed37be5ed"
  snapshotCdnBase="https://snapshot.strata.charisol.io"
  syncInterval={5000}
  appName="Storefront Web"
>
```

After:

```tsx
<StrataProvider config={strata}>
```

with `import { strata } from "@/strata";` and, in `strata.json`:

```json
{
  "$schema": "./node_modules/@strata-ds/core/strata.schema.json",
  "projectId": "01a1b1a5-d584-72bc-9bb0-6f6ed37be5ed",
  "pollInterval": 5000,
  "telemetry": { "appName": "Storefront Web" }
}
```

| 2.x prop | 3.0 |
| :--- | :--- |
| `syncEnabled` | `"live"` in `strata.json` (default `true`) |
| `projectId` | `"projectId"` |
| `snapshotCdnBase` | `"cdn"` (you rarely need it; the default is built in) |
| `syncUrl` | Still supported as a prop. Move to the CDN when you can. |
| `syncInterval` | `"pollInterval"` |
| `syncToken` | Still a prop. Read it from an environment variable. |
| `initialData` | Automatic: `config.snapshot` from `src/strata/snapshot.json` |
| `userDesignSystem` | `snapshot` prop (for Storybook and tests) |
| `persistCache`, `injectCssVars` | Unchanged as props; rarely needed |
| `reportUsage`, `appName`, `environment` | `"telemetry": { "enabled", "appName" }`; development is detected automatically |
| `onSyncError`, `onSyncSuccess`, `onSyncStart` | Unchanged |

### Step 3 — Remove old files and scripts

- Delete `src/data/strata-snapshot.json` and `src/styles/strata-fallbacks.css` (or whatever `output`/`outputCss` pointed to), and their imports. `src/strata/snapshot.json` and `src/strata/tokens.css` replace them.
- Remove `"use client"` from your root layout if you added it for Strata.
- Remove any `import "@strata-ds/core/dist/styles.css"`. That file never existed.

### Step 4 — Only if you used Chakra theme values from Strata

2.x wrapped your app in a Chakra theme built from Strata tokens. 3.0 does not. If your code uses Chakra theme keys that came from Strata (for example `bg="bg-surface"` or `p={2}` expecting Strata spacing), wrap it in `StrataChakraProvider`:

<!-- example: examples/existing-vite-chakra/src/main.tsx -->
```tsx
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { StrataProvider } from "@strata-ds/core";
import { StrataChakraProvider } from "@strata-ds/core/chakra";
import { strata } from "./strata";
import { theme } from "./theme";
import "./strata/tokens.css";
import App from "./App";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <StrataProvider config={strata}>
      <StrataChakraProvider theme={theme}>
        <App />
      </StrataChakraProvider>
    </StrataProvider>
  </StrictMode>,
);
```

`StrataChakraProvider` extends your own Chakra theme with Strata values. It does not replace it. `Card` and `DefaultCard` moved to `@strata-ds/core/chakra`.

### Verify

```bash
npx strata doctor
```

No `S012` warnings means nothing from 2.x is left.

---

## 11. Troubleshooting (docs/troubleshooting.md)

Run `npx strata doctor` first. Every message has a code.

| Code | What it means | Fix |
| :--- | :--- | :--- |
| `S001` | `strata.json` is missing or has an error | Run `npx strata init`, or fix the field named in the message. Your editor underlines errors in `strata.json`. |
| `S002` | Strata did not return your project | `404`: check `projectId` in `strata.json` and that the project is published in Strata. `401`/`403`: see `S010`. Network error: check your connection; your app keeps using `src/strata/snapshot.json`. |
| `S003` | `src/strata/` is missing or from another SDK version | Run `npx strata sync`. |
| `S004` | Your local copy is older than what is published | Run `npx strata sync`, then commit `src/strata/`. |
| `S005` | `StrataProvider` is not used in your app | Add it, as printed by `npx strata init`. |
| `S006` | `tokens.css` is not imported | Add `import "@/strata/tokens.css"` (Next.js) or `import "./strata/tokens.css"` (Vite) in your entry file, before your own CSS. |
| `S007` | Two copies of React or of `@strata-ds/core` | Run `npm ls react @strata-ds/core` and remove the duplicate (often a linked package). |
| `S008` | React is older than 18 | Upgrade React. |
| `S009` | `"use client"` on your root layout | Remove it. `StrataProvider` does not need it. |
| `S010` | The project is private and no sync token was found | Add `STRATA_SYNC_TOKEN` (or `NEXT_PUBLIC_…`/`VITE_…`) to `.env.local`, and pass it as `syncToken`. |
| `S011` | Tailwind found, but the Strata Tailwind file is not used | v4: add `@import "../strata/tailwind.css";` after `@import "tailwindcss";`. v3: add the preset to `tailwind.config.js`. |
| `S012` | 2.x settings found | Follow the message; see [MIGRATION-v3.md](../MIGRATION-v3.md). |

| Symptom | Cause | Fix |
| :--- | :--- | :--- |
| Hydration warning mentioning `data-theme` | `suppressHydrationWarning` missing on `<html>` | Add it, as in the Next.js example. |
| Dark mode flashes light on reload | `StrataThemeScript` missing | Add it to `<head>`. |
| Colors change after a second | `tokens.css` not imported, so colors arrive only after the first sync | Import it (`S006`). |
| Token name is underlined in the editor | It is not in your project | Check the spelling, or run `npx strata sync` if it was just added in Strata. |
| A component name is underlined | Same as above, for components | Run `npx strata sync`. |

---

## 12. For AI coding agents (docs/agents.md)

Give an agent this page and a project id. It contains everything needed to set up Strata without asking questions.

1. Install: `npm install @strata-ds/core` (use the package manager whose lockfile is in the repo).
2. Run: `npx strata init --project <id> --yes --json`. Read `nextStep.file` and `nextStep.code` from the JSON output.
3. Apply `nextStep.code` to `nextStep.file`. Keep existing providers; put `StrataProvider` around the app.
4. Run: `npx strata doctor --json`. Every entry must have `"status": "pass"`. For any other status, apply its `fix` and run again.
5. Use tokens with `token("…")` in TS/JS, `var(--…)` in CSS, or the generated Tailwind classes. Use semantic tokens, never palette tokens, in components. Never hard-code colors that a token covers. Never define `--color-*`, `--space-*`, `--radius-*`, `--font-*`, `--shadow-*` or `--duration-*` variables in the app's own CSS.
6. Do not edit `strata.json` except `projectId` and the documented options. Never edit files in the generated folder.
