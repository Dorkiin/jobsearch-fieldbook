# Germany discovery

Amazon Jobs and NVIDIA Careers use the shared scheduler. Start with `npm run build`, set `MATCHMAPPE_DB` to an absolute SQLite path outside the web root and `MATCHMAPPE_SCHEDULE=1`, then run `node dist/server/main.mjs`. Standalone files cannot query these two boards directly.

In Find jobs, search **electrical engineering** or **Elektrotechnik**. This expands to related disciplines in titles, requirements and posting text. A degree mentioned as one acceptable qualification can match. Use **Students first** or narrow **All filters → Student opportunities**. Working hours remain independent.

Amazon uses the DEU country filter and 100-result pages. NVIDIA Careers uses ten-result Germany search pages and one detail per listing. Check that the Workday link names the same requisition. The public listing can outlive the application form, so Matchmappe flags the route as unverified. Older Workday snapshots remain replayable. Check country scope, counts and official links after provider changes. Incomplete pages, duplicate records or invalid NVIDIA details keep the previous snapshot stale. Monitor `/api/metrics` for retries, disk growth and the time taken by sequential detail requests.

For local verification, set `MATCHMAPPE_STAGING_URL` to the worker origin and run `node scripts/check-ingestion.mjs`. The two boards have offline regression fixtures in `tests/germany.test.mjs`. The 31 December reference set was Amazon 10492700, 10615428, 10631868 and NVIDIA JR2030593, JR2030743. Vacancies can close, so these IDs are not CI requirements.
