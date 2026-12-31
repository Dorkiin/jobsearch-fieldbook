# Internal synthetic test only

The staging notice lives in src/web/stage.html. Keep [Controller name], [Public address] and [Monitored privacy email] unset in public source. No external invitations or real candidate data. The test service runs the Fieldbook workspace and file importer on a separate origin with feeds disabled.

## Data flow and deletion

* Render hosts the password-protected test in Frankfurt. Connection and authentication metadata may be processed by the host. The app logs response codes, never the request body or authorization header. No analytics, candidate database or employer submission.
* The session holds both workspaces, including original text, drafts and recovery copies. Erase clears this tab's session storage and the origin's local storage, then reloads. Use separate browser profiles for testers. Duplicated tabs may inherit state. Clear each tab, close the browser to end cached HTTP authentication and remove any independent copies. Erase cannot clear provider logs or browser backups.
* Decline and edit locally or expressly request a suggestion. The browser sends consent and one of two fixture IDs. Only four server-defined fictional spans and classification instructions go to Mistral Small 4 via the regional stateless chat API. No file, contact details or edits. The candidate must review before saving. Errors leave a manual draft. No other AI route.

## Contract review and release blocks

* [Mistral ZDR](https://docs.mistral.ai/admin/monitor-comply/zero-data-retention) and training exclusion are separate. Studio showed ZDR enabled, training and Labs off at verification. Recheck the key's organization and these settings after changes. No runtime attestation. Do not enable tracing, files, stateful calls or previews.
* [Regional inference](https://docs.mistral.ai/inference/regional-inference) covers EU/EFTA sites. EEA processing is acceptable in principle. Switzerland is outside the EEA. Account, billing, usage and access metadata can follow other routes. Obtain written confirmation of countries, IP and identifier handling, exceptions to deletion, support access and retention before real use.
* [Mistral's register](https://trust.mistral.ai/subprocessors) includes European compute providers, worldwide Cloudflare routing and security providers with US operations. A listing does not establish access to prompts. Confirm which entities see plaintext or identifiers. Verify [DPA](https://legal.mistral.ai/terms/data-processing-addendum/) applicability, deletion terms and safeguards for each transfer including remote access. Subscribe to change notices and assign an owner for the ten-day objection window.
* Verify [Render's DPA](https://render.com/dpa), applicable subprocessors, edge locations, support access, log fields, backups and deletion. [Dashboard retention](https://render.com/docs/logging) depends on workspace plan (7/14/30 days). This does not establish the retention of internal metadata. Request logs could not be verified. Obtain evidence before opening access.
* Before external use, confirm the operator and publish working contact details. Document each purpose, lawful basis and actual retention deadline. Assess legitimate interests for access security, necessity of requested device storage, separate revocable consent for any future AI use, sensitive-data exclusion and DPIA need. Document safeguards and how to obtain copies. Include rights, withdrawal, complaints, optionality and consequences in the final [Article 13 notice](https://eur-lex.europa.eu/eli/reg/2016/679/oj/eng). Record signed or applicable processor terms and legal review. Repeat tests on the intended release origin. These are open gates.

## Controls

Use My CV → Import CV → Try Robin Example or Try Lina Sample. Files and pasted text run through the local parser too. Only complete text matching an approved fixture can show the Mistral preview. The server independently accepts only two literal messages and reconstructs the excerpt from its own samples. Review the four spans and opt in once. Manual edits remove the offer.

The server reserves up to four attempts per rolling 24 hours per running process, at least 15 seconds apart, before network I/O. Failed requests count. Each uses a fixed prompt and at most 256 output tokens. No retries. Redeploys and restarts reset this guard. This is not a durable billing cap. Before expanding, require persistent metering or a provider limit. Token counts are recorded locally when available. Unknown bills remain unknown.

## Recheck

Use a private environment with STAGE_PASSWORD set from Render. Wait 15 seconds without other testers. The live test uses one billable fictional inference and intentionally triggers the single-process throttle immediately afterwards. Run from the repository root with Chrome installed.

```sh
node --input-type=module -e "import {check} from './scripts/check-synthetic.mjs'; await check('https://fieldbook-synthetic-eu.onrender.com',process.env.STAGE_PASSWORD,true)"
```

Run `npm run verify:browser` after building to exercise disabled mode locally without a provider key. Check for 401 without authentication, consent, validated 200, manual recovery on 429, review, persistence, isolated contexts and deletion including a seeded recovery copy. Inspect app, build and request logs for fixture markers without exporting raw logs. To stop inference, set FIELDBOOK_SYNTHETIC_AI to disabled in Render, redeploy and repeat with false for two 503 responses. Keep FIELDBOOK_STAGE=synthetic and the password guard in place.
## Release check

After each production deployment fetch main and merge the live production revision into staging/mistral-synthetic. Run node scripts/check-parity.mjs on the merge commit and run npm run verify and npm run verify:browser before triggering the restricted Render service. Staging pushes run a parity check against main. Production releases still require a sync. Verify the live revision and authenticated UI after deployment.

## Bullet preview

Open Tracker, choose Explore an example, open Analytics Engineer and select Tailor CV. In an empty draft select Optimise a bullet with Mistral. Pick a fictional achievement and review the exact two clauses and focus. Consent and request a preview. The server accepts only sql01 or art02, renders approved clauses in the proposed order and rejects free text. Read the proposal, tick approval and apply it to the draft. An edited draft needs manual review. The importer and bullet endpoint share the test allowance.