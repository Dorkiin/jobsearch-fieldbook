# Scheduled ingestion

Use Node 22.13+ on one host. Run `npm ci` and `npm run verify`. Set `MATCHMAPPE_DB` to the same persistent local path for the worker and server, outside the web root. The default is `matchmappe.sqlite` in the working directory. Node 22 prints an experimental SQLite warning.

| Command | Purpose |
| --- | --- |
| `npm run ingest -- due` | Process due boards once. Safe for a one-minute scheduler. |
| `npm run ingest -- watch` | Alternatively, poll every 30 seconds in a supervised process. |
| `npm run ingest -- once thinkcell` | Force one board, respecting active runs and Retry-After. Omit the key for all nine. |
| `npm start` | Serve the built app and `GET /api/listings` on localhost. |
| `node scripts/check-ingestion.mjs` | Check populated snapshots and simulate an outage in Chrome. |
| `npm run ingest -- metrics` | Inspect freshness, latest shortlist counts, average yield, queue and recovery maxima, requests, bytes and incidents. |
| `npm run ingest -- maintenance thinkcell 15 "Reviewed parser change"` | Log actual maintenance minutes. No entry means unknown. |
| `node src/server/worker.mjs replay 1` | Reparse a run with the current extractor, without network or publication. |

On this Windows machine use `$env:NODE_OPTIONS='--use-system-ca'` with Node 22.23 before fetching. Keep certificate verification enabled.

## What readers see

Start the worker before the server. With no configured database and no default file, the server returns 404 for listings. Static hosts returning 404 and the standalone build use the same adapters directly. A shared endpoint outage keeps the browser’s last copy. Refresh in shared mode reads published data without starting a crawl. Tracker records and CVs stay in the browser.

## Publication rules

- The registry in `src/domain/feeds.mjs` defines the allowed boards. Each API host runs one request at a time with at least 1,000 ms between starts. Personio tenant hosts share one queue. Set the interval in milliseconds per documented limit, for example `MATCHMAPPE_INTERVAL_API_SMARTRECRUITERS_COM=2000`. The source spacing and request budget also apply.
- HTTP 429 and 503 defer the whole group. Long waits release the worker. Other transient errors back off per source. Review `reviewRequired` in metrics after a denial or challenge. Verify permission and the official endpoint before resuming. Stop the scheduler, run `npm run ingest -- resume SOURCE` against the same database, then restart it. Forced refreshes respect review holds and cooldowns.
- Each source has a request budget including retries, request spacing and freshness limit in `sources`. Defaults are pilot policies, not vendor quotas. Failed transport and transient HTTP errors get up to three attempts per partition. Longer Retry-After windows persist across restarts. Invalid payloads fail the run and retry after five minutes, then back off to three hours.
- ETags allow unchanged partitions to reuse verified payloads. The next request after a 304 is unconditional, as are requests after a day. Every scan reconciles membership. Boards refresh twice daily, staggered across 03:00 and 15:00 UTC. Allow 13 hours from last success including queue time. Errors mark the source stale immediately. The Berlin 07:00 observation still requires a successful run completed between 04:00 and 06:59 local. A previous snapshot cannot stand in for that observation.
- SmartRecruiters detail requests share the list host budget. Save complete text once per listing fingerprint. Skip short, inactive, mismatched and gone results until the listing changes or reopens. Retry transient failures after 12 hours, respecting holds. Compare detailsAttempted against detailsSaved, detailsFailed, detailsIncomplete and detailsUnfinished. An unfinished detail is safe to retrieve again.
- Raw responses are stored by SHA-256 with gzip compression. Join `history.run` to `runs.id` for parser version and `raw.run` with the evidence partition URL for retrieval time and content. Bump `version` when extraction changes. A replay never closes live jobs. Review the output before using the updated parser on the next refresh.
- The employer key, requisition or canonical posting URL, and location identify a vacancy. A multi-office posting retains its office set. Variants remain in `postings`. Reused requisitions in the same location can still conflate distinct roles. No title-only matches.
- One SQLite transaction publishes each complete inventory, records observations and closes missing IDs. An unchanged active history row with null data refers to its last non-null version. Closed rows retain prior history. The Berlin shortlist is a separate projection. An unsuccessful refresh keeps the last success time and marks results stale.
- A restarted worker detects a dead local PID, marks the interrupted run and retries the board from scratch. Use the same host and PID namespace. PID reuse, multi-host failover and automated retention are outside this pilot. Monitor disk usage and back up SQLite with a consistent online backup.
- Pay evidence retains the supplied period, currency, basis and date when known. Only annual EUR ranges enter the existing pay comparison. Estimates require a source or method. No estimate provider is connected.

## Pilot on 30 December 2026

The final local scheduled scan completed nine boards in 17.4 seconds with 66 requests, 5.17 MB of response bodies and a maximum initial queue delay of 5.43 seconds. The next tick skipped all nine. Offline replay reproduced all 811 normalized records.

| Employer | Canonical | English indicated | English ad only |
| --- | ---: | ---: | ---: |
| think-cell | 12 | 0 | 0 |
| AutoScout24 | 32 | 0 | 0 |
| Planet | 115 | 0 | 8 |
| ABOUT YOU | 82 | 2 | 6 |
| Seven Senders | 10 | 3 | 0 |
| Flink | 102 | 0 | 4 |
| Scalable Capital | 109 | 10 | 15 |
| LAS Art Foundation | 2 | 0 | 0 |
| 1KOMMA5° | 347 | 9 | 6 |
| Total | 811 | 24 | 39 |

The shortlist yield was 7.8% of canonical vacancies. This measures filtering, not recall across Berlin. An earlier conditional repeat returned five 304s and 0.98 MB with zero changed vacancies. The first development run failed TLS on every board. After enabling Windows system trust, all nine recovered within 10–23 seconds of their recorded failures during a forced retry. Scheduled outage recovery, sustained freshness and maintenance effort need longer observation.

The current Render static site cannot run this worker or persist SQLite. Production requires a persistent host with a scheduler and the shared read endpoint.
