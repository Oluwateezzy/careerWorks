// Task 0.4 — READ-ONLY production audit. Uses only Scan / GetObject. Never writes.
//
// Run from the backend repo root with prod read-only credentials:
//   AWS_REGION=us-east-1 DYNAMODB_PROJECT_TABLE_NAME=... AWS_S3_PROJECT_DATA_BUCKET=... \
//     node /path/to/audit-prod.js [sampleSize=50]
"use strict";
const path = require("path");
const { DynamoDBClient } = require(path.resolve("node_modules/@aws-sdk/client-dynamodb"));
const { DynamoDBDocumentClient, ScanCommand } = require(path.resolve("node_modules/@aws-sdk/lib-dynamodb"));
const { S3Client, GetObjectCommand } = require(path.resolve("node_modules/@aws-sdk/client-s3"));

const TABLE = process.env.DYNAMODB_PROJECT_TABLE_NAME || process.env.DYNAMODB_TABLE_NAME;
const BUCKET = process.env.AWS_S3_PROJECT_DATA_BUCKET;
const SAMPLE = Number(process.argv[2] || 50);
if (!TABLE || !BUCKET) throw new Error("Set DYNAMODB_PROJECT_TABLE_NAME and AWS_S3_PROJECT_DATA_BUCKET");

const contract = require(path.resolve("contracts/token-contract/v1.json"));
const baselineKeys = new Set(require(path.resolve("constants/baselinePreset.js")).buildBaselinePreset().variables.map((v) => v.key));
const legacyKeys = new Set(Object.keys(require(path.resolve("constants/defaultDS.json")).variables));
const primary = Object.fromEntries(contract.tokens.map((t) => [`--${t.name}`, t.type]));

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({ region: process.env.AWS_REGION || "us-east-1" }));
const s3 = new S3Client({ region: process.env.AWS_REGION || "us-east-1" });

async function scanAll(params) {
  const items = [];
  let ExclusiveStartKey;
  do {
    const r = await ddb.send(new ScanCommand({ TableName: TABLE, ExclusiveStartKey, ...params }));
    items.push(...(r.Items || []));
    ExclusiveStartKey = r.LastEvaluatedKey;
  } while (ExclusiveStartKey);
  return items;
}

// Normalize stored type names and values to contract types (legacy stores use "font family",
// "string" for shadows, unitless numbers with a separate unit field).
function inferType(v) {
  const t = String(v.type || "").toLowerCase().replace(/[\s_-]/g, "");
  const val = String(v.value ?? "").trim();
  if (val.startsWith("var(")) return "ref";
  if (t === "color") return "color";
  if (t === "fontfamily") return "fontFamily";
  if (t === "fontweight") return "fontWeight";
  if (t === "duration") return "duration";
  if (t === "shadow" || /^-?\d.*px.*(rgb|#)/.test(val)) return "shadow";
  if (t === "dimension") return "dimension";
  if (/^-?\d*\.?\d+$/.test(val)) return v.unit ? "dimension" : "number";
  if (/^-?\d*\.?\d+(px|rem|em|%)$/.test(val)) return "dimension";
  if (/^-?\d*\.?\d+m?s$/.test(val)) return "duration";
  if (/^(#|rgb|hsl)/i.test(val)) return "color";
  return t || "string";
}
function compatible(contractType, storeType) {
  if (storeType === "ref") return true; // resolved during migration
  if (contractType === storeType) return true;
  if (contractType === "fontWeight" && storeType === "number") return true;
  if (contractType === "number" && storeType === "dimension") return false;
  return false;
}

(async () => {
  const projects = await scanAll({
    FilterExpression: "attribute_exists(projectId) AND attribute_exists(titleInLowerCase)",
    ProjectionExpression: "pk, sk, projectId, draftData, projectData, webhookUrl, active",
  });
  const surfaces = await scanAll({
    FilterExpression: "begins_with(sk, :s)",
    ExpressionAttributeValues: { ":s": "SURFACE#" },
    ProjectionExpression: "pk, sdkVersion, lastSeenAt, #st",
    ExpressionAttributeNames: { "#st": "status" },
  });

  const withDraft = projects.filter((p) => p.draftData?.s3Key);
  const sample = withDraft.sort(() => Math.random() - 0.5).slice(0, SAMPLE);
  const rows = [];
  let maxBytes = 0, maxId = null;
  for (const p of sample) {
    try {
      const r = await s3.send(new GetObjectCommand({ Bucket: BUCKET, Key: p.draftData.s3Key }));
      const body = await r.Body.transformToString();
      if (body.length > maxBytes) { maxBytes = Buffer.byteLength(body); maxId = p.projectId; }
      const vars = JSON.parse(body).variables || {};
      const entries = Object.entries(vars).map(([k, v]) => [k, typeof v === "object" && v ? v : { value: v }]);
      const keys = entries.map(([k]) => k);
      const nB = keys.filter((k) => baselineKeys.has(k)).length;
      const nL = keys.filter((k) => legacyKeys.has(k)).length;
      const collisions = entries
        .filter(([k]) => primary[k])
        .map(([k, v]) => ({ k, want: primary[k], got: inferType(v), value: v.value }))
        .filter((c) => !compatible(c.want, c.got));
      rows.push({
        projectId: p.projectId, tokens: keys.length, bytes: Buffer.byteLength(body),
        naming: keys.length === 0 ? "empty" : nB >= nL && nB > 0 ? "baseline-v2" : nL > 0 ? "legacy" : "neither",
        collisions,
      });
    } catch (e) {
      rows.push({ projectId: p.projectId, error: e.name || e.message });
    }
  }

  const ok = rows.filter((r) => !r.error);
  const mix = ok.reduce((a, r) => ((a[r.naming] = (a[r.naming] || 0) + 1), a), {});
  const withColl = ok.filter((r) => r.collisions.length);
  const bySdk = surfaces.reduce((a, s) => ((a[s.sdkVersion || "(none)"] = (a[s.sdkVersion || "(none)"] || 0) + 1), a), {});
  const pct = (n) => (ok.length ? ((100 * n) / ok.length).toFixed(1) + "%" : "n/a");

  console.log("## Task 0.4 production data (read-only)");
  console.log(`- Projects: ${projects.length} (active: ${projects.filter((p) => p.active !== false).length}, with S3 draft: ${withDraft.length}, without draft: ${projects.length - withDraft.length})`);
  console.log(`- Sampled drafts: ${ok.length} read, ${rows.length - ok.length} errors`);
  console.log(`- Token count per draft: min ${Math.min(...ok.map((r) => r.tokens))}, median ${ok.map((r) => r.tokens).sort((a, b) => a - b)[Math.floor(ok.length / 2)]}, max ${Math.max(...ok.map((r) => r.tokens))}`);
  console.log(`- Naming mix: ${Object.entries(mix).map(([k, v]) => `${k} ${v} (${pct(v)})`).join(", ")}`);
  console.log(`- Projects with type collisions: ${withColl.length} (${pct(withColl.length)}) — threshold for per-project report in Task 3.4 is 5%`);
  for (const r of withColl) console.log(`  - ${r.projectId}: ${r.collisions.map((c) => `${c.k} want ${c.want} got ${c.got} (${JSON.stringify(c.value)})`).join("; ")}`);
  console.log(`- Largest sampled store: ${maxBytes} bytes (${maxId})`);
  console.log(`- snapshot.published webhook subscribers (webhookUrl set): ${projects.filter((p) => p.webhookUrl).length}`);
  console.log(`- Connected surfaces: ${surfaces.length}; by sdkVersion: ${JSON.stringify(bySdk)}`);
})().catch((e) => { console.error(e); process.exit(1); });
