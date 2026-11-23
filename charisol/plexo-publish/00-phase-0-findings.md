# Phase 0 findings

Date: 2026-10-30. No product code was changed. Tokens, refresh tokens, and API keys are not in this file.

Phase 0 is not finished. Three checks need credentials this machine does not have. D4 is unchanged.

## Task 0.1 — Client id

The production Strata site at `https://strata.charisol.io` (bundle fetched 2026-10-30) initializes Charisol Auth with a client id whose last 4 characters are `ifqt`.

That is the same id `utils/charisolCognito.js` `clientId()` returns when `CHARISOL_SSO_CLIENT_ID` and `NEXT_PUBLIC_CHARISOL_CLIENT_ID` are unset. Local `charisol-design-system-be/.env` leaves `CHARISOL_SSO_CLIENT_ID` empty, so local `clientId()` is that fallback. The production frontend bundle matches it.

The API Lambda is `production-charisol-design-system-be` in `us-east-1`. Deploy passes GitHub secret `CHARISOL_SSO_CLIENT_ID_PROD`, then `CHARISOL_SSO_CLIENT_ID`, then the same fallback (`deploy-production-staging.yml`). `cleanLambdaEnvVars` drops empty strings, so a missing secret means the Lambda process does not set `CHARISOL_SSO_CLIENT_ID` and `clientId()` uses the fallback.

This machine has no AWS credentials and no GitHub CLI, so the Lambda environment variable was not read. If `CHARISOL_SSO_CLIENT_ID_PROD` is set to a different id, password sign-in uses that id and the ID token `aud` is that id. Plexo must trust the id that signs the token Strata will send.

**Not sent to the Plexo team.** This workspace has no channel to them. Hand them the production client id (last 4 `ifqt`, unless the Lambda secret overrides it) and ask for it to be added to `CHARISOL_TRUSTED_CLIENT_IDS`. Record their confirmation, or the date they name, on the Phase 1 PR. Do not commit the full id.

| Check | Result |
| :--- | :--- |
| Frontend production bundle matches `clientId()` fallback | Yes. Last 4 `ifqt`. |
| Lambda env read | No. |
| Plexo allowlist confirmation | No. |

## Task 0.2 — Refresh tokens

Probed Cognito `InitiateAuth` on the public client (last 4 `ifqt`), pool region `us-east-1`, `ClientId` only, no secret. The username was `phase0-probe-does-not-exist@example.com`. No real account was used. No tokens were returned or stored.

| Call | Result |
| :--- | :--- |
| `USER_PASSWORD_AUTH` with a password that is not a real password | `NotAuthorizedException`: `Incorrect username or password.` |
| `REFRESH_TOKEN_AUTH` with a dummy refresh token | `NotAuthorizedException`: `Invalid Refresh Token` |

Both flows are enabled on this client. Cognito did not say the flow is disabled. `PreventUserExistenceErrors` on Charisol app clients collapses an unknown user into the incorrect-password message, so this probe does not prove the account exists.

A successful `AuthenticationResult` was not observed. There is no test-user password in this workspace. So this file cannot yet say whether `RefreshToken` and `ExpiresIn` are present on a real sign-in, or whether the new ID token has `token_use=id` and `aud` equal to the Strata client id.

**D4 stands.** The stop rule applies only if a successful sign-in omits `RefreshToken`. That has not happened. Do not write token-storage code until one successful sign-in is recorded as "refresh token present" or "refresh token absent".

Phase 1 PR note, once a test user is used: copy one of those two sentences and nothing else. Do not paste the tokens.

## Task 0.3 — Fixture zip and Plexo

Built with `zipStore` from the prototype template (`templates/prototype`), plus an `/about` route in the zipped `src/routes.tsx` only. The template in the repo was not edited. The zip is store-only (compression method 0). Entries are at the archive root (`package.json` is not inside a single wrapping folder). It includes `package-lock.json`, `vite.config.ts`, `vendor/strata-figma-render`, and `src/App.tsx`, which imports `strata-figma-render`.

| Measurement | Value |
| :--- | :--- |
| Zip size | 146,880 bytes (22 files) |
| Largest entry | `package-lock.json`, 139,758 bytes |
| S3 download of `job_gen_1792593273963_ozbsp` | Not done. No AWS credentials. |
| Upload to Plexo | Not done. No `PLEXO_API_KEY` in the environment or in env files under this workspace, `charisol-auth`, or `charisol-experiments`. |
| Build `ok` / `liveUrl` / SPA fallback | Not observed. |

Unauthenticated calls to `https://plexo.charisol.io` on 2026-10-30:

```http
POST /api/v1/strata/projects/phase0-probe/publish
POST /api/v1/strata/projects/phase0-probe/publish/uploads
```

Both missing and invalid bearers return `401` with this shape:

```json
{
  "error": "Sign in with your Charisol account to publish to Plexo. Your sign-in may have expired — sign in again.",
  "code": "unauthorized"
}
```

The uploads route uses a shorter `error`: `Sign in with your Charisol account to continue.` Same `code`.

`subdomain_invalid`, `subdomain_taken`, and `PLAN_SITE_LIMIT_EXCEEDED` were not returned, because Plexo rejects the request before it reads `subdomain`. Those shapes are still unknown. Do not assume `upgradeUrl` until a real 403 is captured.

Phase 3 does not need to wrap this zip unless a later authenticated upload says root entries are rejected.

## Task 0.4 — Size budget for Phase 3

The fixture is 0.14 MB. A generation zip was not measured. Use the plan's starting point until a real generation zip is timed:

| Constant | Value | Why |
| :--- | :--- | :--- |
| `PLEXO_INLINE_MAX_BYTES` | 15,728,640 (15 MB) | Fixture is far under this. 15 MB is the inline ceiling inside the 30 second API Lambda until a generation zip is timed. |
| `PLEXO_HARD_MAX_BYTES` | 83,886,080 (80 MB) | Headroom under Plexo's 100 MB zip limit. |

Write these in `charisol-design-system-be/services/plexo/limits.js` in Phase 3, with a comment that cites this file: template zip 146,880 bytes on 2026-10-30; generation zip and upload seconds not yet measured.

## Phase 6.2 — large zip worker skipped

Phase 5 did not publish a real generation, and no generation zip has been measured above the inline max. The only measured archive is the template fixture at 146,880 bytes, under `PLEXO_INLINE_MAX_BYTES` (15,728,640). The worker is not added. A zip over the inline max still returns `SOURCE_TOO_LARGE` until a real generation is timed and exceeds that limit.

## Still required before Phase 1

1. Read `CHARISOL_SSO_CLIENT_ID` on Lambda `production-charisol-design-system-be`. If it differs from the id ending `ifqt`, send the Lambda value to Plexo, not the frontend fallback.
2. Plexo confirms that id is in `CHARISOL_TRUSTED_CLIENT_IDS`, or names the date it will be.
3. One `USER_PASSWORD_AUTH` with a test Charisol user. Record only whether `RefreshToken` and `ExpiresIn` are present, and whether the refreshed ID token has `token_use=id` and `aud` ending `ifqt` (or the Lambda id's last 4).
4. One upload of `/tmp/strata-phase0-template.zip` (rebuild it; it is not in git) with a Plexo API key on a non-production workspace. Record upload seconds, build seconds, `ok`, whether `https://<subdomain>.plexopages.com/` and `/about` load, and the JSON for `subdomain` `ab` and a taken subdomain.
