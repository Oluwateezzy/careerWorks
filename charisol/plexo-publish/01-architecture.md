# 01 — Architecture

## 1. Product shape

One button in Prototype Studio publishes the generation the user is looking at.

```text
Studio preview (signed CloudFront URL)
        |
        |  path names the generation
        v
Strata API  -- Bearer Charisol ID token -->  Plexo
        |                                      |
        |  source.zip from S3                  |  build
        v                                      v
Stored appId, liveUrl                  https://<name>.plexopages.com
```

- First publish of a Strata project creates the Plexo app and its `*.plexopages.com` address.
- Later publishes of that same project update the app. The address stays. The user is not asked for an address again.
- `publish: false` (Phase 6) builds a Plexo preview link and does not replace the live site.
- A failed build leaves the previous live site in place. Plexo does this. Strata shows `summary` and `errors`.

Plexo identifies a repeat publish by `strataProjectId`. That value is the Strata project id (`01a1349d-3848-717c-85e3-4b4d06fcaa4e` in the sample URL). The generation id is not the Plexo project id. It is recorded in `message` so version history shows which Studio version was published.

## 2. Systems

```text
Browser (Prototype Studio)
    |  cookie: Strata session JWT (`token`)
    v
Next.js BFF  app/api/projects/[id]/prototype/plexo/**
    |  forwards Cookie
    v
Express API Lambda (30s)
    |  1. authorize project (editor)
    |  2. mint Cognito ID token from the stored refresh token
    |  3. load source.zip from S3
    |  4. POST Plexo upload slot, multipart the zip, POST publish
    v
Plexo  https://plexo.charisol.io
    POST /api/v1/strata/projects/{projectId}/publish/uploads
    POST {presigned url}   (multipart)
    POST /api/v1/strata/projects/{projectId}/publish
    GET  /api/v1/strata/projects/{projectId}/publish/{buildId}
```

The browser never holds the Cognito ID token and never calls Plexo. The BFF never calls Plexo. Only the Express API does, so the bearer token stays on the server, the Plexo error body can be mapped once, and a 401 can refresh and retry once before the user sees it.

The API Lambda timeout is 30 seconds (`charisol-design-system-stack.ts`). Plexo accepts the publish quickly (HTTP 202) and builds in the background, usually under a minute. The 30 seconds covers downloading the zip and uploading it, not the build. The browser polls Strata, and Strata polls Plexo, every 2–3 seconds. See D7 for zips that cannot finish inside 30 seconds.

## 3. From the CloudFront URL to source.zip

`signPreviewUrl` (`services/previewCookies.js`) builds:

```text
https://{domain}/p/{projectId}/{generationId}/?Policy=...&Signature=...&Key-Pair-Id=...
```

For the sample:

| | |
| :--- | :--- |
| URL path | `/p/01a1349d-3848-717c-85e3-4b4d06fcaa4e/job_gen_1792593273963_ozbsp/` |
| Policy resource | that path plus `*` |
| Source object | `s3://{builds bucket}/projects/01a1349d-3848-717c-85e3-4b4d06fcaa4e/builds/job_gen_1792593273963_ozbsp/source.zip` |
| Built preview objects | `p/01a1349d-3848-717c-85e3-4b4d06fcaa4e/job_gen_1792593273963_ozbsp/index.html` and assets |

Studio already has this URL from `GET /prototype/generations/{generationId}/preview-session`. Publish uses the generation id Studio is showing. A caller that only has the URL may pass it as `previewUrl`. Strata parses the path and checks:

- host is the configured preview domain
- path is `/p/{projectId}/{generationId}/` with an optional trailing file such as `index.html`
- `{projectId}` equals the project in the route
- `{generationId}` equals the generation in the route
- the generation exists in this project and its job succeeded

The query string is not a credential for this request. The user is already authorized on the project. An expired `Policy` still names the right generation, and publish must keep working after the preview signature expires. Strata then loads `source.zip` with the same key `downloadSource` uses (`controllers/prototypeController.js`).

The built files under `p/...` are the wrong artifact to upload. They were produced with `vite build --base=/p/{projectId}/{jobId}/` (`buildTail.runViteBuild`). Asset URLs point at that CloudFront path. On `*.plexopages.com` those URLs would miss. `source.zip` is the Vite project with `vite.config.ts` set to `defineConfig({})` and no `base`. Plexo's `npm run build` (`tsc --noEmit && vite build`) uses base `/`.

`source.zip` is a store-only zip (`workers/generate/compiler/zip.js`) whose entries sit at the archive root (`package.json`, `src/...`, `vendor/strata-figma-render/...`). Plexo only unwraps a zip that contains a single top-level folder. This zip is already unwrapped. `node_modules` and `.git` are already absent, which matches Plexo's ignore list.

`package.json` depends on `strata-figma-render` via `file:vendor/strata-figma-render`. The vendor directory is part of the template and is inside the zip. Plexo installs from that path. Phase 0 confirms a real Plexo build succeeds with that dependency.

## 4. Publish request Strata sends

```http
POST /api/v1/strata/projects/{projectId}/publish/uploads
Authorization: Bearer <cognito id token>
```

Response: `{ url, fields, uploadUrl }`.

Strata multipart-POSTs to `url` with every entry of `fields`, then the zip part named `file` (`Content-Type: application/zip`). Within the hour it then sends:

```json
POST /api/v1/strata/projects/{projectId}/publish
{
  "uploadUrl": "<from the upload slot>",
  "name": "<Strata project name, first publish>",
  "subdomain": "<first label only, first publish>",
  "publish": true,
  "message": "Published from Strata (job_gen_1792593273963_ozbsp)"
}
```

`files` is not used. A generation zip includes binary images and can pass Plexo's 5 MB JSON limit. The upload slot allows 100 MB. See D3.

Plexo responds `202`:

```json
{
  "appId": "9c1f...",
  "created": true,
  "buildId": "b_42...",
  "versionId": "v_7...",
  "previewUrl": "https://preview--xxxx.plexopages.com",
  "statusUrl": "https://plexo.charisol.io/api/v1/strata/projects/{projectId}/publish/b_42...",
  "editorUrl": "https://plexo.charisol.io/dashboard/apps/9c1f..."
}
```

`created` is `false` when an existing app was updated. On updates Strata omits `subdomain` and `name`.

The inline `files` form in the Plexo guide stays unused. It is the right shape for a tiny fixture in tests, and the wrong shape for a generation that contains images.

## 5. Authentication

Plexo accepts the Cognito ID token (`token_use=id`, verified email) for the shared Charisol user pool, the same check as "Sign in with Charisol" on Plexo. It matches the person by verified email and creates a Plexo account if they have none. The site is created in their workspace and counts against their plan.

Strata's session cookie is a Strata JWT. Plexo will reject it. Today the Cognito ID token from `passwordSignIn` is verified and dropped (`utils/charisolCognito.js` returns only `idToken`; `loginWithCharisolPassword` never stores it).

Target:

```text
Cognito USER_PASSWORD_AUTH
    IdToken + RefreshToken
        |
        |  verify ID token (existing)
        |  encrypt RefreshToken on the user (same helper family as GitHub user tokens)
        v
Strata session cookie (unchanged)
        |
publish time
        |
        v
Cognito REFRESH_TOKEN_AUTH  -->  fresh ID token  -->  Authorization: Bearer
        |
Plexo 401
        |
        v
refresh once, retry the Plexo call once, then surface the error
```

The ID token is kept only in memory for the duration of the Plexo call. It is not logged, not returned to the browser, and not written to DynamoDB. The refresh token is encrypted at rest.

Users who have a Strata session but no stored Charisol refresh token (local-password fallback, Google sign-in, or a session from before this change) get a Strata error that tells them to sign in again with their Charisol password. Strata does not send them to Plexo with the wrong token.

One-time setup, outside this repo: Plexo's `CHARISOL_TRUSTED_CLIENT_IDS` must include Strata's Cognito app client id (`CHARISOL_SSO_CLIENT_ID` in production). Until it does, every user token returns 401 `unauthorized`. A Plexo API key (`Authorization: Bearer <key>`) is accepted by Plexo for testing. Production publishes use the user token so the site lands in that person's workspace. See D4.

## 6. Polling

```text
Studio                         Strata                         Plexo
  |  POST plexo-publish           |                              |
  |------------------------------>|  upload + publish            |
  |                               |----------------------------->|
  |  202 { buildId, appId, ... }  |  202                         |
  |<------------------------------|                              |
  |  GET .../publish/{buildId}    |                              |
  |------------------------------>|  GET statusUrl               |
  |                               |----------------------------->|
  |  { pending: true }            |                              |
  |<------------------------------|                              |
  |  ... every 2.5s ...           |                              |
  |  { pending: false, ok, liveUrl }                             |
  |<-------------------------------------------------------------|
```

Strata's status response to the studio:

```json
{
  "ok": true,
  "pending": false,
  "summary": "Build succeeded",
  "errors": [],
  "previewUrl": "https://preview--xxxx.plexopages.com",
  "liveUrl": "https://acme-shop.plexopages.com",
  "appId": "9c1f...",
  "editorUrl": "https://plexo.charisol.io/dashboard/apps/9c1f...",
  "buildId": "b_42..."
}
```

When `ok` is true the studio shows `liveUrl` ("Your site is live") and a copy button. When `ok` is false it shows `summary` and each `errors[]` entry (`file`, `message`) as Plexo wrote them. `editorUrl` is the Open in Plexo link.

Immediate Plexo errors (before a build exists) are returned on the POST, not as a polled status. The studio shows `error` as written and branches on `code`:

| HTTP | `code` | Studio behavior |
| :--- | :--- | :--- |
| 400 | `subdomain_invalid` | Keep the address field open with Plexo's message. |
| 409 | `subdomain_taken` | Keep the address field open and ask for another. |
| 403 | `PLAN_SITE_LIMIT_EXCEEDED` | Show Plexo's message and `upgradeUrl`. |
| 403 | (other or empty) | Show Plexo's message. |
| 401 | `unauthorized` | Strata has already retried once. Ask the user to sign in again. |
| 429 | `rate_limited` | Show Plexo's message. Do not auto-retry in a loop. |
| 400 | (other) | Show Plexo's message. |

Strata adds its own codes for problems that happen before Plexo is called (`GENERATION_NOT_FOUND`, `PREVIEW_URL_MISMATCH`, `CHARISOL_SIGN_IN_REQUIRED`, `SOURCE_TOO_LARGE`). Those are Strata messages. Plexo messages are passed through unchanged.

## 7. What Strata stores

Plexo has no "get the app for this Strata project" call in the guide. The studio still needs to know whether an address was already chosen, and it needs the Open in Plexo link between sessions. That requires a small record on the project.

On `PrototypeConfig` (`pk = PROJECT#{projectId}`, `sk = PROTOTYPE#CONFIG`), field `plexo`:

```json
{
  "appId": "9c1f...",
  "editorUrl": "https://plexo.charisol.io/dashboard/apps/9c1f...",
  "liveUrl": "https://acme-shop.plexopages.com",
  "previewUrl": "https://preview--xxxx.plexopages.com",
  "subdomain": "acme-shop",
  "lastBuildId": "b_42...",
  "lastGenerationId": "job_gen_1792593273963_ozbsp",
  "lastStatus": "live",
  "lastSummary": "Build succeeded",
  "lastPublishedAt": "2026-10-30T12:00:00.000Z"
}
```

`lastStatus` is `pending`, `live`, or `failed`. Presence of `appId` means "not the first publish": the studio hides the address field and omits `subdomain` on the next call.

Each attempt is also a `DeploymentRecord`:

```text
pk = PROJECT#{projectId}
sk = DEPLOYMENT#plexo#{buildId}
targetProvider = plexo
providerDeploymentId = buildId
jobId = generation id
url = liveUrl once known
promotedState = pending | live | failed
```

`appId` on the config is the source of truth for "Open in Plexo". The deployment row is the attempt history. The existing `POST /prototype/deployments` stub is left in place so current clients keep their current behavior. The new routes are the ones Studio will call. See D5.

`GET /v1/projects/{projectId}/prototype/plexo` returns the config record (or `{ connected: false }` when `appId` is absent) so the button can render before a publish.

## 8. Strata HTTP API

All routes: `authenticateUser`, `authorizeProjectAccess("editor")`. Same bar as generation and the existing deployment stub.

| Method | Path | Role |
| :--- | :--- | :--- |
| GET | `/v1/projects/:projectId/prototype/plexo` | Stored link. `connected: false` when this project has never published. |
| POST | `/v1/projects/:projectId/prototype/generations/:generationId/plexo-publish` | Upload and publish. Body below. Returns 202 with the Plexo accept payload plus stored fields. |
| GET | `/v1/projects/:projectId/prototype/generations/:generationId/plexo-publish/:buildId` | Proxy of the Plexo status poll. Updates the stored record when `pending` becomes false. |

POST body:

```json
{
  "subdomain": "acme-shop",
  "name": "Acme Shop",
  "publish": true,
  "message": "Published from Strata",
  "previewUrl": "https://d3ddwklcf8fnde.cloudfront.net/p/01a1349d-3848-717c-85e3-4b4d06fcaa4e/job_gen_1792593273963_ozbsp/?Policy=..."
}
```

| Field | Required | Notes |
| :--- | :--- | :--- |
| `subdomain` | First publish only | 3–40 characters, letters, numbers, single hyphens. No leading or trailing hyphen. Omitted when `appId` already exists. If sent on an update, Strata drops it. |
| `name` | No | Defaults to the Strata project name. Sent on the first publish. |
| `publish` | No | Default `true`. `false` is Phase 6. |
| `message` | No | Default `Published from Strata ({generationId})`. |
| `previewUrl` | No | When present, the path must name this `projectId` and `generationId`. |

The generation must be a succeeded `generation` job (or a succeeded edit that produced a `source.zip`) in this project. A running or failed job is rejected before any Plexo call.

## 9. Studio UI

Lives on the prototype studio header, next to the GitHub control (`components/sections/project/prototype/workspace/StudioHeader.tsx`), acting on the generation currently in the preview (`viewingJobId` in `PrototypeSection.tsx`).

States:

1. **No succeeded generation.** Button disabled. The preview URL does not exist yet.
2. **First publish.** Click opens a field prefilled with a slug of the project name, with `.plexopages.com` shown after the field. Confirm calls POST.
3. **Publishing.** Button shows progress. Poll every 2.5 seconds. Stop at 3 minutes of `pending: true` and leave a "Still building" state with Refresh. The previous live link, if any, stays visible.
4. **Live.** Show `liveUrl`, Copy, and Open in Plexo (`editorUrl`).
5. **Failed.** Show `summary` and the error list. The previous `liveUrl` stays.
6. **Later publish.** Same button, no field. POST has no `subdomain`.

`subdomain_invalid` and `subdomain_taken` reopen the field with Plexo's message. `PLAN_SITE_LIMIT_EXCEEDED` shows the message and a link to `upgradeUrl`.

The CloudFront iframe stays the working preview. The Plexo link is a separate "Live on Plexo" row. They are two addresses for two purposes: reviewing inside Strata, and a public site on the user's plan.

## 10. Boundaries

- This does not change generation, the Vite base path, the preview signer, or GitHub push.
- This does not deploy the CloudFront distribution to the public internet. The signed preview remains short-lived.
- This does not send design-system tokens or the Figma snapshot. Only the generation zip.
- Vercel stays the unused stub it is. No provider interface rewrite in this work.
- Editors may publish. Viewers may not. Plexo may still return 403 if the person's Plexo role cannot publish; that message is shown as written.
- Strata does not choose a paid plan or call `upgradeUrl` itself. It only links there.
