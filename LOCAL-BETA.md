# Matchmappe | Local test only

Use Node 22.13+ and Chrome. Run `npm ci`, `npm run verify`, then `npm run verify:pilot`. Launch with `npm run beta`. Use fictional documents and a separate launch for every participant. The synthetic rule is a tester instruction. The importer cannot determine whether a CV is real.

The beta uses an isolated offline Chrome context. Playwright serves local files under a simulated HTTPS origin. No hosted deployment, employer connection or paid service is needed. The ordinary website, standalone build, benchmark tools and `npm run pilot` are outside this boundary. Do not distribute those as the beta.

## P0 inventory and decisions

| Flow and purpose | Recipient, retention and deletion | Basis or remaining decision |
| --- | --- | --- |
| File or pasted text to worker, editable review, CV, drafts, contacts, tracker and submitted copy | Local browser only. Source text can remain in the confirmed CV. Browser storage includes personal and demo workspaces, feed cache and recovery copies. Reload preserves edits. Privacy > Erase and close disposes the isolated context. | Fictional records only. Assess GDPR Art. 6(1)(b) necessity for a requested real service and TDDDG §25(2) necessity for each device operation. |
| Correction and export | Edit My CV before confirming. Privacy exports the current workspace as plaintext JSON, excluding separate recovery copies. Original files, downloads saved elsewhere, printed copies and clipboard are controlled by the tester. Clear these separately. | User initiated. No central copy or backup restore. |
| Hosting and discovery | No beta hosting. Ordinary web discovery can send IP and request metadata to ATS feeds. Search links can pass role and city to third parties. Hosting, DNS, access and crash log retention on the deployed site remain unverified. | Disabled for beta. Document recipients, retention, deletion and necessity before enabling. No tracking scripts in the pilot. |
| Assisted parsing | Disabled. Only the automated test intercepts the consented fragment request and supplies fixed labels. The ordinary optional server bridge and cloud benchmark scripts are separate. | No real CVs. Require a lawful basis, minimisation, processor terms under Art. 28, subprocessor list, retention, training and transfer review before enabling. Keep secrets server-side. |
| Approved application | Isolated local form receives name, email, documents and answer. Exact receipt POST intercepted locally. Form context closes after attempt. SQLite attempt digest, status and receipt stay in memory until exit. Ordinary interactive pilot instead uses fictional-pilot.sqlite. | Fake destination only. No live submission basis established. Confirm destination and content again after edits. Reconcile uncertain outcomes, never silently retry. No persistent credentials. |

Browser disposal is logical deletion, not forensic erasure. No guarantee covers OS swap, dumps, browser services or independent screen recordings. A terminated process or lost session loses the mock duplicate guard. Never adapt this ephemeral ledger to real submissions.

## Release gate

Run on a clean machine. The pilot checks synthetic PDF, DOCX and ODT, draft edits and approval, receipt reconciliation and challenge handoff. A second isolated session tests simulated assistance, cancellation and separation. Check export and verify a fresh session after erasure. App requests outside the local route rules are blocked. The check counts unexpected requests, page errors and selected console markers. No real inference, employer, or hosted traffic is tested. Stop on failure. Review the dependency audit before each handoff.

**Real-data release blocked.** Keep health, religion, trade union and other Art. 9 information out. If received accidentally, stop, isolate and assess before further processing. Removing names alone is insufficient. Verify document and job text handling with untrusted fixtures, review dependency advisories, inspect actual hosting and error logs, HTTPS and CSP. Verify deletion and isolation on the intended delivery route. Do not enable external fallback.

Before inviting external users, identify the controller and monitored rights contact, document tester recruitment and feedback separately, and publish the actual Art. 13 notice including purposes, bases, recipients, transfers, retention, rights and complaints. Assess DDG §5 and TDDDG §25. No controller identity or contact was supplied for publication.

No real candidate profiling is planned in this exercise. Reassess DPIA before real matching, sensitive data or automation. Record high-risk triggers, scope, safeguards and residual risk. Check Art. 37 and BDSG §38, including the usual 20-person threshold, mandatory DPIA and business-purpose exceptions regardless of headcount. Staffing, processing purposes and legal conclusions require owner review.

Incident lead is the operator. Stop testing, contain exposure, restrict access and record awareness time, affected data, recipients, likely harm and mitigation without copying CVs into tickets. Notify the controller without undue delay if acting as processor. Controller documents every breach, notifies the competent authority without undue delay and where feasible within 72 hours of awareness unless risk is unlikely, explains delay, and informs affected people without undue delay where high risk requires it. Verify remediation before restarting.

[GDPR](https://eur-lex.europa.eu/eli/reg/2016/679/oj/eng) · [DPIA](https://www.datenschutz-berlin.de/themen/unternehmen-und-vereine/datenschutz-folgenabschaetzung/) · [BDSG §38](https://www.gesetze-im-internet.de/bdsg_2018/__38.html) · [DDG §5](https://www.gesetze-im-internet.de/ddg/__5.html) · [TDDDG §25](https://www.gesetze-im-internet.de/ttdsg/__25.html)
