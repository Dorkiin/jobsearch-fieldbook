# Import diagnostics

The optional checkbox in Import CV starts unchecked on matchmappe.de and jobsearch-fieldbook.onrender.com. Consent covers new imports in that dialog only. Unchecking stops future reports, including the pending result. No cookie, identifier or preference is stored. Copy diagnostics remains local unless the candidate shares it.

POST /api/import-counts goes to the existing Frankfurt listings service. Six enum bytes encode reader release, start or outcome, format, browser family, mobile/desktop and processing duration. See src/domain/diagnostics.mjs for the complete vocabulary. Never reuse indices. Bump the reader version when extraction changes. No credentials, referrer, filename, CV, raw error or candidate ID. Normal network headers and addresses reach the host.

One attempt starts when reading a file or mapping pasted text. Success requires a confirmed local save. A parser or save error ends that attempt. Processing time excludes candidate review. Cancellations, withdrawal, network loss and rate limits can leave unmatched starts. Reports can be spoofed. These are counts, not unique candidates or a complete conversion funnel.

## Operations

On the scheduled host use a read-only SQLite connection to the file at FIELDBOOK_DB with .imports.sqlite appended. There is no public read route. For example

```sql
SELECT day,version,outcome,format,browser,device,duration,total
FROM import_counts ORDER BY day DESC, total DESC;
```

Rows expire after 14 UTC calendar days including today. Cleanup runs on startup and every minute. This applies to the active database. Hosting logs and disk snapshots have separate lifetimes. No event log or report retry queue. Check for cleanup errors after restarts. Set FIELDBOOK_IMPORT_COUNTS=off on the static build to hide the toggle. For an emergency backend stop, disable the POST route while keeping cleanup running.

Test with fictional files only. Run npm run verify and npm run verify:browser. Confirm the production POST returns 204 only after incrementing, malformed packets fail, and no diagnostic payloads appear in hosting logs.
