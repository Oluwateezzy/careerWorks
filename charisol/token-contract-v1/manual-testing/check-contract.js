// Task 0.1 checks (counts, references, naming, shape) and Task 0.2 contrast.
"use strict";
const c = require(require("path").resolve(process.argv[2]));
const errors = [];
const names = new Set(c.tokens.map((t) => t.name));
const rule = new RegExp(c.namingRule);
const TYPES = new Set(["color", "dimension", "fontFamily", "fontWeight", "number", "shadow", "duration"]);
const TIERS = new Set(["primitive", "semantic", "component"]);
const groupIds = new Set(c.groups.map((g) => g.id));
const themeIds = c.builtInThemes.map((t) => t.id);

// ---- 0.1 counts ----
const primitives = c.tokens.filter((t) => t.tier === "primitive").length;
const themed = c.tokens.filter((t) => t.tier === "semantic" && t.themed).length;
const foundation = c.tokens.filter((t) => t.tier === "semantic" && !t.themed).length;
console.log("== Task 0.1: counts");
console.log(`primitives=${primitives} themed=${themed} foundation=${foundation} total=${c.tokens.length}`);
if (primitives !== 79 || themed !== 16 || foundation !== 25 || c.tokens.length !== 120) errors.push("count mismatch");
if (names.size !== c.tokens.length) errors.push("duplicate token names");

// ---- 0.1 shape, naming, refs ----
const REF = /^\{([^}]+)\}$/;
let refCount = 0;
for (const t of c.tokens) {
  for (const k of ["name", "tier", "category", "group", "type", "label", "description"]) {
    if (typeof t[k] !== "string" || !t[k].trim()) errors.push(`${t.name}: missing ${k}`);
  }
  if (typeof t.themed !== "boolean") errors.push(`${t.name}: themed not boolean`);
  if (!rule.test(t.name)) errors.push(`${t.name}: fails namingRule`);
  if (!TIERS.has(t.tier)) errors.push(`${t.name}: bad tier ${t.tier}`);
  if (!TYPES.has(t.type)) errors.push(`${t.name}: bad type ${t.type}`);
  if (!groupIds.has(t.group)) errors.push(`${t.name}: unknown group ${t.group}`);
  if (t.themed) {
    if (!t.defaults || "default" in t) errors.push(`${t.name}: themed needs defaults only`);
    for (const id of themeIds) if (!t.defaults?.[id]) errors.push(`${t.name}: no default for theme ${id}`);
    if (!t.playground) errors.push(`${t.name}: themed token without playground`);
  } else if (typeof t.default !== "string" || "defaults" in t) errors.push(`${t.name}: non-themed needs default only`);
  const vals = t.themed ? Object.values(t.defaults || {}) : [t.default];
  for (const v of vals) {
    const m = REF.exec(v);
    if (!m) continue;
    refCount++;
    if (!names.has(m[1])) errors.push(`${t.name}: dangling ref {${m[1]}}`);
    else if (c.tokens.find((x) => x.name === m[1]).tier !== "primitive") errors.push(`${t.name}: ref {${m[1]}} is not a primitive`);
  }
  if (t.playground && !(typeof t.playground.step === "string" && Number.isInteger(t.playground.order))) errors.push(`${t.name}: bad playground`);
}
const pgKeys = c.tokens.filter((t) => t.playground).map((t) => `${t.playground.step}#${t.playground.order}`);
if (new Set(pgKeys).size !== pgKeys.length) errors.push("duplicate playground step/order");
for (const [from, to] of Object.entries(c.legacyAliases)) {
  if (!names.has(to)) errors.push(`legacyAliases ${from} -> unknown ${to}`);
  if (names.has(from)) errors.push(`legacyAliases key ${from} is a primary name`);
}
for (const n of c.reservedNames) if (!rule.test(n)) errors.push(`reserved ${n} fails namingRule`);
console.log(`references checked=${refCount}, legacyAliases=${Object.keys(c.legacyAliases).length}, playground tokens=${pgKeys.length}`);

// ---- 0.2 contrast ----
const byName = Object.fromEntries(c.tokens.map((t) => [t.name, t]));
function resolve(name, theme, seen = new Set()) {
  if (seen.has(name)) throw new Error(`cycle at ${name}`);
  seen.add(name);
  const t = byName[name];
  const v = t.themed ? t.defaults[theme] : t.default;
  const m = REF.exec(v);
  return m ? resolve(m[1], theme, seen) : v;
}
function lum(hex) {
  const n = hex.replace("#", "");
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(n.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const PAIRS = [
  ["color-text-primary", "color-bg-page", 4.5],
  ["color-text-primary", "color-bg-surface", 4.5],
  ["color-text-secondary", "color-bg-surface", 4.5],
  ["color-text-inverse", "color-action-primary", 4.5],
  ["color-action-primary", "color-bg-surface", 4.5],
  ["color-focus-ring", "color-bg-surface", 3],
  ["color-feedback-success", "color-bg-surface", 3],
  ["color-feedback-warning", "color-bg-surface", 3],
  ["color-feedback-error", "color-bg-surface", 3],
  ["color-feedback-info", "color-bg-surface", 3],
];
console.log("\n== Task 0.2: default contrast");
console.log("| Foreground | Background | Min | Light | Dark |\n| :--- | :--- | ---: | ---: | ---: |");
for (const [fg, bg, min] of PAIRS) {
  const cells = themeIds.map((th) => {
    const r = ratio(resolve(fg, th), resolve(bg, th));
    if (r < min) errors.push(`contrast ${fg} on ${bg} (${th}) = ${r.toFixed(2)} < ${min}`);
    return `${r.toFixed(2)}${r < min ? " FAIL" : ""} (${resolve(fg, th)} on ${resolve(bg, th)})`;
  });
  console.log(`| \`${fg}\` | \`${bg}\` | ${min}:1 | ${cells.join(" | ")} |`);
}

console.log(errors.length ? `\nFAILED (${errors.length}):\n- ${errors.join("\n- ")}` : "\nALL CHECKS PASS");
process.exit(errors.length ? 1 : 0);
