# Daylight release checklist

The hosted app offers private member accounts and temporary demos. Enable membership with DEMO_ONLY=0. Omit that setting or set it to 1 and redeploy to return to demo-only mode. Never discard member records on rollback.

## Before publication

- [x] Use a separate repository named welltune-daylight. Preserve the team repository.
- [x] Review only this standalone tree and its separate history. Check staged paths and the built dist directory for secrets, logs, private archives and personal data. Keep the parent workspace and its Git objects separate. Preserve the team attribution. No separate academic publication restriction was identified in the material reviewed.
- [x] Obtain explicit publication approval. Keep automatic production deployment disconnected until separately approved.
- [x] Recheck the available Hobby allowance across the account and the Starter spending limit of zero. Stop if any upgrade, payment method or trial is required. Follow [hosting requirements](hosting.md).

## Database rehearsal

Use a disposable empty MySQL-compatible Starter database with a name beginning with `wt_lab_` and only lowercase letters, digits and underscores. Use a principal restricted to that schema with table creation, index, references and DML privileges. Put DB_HOST, DB_PORT, DB_NAME, DB_USER and DB_PASS in a private file outside the repository. Use the actual TiDB Cloud DNS name and port. Run from a clean shell without overriding database environment variables.

```powershell
node --env-file="$env:TIDB_TEST_ENV" tools/parity.mjs
```

TIDB_TEST_ENV is the absolute path of that file. The command verifies the host suffix, trusted TLS, server version, database name and empty catalog before migrations. It applies migrations twice, checks index column order, rollback, prepared intervals, budget upserts, concurrent stale edits, duplicate finishes, JSON snapshots, SET NULL, cascades and rejection of orphan bookmarks. The probe leaves schema objects and synthetic seeds for inspection. Retire the disposable schema and principal after review. A failed run requires diagnosis and a fresh empty target. Never give DDL credentials to the web function. The local suite exercises this scenario on MySQL. Live Starter v8.5.3 passed. Build the client first and reserve port 4198 for the loopback demo smoke test.

## Authorized preview and promotion

1. Create a dedicated empty release database only after authorization. Use a single migration runner. Verify migration checksums and the actual index definition. Never import member or academic records.
2. Configure a separate DML user, exact HTTPS ORIGIN and a randomly generated CRON_SECRET of at least 32 characters on the server. Use isolated preview credentials and a fixed preview hostname. Keep secrets out of build-time browser variables, shell history and logs. Deploy only this tree when approved.
3. Run `node tools/smoke.mjs "$env:PREVIEW_ORIGIN" --members` with the approved exact HTTPS origin and no trailing slash. It refuses redirects. The check uses two synthetic cookie jars, one reset and one private routine. It checks readiness, membership mode and rejection of incomplete signup, secure cookie flags, persistence, cross-session denial, revocation and logout. Run it only on a target you control.
4. Check the actual API rewrites, trusted client IP, cron authorization and the next scheduled cleanup. Exercise playback, journal and narrow layout in the preview. Inspect redacted logs, quota consumption and pool occupancy. Confirm an expired session cannot re-enter. Verify no credentials or source maps in static output. Compare hosted results separately from loopback results.
5. Require explicit production approval. Set production-only secrets and canonical origin. After promotion repeat the smoke and manual journey on the canonical origin. Check no alternate alias or preview can write against production.

## Incident response and rollback

- At 70% of any free allowance review the rate of consumption and projected exhaustion. At 80% or persistent 429/503 responses pause admissions using DEMO_PAUSED=1 on an approved configuration rollout. If traffic itself is exhausting invocations, restrict or take the deployment offline at the provider. Never raise a spending limit. An app counter cannot prevent charges on a paid plan.
- On isolation failure, take the deployment offline first. Preserve sanitized diagnostics only. Revoke affected logins, rotate compromised credentials, investigate and rerun the full matrix before reopening.
- For a client or API regression, restore the last verified deployment only if its configuration, schema and access policy remain compatible. Repeat smoke tests. For a first deployment with no safe predecessor, stay offline.
- MySQL DDL can commit independently. Stop writes after interrupted migrations. Inspect schema_history and actual DDL, repair with a reviewed forward change or rehearse on a fresh schema. Never automatically undo schema changes, drop user data or silently revert membership policies. Confirm restore, deletion replay and revocation before any future member launch.

Run the [synthetic restore drill](../tools/restore-check.mjs) using node tools/restore-check.mjs with a temporary database creation principal and port 4198 free. It creates two random schemas on the configured host, restores only a generated test fixture without sessions, verifies access and deletion, and drops those schemas. Revoke the temporary principal. This is a logical recovery exercise. It does not test the provider console’s automatic backup restoration.
