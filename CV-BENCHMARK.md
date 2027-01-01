# CV import benchmark

Run `npm run benchmark:cv` with Node 22, npm ci and Chrome installed. The command builds Matchmappe, runs the parser fixtures (including FB-08 through FB-13), and imports 50 synthetic files twice through the browser. Results, source text and expected records live in `dist/benchmark`. No account or model is required.

## Initial Chrome results, 30 December 2026

| Path | CVs exact | Roles | Achievements | Fields | Corrections | p50 / p95 / max (ms) |
|---|---:|---:|---:|---:|---:|---:|
| Rules, development | 35/40 | 105/120 | 195/225 | 625/670 | 75 | 40 / 115 / 325 |
| Rules, held out | 5/10 | 15/30 | 30/60 | 125/170 | 75 | 50 / 110 / 110 |
| Rules, overall | 40/50 | 120/150 | 225/285 | 750/840 | 150 | 44 / 115 / 325 |
| Simulated assistance, development | 40/40 | 120/120 | 225/225 | 670/670 | 0 | 50 / 142 / 214 |
| Simulated assistance, held out | 5/10 | 15/30 | 30/60 | 125/170 | 75 | 72 / 165 / 165 |
| Simulated assistance, overall | 45/50 | 135/150 | 255/285 | 795/840 | 75 | 50 / 154 / 214 |

The earlier development baseline matched 65/120 roles and 98/225 achievements. The updated rules left ten ambiguous CVs for review. Both paths flagged 15/50 documents, including five with deliberately missing information. No wrong employer/date associations, unsupported strings or unflagged scoring errors appeared in either run.

The simulated service classified fragments by position. It received 10 consented requests, resolved five slash-separated layouts and failed validation on all five date-first pipe layouts. All five paired layouts passed without help. The harness initially waited only for successful suggestions. It now records failures without changing the classifier. Offline, invalid output and simulated timeout tests retained editable text.

API spend was $0. Live accuracy, token use, latency and cost remain unmeasured. Timings cover file selection through editable preview or simulated response, excluding generation, startup and human review. This initial run predates the cancellable reader.

## How to read the scores

Seed 20261230 generates 17 PDFs, 17 DOCX and 16 ODT files across ten layout families. The two held-out families were excluded from development runs. Templates share vocabulary and were designed in-house. Headers and footers are ordinary flow text. These tests do not measure scans, OCR or the diversity of real CVs.

A role requires the title, employer and date at source precision, including absent values. Achievements must appear once under the matching title with intact wording after whitespace and bullet normalization. Fields cover profile, education, skills and role headers. Each missing, wrong or extra item contributes to a correction proxy. It measures neither clicks nor human minutes. Exact means zero scored corrections. The source check compares normalized strings and cannot prove semantic accuracy. Always review the source before confirming.

## Teal spot check

Three synthetic imports used shared history, so earlier records may affect later ones. Cases 4 (German grouped PDF), 5 (missing fields DOCX) and 1 (two-column PDF) yielded all nine titles and 18 selectable achievements in both tools. Matchmappe preserved 9/9 employer links and 9/9 exact role tuples. Teal preserved 8/9 links and 3/9 exact tuples. Teal added months to year-only dates, extended one 2019 role to Present and filled a blank employer from the preceding role. This small sample does not establish parity.

## Optional local assistance

Disabled by default. Only on a trusted device with a locally installed Ollama model and cloud inference disabled, set MATCHMAPPE_LOCAL_MODEL to the installed model name and run `npm run dev`. Open http://127.0.0.1:4319. Static builds remain manual. Only eligible unresolved work history offers assistance. Read the fragments before consenting. They can identify people or employers. The server asks for labels only and the browser builds suggestions from source lines. Check every assignment, especially swapped employer and title labels. Nothing replaces the master CV until confirmation.

## Real fallback test, 30 December 2026

Run `node scripts/benchmark/run.mjs --local-qwen` after building, with qwen3:8b installed locally. Only synthetic unresolved blocks go to the local service. This run preceded the worker change. The original held-out layouts have now been inspected. They are regression cases. A separate ten-document panel with two other layout families is reserved for a future run with `--reserve`. It has not been evaluated. It shares vocabulary and structure with the original generator.

| Layout | Exact | Model accepted / attempted | p50 / p95 / max (ms) |
|---|---:|---:|---:|
| Inline | 5/5 | 0/0 | 33 / 212 / 212 |
| Stacked | 5/5 | 0/0 | 34 / 48 / 48 |
| Date first | 5/5 | 0/0 | 49 / 115 / 115 |
| Grouped | 5/5 | 0/0 | 47 / 202 / 202 |
| Missing fields | 5/5 | 0/0 | 37 / 97 / 97 |
| Earlier roles | 5/5 | 0/0 | 40 / 106 / 106 |
| Slash | 2/5 | 2/5 | 3939 / 60542 / 60542 |
| Side column | 5/5 | 0/0 | 33 / 42 / 42 |
| Date first with pipes | 2/5 | 2/5 | 3936 / 60273 / 60273 |
| Paired | 5/5 | 0/0 | 36 / 196 / 196 |

Qwen recovered four CVs. Six requests produced no usable suggestion, including two at the timeout boundary. The eight responses with usage reported 495 to 591 total tokens each. API charge was $0. Electricity and hardware costs were not metered. The ten fallback imports took 3,936 / 60,542 / 60,542 ms at nearest-rank p50 / p95 / maximum.

Overall 44/50 CVs and 7/10 original held-out CVs matched. There were 132/150 correct role associations, 249/285 achievements and 786/840 fields. No incorrect associations or unsupported values were detected. All 15 review flags remained. The correction proxy was 90. No human review study has been run. Confirmed imports now retain elapsed review time including idle time minus model wait, distinct edited fields and entry changes locally.

The simulator treated the item following a date as an employer. A leading date therefore left no title. The real adapter sends adjacent lines grouped by source, and requests one ordered reference and label per span. The browser reconstructs text and rejects invalid structures. Plausible title and employer swaps still need human review.

After moving PDF processing, decompression and mapping to a disposable worker, the rules still matched 40/50 (96 / 326 / 327 ms). The simulator matched 45/50 (95 / 363 / 388 ms). The browser test stalls a real worker and advances the clock to verify termination and editable recovery. Office XML uses the browser DOM parser with explicit size, tag and depth limits. Complex files may need pasted text. Suspended browser tabs cannot guarantee wall-clock timing.
