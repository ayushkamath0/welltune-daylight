# WellTune hosted release verification

[Public demo](https://welltune-daylight.vercel.app) · [Original demo commit](https://github.com/ayushkamath0/welltune-daylight/commit/337260c) · [Successful CI run](https://github.com/ayushkamath0/welltune-daylight/actions/runs/51850381206)

## Member release

[Live application source](https://github.com/ayushkamath0/welltune-daylight/commit/5a73db0) · [GitHub Actions](https://github.com/ayushkamath0/welltune-daylight/actions/runs/51875661296) · [Hosted browser results](../evidence/hosted-members.json)

A synthetic account in Chrome at 390 px completed signup, preference persistence across sign-out and reload, recovery, revocation of a second session, account deletion and rejection of subsequent login. An initial check read the submitted recovery field before the response rendered. Waiting for the replacement read-only field confirmed rotation. The first smoke assertion immediately after deployment failed without a recorded cause. Retesting the canonical URL passed, including isolation and reset. The member-enabled welcome screen and demo journey passed in all four browsers with zero violations in seven targeted Chrome axe scans.

Public membership is controlled by DEMO_ONLY=0. [36 local checks](../evidence/member-tests.txt) and [member-mode browser evidence](../evidence/member-browser.json) cover signup, persistence, recovery, session revocation and the demo. The synthetic TiDB logical restore rehearsal passed on clean schemas after the HTTP driver was corrected to close connections between fixture servers. The earlier demo-only evidence below is retained for comparison. Use --members for the current browser and smoke commands.

## Original demo release

The production build uses Node.js 24 on Vercel Hobby in Northern Virginia with the API and browser on the same origin. Data lives in a dedicated MySQL-compatible TiDB Cloud Starter v8.5.3 instance in the same region. All test records were synthetic. No academic records were migrated.

The [initial CI attempt](https://github.com/ayushkamath0/welltune-daylight/actions/runs/51845914017) failed while initializing a second MySQL data directory. The corrected workflow uses the disposable Ubuntu runner’s MySQL service. The production build and all 34 Node checks passed. GitHub Actions has no production database credentials. Publishing to GitHub does not trigger an automatic deployment.

## Database and API

| Check | Observed result |
|---|---|
| [Live database rehearsal](../tools/parity.mjs) | Both migrations replayed cleanly. Verified the four weekly index columns in order. Eight reads used at most two connection IDs. |
| Transaction and foreign-key behavior | Verified explicit rollback, one accepted edit and one stale conflict, matching completion retries, original JSON steps, nullable source pointer, dependent deletions and rejection of an orphan bookmark. |
| Credentials | Production grants limited to SELECT, INSERT, UPDATE and DELETE on the release schema. The temporary migration administrator and test schema were retired. All eight production variables were marked sensitive. |
| [Public smoke test](../tools/smoke.mjs) | Readiness, registration refusal, HTTPS cookie policy and no-store responses passed. Two independent sessions saw separate state. The second visitor received 404 for the first visitor’s private routine. Reset invalidated the original cookie and preserved the other session. Both visitors signed out. |
| Rate limit and expiration | Observed 2,700 seconds to expiry. Advanced only the probe’s request counter to its cap and observed 429 with Retry-After. Advanced only that guest’s deadline and observed 401. This checks enforcement without a 45-minute wall-clock wait. |
| Maintenance | Vercel reported an enabled daily schedule at 04 UTC. Anonymous cleanup returned 404. Authenticated invocation returned 200. The expired guest, login, practices and bookmarks were absent afterward. The first automatic delivery was not observed during validation. |
| Publication | Signed-out Chrome received HTTP 200 from GitHub and loaded the workflow badge, four screenshots and two diagram frames. The README and About links lead to the public demo. All 17 external documentation destinations checked returned 200. |
| Static content | All ten public assets matched the local build and contained no tested database or cron secrets. Private configuration, Git metadata, backend source and raw evidence paths returned 404 on the application host. |

## Hosted browser journeys

The [first pass](../evidence/hosted-browser-first.json) recorded a timing failure in Chrome and WebKit. The driver waited a fixed time after requesting playback, which included network and database time. It now waits for a rendered countdown tick before pausing. There was no application change.

The [rerun](../evidence/hosted-browser.json) passed in Chrome, Edge, Firefox and WebKit. The journey covers keyboard activation, plan persistence across reload, creation and editing, pause and resume, step navigation, check-in, journal, reset and exit. A separate public API check verified the saved title and both ordered steps after editing and deleting the source routine. Desktop, 390 px and 320 px viewport checks found no horizontal overflow. Seven Chrome axe scans reported no violations. These checks do not certify accessibility, physical mobile behavior or native Safari.

To repeat, set WT_HOSTED_ORIGIN to the exact production origin in the shell and run **node tools/browser.mjs**. The suite creates and resets four demos. Allow an admission window between runs and preserve prior results before repeating.

## Limits and recovery

The database reported a monthly spending limit of $0. Vercel confirmed Hobby and the basic build machine. No payment method, paid upgrade or custom domain was added. The account-level usage view is delayed and shared with other projects. The team usage snapshot showed 184 of one million function invocations, 0.65 GB of 100 GB data transfer, under 0.01 of four CPU hours and 0.01 of 360 GB-hours of provisioned memory. Exact monthly TiDB RU usage was not collected. SQL storage estimates are not billing records. See [free-tier operating limits](hosting.md).

Use the [release runbook](release.md) before any subsequent deployment. The first release has no earlier known-good production version. If it fails, take it offline or restore a reviewed build from the application commit after checking schema compatibility. Avoid automatic rollback of database migrations. Create a temporary DDL principal only for migration work and revoke it afterward.

Docker Compose configuration was validated. Docker runtime execution remains unverified. The [performance evidence](benchmarks.md) measures loopback MySQL. The hosted checks establish functional behavior only.
