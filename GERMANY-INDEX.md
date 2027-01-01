# Germany search pilot

Use a separate local database and port. The pilot replaces the source list for this process because several nationwide boards overlap the Berlin registry. The original registry remains the default.

After checking the employer's feed terms, run from the project root in PowerShell with Node 22.23 or later in the 22 series.

```powershell
npm ci
npm run build
$env:FIELDBOOK_DE_INDEX = '1'
$env:FIELDBOOK_DB = Join-Path (Get-Location) 'pilot.de-index.sqlite'
$env:PORT = '4393'
node dist/server/worker.mjs due
node dist/server/main.mjs
```

Open http://127.0.0.1:4393/app and select Find jobs. In the same environment, replace the last two commands with `$env:FIELDBOOK_SCHEDULE = '1'` followed by `node dist/server/main.mjs` to run a single supervised worker. Keep the per-host limiter active. Check `node dist/server/worker.mjs metrics` for holds and source failures.

The default pilot uses Greenhouse and Personio. Set FIELDBOOK_DE_SUMMARIES=1 explicitly for internal SmartRecruiters evaluation after source review. Use the same options for the worker and the web process. Restart both to change coverage.

SmartRecruiters reads country-scoped summary pages. Job titles, locations, schedules where supplied and links support search. Direct URLs are derived from employer and posting IDs. The employer page is authoritative for requirements. SmartRecruiters summaries lack duties and are excluded from both CV matchers. Select **With job description** to hide all summaries in search. Greenhouse and Personio supply job text where available. Their German country and city checks are conservative and can miss unrecognized towns.

Count distinct listing links separately from vacancies with descriptions. Equal titles at the same location can represent multiple openings. Aggregators and portfolio boards may advertise the same position under different links. The pilot stores one complete snapshot per board using the existing publication rules. Verify pagination, freshness, memory use, disk growth, source permissions and duplicate coverage before enabling a hosted release. Keep raw payloads and local SQLite files out of version control.
