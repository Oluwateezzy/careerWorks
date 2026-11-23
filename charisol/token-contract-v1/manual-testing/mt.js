"use strict";

/**
 * Manual-test helper for token contract phases 0-3 (see ../06-manual-test-guide.md).
 * Run from the backend repo root so .env and the backend modules are found:
 *
 *   node ../docsplan/token-contract-v1/manual-testing/mt.js <command> [args]
 *
 * API commands need API (default http://localhost:5000/v1) and TOKEN (the `token` cookie).
 *
 *   vid <projectId> <key>             variableId of a token (for PATCH / DELETE / reset)
 *   var <projectId> <key>             one token from the API
 *   count <projectId>                 tokens by set (primary / secondary / none)
 *   draft <projectId> [key]           S3 draft: contract, themes, counts (or one token)
 *   etag <s3Key>                      ETag of an S3 object ("missing" if absent)
 *   exists <projectId>                which migration backups exist for a project
 *   make-legacy <projectId>           THROWAWAY PROJECTS ONLY: replace the draft with the
 *                                     baseline-v2 fixture (a store from before the contract)
 *   snap-save <projectId> <file>      save resolved values from the published strata.json
 *   snap-compare <projectId> <file>   compare the current strata.json with a saved file
 *   diff-backup <projectId>           compare the current draft with vdraft.pre-contract-v1.json
 */

const path = require("path");
const fs = require("fs");
require(path.resolve("node_modules/dotenv")).config();
const s3 = require(path.resolve("utils/s3"));

const API = process.env.API || "http://localhost:5000/v1";
const TOKEN = process.env.TOKEN;
const BUCKET = process.env.AWS_S3_PROJECT_DATA_BUCKET;
const [cmd, a, b] = process.argv.slice(2);

const die = (msg) => {
  console.error(msg);
  process.exit(1);
};
const draftKey = (id) => `projects/${id}/vdraft.json`;

async function api(pathname) {
  if (!TOKEN) die("Set TOKEN to the value of your `token` cookie.");
  const res = await fetch(`${API}${pathname}`, { headers: { Authorization: `Bearer ${TOKEN}` } });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) die(`${res.status} ${JSON.stringify(body)}`);
  return body;
}

async function variables(id) {
  const body = await api(`/projects/${id}/variables?limit=1000&pageSize=1000`);
  return body.data || [];
}

async function read(key) {
  if (!BUCKET) die("AWS_S3_PROJECT_DATA_BUCKET is not set in .env");
  return s3.fetchProjectDataFromS3({ bucket: BUCKET, key });
}

async function etag(key) {
  try {
    return (await s3.getObjectEtag({ bucket: BUCKET, key })) || "missing";
  } catch (_) {
    return "missing";
  }
}

async function snapshot(id) {
  const doc = await read(`snapshots/${id}/strata.json`);
  return Object.fromEntries(Object.entries(doc.variables || {}).map(([k, v]) => [k, v.resolvedValue ?? v.value]));
}

const norm = (v) => String(v ?? "").trim().toLowerCase().replace(/\s+/g, " ").replace(/\s*,\s*/g, ",");

(async () => {
  switch (cmd) {
    case "vid": {
      const v = (await variables(a)).find((x) => x.key === b);
      if (!v) die(`${b} not found`);
      console.log(v.variableId);
      break;
    }
    case "var": {
      const v = (await variables(a)).find((x) => x.key === b);
      console.log(JSON.stringify(v, null, 2));
      break;
    }
    case "count": {
      const counts = {};
      for (const v of await variables(a)) counts[v.set || "none"] = (counts[v.set || "none"] || 0) + 1;
      console.log(counts);
      break;
    }
    case "draft": {
      const doc = await read(draftKey(a));
      if (b) {
        console.log(JSON.stringify(doc.variables[b], null, 2));
        break;
      }
      const sets = {};
      for (const v of Object.values(doc.variables || {})) sets[v.set || "none"] = (sets[v.set || "none"] || 0) + 1;
      console.log({
        contract: doc.contract || null,
        themes: (doc.themes || []).map((t) => t.id),
        variables: Object.keys(doc.variables || {}).length,
        bySet: sets,
        etag: await etag(draftKey(a)),
      });
      break;
    }
    case "etag":
      console.log(await etag(a));
      break;
    case "exists": {
      const keys = [`projects/${a}/vdraft.pre-contract-v1.json`];
      for (const k of keys) console.log(k, (await etag(k)) === "missing" ? "missing" : "exists");
      try {
        const list = await s3.listObjectKeysByPrefix({ bucket: BUCKET, prefix: `projects/${a}/branches/` });
        for (const k of list.filter((x) => x.includes("pre-contract-v1"))) console.log(k, "exists");
      } catch (_) {
        /* listing is optional */
      }
      break;
    }
    case "make-legacy": {
      const fixture = require(path.resolve("tests/fixtures/migration/baseline-v2.json"));
      const doc = {
        variables: Object.fromEntries(fixture.variables.map(({ key, ...v }, i) => [key, { variableId: `legacy_${i}`, ...v }])),
        components: {},
      };
      await s3.uploadProjectData({ bucket: BUCKET, key: draftKey(a), json: doc });
      console.log(`Draft of ${a} replaced with ${Object.keys(doc.variables).length} legacy tokens (no contract).`);
      break;
    }
    case "snap-save": {
      fs.writeFileSync(b, JSON.stringify(await snapshot(a), null, 1));
      console.log(`Saved ${b}`);
      break;
    }
    case "snap-compare": {
      const before = JSON.parse(fs.readFileSync(b, "utf8"));
      const after = await snapshot(a);
      const differs = Object.keys(before).filter((k) => norm(before[k]) !== norm(after[k]));
      // The old strata.json dropped the unit when resolving a reference ("0.25" for a rem
      // value); the migrated store has units in its values, so those now read "0.25rem".
      // variables.css was never affected (it keeps the var() references).
      const unitAdded = differs.filter((k) => {
        const x = norm(before[k]);
        const y = norm(after[k]);
        return y.startsWith(x) && /^[a-z%]+$/.test(y.slice(x.length));
      });
      const changed = differs.filter((k) => !unitAdded.includes(k));
      console.log(`${Object.keys(before).length} old keys checked: ${changed.length} changed, ${unitAdded.length} only gained their missing unit`);
      for (const k of changed.slice(0, 30)) console.log(`  CHANGED ${k}: ${before[k]} → ${after[k]}`);
      break;
    }
    case "diff-backup": {
      const current = JSON.stringify(await read(draftKey(a)));
      const backup = JSON.stringify(await read(`projects/${a}/vdraft.pre-contract-v1.json`));
      console.log(current === backup ? "identical" : "different");
      break;
    }
    default:
      console.log(fs.readFileSync(__filename, "utf8").split("*/")[0]);
  }
})().catch((e) => die(e.message));
