# Matchmappe CV comparison

30 December 2026 · Synthetic files only

## Routing and validation retest

The five date-first CVs with explicit role-at-employer lines now parse locally. Repeated headers with conflicting employer and title order, common corporate suffixes in titles and suspicious splits inside bullet sentences trigger manual review. These safeguards cannot catch every plausible reversal.

| Metric | Rules | Local Qwen | GPT-5.4 nano |
|---|---:|---:|---:|
| Exact CVs | 45/60 | 56/60 | 59/60 |
| Original panel | 40/50 | 46/50 | 50/50 |
| Previously held-out panel | 5/10 | 10/10 | 9/10 |
| Exact role associations | 135/180 | 168/180 | 177/180 |
| Intact achievements | 240/315 | 291/315 | 312/315 |
| Accepted / rejected calls | No calls | 11 / 4 | 14 / 1 |
| Accepted suggestions with errors | n/a | 0 | 0 |
| Routed p50 / p95 / max (ms) | n/a | 3500 / 6004 / 6004 | 1959 / 2993 / 2993 |

The retest used the same files and verified identical fallback inputs. Nano reserve case 23 remained editable for review. The previous employer/title reversal no longer entered the structured draft. Nano cost $0.00364155 for this run. Results describe known synthetic regression cases. They cannot establish accuracy on unseen layouts or measure human review time. Qwen is a local benchmark reference. The paid comparison is isolated from the app. Use the normal comparison command without --repeat for this run.

## Earlier comparison before routing changes

Keep local Qwen as the reference for employer and title associations. Nano resolved more CVs across the full panel, but twice reversed the same fresh role. Require candidate review for both.

| Measure | Rules | Local Qwen3 8B | GPT-5.4 nano |
|---|---:|---:|---:|
| Original panel exact | 40/50 | 46/50 | 49/50 |
| Fresh panel exact | 0/10 | 5/10 | 4/10 |
| Exact CVs overall | 40/60 | 51/60 | 53/60 |
| Exact roles overall | 120/180 | 153/180 | 164/180 |
| Intact achievements under correct title | 225/315 | 276/315 | 296/315 |
| Correct fields | 830/1010 | 929/1010 | 962/1010 |
| Correction proxy | 285 | 135 | 89 |
| Accepted / rejected suggestions | n/a | 11 / 4 | 15 / 0 |
| Accepted suggestions with errors | n/a | 0 | 2 |
| Routed imports p50 / p95 / max, ms | n/a | 3493 / 6763 / 6763 | 1640 / 2473 / 2473 |

## Outcomes by layout

| Layout | Routed | Qwen exact | Nano exact |
|---|---:|---:|---:|
| Eight original families with complete rule-based mapping | 0 | 40/40 | 40/40 |
| Slash | 5 | 3/5 | 5/5 |
| Date first with pipes | 5 | 3/5 | 4/5 |
| Fresh employer first | 5 | 5/5 | 4/5 |
| Fresh date on separate line | 0 | 0/5 | 0/5 |

All five separate-date CVs retained a combined title and employer string with an empty employer. They were flagged for review. All 15 of those role tuples failed before model selection. Missing fields on the original panel stayed absent.

Fresh routed roles matched 15/15 with Qwen and 14/15 with nano. In reserve case 23, nano placed Woven Archive in the title field and Curator in the employer field. The repeat produced the same error. Original case 19 split three wrapped German achievements. Every word was in the source. String matching alone cannot validate structure. The scorer now counts title/employer reversals explicitly. No unsupported strings were detected.

## Method and cost

Both paths used the same files, grouped lines, system prompt, reference schema and browser validator. The comparison checks raw text, ground truth, request hashes and eligibility. Qwen ran locally through Ollama with thinking off. OpenRouter served GPT-5.4 nano with reasoning effort none and provider-default sampling. Timing includes document import and simulated user actions. Percentiles use nearest ranks. This is a small synthetic sample. The ten fresh cases have now been evaluated. The second pass repeats five calls per model and adds no independent samples. Human review time remains unknown.

Nano cost $0.00363780 for 15 initial calls and $0.00102065 for five repeats. Local API charge was zero. Local power and hardware were not metered. All OpenRouter charges including earlier comparison work totaled $0.00995485. No candidate records were sent.

## Reproduction

Run npm run benchmark:cv and then node scripts/benchmark/run.mjs --reserve to generate the two panels. Run node scripts/benchmark/run.mjs --local-qwen --reuse with and without --reserve. The optional paid benchmark uses --nano in place of --local-qwen and requires MATCHMAPPE_CREDENTIAL_FILE pointing to a private JSON file with secrets.OpenRouter.credentials.matchmappe. Only run with spending approval. Keep the shared dist/router-budget ledger between runs. For repeats add --repeat to each --reserve --reuse model command. Run node scripts/benchmark/compare.mjs --repeat to rescore offline. The paid adapter exists only in the benchmark.

The raw run records predate the scorer correction in some panels. Use comparison.json for corrected counts. The paired archive contains only generated inputs, results and this report.
