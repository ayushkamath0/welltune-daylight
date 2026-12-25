# Local engineering measurements

25 December 2026 · Windows · Intel Core i7-1255U · about 16 GiB RAM · Node 24.13.0 · MySQL Community 9.5.0 · mysql2 3.27.0 · Express 5.3.0. All tests used loopback and synthetic accounts. Performance experiments ran locally. Hosted compatibility was checked separately.

[Raw samples and plans](../evidence/bench.json) · [Benchmark source](../tools/bench.mjs) · [Node tests](../evidence/tests.txt) · [Browser results](../evidence/browser.json) · [Bundle inventory](../evidence/assets.json)

## Release reproduction

A fresh database on the same machine reproduced the query result. The original measurements below are retained separately. The [new raw run](../evidence/reproduction.json) includes both EXPLAIN plans, warm-ups and every measured sample. With the same 196 rows in identical order, median trial p95 moved from **339.860 ms to 29.773 ms** (91.2% lower). Baseline trial p95 ranged from 243.812 to 608.187 ms and indexed from 11.515 to 36.663 ms. The optimizer again chose the reverse composite range scan. Machine load was uncontrolled. The two runs support the direction and approximate magnitude for this fixture. They cannot predict hosted performance.

The local member-enabled harness measured median trial HTTP p95 at 17.562 ms with one client and 65.583 ms with five. Corresponding median throughput was 89 and 89 requests/s. All ten concurrent finish requests succeeded with five stored completions in 274.33 ms. These HTTP trials exclude the extra public admission counters. No hosted throughput claim follows.

The [release asset inventory](../evidence/release-assets.json) records 168,656 raw JavaScript bytes and 54,557 gzip bytes. The [first demo-only browser pass](../evidence/release-browser-first.json) recorded median Chrome loadEventEnd of 245.8 ms and median observed button availability of 546.5 ms. The second run with the shared request cap enabled recorded medians of 73.9 ms and 184.1 ms respectively. Both demo runs passed all four engines and seven Chrome scans. The difference between runs is not attributable to a specific change. See [final browser observations](../evidence/release-browser.json) and [34 passing Node checks](../evidence/final-tests.txt), including the loopback smoke rehearsal, public policy, cleanup, throttling and the MySQL rehearsal of the TiDB scenario. Run the member browser path separately with **node tools/browser.mjs --members**. Automated viewport, keyboard and axe checks have the limitations described below.

## Original MVP measurements

### Indexed weekly history

The service filters by account, then a half-open seven-day range, and sorts by day, completion time and ID descending. A single-column account index retrieves unrelated days and leaves the database to sort the surviving rows. Migration 2 adds `weekly_history(account_id, local_day, finished_at, id)` to support ordered retrieval over the filtered date range.

The deterministic fixture adds 1,000 synthetic accounts, 10,000 routines, 50,000 ordered steps and 100,000 practice snapshots to the starter catalog. The frequent user owns 5,000 rows, distributed over 180 days. The query for February 2–8 returned 196 rows. The harness checks deep equality including order. ANALYZE TABLE refreshes statistics. Baseline uses IGNORE INDEX for the new index on the same database. Candidate uses the optimizer’s normal choice. This controls for dataset drift and tests a read plan, not the complete lifecycle cost of migration.

| Query | Median trial p50 | Median trial p95 | Range of p95 |
|---|---:|---:|---:|
| Account index and separate sort | 82.661 ms | 91.209 ms | 57.400–109.078 ms |
| Composite reverse range scan | 7.868 ms | 9.141 ms | 4.343–10.846 ms |

Each variant ran one warm-up trial then five alternating-order trials of 20 serial prepared reads. Times include MySQL round-trip and decoding full JSON snapshots. The plans in the JSON record the index and sort change. This improvement is specific to this large history and date selectivity. Write amplification, extra index storage, different cardinalities, cold disk and hosted latency were not measured. The extreme variation in the final trial argues for retaining the full series.

## HTTP and concurrency

The same harness starts five independent guest sessions. Timed GET requests pass through Express, session lookup, object authorization, the transactional routine and step reads and JSON parsing. The fixed routine has three steps. One 25-request warm-up per concurrency setting precedes five alternating-order 25-request trials per setting. The driver measures from dispatch to parsed response using performance.now and checks the step count. Each group has 125 measured samples. The raw file contains sorted durations, elapsed times and nearest-rank p50, p95 and p99 by trial. Trial −1 is warm-up.

| In flight | Median trial p50 | Median trial p95 | p95 range | Median successful requests/s |
|---|---:|---:|---:|---:|
| 1 | 3.701 ms | 4.908 ms | 4.749–6.318 ms | 265 |
| 5 | 9.176 ms | 14.619 ms | 9.344–26.954 ms | 503 |

The driver and API share one process. These are short warm-cache bursts, each well under a second. They do not establish sustained throughput, maximum users or Internet performance. The p99 for such small samples is simply the maximum. Prefer the SQL result for a portfolio claim.

The write experiment issued ten concurrent finish requests, two identical requests for each of five practice IDs. All ten returned 200 and exactly five finalized records were found. Batch time was 143.84 ms. A separate concurrent edit regression requires one success and one stale-revision conflict. Transaction rollback, step ordering, unique positions, logout, expired sessions, access to private and nested resources, guest replacement and survivor history are checked by the integration suite.

## Frontend and accessibility

The production build ran strict TypeScript first. Node gzip level 6 measured 168,450 JavaScript bytes raw and 54,479 compressed, plus 13,757 CSS bytes raw and 4,216 compressed. The [inventory](../evidence/assets.json) includes all six static covers, mark and HTML. These are compressed-size estimates. The local Express server does not automatically transmit those gzip files.

Chrome opened a new browser context per sample on a warm local server, with one warm-up then five samples. Final median navigation loadEventEnd was **771.7 ms**. Median time to the visible Try the demo button was **1,401.3 ms**, range **671.1–1,709.1 ms**. The latter includes Playwright observation overhead. An [earlier successful run](../evidence/browser-pass.json) was substantially faster. The runs had uncontrolled machine load and slightly different builds. No causal comparison or field Web Vitals claim is justified.

[Browser script](../tools/browser.mjs) exercised Chrome 159.0.8154.113, Edge 159.0.4402.78, Playwright Firefox 162.0.1 and Playwright WebKit 27.2. All four passed keyboard activation, guest creation, preference persistence, authoring and editing two steps, pause timing, resume, step navigation, reflection, journal, reset, Escape and demo exit. Chrome additionally tested member registration, authoring, bookmarks across sign-out and login, and deletion. A viewport check compared document width to viewport width at desktop, 390 px and 320 px.

Chrome axe-core 4.14.1 reported no violations with WCAG 2.0/2.1/2.2 A and AA tags selected by the script on seven states covering welcome, desktop Today, mobile Today, editor, paused player, journal and narrow Today. This does not establish WCAG compliance. No physical handset, real Safari, touch ergonomics, assistive technology, zoom, all contrast combinations or full keyboard traversal was certified.

## Reproduction and failures

From the Daylight root follow the [setup](../README.md), run `npm run verify`, `node tools/size.mjs` and `npm run bench` separately. Do not run two lab processes on port 4197. Tests and benchmarks create random isolated schemas and remove them at completion. Use the same lockfile, data distribution and machine settings. Back up prior evidence before rerunning.

- The original type check caught an omitted curated flag in the Routine type. The first benchmark script had an extra closing brace and produced no timings. Both were corrected before the recorded runs.
- The [first browser run](../evidence/browser-initial.json) used an exact text selector that included nested instruction text. It timed out across engines. The corrected check waits for a rendered second step. The [retry](../evidence/browser-retry.json) also captured a Firefox launch crash under sandbox restrictions. With access to installed browser runtimes the [final run](../evidence/browser.json) passed all four.
- The first 21-test [baseline](../evidence/initial.txt) was expanded to [31 reported passes](../evidence/tests.txt), including two parent tests. No skipped or failed tests in the final run. Docker Compose validation covered configuration only. These original MVP runs excluded containers and TiDB. The later release passed the live Starter rehearsal.
