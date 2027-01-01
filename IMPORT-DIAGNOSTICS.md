# CV import diagnostics

Copy diagnostics is available after a failed import. It copies a versioned category, coarse input type and duration bucket. The user can inspect it first. Clipboard history and any destination they choose are outside Matchmappe. It never includes the filename, document, exception, IP address, user agent or device identifiers.

## Automatic reporting

Hosted builds and the Node collector both require FIELDBOOK_IMPORT_COUNTS=approved. The default is off. Standalone HTML and synthetic fixtures do not report. The import dialog explains the purpose and offers an opt-out for that dialog before file selection. No preference cookie or tracking identifier is created.

An enabled browser sends one byte from the fixed list in src/domain/diagnostics.mjs to POST /api/import-failures on the existing listings service. Keep the v1 byte order stable. No credentials, referrer, URL parameters, user text, free-form messages, timestamps or individual event logs. Clipboard access requires a user action. Import never waits for the report. Cancelled or successful imports do not generate events. The app cannot detect silent browser picker suppression or a tab killed by the OS.

Check the server for cvImportFailures. Each running process emits at most one aggregate every 24 hours, for categories with five or more failures in that window. Smaller counts are discarded. Restarts clear pending counts. These are attempts, including retries, and cannot measure individual users or failure rates. Reports can be spoofed. Treat them as troubleshooting signals.

## Before enabling

- Verify that the exact collector is authorized for production. Review the processor agreement, location, data transfers, access, retention and deletion for the host, proxy and any log drains. Confirm with synthetic traffic that access logs, tracing, error reporting and infrastructure logs do not record personal data for this route, including IPs, cookies, user agents or query strings. The connection itself exposes network metadata even when the application discards it.
- Record the lawful basis and publish the processing notice before collection. If relying on consent, require affirmative opt-in before enabling automatic reports. A preselected checkbox is an opt-out. Check the applicable device access rules. Suppression alone does not establish legal anonymity.
- Restrict log access to maintainers, set a short retention period (recommended maximum 30 days), and verify purge settings. Disable the collector first to stop counting, then rebuild the client without the flag.
- For other diagnostics, add a separate fixed event vocabulary, minimize at source, and test the byte-level payload and logs with synthetic identifiers. Never add a generic exception, request body, stack trace or arbitrary metadata to this endpoint.
