# Publish a Strata prototype to Plexo

## Goal

From Prototype Studio, **Publish to Plexo** sends the current generation's React project to Plexo in one request. Plexo builds it and serves it at `https://<subdomain>.plexopages.com`. Publishing and assigning that address are the same request.

The first publish of a Strata project creates the Plexo app. Every later publish of the same project updates that app and keeps the address. Strata keeps the returned `appId` (and the live link) so the studio can show **Open in Plexo** without asking for an address again.

Production Plexo: `https://plexo.charisol.io`

Plexo route (plexo-web): `app/api/v1/strata/projects/[id]/publish`

## What this folder is

Analysis of the feature against the Strata codebase as it is today, then the design and the build plan.

| Document | Focus |
| :--- | :--- |
| [00-phase-0-findings.md](./00-phase-0-findings.md) | What production confirmed on 2026-10-30, and the three checks still blocked. |
| [01-architecture.md](./01-architecture.md) | How a generation becomes a live Plexo site. Request path, data stored, auth, polling, and how the CloudFront preview URL fits in. |
| [02-decisions.md](./02-decisions.md) | Choices that are fixed before implementation: what is sent, who calls Plexo, what is stored, how the first address is chosen. |
| [03-implementation-plan.md](./03-implementation-plan.md) | Phases, tasks, and validation criteria for each task and each phase. |

## The preview URL is the generation, not the payload

A finished generation is already on the preview distribution. This is a real preview URL shape:

```text
https://d3ddwklcf8fnde.cloudfront.net/p/01a1349d-3848-717c-85e3-4b4d06fcaa4e/job_gen_1792593273963_ozbsp/?Policy=...&Signature=...&Key-Pair-Id=...
```

| Piece | Value |
| :--- | :--- |
| Preview host | `d3ddwklcf8fnde.cloudfront.net` (signed in `services/previewCookies.js`) |
| Strata project id | `01a1349d-3848-717c-85e3-4b4d06fcaa4e` |
| Generation id | `job_gen_1792593273963_ozbsp` |
| Built site on S3 | `p/01a1349d-3848-717c-85e3-4b4d06fcaa4e/job_gen_1792593273963_ozbsp/*` |
| Source Plexo builds | `projects/01a1349d-3848-717c-85e3-4b4d06fcaa4e/builds/job_gen_1792593273963_ozbsp/source.zip` |

That URL is how Studio (and any caller that only has the preview link) names the generation to publish. Strata reads `source.zip` for that generation from S3 and uploads the zip to Plexo. The signed CloudFront URL is not sent to Plexo. Reasons are in [02-decisions.md](./02-decisions.md) D1 and D2.

After a successful build, the address the user copies is Plexo's `liveUrl`, for example `https://acme-shop.plexopages.com`. The CloudFront preview stays the in-app preview. It still expires and still requires a signed policy.

## What already exists

Scanned 2026-10-30.

| Capability | Status |
| :--- | :--- |
| Generation writes a Vite React project to `projects/{projectId}/builds/{jobId}/source.zip` | Done. `node_modules`, `dist`, and `.git` are omitted (`workers/generate/buildTail.js`). |
| Same generation is built with `vite build --base=/p/{projectId}/{jobId}/` and uploaded under `p/{projectId}/{jobId}/` | Done. This is the CloudFront preview. |
| `GET .../generations/{id}/preview-session` returns the signed preview URL | Done (`signPreviewUrl`). |
| `POST .../prototype/deployments` with `targetProvider: "plexo"` | Stub. It enqueues a deployment job and does not call Plexo (`prototypeController.startDeployment`). |
| `PrototypeConfig.featureFlags.enablePlexoAdapter` | Hard-coded `false` in `getPrototypeConfig`. Nothing reads it to gate a real adapter. |
| `DeploymentRecord` | Dynamoose model with `targetProvider`, `url`, `providerDeploymentId`. Used today only by the promote stub. |
| Charisol password sign-in | Cognito `USER_PASSWORD_AUTH` returns an ID token. Strata verifies it, then discards it and sets its own `token` cookie (`authController.loginWithCharisolPassword`). |
| Frontend Prototype Studio | Preview, versions, GitHub. No Plexo button. `prototypeService.startDeployment` calls the stub. |

## What has to be built

1. Keep a Charisol refresh token at sign-in so Strata can mint a fresh Cognito ID token (`token_use=id`) and send it as `Authorization: Bearer` to Plexo.
2. A publish API that resolves the open generation (or a preview URL that points at it), uploads `source.zip` through Plexo's upload slot, and calls `POST /api/v1/strata/projects/{projectId}/publish`.
3. A status API the studio polls until Plexo reports `pending: false`.
4. Studio UI: address only the first time, progress, live link with copy, Open in Plexo. Later publishes send no address.

## Order

Phase 0 (confirm Plexo and Cognito) → Phase 1 (Charisol bearer) → Phase 2 (resolve the generation) → Phase 3 (Plexo client) → Phase 4 (Strata API and stored link) → Phase 5 (Studio UI) → Phase 6 (preview-only and large zips).

Phase 0 is a short confirmation pass. Implementation of 1–5 can start once the client-id allowlist and a successful fixture publish are done. Phase 6 is after the button works on a normal-sized prototype.
