# 02 — Decisions

These are fixed for the implementation in [03-implementation-plan.md](./03-implementation-plan.md). Each one names the choice, why it matches the code and the Plexo guide, and what was set aside.

## D1. The CloudFront preview URL names the generation. It is not uploaded.

**Choice.** Publish the generation whose id is in the preview path. Studio passes `generationId` (the version on screen). A `previewUrl` is optional and is accepted only when its path is `/p/{projectId}/{generationId}/` on the preview host. Strata loads `projects/{projectId}/builds/{generationId}/source.zip`.

Sample:

```text
https://d3ddwklcf8fnde.cloudfront.net/p/01a1349d-3848-717c-85e3-4b4d06fcaa4e/job_gen_1792593273963_ozbsp/?Policy=...
```

resolves to project `01a1349d-3848-717c-85e3-4b4d06fcaa4e`, generation `job_gen_1792593273963_ozbsp`, object `projects/01a1349d-3848-717c-85e3-4b4d06fcaa4e/builds/job_gen_1792593273963_ozbsp/source.zip`.

The signature query is ignored for authorization. An expired preview link still names the same objects, and the publisher is already an editor of the project.

**Set aside.** Sending the signed URL to Plexo for Plexo to fetch. The publish API accepts `files` or `uploadUrl` (Plexo's own upload slot). It has no source-URL field. The signature also expires (default one hour in `previewCookies.js`), so a URL that worked in the iframe can be dead before Plexo fetches it.

## D2. Upload source.zip, not the built preview.

**Choice.** The zip at `builds/{jobId}/source.zip` is the Plexo input. Plexo runs the project build and serves the result at the apex of `*.plexopages.com`.

**Why.** `runViteBuild` passes `--base=/p/{projectId}/{jobId}/`. The files under `p/{projectId}/{jobId}/` (what the CloudFront URL serves) reference that base. They only work on that path. The zip's `vite.config.ts` does not set `base`, so a normal `vite build` emits `/assets/...`, which is what a site at `https://acme-shop.plexopages.com/` needs.

The zip already excludes `node_modules`, `dist`, and `.git`, and it includes `package.json`, the lockfile, and `vendor/strata-figma-render`. Entries are at the archive root, so Plexo's "single folder unwrap" does not have to fire.

**Set aside.** Rebuilding inside Strata with `--base=/` and uploading `dist/`. That duplicates a build Plexo is going to run, hides compile errors inside Strata, and skips the file-and-message errors Plexo returns. It also skips Plexo's version history of the project source.

**Check in Phase 0.** Plexo must install `file:vendor/strata-figma-render` and must serve the Vite SPA with a fallback to `index.html` for client routes. If the fallback is missing, that is a Plexo follow-up. Strata will not rewrite the router to hash mode to paper over it.

## D3. Always use the zip upload slot.

**Choice.** `POST .../publish/uploads`, multipart the zip to the returned `url` with every `fields` entry, then `POST .../publish` with `uploadUrl`. Do this even for small zips.

**Why.** The JSON `files` array is capped at 5 MB per request and needs base64 for images. Generations contain `public` images. One code path stays correct up to Plexo's 100 MB zip limit. Strata refuses a zip over 80 MB with its own error before calling Plexo, leaving headroom.

The upload slot's `uploadUrl` must be used within an hour. Strata publishes in the same request, immediately after the multipart POST returns.

## D4. The user's Cognito ID token, minted on the server from a stored refresh token.

**Choice.** On Charisol password sign-in, persist the Cognito refresh token encrypted, keyed by the Strata user. At publish time call `REFRESH_TOKEN_AUTH` and send the new ID token as `Authorization: Bearer`. On Plexo 401, refresh once and retry that call once. Production does not use a Plexo API key.

**Why.** Plexo requires `token_use=id` from the shared pool, with Strata's client id in `CHARISOL_TRUSTED_CLIENT_IDS`, and a verified email. The site is then owned by that person and counts against their plan. The Strata cookie is a different JWT and will 401. The ID token from login is discarded today, and ID tokens expire, so a refresh token is what makes "the user is already signed in" true an hour later.

The browser never sees the ID token. Logs must not include the Authorization header, the refresh token, or the Plexo upload `fields` if they contain a credential.

**Set aside.**

- Putting the ID token in browser storage and calling Plexo from the client. That exposes the Charisol token to the page and splits error handling.
- A single `PLEXO_API_KEY` for all users. The guide allows this for testing. Every site would land in one workspace and one plan. Allowed only when `PLEXO_PUBLISH_AUTH=api_key`, which must not be set in production.

**Gap this choice accepts.** Google sign-in and the local-password fallback do not receive a Cognito refresh token. Those sessions get `CHARISOL_SIGN_IN_REQUIRED` until the person signs in with their Charisol password. Sessions created before this ships are in the same state until the next Charisol password sign-in.

**Setup.** Send the Plexo team the production value of `CHARISOL_SSO_CLIENT_ID`. The fallback string in `utils/charisolCognito.js` is not a promise that production uses it. Phase 0 confirms Cognito actually returns `RefreshToken` for that client (the current code never reads it).

## D5. New routes. Leave the deployment stub alone.

**Choice.** Add `GET /prototype/plexo`, `POST /prototype/generations/:generationId/plexo-publish`, and `GET /prototype/generations/:generationId/plexo-publish/:buildId`.

**Why.** `POST /prototype/deployments` creates a `workflowType: "deployment"` job and starts Step Functions. Nothing in that workflow calls Plexo. Pointing the button at it would report success without a live site. Existing clients of the stub keep working.

**Set aside.** A provider interface that also implements Vercel. Vercel is out of scope. The stub can stay until a real Vercel design exists.

## D6. Store appId and the live link on the project.

**Choice.** Persist `plexo` on `PrototypeConfig`, and one `DeploymentRecord` per build id. The guide says Strata only needs `appId`. We also store `editorUrl`, `liveUrl`, `subdomain`, and the last build state.

**Why.** There is no Plexo read API in the guide. Without a stored `appId` the studio cannot tell a first publish from an update, so it would ask for an address every time, and an update might send a new `subdomain` that Plexo ignores or rejects. Without `liveUrl` and `editorUrl` the Open in Plexo link and the copyable address disappear on refresh.

`strataProjectId` is the Strata project id, so one project maps to one Plexo app. The generation id changes every publish and is the wrong id to put in that path.

## D7. The API Lambda performs the upload. A worker is only for zips that cannot finish in 30 seconds.

**Choice.** The request handler downloads the zip and completes the Plexo upload and publish call. The handler returns 202 when Plexo returns 202. Build polling is separate and short.

If a measured generation zip cannot be uploaded inside the 30 second API timeout, Phase 6 moves the upload to a worker and the POST returns 202 with a Strata `buildId` of `pending-upload` only after that design is implemented. Until then, zips over a size chosen in Phase 0 (starting point 15 MB, hard stop 80 MB) fail fast with `SOURCE_TOO_LARGE` and do not start a Plexo build.

**Why.** Plexo's slow work is the build, and that is already asynchronous. Adding a queue in front of a call that should return in a few seconds hides failures. The timeout risk is real because the API Lambda is 30 seconds and image-heavy zips are uncompressed (`zipStore`).

## D8. First address is asked once, prefilled from the project name.

**Choice.** The studio asks for the subdomain only when `GET /prototype/plexo` has no `appId`. Prefill is a slug of the project name: lowercase, non-alphanumerics become a single hyphen, trim hyphens, clamp to 40 characters, and if the result is shorter than 3 characters append a short stable suffix from the project id. Show `.plexopages.com` as a suffix on the field, not as something the user types.

Strata validates the same pattern before calling Plexo. If Plexo still returns `subdomain_invalid` or `subdomain_taken`, the field stays open and Plexo's `error` string is shown as written.

Later publishes send no `subdomain` and no dialog.

**Set aside.** Letting Plexo invent the subdomain and never asking. The guide allows omitting it. The product ask is that the first publish lets the user pick the address, prefilled.

## D9. Editors publish. Plexo messages are shown as written.

**Choice.** `authorizeProjectAccess("editor")`, matching generation. Viewer requests never reach Plexo.

Plexo's `error` string is shown verbatim. Strata branches on `code` and HTTP status only. Strata does not rewrite "Free plan allows one live site" into its own copy.

**Set aside.** Owner-only publish. The guide ties the 403 to the person's Plexo role and plan. Gating more tightly in Strata would block editors who are allowed to publish in their own workspace.

## D10. Preview-first is a follow-up, behind the same endpoint.

**Choice.** Phase 5 ships `publish: true` only. Phase 6 adds a Preview control that sends `publish: false` and shows `previewUrl` from the status payload. Going live is a second call with `publish: true` and no new address.

The live button does not wait for that control.

## D11. Do not log tokens, and do not put the bearer token in the browser.

**Choice.** The Plexo client redacts `Authorization` and upload `fields` in any error it logs. Status polling goes through Strata so the studio can poll with its session cookie. `statusUrl` may be returned to the client as information, and the client does not call it.

Audit events record `projectId`, `generationId`, `appId`, `buildId`, `subdomain`, and success or failure. They do not record the bearer token or the zip bytes.
