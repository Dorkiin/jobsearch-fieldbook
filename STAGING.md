# Matchmappe staging

Use one Render service and one disk. Node runs HTTP and the scheduler in the same process. The SQLite database and scheduler lock belong under /var/data, outside the served files. Keep automatic deploys off. Do not run a second scheduler or copy an open database file.

## Verify

Use Node 22.13+ and Chrome. Set `MATCHMAPPE_STAGING_URL` to the staging origin without a trailing slash. On Windows with Node 22.23 and an enterprise trust store set `NODE_OPTIONS=--use-system-ca`.

1. Run `npm ci` and `npm run verify`. Run `npm run verify:browser` and `npm run verify:webkit` for local browser regression checks.
2. Run `node scripts/staging-report.mjs > baseline.json` outside version control. Check for nine sources, no issues and a publication for each board.
3. Run `node scripts/check-ingestion.mjs`. This uses a fresh Chrome context, reads the actual search results, checks Refresh, intercepts 503 and 404 locally, then restores access. Compare request counts before and after. A scheduler tick may coincide with the test. Check run timestamps before attributing network activity.
4. Save a second report after at least 24 hours. Compare cumulative counters, source ages, maximum intervals between successes, queue delay, recovery time and database footprint. Inspect Render logs for restarts, errors and replayVerified events. Verify each board completed multiple times. A successful health check only means SQLite and HTTP respond.

## Respond

Save a report at the start and end of the 24-hour validation and check hourly. Use counter differences for each host and board. Divide throttled requests (429 and 503 with Retry-After) by requests and failed refreshes by completed plus failed refreshes. Report interruptions separately. Empty denominators mean unknown. Investigate sustained rates over 1% and 5% respectively using run logs, review flags, last success and recovery times. Respect holds. Consider permitted feeds or managed retrieval only after 48 hours of continued relevant coverage loss.

- A stale board keeps its last publication. Check source key, last success, attempts, failures, next due and logs. Honor Retry-After. Never clear the database to force a scan.
- If the service stops, Render restarts the process. The exclusive SQLite scheduler lock is released on exit. On startup the next owner records unfinished runs as interrupted, keeps published rows and respects cooldowns. Compare publication times and counts after restart.
- For a parser issue, run `node dist/server/worker.mjs replay RUN_ID` in the service shell. Review locally. Replay never publishes. Record actual maintenance in that shell with `node dist/server/worker.mjs maintenance SOURCE MINUTES "reason"`. Missing time stays unknown.
- Investigate if any success gap exceeds the source freshness target, a source remains in progress across multiple checks or the disk exceeds 70% capacity. Check the Render disk graph too. File footprint includes SQLite WAL and shared memory, so compare similar checkpoints. Do not extrapolate storage from HTTP bytes.
- The metrics endpoint exposes aggregate counts and timestamps only. Counters start with this database. A missing recovery time means no measured recovery. Bytes count decoded response bodies. Yield is the share of canonical vacancies that meet the Berlin filters, including uncertain English postings.

## Cutover requires separate approval

Keep the existing static URL. Changing the origin would isolate existing localStorage. For production, provision a separate persistent service only after cost approval. Use an empty database or a verified SQLite online backup. Never transfer browser profiles. Validate the API and refresh paths on the new service first.

On the existing static origin, deploy a build explicitly configured to read the approved production API over HTTPS, with an exact-origin CORS allowlist, shared-mode marker and static asset policy. This cross-origin configuration is a future change. Alternatively use same-origin reverse proxy routing if available. Keep all existing storage keys. Confirm a test profile and saved application survive reload on the original origin. Keep the prior static build for rollback. Revert routing and static assets if needed, retaining the database and browser data. Never redirect candidates to the staging hostname.
