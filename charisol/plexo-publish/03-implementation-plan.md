# 03 — Implementation plan

Build in order. Each task lists the files, the work, and the checks that mark that task done. Each phase ends with checks that mark the phase done. Do not start a phase whose previous phase checks are open, except Phase 0's documentation tasks, which can land while the Plexo team confirms the client id.

Repository root: `/Users/oluwatobiloba/Desktop/charisol/design_system`.

Backend tests follow the existing Node test runner under `charisol-design-system-be/tests`. Frontend tests follow the existing runner under `charisol-design-system-fe`. When a task adds a route, update `charisol-design-system-be/docs/openapi.js` in that same task.

---

## Phase 0 — Confirm the contract against production

No product behavior changes. This phase removes guesses about Cognito and about Plexo's build.

### Task 0.1 — Client id allowlist

**Work.** Read production `CHARISOL_SSO_CLIENT_ID` (the value the API Lambda actually has). Send that exact id to the Plexo team to add to `CHARISOL_TRUSTED_CLIENT_IDS`. Record the id's last 4 characters and the date it was sent in the PR description for Phase 1. Do not commit the full id into this repo.

**Task validation.**

- The value sent is the production env value, and it matches what `utils/charisolCognito.js` `clientId()` would use there.
- Plexo confirms the id is in the allowlist, or names a date when it will be.

### Task 0.2 — Refresh tokens from the Strata app client

**Work.** With a test Charisol user, call Cognito `InitiateAuth` `USER_PASSWORD_AUTH` the same way `passwordSignIn` does (`ClientId` only, no secret). Record whether `AuthenticationResult` contains `RefreshToken` and `ExpiresIn`, and whether `REFRESH_TOKEN_AUTH` returns a new `IdToken` whose `token_use` is `id` and whose `aud` is the Strata client id. Do not write the tokens into the repo, logs, or the PR.

**Task validation.**

- A written note in the Phase 1 PR: refresh token present or absent.
- If it is absent, stop and change D4 before writing token-storage code. Publishing cannot work on the user token until the app client issues refresh tokens.

### Task 0.3 — Fixture publish of a real source.zip shape

**Work.** Using a Plexo API key only on a non-production Plexo workspace (or a dedicated test user), run the upload-slot flow against `https://plexo.charisol.io` with a zip produced by `zipStore` that contains the prototype template: `package.json`, `package-lock.json`, `vite.config.ts`, `vendor/strata-figma-render`, and a one-line `src` app. Then repeat with `source.zip` from generation `job_gen_1792593273963_ozbsp` of project `01a1349d-3848-717c-85e3-4b4d06fcaa4e` if that object is still in the builds bucket.

Measure the zip byte size and the time to download it from S3 and POST it to the upload slot.

Confirm:

- Plexo accepts a store-only zip (compression method 0) with entries at the root.
- `npm` install resolves `file:vendor/strata-figma-render`.
- The build status reaches `ok: true`, and `liveUrl` loads the home page.
- A client-side route (a path other than `/`) loads the app rather than a host 404.
- The status JSON fields match the guide: `ok`, `pending`, `summary`, `errors`, `previewUrl`, `liveUrl`.
- An error body (try subdomain `ab`, then a second publish with a subdomain someone else owns) has `error` and `code` as the guide describes, and `PLAN_SITE_LIMIT_EXCEEDED` includes `upgradeUrl` when you can trigger it.

**Task validation.**

- A note of: zip size, upload seconds, build seconds, SPA fallback yes or no, and the error JSON shape.
- If the SPA fallback fails, file that with the Plexo team and keep it as a known limit in the Phase 5 UI copy ("direct links to inner pages depend on Plexo"). Do not change the Vite router in this project.
- If root entries are rejected and only a single wrapping folder works, Phase 3 must wrap the zip. Record that.

### Task 0.4 — Size budget

**Work.** From the measurement in 0.3, set two numbers in the Phase 3 constants:

- `PLEXO_INLINE_MAX_BYTES` — largest zip the API Lambda can download and upload with time to spare inside 30 seconds. Starting point if the sample is small: 15 MB.
- `PLEXO_HARD_MAX_BYTES` — 80 MB.

**Task validation.** The two constants are written into `services/plexo/limits.js` in Phase 3 with a comment that cites the measured size and seconds.

### Phase 0 validation

- Client id confirmation from Plexo is recorded.
- Refresh-token behavior is known, and D4 still holds.
- One real template zip has been accepted by `https://plexo.charisol.io` and has reached `ok: true` with a working `liveUrl`.
- Error JSON shape is known.
- Size budget numbers are chosen.

---

## Phase 1 — Charisol bearer token

The publish call needs a fresh Cognito ID token. No Plexo HTTP yet.

### Task 1.1 — Return the refresh token from Cognito sign-in

**Files.** `charisol-design-system-be/utils/charisolCognito.js`, `charisol-design-system-be/tests/unit/charisol-cognito.test.js`.

**Work.** When `AuthenticationResult.RefreshToken` is a non-empty string, include it on the `ok` result: `{ kind: "ok", idToken, refreshToken }`. When it is missing, still return `{ kind: "ok", idToken }` so today's login behavior stays. Do not log either token.

**Task validation.**

- Unit test: a fake `InitiateAuth` body with both tokens returns both.
- Unit test: a body with only `IdToken` returns `ok` without `refreshToken`.
- Existing `charisol-cognito` tests still pass.

### Task 1.2 — Encrypted refresh token on the user

**Files.** New `charisol-design-system-be/services/charisolSessionService.js`. Reuse the encrypt and decrypt helpers `services/githubUserTokenService.js` uses. New unit test `tests/unit/charisol-session.test.js`. User model only if a field is required; prefer a dedicated item so the token is not serialized on profile reads.

**Work.** Store, per Strata user id:

- encrypted refresh token
- `updatedAt`

`saveRefreshToken(userId, refreshToken)` and `getRefreshToken(userId)` (returns plaintext only to the caller in this process). No route returns this value. Delete is not required for v1.

**Task validation.**

- Round-trip test: save and read return the same string.
- The stored attribute is not equal to the plaintext (it is encrypted).
- A missing row returns null.

### Task 1.3 — Save the token when Charisol password sign-in succeeds

**Files.** `charisol-design-system-be/controllers/authController.js` (`loginWithCharisolPassword`, the `ok` branch).

**Work.** After `verifyCharisolIdToken` succeeds and the user is active, if `outcome.refreshToken` is present, `saveRefreshToken`. Failure to save is logged without the token and does not fail the login. Local-password and Google branches do not write a refresh token.

**Task validation.**

- Unit or integration test of the `ok` branch: the session cookie is still set, and `saveRefreshToken` was called with the user id and the refresh token.
- A sign-in with no refresh token still returns 200 and does not call save.
- Login response JSON does not contain `refreshToken` or `idToken`.

### Task 1.4 — Mint an ID token

**Files.** `utils/charisolCognito.js` (`refreshIdToken`), `services/charisolSessionService.js` (`getIdTokenForUser(userId)`).

**Work.** `refreshIdToken(refreshToken)` calls `InitiateAuth` with `AuthFlow: "REFRESH_TOKEN_AUTH"` and `AuthParameters.REFRESH_TOKEN`. It returns the new ID token or a typed failure (`unavailable`, `rejected`). `getIdTokenForUser` loads the refresh token, mints an ID token, and returns `{ ok: true, idToken }` or `{ ok: false, code: "CHARISOL_SIGN_IN_REQUIRED" }`. No Dynamo write of the ID token.

**Task validation.**

- Unit test with a fake fetch: the request body is `REFRESH_TOKEN_AUTH` and the function returns `IdToken`.
- Unit test: no stored refresh token returns `CHARISOL_SIGN_IN_REQUIRED`.
- Unit test: Cognito error returns `ok: false` and the error log line does not contain the refresh token.

### Phase 1 validation

- A Charisol password sign-in stores an encrypted refresh token and still sets the Strata session cookie.
- `getIdTokenForUser` returns an ID token for that user in the unit tests.
- A user with no stored token gets `CHARISOL_SIGN_IN_REQUIRED`.
- `npm test` for the auth and Cognito unit files passes.
- Grep of the phase's new logs and responses shows no `Authorization`, refresh token, or ID token being written to a response body.

---

## Phase 2 — Resolve the generation from the preview identity

Pure functions and S3 read. No Plexo calls.

### Task 2.1 — Parse a preview URL

**Files.** New `charisol-design-system-be/services/plexo/previewIdentity.js`. New `tests/unit/plexo-preview-identity.test.js`.

**Work.** `parsePreviewUrl(url, { projectId, generationId, allowedHost })` accepts the sample shape:

```text
https://d3ddwklcf8fnde.cloudfront.net/p/01a1349d-3848-717c-85e3-4b4d06fcaa4e/job_gen_1792593273963_ozbsp/?Policy=...&Signature=...&Key-Pair-Id=KORWCJ5PDX9CL
```

Rules:

- HTTPS, host equals `allowedHost` (from `CLOUDFRONT_PREVIEW_DOMAIN` or the host already used by `signPreviewUrl`).
- Path matches `/p/{projectId}/{generationId}` or `/p/{projectId}/{generationId}/` or `/p/{projectId}/{generationId}/index.html`.
- The two ids equal the function arguments.
- Query is ignored.

Return `{ projectId, generationId }` or an error code `PREVIEW_URL_MISMATCH`.

**Task validation.**

- The sample URL (host, path, and a dummy Policy query) parses.
- Reject: wrong host, `http`, a different project id, a different generation id, a path that is not under `/p/`.
- An expired-looking Policy value still parses. The function does not verify the signature.

### Task 2.2 — Slug and subdomain check

**Files.** `services/plexo/subdomain.js`, `tests/unit/plexo-subdomain.test.js`.

**Work.**

- `slugifyProjectName(name, projectId)` implements D8.
- `isValidSubdomain(value)` is true only for 3–40 chars of `[a-z0-9]` with single hyphens inside, no leading or trailing hyphen.

**Task validation.**

- `"Acme Shop"` → `acme-shop`.
- `"A"` plus a project id yields a string of at least 3 characters that passes `isValidSubdomain`.
- Reject `ab`, `Acme`, `-acme`, `acme-`, `acme--shop`, `a.b`, a 41-character string.

### Task 2.3 — Load source.zip for a succeeded generation

**Files.** `services/plexo/loadGenerationZip.js`. Use `buildsBucket` and `buildPrefix` from `workers/generate/screensManifest.js`. Test beside the existing S3 test style in `tests/unit`.

**Work.** Given `projectId` and `generationId`:

- The job exists, belongs to the project, and is succeeded. Otherwise `GENERATION_NOT_FOUND`.
- Fetch `projects/{projectId}/builds/{generationId}/source.zip`.
- Unzip with `unzipStore`. Require a `package.json` entry at the root. If missing, `SOURCE_INVALID`.
- If `byteLength` is above `PLEXO_HARD_MAX_BYTES`, `SOURCE_TOO_LARGE`. If above `PLEXO_INLINE_MAX_BYTES`, return the same code with `inline: false` so Phase 6 can branch. In Phases 3–5 both cases are returned to the client as `SOURCE_TOO_LARGE` (no worker yet).
- Return the original zip bytes. Do not rebuild the archive unless Phase 0.3 recorded that Plexo requires a wrapping folder.

**Task validation.**

- A fixture zip with root `package.json` is returned.
- A zip without `package.json` is `SOURCE_INVALID`.
- A missing job is `GENERATION_NOT_FOUND`.
- A zip larger than the hard max is `SOURCE_TOO_LARGE` and no buffer is retained beyond the check (compare size from S3 `ContentLength` before reading the body when the SDK exposes it).

### Phase 2 validation

- The sample CloudFront URL resolves to the sample project id and generation id.
- Subdomain rules match the Plexo guide (3–40, letters, numbers, single hyphens).
- `source.zip` is loaded by the builds prefix, which is the same prefix `downloadSource` uses.
- Unit tests for 2.1–2.3 pass.

---

## Phase 3 — Plexo HTTP client

### Task 3.1 — Limits and config

**Files.** `services/plexo/limits.js`, `services/plexo/config.js`.

**Work.**

- `PLEXO_INLINE_MAX_BYTES` and `PLEXO_HARD_MAX_BYTES` from Phase 0.4.
- Base URL from `PLEXO_API_BASE`, default `https://plexo.charisol.io`.
- Auth mode from `PLEXO_PUBLISH_AUTH`, default `charisol`. `api_key` reads `PLEXO_API_KEY` and is for non-production only. `getBearerToken(userId)` uses `getIdTokenForUser` unless mode is `api_key`.

**Task validation.**

- Default base URL is `https://plexo.charisol.io`.
- Default auth mode does not read `PLEXO_API_KEY`.
- Unit test: `api_key` mode returns the key and does not call Cognito.

### Task 3.2 — Upload and publish

**Files.** `services/plexo/client.js`, `tests/unit/plexo-client.test.js`.

**Work.** `publishGeneration({ projectId, zip, token, name, subdomain, publish, message })`:

1. `POST {base}/api/v1/strata/projects/{projectId}/publish/uploads` with the bearer token and `Content-Type: application/json`.
2. Multipart POST to `url`. Append every key in `fields` first, then `file` as the zip (`application/zip`).
3. `POST {base}/api/v1/strata/projects/{projectId}/publish` with `{ uploadUrl, name, subdomain, publish, message }`. Omit `subdomain` when it is null. Omit `name` when it is null.
4. On 401, call a supplied `refreshToken()` once, retry this function's failed request once, and do not retry again.
5. On 2xx from the publish POST, return the JSON (`appId`, `created`, `buildId`, `versionId`, `previewUrl`, `statusUrl`, `editorUrl`).
6. On any other status, return `{ ok: false, status, code, error, upgradeUrl }` using the body fields Plexo sent. Do not replace `error`.

Timeouts: 10 seconds for the JSON calls, 25 seconds for the multipart upload. Abort leaves a structured error `PLEXO_UNAVAILABLE`.

Logging: method, path, status. Never the bearer token, the `fields` values, or the zip.

**Task validation.**

- Fake HTTP: field parts are appended before the file part, and the publish body contains `uploadUrl` and not `files`.
- A 401 then a 202 calls refresh once and returns `appId`.
- Two 401s return `unauthorized` and refresh was called once.
- A 409 body `{ "error": "That address is taken", "code": "subdomain_taken" }` is returned with that string intact.
- A 403 body with `upgradeUrl` keeps `upgradeUrl`.
- Log spy: the bearer string never appears.

### Task 3.3 — Status

**Files.** Same client. Same test file.

**Work.** `getPublishStatus({ projectId, buildId, token, refreshToken })` GETs `/api/v1/strata/projects/{projectId}/publish/{buildId}` with the same 401-once retry. Returns the JSON unchanged when the status is 200. Non-200 uses the same error shape as 3.2.

**Task validation.**

- Pending body passes through with `pending: true`.
- Finished body passes through `liveUrl`, `summary`, and `errors`.
- 401 retry once, same as publish.

### Phase 3 validation

- Client tests pass without network.
- A manual call with `PLEXO_PUBLISH_AUTH=api_key` against the Phase 0 fixture still reaches `ok: true` (run once, record the `liveUrl` host ends with `.plexopages.com`).
- No test or log assertion prints a real token.

---

## Phase 4 — Strata API and stored link

### Task 4.1 — Error codes and OpenAPI

**Files.** `constants/prototypeContracts.js`, `docs/openapi.js`.

**Work.** Add Strata codes:

| Code | HTTP | When |
| :--- | :--- | :--- |
| `CHARISOL_SIGN_IN_REQUIRED` | 401 | No refresh token, or refresh was rejected. |
| `PREVIEW_URL_MISMATCH` | 400 | `previewUrl` path does not match the route. |
| `GENERATION_NOT_FOUND` | 404 | Job missing, wrong project, or not succeeded. |
| `SOURCE_INVALID` | 422 | Zip has no root `package.json`. |
| `SOURCE_TOO_LARGE` | 413 | Over the inline or hard max. |
| `SUBDOMAIN_REQUIRED` | 400 | First publish and no subdomain. |
| `SUBDOMAIN_INVALID` | 400 | Fails `isValidSubdomain` before Plexo is called. |
| `PLEXO_UNAVAILABLE` | 502 | Network, timeout, or non-JSON from Plexo. |

Plexo codes are not duplicated into this map. They pass through on the response.

Document the three routes from architecture section 8, including the 202 publish body and the status body.

**Task validation.**

- OpenAPI lists GET plexo, POST plexo-publish, GET status.
- Contract check the repo already runs for OpenAPI passes.

### Task 4.2 — Persist the link

**Files.** `models/PrototypeConfig.js` (the `plexo` object is allowed by `saveUnknown`; set it explicitly in the service). `models/DeploymentRecord.js` already has the fields. New `services/plexo/plexoLinkStore.js`.

**Work.**

- `getLink(projectId)` → the `plexo` object or null.
- `saveAccepted({ projectId, generationId, subdomain, plexoBody })` writes `appId`, `editorUrl`, `previewUrl`, `subdomain`, `lastBuildId`, `lastGenerationId`, `lastStatus: "pending"`, and a `DeploymentRecord`.
- `saveFinished({ projectId, buildId, statusBody })` sets `lastStatus` to `live` or `failed`, and writes `liveUrl` and `lastSummary` when present. A failed finish does not clear a previous `liveUrl`.

**Task validation.**

- First save then get returns `appId` and `pending`.
- A failed finish keeps the previous `liveUrl`.
- A second save for a new `buildId` updates `lastBuildId` and leaves `appId` unchanged when the body says `created: false`.

### Task 4.3 — Controller and routes

**Files.** `controllers/prototypeController.js` (new handlers, or `controllers/plexoPublishController.js` if the prototype controller is past a readable size — prefer a new controller). `routes/v1/index.js`.

**Work.** Handlers:

`getPlexoLink`

- Returns `{ connected: false }` when no `appId`.
- Returns the stored fields when present: `connected`, `appId`, `editorUrl`, `liveUrl`, `previewUrl`, `subdomain`, `lastBuildId`, `lastStatus`, `lastGenerationId`, `lastSummary`.

`publishToPlexo`

- Editor auth is on the route.
- Load the link. If no `appId`, require `subdomain` and validate it. If `appId` exists, ignore `subdomain`.
- If `previewUrl` is present, `parsePreviewUrl` against the route ids and `PREVIEW_URL_MISMATCH` on failure.
- `name` defaults to the project name on first publish and is omitted on update.
- `message` defaults to `Published from Strata ({generationId})`.
- `publish` defaults to `true`. Reject `false` with `FEATURE_DISABLED` until Phase 6.
- Resolve the bearer token. On `CHARISOL_SIGN_IN_REQUIRED`, return 401 with that code and do not call Plexo.
- Load the zip. Map the Phase 2 codes to their HTTP statuses.
- Call `publishGeneration`.
- On Plexo accept, `saveAccepted`, audit `PLEXO_PUBLISH_STARTED`, return 202 with the Plexo body plus `generationId`.
- On Plexo error, audit `PLEXO_PUBLISH_REJECTED` with the code, return Plexo's status, `error`, `code`, and `upgradeUrl` when present.

`getPlexoPublishStatus`

- Bearer token as above.
- `getPublishStatus`.
- When `pending` is false, `saveFinished`.
- Return the status JSON plus `appId` and `editorUrl` from the store.

Audit details follow D11.

**Task validation.**

- Route test or controller test with fakes:
  - first publish sends `subdomain` and `name` to the client double;
  - second publish does not send `subdomain`;
  - `previewUrl` for the sample path and matching ids is accepted;
  - `previewUrl` for another project is 400 `PREVIEW_URL_MISMATCH` and the Plexo client is not called;
  - missing refresh token is 401 and the Plexo client is not called;
  - Plexo 409 `subdomain_taken` is returned with the same `error` string;
  - Plexo 401 is retried inside the client (covered in Phase 3) and a still-401 reaches the handler as `unauthorized`.
- `POST /prototype/deployments` behavior is unchanged (existing test or a one-line assertion that the route handler is still `startDeployment`).

### Task 4.4 — Wire `enablePlexoAdapter` as a kill switch

**Files.** `getPrototypeConfig`, the new POST handler, env `PLEXO_PUBLISH_ENABLED`.

**Work.** POST returns `FEATURE_DISABLED` unless `PLEXO_PUBLISH_ENABLED=on`. `getPrototypeConfig` reports `featureFlags.enablePlexoAdapter` from that env (today it is hard-coded `false`). GET link stays available so the UI can show an existing live URL while the switch is off. GET status stays available for an in-flight build.

**Task validation.**

- With the env unset, POST is 409 `FEATURE_DISABLED` and no outbound call is made.
- With the env `on`, POST reaches the client fake.
- GET config shows `enablePlexoAdapter: true` only when the env is `on`.

### Phase 4 validation

- The three routes exist, are authenticated, and require editor.
- A test project can be published through the controller fake and then read back from GET link with `appId` and `pending`.
- A finished poll stores `liveUrl` and a later failed poll does not remove it.
- OpenAPI and unit tests for the new files pass.
- The deployment stub route is unchanged.

---

## Phase 5 — Prototype Studio UI

The button publishes the generation currently shown in the preview. That generation is the one whose CloudFront URL is on screen.

### Task 5.1 — BFF routes

**Files.**

- `charisol-design-system-fe/app/api/projects/[id]/prototype/plexo/route.ts` (GET)
- `charisol-design-system-fe/app/api/projects/[id]/prototype/generations/[generationId]/plexo-publish/route.ts` (POST)
- `charisol-design-system-fe/app/api/projects/[id]/prototype/generations/[generationId]/plexo-publish/[buildId]/route.ts` (GET)

**Work.** Copy the cookie-forwarding pattern in `app/api/projects/[id]/prototype/deployments/route.ts`. POST timeout 30 seconds. GET status timeout 15 seconds. Return the backend status and body unchanged.

**Task validation.**

- A route unit test, if the repo has one for a sibling BFF route; otherwise a manual trace that `Cookie` is forwarded and the backend path matches section 8.
- The BFF does not add an Authorization header. The session cookie is the only credential.

### Task 5.2 — Types and service

**Files.** `types/prototype.ts`, `services/prototype.service.ts`.

**Work.** Add `PlexoLink`, `PlexoPublishRequest`, `PlexoAccepted`, `PlexoStatus`. Methods `getPlexoLink`, `publishToPlexo`, `getPlexoPublishStatus`. Leave `startDeployment` in place.

**Task validation.**

- Typecheck passes.
- Request paths match the BFF paths.

### Task 5.3 — Publish control

**Files.** New `components/sections/project/prototype/workspace/PlexoPublishControl.tsx`. Used from `StudioHeader.tsx` or rendered beside it from `PrototypeSection.tsx`. Keep GitHub's `PublishButton.tsx` unchanged (that button is GitHub).

**Work.** Implement the states in architecture section 9.

- Disabled with a short reason when there is no succeeded generation.
- On mount, `getPlexoLink`. If `lastStatus` is `pending` and `lastBuildId` is set, resume polling.
- First publish (`connected: false`): dialog with subdomain input, prefilled by the same slug rules as D8 (implement the slug in `lib/plexo-subdomain.ts` and mirror the backend tests), suffix text `.plexopages.com`.
- POST the viewing generation id. Include `previewUrl` from the current preview session when one is loaded, so the server checks it against that generation.
- Poll every 2.5 seconds. Stop on `pending: false`, on unmount, or after 3 minutes. After 3 minutes show "Still building" and a Refresh that polls once.
- Success: "Your site is live", the `liveUrl`, Copy (writes `liveUrl`), Open in Plexo (`editorUrl`, new tab).
- Failure: `summary`, then each error's `file` and `message`. Keep the previous live link on screen.
- `subdomain_invalid` and `subdomain_taken`: dialog stays, Plexo's `error` under the field.
- `PLAN_SITE_LIMIT_EXCEEDED`: Plexo's `error` and a link to `upgradeUrl` when it is an `https` URL.
- `CHARISOL_SIGN_IN_REQUIRED` and a final `unauthorized`: tell the user to sign in again with their Charisol password. Do not loop.
- `rate_limited`: show the message. No automatic retry.
- While a request or a pending poll is in flight, the button does not submit a second publish.

**Task validation.**

- Component tests:
  - no generation → button disabled;
  - `connected: false` → confirming sends `subdomain` and the generation id;
  - `connected: true` → click sends no `subdomain`;
  - poll sequence `pending` then `ok: true` renders `liveUrl` and Copy;
  - `ok: false` renders `summary` and the error file;
  - `subdomain_taken` keeps the dialog and shows the server string;
  - `upgradeUrl` renders an anchor;
  - a second click while pending does not call publish again.
- Slug unit tests match the backend cases in Task 2.2.

### Task 5.4 — Place it on the studio and verify in the browser

**Files.** `PrototypeSection.tsx`, `StudioHeader.tsx` only as far as laying the control in the header row.

**Work.** Pass `projectId`, project name, `viewingJobId` (or the latest succeeded generation if none is selected), `previewSession.url`, and whether the user is an editor. Hide the control for viewers.

Run the app, sign in with a Charisol password account that has a refresh token stored (Phase 1), open a project that has a succeeded generation (the sample project if it is available), and exercise:

- first publish with the prefilled slug, including a taken subdomain and then a free one;
- progress until `liveUrl` appears;
- Copy and Open in Plexo;
- a second publish with no address field, and the same host afterward;
- a generation that is still running, and confirm the button stays disabled;
- viewer account, and confirm the control is absent.

**Task validation.**

- The live host is `https://<subdomain>.plexopages.com` and the home page renders.
- The in-studio iframe still uses the CloudFront preview URL, and that URL was not written into the Plexo form.
- Second publish keeps the same subdomain.
- Notes of any SPA deep-link 404 from Phase 0 are reflected in the UI helper text if they are still true.

### Phase 5 validation

- An editor can take a succeeded generation live on Plexo from Studio, see the link, copy it, and open the Plexo editor.
- A second publish updates that app and does not ask for an address.
- Plexo error strings for subdomain, plan limit, rate limit, and sign-in appear as returned.
- Frontend lint, typecheck, and the new tests pass.
- The GitHub publish button still opens the GitHub flow.

---

## Phase 6 — Preview-only and large zips

Start only after Phase 5 validation.

### Task 6.1 — `publish: false`

**Files.** Controller (remove the `FEATURE_DISABLED` rejection), `PlexoPublishControl.tsx`.

**Work.** A secondary action "Preview on Plexo" sends `publish: false`. The status UI shows `previewUrl` as the result and does not replace the stored `liveUrl`. A later "Publish to Plexo" sends `publish: true` with no subdomain when `appId` exists.

**Task validation.**

- Controller test: `publish: false` is forwarded, and `saveFinished` does not overwrite `liveUrl` with the preview host.
- UI test: preview result shows `previewUrl`; the live row is unchanged.
- Browser: preview host loads, then a full publish still serves the previous `liveUrl` host.

### Task 6.2 — Large zip worker, only if Phase 5 hit `SOURCE_TOO_LARGE` on a real project

**Work.** If no real generation exceeds `PLEXO_INLINE_MAX_BYTES`, skip this task and record that in the PR.

If one does: add a worker (the generate Lambda timeout is long enough) that performs `publishGeneration`, writes the same `DeploymentRecord`, and lets GET status return `pending: true` with a Strata message until Plexo has a `buildId`. The POST returns 202 immediately after the worker starts. Reuse the poll UI.

**Task validation.**

- A zip over the inline max and under the hard max completes and reaches `liveUrl`.
- A zip over the hard max still returns `SOURCE_TOO_LARGE` and does not start the worker.
- The Phase 5 poll UI shows progress for this path without a second button.

### Phase 6 validation

- Preview-only does not change the live address.
- Either large zips publish, or the PR records that none exceeded the inline max.
- Phase 5 browser checks still pass: first publish, second publish, copy, Open in Plexo.

---

## Done when

- Phase 0 through Phase 5 validation items are checked off.
- Phase 6.1 is checked off. Phase 6.2 is checked off or explicitly skipped with the measured zip size.
- A Strata editor can publish the generation behind a preview URL of the form `https://{preview-host}/p/{projectId}/{generationId}/?...` and receive a stable `https://{subdomain}.plexopages.com` address that survives the next publish.
- The signed CloudFront URL remains the Studio preview and is not the Plexo request body.
