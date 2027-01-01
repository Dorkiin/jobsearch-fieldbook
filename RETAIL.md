# Store jobs

Use Find jobs → Sector → All store roles. Search accepts a title, brand, parent or location. Check the original language notes. The language filter is a screening hint. A German requirement can coexist with an English requirement.

## Running locally

Use Node 22.13+ and npm ci. Set MATCHMAPPE_DB to an absolute SQLite path outside the web root and MATCHMAPPE_SCHEDULE to 1. Run npm run dev. The server and scheduler must share the same disk and PID namespace. One worker owns the schedule. The shared website reads /api/listings. The existing static site cannot run this schedule or fetch the 1913 Group HTML adapter directly.

Set MATCHMAPPE_STAGING_URL to the server origin without a trailing slash. Run node scripts/staging-report.mjs for counts and npm run verify:retail for the browser checks. The latter requires live public postings, including a flaconi fragrance advisor role. Only fictional answers reach offline employer controls.

## Scope

- SmartRecruiters returns Berlin results for JYSK, H&M Group and SMCP. One group search covers the brands in its feed. Do not equate an empty group result with no openings elsewhere.
- Closed uses German Personio XML. flaconi uses Greenhouse and supplies a beauty retail rehearsal.
- The 1913 Group search uses its public SuccessFactors result count and posting microdata. Multiple pages, unverified zero counts or changed markup retain the last good results. Review that adapter before scaling.
- Use distinct registry keys for different scoped searches. Keep market scope stable under each key to avoid false closures. Only employer-posted roles are indexed. Roles with store duties and secondary stock work qualify.
- Preview supports Greenhouse. All actual applications require an employer-site handoff. No external submission is enabled.

The original nine feeds retain their shortlist rules. Both public site addresses read the existing ingestion service on entry to Find jobs and on Refresh. Deploy the worker first. Keep its disk and scheduler running even though the service name includes staging. If it is unavailable, the public sites retain cached listings marked stale. Standalone files still use direct feeds and lack SuccessFactors coverage.
