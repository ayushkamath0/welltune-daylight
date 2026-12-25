# Daylight release checklist

The candidate contains the complete application. The public policy is an isolated fictional demo. Member authentication, preferences, sharing and deletion are available on the local HTTP configuration. The server forces demo mode whenever the origin is HTTPS or Vercel is detected. There is no registration switch for public use.

## Before publication

- [ ] Resolve the existing GitHub repository name collision without replacing anyone’s work. Use a vacant namespace or separately approve a different repository name. Never push over the academic history.
- [ ] Review only this standalone tree and its single new history. Check staged paths and the built dist directory for secrets, logs, private archives and personal data. Keep the parent workspace and its Git objects separate. Preserve the team attribution. No separate academic publication restriction was identified in the material reviewed.
- [ ] Obtain explicit publication approval. Keep automatic production deployment disconnected until separately approved.
- [ ] Recheck the available Hobby allowance across the account and the Starter spending limit of zero. Stop if any upgrade, payment method or trial is required. Follow [hosting requirements](hosting.md).

## Database rehearsal

Use a disposable empty MySQL-compatible Starter database with a name beginning with `wt_lab_` and only lowercase letters, digits and underscores. Use a principal restricted to that schema with table creation, index, references and DML privileges. Put DB_HOST, DB_PORT, DB_NAME, DB_USER and DB_PASS in a private file outside the repository. Use the actual TiDB Cloud DNS name and port. Run from a clean shell without overriding database environment variables.

```powershell
node --env-file="$env:TIDB_TEST_ENV" tools/parity.mjs
```

TIDB_TEST_ENV is the absolute path of that file. The command verifies the host suffix, trusted TLS, server version, database name and empty catalog before migrations. It applies migrations twice, checks index column order, rollback, prepared intervals, budget upserts, concurrent stale edits, duplicate finishes, JSON snapshots, SET NULL, cascades and rejection of orphan bookmarks. The probe leaves schema objects and synthetic seeds for inspection. Retire the disposable schema and principal after review. A failed run requires diagnosis and a fresh empty target. Never give DDL credentials to the web function. The local suite exercises this scenario on MySQL. A live Starter pass is pending.

## Authorized preview and promotion

1. Create a dedicated empty release database only after authorization. Use a single migration runner. Verify migration checksums and the actual index definition. Never import member or academic records.
2. Configure a separate DML user, exact HTTPS ORIGIN and a randomly generated CRON_SECRET of at least 32 characters on the server. Use isolated preview credentials and a fixed preview hostname. Keep secrets out of build-time browser variables, shell history and logs. Deploy only this tree when approved.
3. Run `node tools/smoke.mjs "$env:PREVIEW_ORIGIN"` with the approved exact HTTPS origin and no trailing slash. It refuses redirects. The check uses two synthetic cookie jars, one reset and one private routine. It checks readiness, registration refusal, secure cookie flags, persistence, cross-session denial, revocation and logout. Run it only on a target you control.
4. Check the actual API rewrites, trusted client IP, cron authorization and the next scheduled cleanup. Exercise playback, journal and narrow layout in the preview. Inspect redacted logs, quota consumption and pool occupancy. Confirm an expired session cannot re-enter. Verify no credentials or source maps in static output. Compare hosted results separately from loopback results.
5. Require explicit production approval. Set production-only secrets and canonical origin. After promotion repeat the smoke and manual journey on the canonical origin. Check no alternate alias or preview can write against production.

## Incident response and rollback

- At 70% of any free allowance review the rate of consumption and projected exhaustion. At 80% or persistent 429/503 responses pause admissions using DEMO_PAUSED=1 on an approved configuration rollout. If traffic itself is exhausting invocations, restrict or take the deployment offline at the provider. Never raise a spending limit. An app counter cannot prevent charges on a paid plan.
- On isolation failure, take the deployment offline first. Preserve sanitized diagnostics only. Revoke affected logins, rotate compromised credentials, investigate and rerun the full matrix before reopening.
- For a client or API regression, restore the last verified deployment only if its configuration, schema and demo-only policy remain compatible. Repeat smoke tests. For a first deployment with no safe predecessor, stay offline.
- MySQL DDL can commit independently. Stop writes after interrupted migrations. Inspect schema_history and actual DDL, repair with a reviewed forward change or rehearse on a fresh schema. Never automatically undo schema changes, drop user data or roll back to a member-enabled release. Confirm restore, deletion replay and revocation before any future member launch.

Public member launch separately requires account recovery, verified backup restoration and deletion handling, distributed abuse protection, privacy and retention review and a fresh security assessment.
