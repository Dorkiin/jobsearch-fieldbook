# Matchmappe engineering principles

**Be frugal with infrastructure, uncompromising with product quality, and rigorous with evidence.**

Apply this guidance across the repository. Choose the simplest design that meets the quality bar for the affected component. When a change crosses components, protect the guarantees of each one.

## How to decide

- Start with the candidate outcome or observed failure. Inspect existing behavior, tests and safeguards. Preserve unrelated work and keep changes scoped to the task.
- Invest in sophistication where it improves generalization, decision quality, factual accuracy or safety. A simple implementation can earn its place through demanding evaluation.
- Before adding a service, model, dependency or substantial abstraction, compare the simplest viable alternative. Identify the expected benefit, recurring cost, maintenance burden and evidence that would justify keeping it. A brief explanation is enough for routine changes.
- Design for measured demand and foreseeable constraints. Keep the current $30/month total infrastructure target in view. Flag prospective overruns before committing spend. Preserve an inexpensive migration path when practical.
- Challenge assumptions with counterexamples. Keep an existing solution when it performs as well. Simplify or revert changes that fail to earn their complexity.

## Quality by component

### CV and cover-letter tailoring — high investment in generalization

- Ground each proposed claim in candidate evidence. Preserve employer attribution, dates, scope, numbers, seniority and qualifications. A vacancy describes what the employer wants. It cannot establish candidate experience.
- Keep the master CV separate, make changes reviewable and retain the original when a safe improvement is unclear. Respect consent and send only approved evidence to external services.
- For material algorithm or prompt changes, compare complete drafts against the original and the previous approach on unseen candidates and occupations in English and German. Test paraphrases, plausible distractors, career transitions and already strong writing.
- Measure missed evidence, unsupported claims, unnecessary edits and manual corrections separately. Inspect raw suggestions and accepted drafts. Rewrite volume is a poor measure of value.

### CV import — high investment in fidelity

- Test unfamiliar layouts, multiple roles per employer, dates, fragmented bullets and multilingual documents. Verify associations and omissions alongside extracted field counts. Surface ambiguities for review. Avoid rules tailored to individual CVs.

### Job matching — high investment in relevance

- Respect explicit career goals and exclusions even when prior roles point elsewhere. Separate confirmed fit, unknowns and conflicts. Missing CV evidence does not establish a missing skill.
- Compare material ranking changes against the current engine and a simple baseline on the same inventory. Measure relevance, missed opportunities, wrong confident choices, abstentions and candidate coverage. Inspect failures by segment, including thin inventory.

### Career Intelligence — high investment in decision quality

- Show sources, dates, denominators and material limitations near the decision. Distinguish sampled ads from market demand, tracked skill coverage from eligibility, and simulation from confirmed experience.
- Check employer and template concentration, missing data and comparable time periods. Withhold unsupported claims. Keep simulations reversible and isolated from real profiles and applications.
- Test personalization against conventional filters and simple skill overlap. Swap profiles while holding goals fixed, then change goals while holding experience fixed. Judge whether results improve for the intended candidate. Different rankings alone prove little.

### Application automation — high assurance for external actions

- Require explicit approval of the exact application. Invalidate approval after material edits. Stop on changed forms, ambiguous mappings, unknown required fields or uncertain submission status. Provide a manual path.
- Prevent duplicate submissions. Verify attachments, answers and receipts in a sandbox. Never submit real applications as a test.

### Candidate experience — high investment in clarity and trust

- Preserve English and German parity, keyboard access, mobile usability and candidate control. Make important errors and uncertainty visible at the point of action.
- Exercise changed workflows in a browser and inspect rendered desktop and mobile states. Check long text, empty results, recovery and preservation of saved work where relevant.

### Vacancy ingestion — strict data integrity, simple operations

- Prioritize fresh, distinct, substantive opportunities across employers, occupations and regions. Track missing descriptions and stale sources separately. Verify downstream matching and analytics when changing feed semantics.
- Prefer supported feeds, cached descriptions, staggered refreshes and bounded retries. Respect provider limits and cooldowns. Investigate access denials without bypassing restrictions.
- Never infer closures from failed, incomplete or malformed snapshots. Preserve last-known-good data with honest freshness labels. Coordinate cadence changes with downstream observation windows.

### Scheduling, infrastructure and monitoring — low operational complexity

- Prefer existing workers, SQLite, configuration and lightweight counters while they meet requirements. Add infrastructure when measured constraints or concrete reliability risks justify it.
- Protect existing workspace storage keys, database paths and persistent mounts. Test restart, recovery and rollback paths when changing persistence or scheduling. Keep secrets and candidate data out of logs and public builds.

## Evidence and delivery

- Match verification effort to risk. Use focused tests for small changes. For integrated code changes run `npm run verify` and relevant workflow checks such as `npm run verify:browser` after building. Documentation-only changes generally need a content and diff check.
- For material model, ranking or analytical changes, define success before tuning. Keep evaluation cases separate from development. Use independently established expectations, include negative controls and report regressions alongside gains. Retire exposed holdout cases into regression tests and use fresh cases for generalization claims.
- Distinguish synthetic fixtures, AI judgments, replayed responses, live integration checks and human research. Claims about real candidate usefulness or time saved require human evidence.
- Report what changed, what was actually tested, the result and any remaining uncertainty. If a check was blocked, say so. Avoid heavyweight review processes for routine work.
