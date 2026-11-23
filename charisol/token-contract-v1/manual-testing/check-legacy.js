// Task 0.3. Run from the backend repo root: node check-legacy.js [--before]
// Classifies every key in baselinePreset.js and defaultDS.json against the contract.
"use strict";
const path = require("path");
const root = process.cwd();
const contract = require(path.join(root, "contracts/token-contract/v1.json"));
const baseline = require(path.join(root, "constants/baselinePreset.js")).buildBaselinePreset().variables.map((v) => v.key);
const legacy = Object.keys(require(path.join(root, "constants/defaultDS.json")).variables);

const primary = new Set(contract.tokens.map((t) => t.name));
const BEFORE = process.argv.includes("--before");
// The 04 §5 table as first written; --before shows the state before Task 0.3.
const ADDED_IN_0_3 = new Set(["white", "black", "neutral-500", "accent-color", "background-color", "surface-color", "muted-color", "border-color", "text-color", "text-muted-color", "primary-foreground-color", "primary-hover-color", "spacing-1", "spacing-2", "spacing-3", "spacing-4", "spacing-6", "spacing-8", "border-radius-sm", "border-radius-md", "border-radius-lg", "border-radius-full"]);
const aliases = Object.fromEntries(Object.entries(contract.legacyAliases).filter(([k]) => !(BEFORE && ADDED_IN_0_3.has(k))));

// Keys that touch a primary family (palette, bg/text/border/action/feedback/focus roles, spacing,
// radius, type, shadow, duration). Anything in a family needs a decision; everything else is
// plainly secondary (component tokens, z-index, layout, Tailwind class-name strings, ...).
const FAMILY = /^(color-|focus-ring-color$|space-\d+$|spacing-\d+$|radius-|border-radius-|font-family-|font-size-|font-weight-|line-height-|shadow-|motion-duration-|duration-|white$|black$|(gray|neutral|blue|red|green|amber|indigo|success|warning|error|info)-\d+$|(primary|secondary|accent|background|surface|muted|border|text|neutral)(-[a-z]+)*-color$|text-light$|background-light$)/;

// Decided in Task 0.3: these stay secondary on purpose. Reason per group.
const SECONDARY_ON_PURPOSE = {
  // Extra steps / roles the contract does not have. Keep name and value.
  "Extra scale steps": [
    "space-0", "space-12", "space-16", "spacing-0",
    "radius-xs", "radius-xl", "radius-2xl", "border-radius-xs", "border-radius-xl", "border-radius-2xl", "border-radius-3xl",
    "font-size-xs", "font-size-2xl", "font-size-3xl", "font-size-4xl",
    "font-weight-medium", "font-weight-semibold", "line-height-relaxed",
    "shadow-xs", "shadow-lg", "shadow-overlay", "shadow-soft", "shadow-subtle",
    "motion-duration-slow", "duration-150", "duration-200",
  ],
  "Second font families (v1 has one)": ["font-family-heading", "font-family-mono"],
  // Extra semantic roles. They reference palette tokens and keep working after migration.
  "Extra semantic roles": [
    "color-bg-elevated", "color-text-muted", "color-text-link", "color-border-subtle",
    "color-action-primary-active", "color-action-primary-text",
    "color-action-secondary-hover", "color-action-secondary-border", "color-action-secondary-text",
    "color-action-ghost-bg", "color-action-ghost-hover", "color-action-ghost-text",
    ...["success", "warning", "error", "info"].flatMap((s) => [`color-state-${s}-bg`, `color-state-${s}-border`]),
  ],
  // Light tints of the feedback colors. info-light is sky (#E0F2FE), not the contract blue ramp,
  // so mapping them to *-100 would change hues. They stay as their own palette.
  "Feedback tints (different hue from the contract ramps)": ["color-raw-success-light", "color-raw-warning-light", "color-raw-error-light", "color-raw-info-light"],
  "Not a color token": ["color-scheme"],
  "Tailwind class-name strings": ["shadow-soft-class", "shadow-subtle-class"],
  // Legacy defaultDS role colors with no matching contract role, or an opposite meaning
  // (secondary-color is a dark gray button fill; contract action-secondary is a light fill).
  "Legacy roles with no matching primary role": [
    "secondary-color", "secondary-hover-color", "secondary-active-color", "secondary-foreground-color",
    "primary-active-color", "accent-hover-color", "accent-active-color", "accent-foreground-color",
    "neutral-color", "text-light", "background-light",
  ],
  // Legacy hue steps use Tailwind values, which differ from the contract ramps at 500+
  // (Tailwind blue-600 = #2563eb = contract blue-500). Mapping by name would shift hues.
  "Legacy Tailwind hue steps (values differ from contract ramps)": [
    "indigo-500", "indigo-600", "indigo-700",
    "blue-50", "blue-500", "blue-600", "blue-700", "blue-800",
    "red-600", "red-700", "red-800", "green-600", "green-700", "green-800",
    ...["success", "warning", "error", "info"].flatMap((s) => ["50", "100", "500", "600", "700"].map((n) => `${s}-${n}`)),
  ],
};
const onPurpose = new Map(Object.entries(SECONDARY_ON_PURPOSE).flatMap(([why, ks]) => ks.map((k) => [k, why])));

function classify(key, value) {
  const n = key.replace(/^--/, "");
  if (aliases[n]) return ["mapped", aliases[n]];
  if (primary.has(n)) return ["same-name", n];
  if (!BEFORE && onPurpose.has(n)) return ["secondary-on-purpose", onPurpose.get(n)];
  if (FAMILY.test(n) && value !== n) return ["unclear", ""];
  return ["secondary", ""];
}

const dsVals = require(path.join(root, "constants/defaultDS.json")).variables;
const rows = [
  ...baseline.map((k) => ["baseline", k, classify(k, null)]),
  ...legacy.map((k) => ["legacy", k, classify(k, String(dsVals[k].value))]),
];
const tally = {};
for (const [set, , [cls]] of rows) (tally[set] ||= {})[cls] = (tally[set][cls] || 0) + 1;
console.log(`baseline keys=${baseline.length}, legacy keys=${legacy.length}`);
console.table(tally);

const show = (cls) => rows.filter((r) => r[2][0] === cls).map(([s, k, [, d]]) => `  ${s.padEnd(8)} ${k}${d ? "  ->  " + d : ""}`).join("\n");
if (process.argv.includes("-v")) for (const cls of ["mapped", "same-name", "secondary-on-purpose"]) console.log(`\n${cls}:\n${show(cls)}`);
const unclear = rows.filter((r) => r[2][0] === "unclear");
console.log(`\nunclear: ${unclear.length}${unclear.length ? "\n" + show("unclear") : ""}`);

// Sanity: every mapped source exists in one of the sets (no stale entries), and invalid secondary names.
const all = new Set([...baseline, ...legacy].map((k) => k.replace(/^--/, "")));
const notInSets = Object.keys(aliases).filter((k) => !all.has(k));
console.log(`\nlegacyAliases keys not present in baseline or legacy sets (kept for older stores): ${notInSets.join(", ") || "none"}`);
const rule = new RegExp(contract.namingRule);
const bad = rows.filter(([, k, [c]]) => (c === "secondary" || c === "secondary-on-purpose") && !rule.test(k.replace(/^--/, "")));
console.log(`secondary keys that fail namingRule: ${bad.length} (${bad.slice(0, 8).map((r) => r[1]).join(", ")}${bad.length > 8 ? ", ..." : ""})`);
process.exit(unclear.length ? 1 : 0);
