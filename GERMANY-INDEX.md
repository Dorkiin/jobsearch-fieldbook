# Germany inventory

## Shared publication

The scheduled Render listings service refreshes the original sources and the Germany boards. Each adapter shares its host's queue and cooldown. Nationwide refreshes are spaced at least 40 minutes apart after success. On the shared disk, the scheduler suspends extra boards when free space falls below 230 MiB. Check disk growth daily. Existing snapshots remain readable and stale results are labelled.

The app reads /api/listings?market=de for the combined, compressed snapshot. The original /api/listings and /api/metrics keep the baseline scope for compatibility. Use /api/metrics?market=de for the full registry. Counts can differ from raw metrics because search keeps a single entry per posting URL and prefers the original board's detailed listing. An application saved in the tracker keeps its own copy.

To roll back, set MATCHMAPPE_DE_PUBLISH=0 on the listings service and restart it. For supervised testing outside the shared worker set MATCHMAPPE_DE_PUBLISH=1 and MATCHMAPPE_SCHEDULE=1. Use a separate absolute MATCHMAPPE_DB path. Leave the local pilot flags unset in production.

## Local replay and source evaluation

Use a separate local database and port. The pilot replaces the source list for this process because several nationwide boards overlap the Berlin registry. The original registry remains the default.

After checking the employer's feed terms, run from the project root in PowerShell with Node 22.23 or later in the 22 series.

```powershell
npm ci
npm run build
$env:MATCHMAPPE_DE_INDEX = '1'
$env:MATCHMAPPE_DB = Join-Path (Get-Location) 'pilot.de-index.sqlite'
$env:PORT = '4393'
node dist/server/worker.mjs due
node dist/server/main.mjs
```

Open http://127.0.0.1:4393/app and select Find jobs. In the same environment, replace the last two commands with `$env:MATCHMAPPE_SCHEDULE = '1'` followed by `node dist/server/main.mjs` to run a single supervised worker. Keep the per-host limiter active. Check `node dist/server/worker.mjs metrics` for holds and source failures.

The default pilot uses Greenhouse and Personio. Set MATCHMAPPE_DE_SUMMARIES=1 explicitly to include SmartRecruiters in an isolated test. Use the same options for the worker and the web process. Restart both to change coverage.

SmartRecruiters reads country-scoped summary pages. Job titles, locations, schedules where supplied and links support search. The employer and posting IDs identify the ad. A validated detail can supply the full posting URL. The employer page is authoritative for requirements. SmartRecruiters summaries lack duties and are excluded from both CV matchers. Select **With job description** to hide all summaries in search. Greenhouse and Personio supply job text where available. Their German country and city checks are conservative and can miss unrecognized towns.

Count distinct listing links separately from vacancies with descriptions. Equal titles at the same location can represent multiple openings. Aggregators and portfolio boards may advertise the same position under different links. The pilot stores one complete snapshot per board using the existing publication rules. Verify pagination, freshness, memory use, disk growth, source permissions and duplicate coverage before enabling a hosted release. Keep raw payloads and local SQLite files out of version control.

## Four-family inventory and backfill

The shared Germany worker enables 54 additional Personio and 42 Ashby boards in tech and analytics, store retail, food service and hotel operations. Set MATCHMAPPE_DE_FAMILIES=0 to remove these boards from the published registry. Use MATCHMAPPE_DE_FAMILIES=1 to test them in the isolated Germany pilot. German offices use country evidence or named locations, including employer-specific office labels in priority-boards.mjs. A general European remote role alone is insufficient.

The shared watch process takes up to 30 SmartRecruiters details per cycle. It uses the same host queue, Retry-After and source review holds as summary requests. Set MATCHMAPPE_DE_BACKFILL=0 to pause detail requests. For an isolated test enable MATCHMAPPE_DE_SUMMARIES=1 and MATCHMAPPE_DE_BACKFILL=1. The raw partitions stay on the worker. The API joins a validated description only to the same active summary fingerprint. Successful details are due for revalidation after seven days or on summary change. Check disk free space before expansion and watch the worker's descriptions log for attempted, saved, incomplete and failed counts. A denial pauses the employer for review. A failed board refresh retains its last snapshot with a stale marker.

Use /api/listings?market=de for verification. Exclude stale, empty and summary-only listings. Count canonical posting links and report repeated description texts separately. Detail validation requires a public, active German posting matching the summary ID, employer, title and release date. Keep the official ad URL, never the API or application endpoint. For these new records, matching requires 600 normalized characters and SmartRecruiters must include at least 150 duty characters. The existing matcher reads up to 10,000 characters per posting. This text check cannot establish eligibility.

## Coverage on active boards

The four job families share the same scope check for Personio, Ashby and the SmartRecruiters detail queue. A technical function can qualify an SAP or AI role. A tool mentioned in a sales title does not qualify it. Regional TMS store jobs use the service area named in the posting and keep one link per posting even when it covers several towns.

Compare the published German index before and after each release. Count fresh postings by canonical link, count distinct texts separately and report summaries still awaiting details. Never infer staffing headcount from either metric. A cooldown on the NVIDIA host leaves the other provider queues free to work.

## Description pilot

Generate a request plan from a fresh array of shared listing snapshots. From the project root run this in a shell with input redirection.

    node scripts/plan-descriptions.mjs < .preview/description-snapshot.json > .preview/plan.json

Only public job metadata is needed. The planner makes no network calls. It selects summaries by English and German job titles. Tech includes analytics, engineering and adjacent technical work. The other categories cover physical shops, food service and hotel operations. Academic positions and ambiguous titles stay out of the retrieval queue. Discovery and existing matchers keep their current behavior.

The initial SmartRecruiters sample caps each category independently at 40, 30, 15 and 15. Review titles before retrieval. Prefer ordinary jobs over vocational training, spread requests across employers and avoid repeated employer/title pairs without merging any vacancies. Check missing Personio text in another language on the same board by exact posting ID first.

A scheduled rollout must share the existing API host limiter and cooldown. Count only active records with matching posting ID, employer and title, and usable job text. Missing qualifications stay unknown. Keep summaries searchable when enrichment is unavailable.
