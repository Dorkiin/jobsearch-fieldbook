# Matchmappe | Application pilot, 30 December 2026

This supersedes earlier MVP notes. Measure qualified applications per candidate-hour. Track interviews per candidate-hour and willingness to pay separately. Neither outcome is established.

## Replay three Greenhouse questionnaires

Run `npm run demo:boards -- --refresh` with Node 22.13+ and Chrome after installing dependencies. This reads three public vacancy descriptions and forms, then runs the candidate workflow offline. Repeat with `npm run demo:boards` using the saved `dist/snapshots.json`. Changes to the expected question sets may require fixture review.

The scripted candidate imports one fictional PDF and selects one experience bullet per vacancy. Review compares selected posting terms only. Each approval covers the exact employer, job, answers, CV and letter. Playwright attaches two text files to a local reconstruction at greenhouse.invalid. The tracker changes to Applied only after a matching local receipt. The simulation includes a notice acknowledgement, a city without geocoding and two nondisclosure choices. It cannot verify live form validation or employer acceptance.

See `dist/sandbox-receipts.json` and the review and tracker screenshots named by vacancy ID. Replay starts with a fresh browser and an in-memory receipt database. Scripted timings include negative test steps and exclude PDF import.

## Replay one application

Run `npm run demo:application` with Node 22.13+ and Chrome after installing dependencies. Open `dist/application-demo.pdf` before rebuilding. This scripted run generates a fictional PDF, selects two achievements, checks three requirements, exercises approval and sends one packet to an offline form. The last page contains the exact documents, answers, receipt and packet digest. All inputs are scripted, including the candidate's Berlin preferences and hybrid answer. No cloud model is used. Each run starts with an empty in-memory audit database. Duplicate prevention applies within that session.

## Try it locally

Use Node 22.13+ and Chrome. Run `npm ci`, then `npm run verify:pilot` for a repeatable, isolated test. Run `npm run pilot` for an interactive session.

Only use trusted fictional files. The launcher serves the built Matchmappe UI inside Playwright at a reserved .invalid origin. It intercepts all page requests. The executor uses a separate context with a single fictional Greenhouse-style route. Neither browser has access to employer sites. No external model receives documents.

1. In My CV, import a text PDF, DOCX or ODT. For a test document, save the following as a PDF.

```text
Robin Example
robin@example.invalid
Experience
2024-2026
Analyst @ Example Studio
- Built SQL models with business teams.
- Added data quality checks.
- Edited newsletters.
Skills
SQL, Python
```

2. Check the source text and editable mapping. Confirm replacement.
3. Open Tracker, Analytics Engineer, Tailor CV. In the entry selector omit the newsletter bullet, start with the master CV and review the claims.
4. Open Apply. Add an optional cover letter and return. Review the employer, evidence, changes, exact attachments and answers. Editing an answer clears approval. Confirm and submit to the sandbox.
5. Check the receipt and tracker. The manual path remains available. A challenge or unsupported portal requires handoff. An uncertain attempt blocks repeat submission.

The interactive browser workspace disappears on exit. The local fictional-pilot.sqlite audit retains timestamps, a packet digest and the receipt for the single fictional identity across launches. A second attempt is blocked. Automated checks use fresh memory databases.

## Limits and next decision

The test starts with one saved vacancy. It covers one form fixture and zero verified live ATS routes. The matcher checks three explicit evidence patterns plus location, pay and hybrid availability. It cannot establish competence. The sandbox uses Matchmappe’s browser importer, including source comparison, editable roles and individual achievement selection. The test previews DOCX and ODT, cancels both, and takes a PDF through the full workflow. The office tests use minimal XML archives. Scans, legacy DOC, complex layouts, untrusted files and broader parsing accuracy need separate validation. There is no LLM fallback in this pilot.

Before inviting candidates, validate representative documents and an authorized ATS test route. Compare manual and assisted preparation on comparable roles. Record time through confirmation, unsupported routes, corrections, handoffs, duplicate attempts and unconfirmed results. Ask whether candidates would pay for the time saved.

Keep discovery, tracking and CV entry accessible. Review and submit requires explicit approval per application. No autopilot. Retain the nine feeds and existing ingestion safeguards. Evaluate licensed data sources on incremental coverage and cost. Keep total recurring infrastructure at or below $30/month until there are paying customers.
