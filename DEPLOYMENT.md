# DriveDoc 2.2 preview deployment

Deploy the feature branch to one new Render Free web service using the dedicated Supabase Free project **drivedoc-22-preview** in Mumbai. Keep the original 2.1 service, main branch, MongoDB and matching upload directory untouched. The preview starts empty. Use synthetic accounts and files only.

## Cost and access checks

Verify Free in the Supabase organization and Hobby with a **Free** instance on Render. Check included database, storage, bandwidth, compute hours and build minutes before a deployment. Keep the review amount at ₹0. Stop if either provider requires payment, a card, billing authorization, upgrade, trial, extra instance or disk. Use the existing free project and default onrender.com address. Disable automatic builds. Do not run background pings. Free services can sleep, pause or suspend when idle or out of quota.

- [Render Free limits](https://render.com/docs/free) and [WebSockets](https://render.com/docs/websocket)
- [Supabase Free quotas](https://supabase.com/pricing) and [cost controls](https://supabase.com/docs/guides/platform/cost-control)
- [Connection methods](https://supabase.com/docs/guides/database/connecting-to-postgres), [Storage access](https://supabase.com/docs/guides/storage/security/access-control) and [API keys](https://supabase.com/docs/guides/api/api-keys)

## Database and bucket

**Initial Mumbai setup** — Schema v1, tables, grants and private bucket were verified. Continue at step 3 if the runtime login has yet to be issued. Steps 1 and 2 are for an empty replacement project. Never replay them on an initialized project.

1. Supabase → Storage → Files → New bucket. Name it `drivedoc-private`. Leave Public and versioning off. Enable a 5 MB limit (5,242,880 bytes) and allow only `application/pdf,image/jpeg,image/png`. Create no client policies. Use the [Storage dashboard or API](https://supabase.com/docs/guides/storage/schema/design) to manage objects. Never write to Storage metadata tables in SQL.
2. Select the dedicated project → SQL Editor → New query. Run the full [001_initial.sql](migrations/001_initial.sql) as the project database owner. Run [002_runtime.sql](migrations/002_runtime.sql) separately. These files create new objects and intentionally stop on collisions. The schema is private. Keep `drivedoc` out of the exposed Data API schemas. These scripts rely on schema permissions, explicit server grants and application ownership checks. No direct client access is required. Do not automatically add RLS without implementing and testing runtime policies.
3. **Privately** run the whole [003_issue_login.sql](migrations/003_issue_login.sql) in one SQL Editor query, without screen sharing. Copy the one-time 64-character result to your password manager. Close the result and clear clipboard history. The temporary function generates a random runtime password inside PostgreSQL and refuses to replace an initialized login. If the result is lost, arrange a controlled rotation of only this role and update Render together. Do not reset the project administrator password.
4. Run [004_verify.sql](migrations/004_verify.sql). All eight checks must be true. Resolve unexpected grants or a public bucket before deployment. The owner stays in Supabase. Render receives only the restricted role for SQL.
5. Open Connect → Shared Pooler → Session mode. Keep the exact pooler host, project reference, database `postgres` and port `5432`. Replace the username prefix `postgres.` with `drivedoc_runtime.`. Use the password from step 3. The generated hex needs no escaping. Do not include brackets, query parameters or the administrator password. The Mumbai project uses the following shape.

```text
postgresql://drivedoc_runtime.<PROJECT_REF>:<RUNTIME_PASSWORD>@aws-1-ap-south-1.pooler.supabase.com:5432/postgres
```

Production uses verified TLS and a maximum of four pooled connections. Keep the reference, URL and username suffix aligned. The optional command `npm run migrate` applies schema v1 only, checks the version and is repeatable. For production it requires a separate administrator session URL in `MIGRATION_DATABASE_URL`, `CONFIRM_PROJECT` equal to `SUPABASE_PROJECT_REF`, and the production target settings. Prefer the SQL Editor so no administrator password leaves Supabase. Never run migrations in a Render build or startup command.

## Render setup and secure entry

Open [Render Dashboard](https://dashboard.render.com/) → New → Blueprint. Select only the private **dharmikmani123/DriveDoc-2.1** repository, branch **feature/drivedoc-2.2-supabase**, path `render.yaml`. Review [render.yaml](render.yaml) before applying. If the branch is unavailable in the Blueprint picker, use New → Web Service → Git Provider, connect just this repository and choose the feature branch. Leave Root Directory empty. Use Node, Singapore, **Free**, one instance, Auto-Deploy Off, health check `/live`, build `npm ci --include=dev && npm run build`, start `npm start`. No other resources or pre-deploy step.

Enter secrets in the Blueprint's initial **Environment Variables** prompts. For a manual Web Service use **Environment Variables → Add Environment Variable** during creation. For later changes open the service → **Environment → Environment Variables → Edit**. Never use frontend variables, shared config files, source control, issue comments or chat for secrets. The private key grants broad Storage access, so keep this project dedicated to the preview. Limit dashboard access. See [Render environment variables](https://render.com/docs/configure-environment-variables).

| Variable | Required value and source | Where |
| --- | --- | --- |
| DATABASE_URL | Full restricted session pooler URL above | Render secret prompt |
| SUPABASE_PROJECT_REF | Project Settings → General → Reference ID, also the username suffix | Render prompt |
| SUPABASE_URL | `https://<PROJECT_REF>.supabase.co` from Connect | Render prompt |
| SUPABASE_STORAGE_KEY | Project Settings → API Keys → Secret keys. Use a dedicated server-only `sb_secret_` key. Keep publishable, anon and legacy JWT keys out of this field. | Render secret prompt |
| SESSION_SECRET | Stable high-entropy random value of at least 32 characters | Blueprint generates once. Use Render Generate for manual setup |
| NODE_VERSION, NODE_ENV | `24.24.0`, `production` | Blueprint or set manually |
| DB_SCHEMA, SUPABASE_BUCKET | `drivedoc`, `drivedoc-private` | Blueprint or set manually |
| DEMO, ENABLE_AI, ENABLE_WEATHER | All `false` | Blueprint or set manually |
| PORT, RENDER_EXTERNAL_URL | Automatic port and HTTPS service origin | Render supplies both |
| ORIGIN | Optional override matching the exact Render HTTPS origin, no trailing slash | Leave unset by default |
| PG_CA_BASE64 | Optional base64 PEM of the trusted certificate chain for the selected host if needed | Render only. Keep TLS verification on |

Omit TEST_DATABASE_URL, MIGRATION_DATABASE_URL, CONFIRM_PROJECT, PRIVATE_DIR, all external provider keys and all VITE_ secrets. The [local template](.env.example) uses throwaway local credentials. Do not import it into Render. Check the exact branch, resource plan and zero total before creating. If repository access is missing, the owner must complete GitHub authentication and select this repository.

## Release checks

Run from the root in PowerShell, using the actual HTTPS origin shown by Render. The second command creates a fictional account and one vehicle, uploads a one-pixel PNG, verifies quarantine and removes that test file. The account and vehicle remain for inspection. It never logs the session or password.

```powershell
$preview = 'https://<actual-service-name>.onrender.com'
npm.cmd run verify:preview -- $preview
npm.cmd run verify:preview -- $preview --synthetic
```

Check the deployed commit and inspect the dashboard for a failed build. Allow for a cold start. Require HTTP 200 for `/live`, `/ready`, `/api/v1/session`, `/api/v1/trip/providers`, `/help` and `/trip`. Liveness alone only proves that the web process responds. Readiness queries the schema and checks the private bucket. After synthetic checks, verify the bucket and `drivedoc.cleanup` drain. Open a browser to check navigation, sign-up, logout, garage persistence across a restart, language switching, mobile layout, offline help after caching, GPS denial, manual travel tools and the scene fallback. Never call a real helpline. Confirm demo login, unreviewed downloads and live paid providers remain blocked.

If a deployment stalls, check the role suffix, pooler host, login status, exact origin, certificate chain and bucket settings. A 503 during cold start can clear after startup. Leave secrets masked. A 403 on a mutation usually requires a fresh session, exact Origin and CSRF token. A proxy must forward HTTPS. The build is independent of the database. Use manual deployments to control build minutes.

## Backups, dry run and rollback

For any future private migration, use a separate offline rehearsal target. Preserve a consistent read-only MongoDB snapshot and matching bytes. Inventory legacy uploads with `npm run inventory`. Record counts by collection, original IDs and SHA-256 checksums in a private manifest. Map users first, then vehicles and incidents, ordered messages, file ownership, case references and object IDs. Verify unique request keys, ordered timelines, references, counts and every checksum before any cutover. Quarantine all imports. Exclude old sessions and status tokens. No real user import is included in the public preview. Back up PostgreSQL and corresponding object bytes separately in encrypted storage and rehearse restoring both before accepting real data.

To roll back, suspend the new Render service or manually redeploy a known-good compatible 2.2 commit. Keep both Supabase stores intact. The 2.1 branch continues with its own original environment and MongoDB. Never point 2.1 at this schema. If replacing an environment, rotate only its credentials after verifying backups and service ownership. Avoid deleting tables, buckets, databases or the branch. The local preview can be stopped with `docker compose down` while retaining volumes.
