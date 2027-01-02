# Matchmappe managed pilot

Standard stays the default. The static catalog and the private CV helper switch on independently.

## What we measured

Eight occupational queries against 28 vacancies from a Berlin full-time snapshot of 183. Both models saw the same short generic job phrases. We fixed 13 useful pairs before scoring, with a five percentage point tolerance for pooled recall at three and mean reciprocal rank. Author judgments only.

| Encoder | Useful pairs in top three | Mean reciprocal rank |
| --- | --- | --- |
| E5 | 11/13 | 0.900 |
| Mistral Embed 2312 | 12/13 | 0.938 |

Use Embed for this limited catalog. Android improved and one native iOS match dropped out. This does not establish full CV quality, current inventory coverage or time saved. The pilot offers fixed goals. Arbitrary CV vectors from E5 cannot be compared to Mistral vectors.

## Data flow and rollback

1. An operator reviews a manifest of public occupation phrases keyed by vacancyKey under jobs, plus a goals array. Exclude identifiers, names, quotations and candidate data. Check reuse rights. Pin the reviewed file digest in MATCHMAPPE_APPROVED_SHA256. Run `node scripts/managed-index.mjs snapshot.json manifest.json catalog.json` against complete board data. Only missing phrases go to the [EU embedding endpoint](https://docs.mistral.ai/models/mistral-embed-23-12). Preserve the previous output for cache reuse. Changed listings require renewed approval. No scheduled publication is enabled.
2. The default build includes catalog/occupations.json. To preview a replacement set MATCHMAPPE_EMBED_INDEX to the reviewed file and run `npm run build:catalog`. Serve dist/web on Render. The file is public, including the phrases and vectors. A worker downloads the catalog on opt-in and scores the selected goal locally. Review requirements locally. No CV, preferences or selections go to the embedding API. Set MATCHMAPPE_CATALOG=off and rebuild to remove the catalog. Keep snapshots, manifests and secrets outside Git.
3. For private testing only, use the existing Frankfurt Node service with same-origin UI. Static hosting alone cannot run the gateway. Set MATCHMAPPE_AI_ORIGIN to the exact HTTPS origin and MATCHMAPPE_PILOT_TOKEN to a random secret of at least 32 characters. Keep MATCHMAPPE_LOCAL_MODEL unset. The tester previews masked fragments and approves each request. Render forwards only structural markers, generic role terms and relative line grouping to [Small 4](https://docs.mistral.ai/models/mistral-small-4-0-26-03). Source spans are mapped locally and require review. Declining or a timeout leaves manual editing available. Remove MATCHMAPPE_AI_REVIEW and restart to disable.
4. Both server tools require MISTRAL_API_KEY, MATCHMAPPE_AI_REVIEW=approved and the same durable absolute MATCHMAPPE_AI_LEDGER path outside the web root. No payload logging in the gateway. SQLite retains aggregate UTC month, reserved units and last request time. The existing attempts column counts units. Each import reserves one unit and each tailoring call reserves two, including failures. Allow one request per 15 seconds and 500 units per month ($2.50 at $0.005 per unit). The gateway limits serialized requests to 12 KiB, with up to 1,024 completion tokens for import or 4,096 for tailoring including reasoning. Set a provider spending cap separately. No new instance required for the proposed pilot.

## Privacy and release checks

The signed-in organization showed [ZDR](https://docs.mistral.ai/admin/monitor-comply/zero-data-retention) enabled, training and Labs off. Both stateless endpoints are covered. [EU region](https://docs.mistral.ai/inference/regional-inference) includes EFTA. Masked patterns can still be personal. Before real CV traffic verify the deployment key belongs to that organization, processor terms, transfer safeguards, notices and retention of edge logs. Disable request tracing. Use fictional CVs until cleared.

Run `npm run verify`, then build the catalog and run `node scripts/check-managed.mjs snapshot.json` and `npm run verify:browser`. Check the live catalog overlap before rollout. Test unavailable index and gateway, manual recovery and switching back to Standard. Measure first useful mark with participants on real phones. Browser automation checks the timer only.

## Hosted CV tailoring

The private pilot runs only from https://matchmappe.de through the Frankfurt listings service. Set MATCHMAPPE_AI_ORIGIN to that exact site, MATCHMAPPE_TAILOR=1 and the four private gateway variables above. Use a separate random invitation code of at least 32 characters for MATCHMAPPE_PILOT_TOKEN. Never share the provider key. The same invitation enables masked structure suggestions on unresolved imports and CV edits. The candidate can remember access in memory until reload. Each request still requires its own consent. Removing MATCHMAPPE_TAILOR and redeploying stops requests without affecting local editing.

The signed-in organisation confirmed zero retention and training exclusion for Small 4. Confirm the same coverage for GLM before allowing personal data. Check the workspace and masked key after rotation. Exercise the hosted path with fictional data, inspect accessible Render logs for input and output markers and confirm the ledger is outside the web root. No prompt, response, header or exception text in telemetry. Metadata can leave the EEA. Keep onboarding private pending controller and processor review.

## Local CV tailoring

Prioritize English and German CVs for release decisions. Keep other languages available and track their quality separately. Language-specific wording issues outside English and German do not block the pilot. Investigate factual errors and shared workflow failures in any language.

For a private test, build and run the Node server on 127.0.0.1 with the gateway variables above, MATCHMAPPE_AI_ORIGIN=http://127.0.0.1:4319 and MATCHMAPPE_TAILOR=1. Use a fresh pilot token, never the Mistral key, in the dialog. This server also enables the existing private parsing pilot. Keep both disabled on public hosts.

Start a draft from a structured master CV. Choose **Tailor CV with GLM Flash**, review the job focus and preselected evidence, uncheck unrelated lines and remove identifiers. Check the exact excerpts before consenting. Tailoring uses zai-glm-5-3-flash with low reasoning effort and a 60 second EU request timeout. Import stays on mistral-small-2603 with 20 seconds. Neither retries or falls back globally. The profile stays unchanged unless selected separately. Only the draft changes after review. Editing the draft resets claim confirmation.

Source IDs and numeric checks cannot establish that the wording is true. Check responsibility, units, omitted evidence and repeated sentences. If the request fails, the original draft remains editable. Unset MATCHMAPPE_TAILOR and restart to remove the option.
