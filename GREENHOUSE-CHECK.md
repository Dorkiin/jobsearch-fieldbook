# Greenhouse dry run | 30 December 2026

Run `node --use-system-ca scripts/pilot/greenhouse-check.mjs` with Chrome and Playwright installed. Public job and form URLs are fixed to three vacancies and may expire. Screenshots go to dist/greenhouse-check. This standalone test uses synthetic values only. It does not read a Matchmappe profile or invoke the sandbox submitter.

| Vacancy | Required fields filled | Candidate handoff |
| --- | ---: | --- |
| [think-cell Analytics Engineer](https://job-boards.eu.greenhouse.io/thinkcellsoftware/jobs/5084230101) | 8/9 | Interview recording choice |
| [AutoScout24 Expert Data Analyst](https://job-boards.greenhouse.io/autoscout24/jobs/8218278003) | 10/11 | Privacy notice acknowledgement |
| [Planet Software Engineer](https://job-boards.greenhouse.io/planetlabs/jobs/8190766) | 6/14 | City, two sourcing questions, prior employment, residency, work authorization and two demographic selections with a non-disclosure option described by the form |

Counts use visible asterisks, one per question, including country code and CV. The optional letter is excluded. Salary, availability, workplace and placeholder profile answers came from the fictional fixture. The placeholder URL and email were not validated online. These are local fill counts, not acceptance rates.

The test loads public forms and static assets, switches the browser offline before filling, blocks network requests and disables submission. It verifies the retained CV and letter text on all three forms. A separate local file-selection probe read back six matching TXT files but could not complete upload while offline. Email validation and upload preparation started before submission. Obtain approval before entering personal data on an employer site.

The staging shortlist only contained Planet among Greenhouse employers. The other vacancies were retrieved from the same existing public boards. No eligibility or candidate fit is implied. No challenge, server validation, submission or receipt was tested.

## Answer library rerun

Open My CV > Application answers. Answers stay in the local workspace. Confirm each value separately. Editing a value or importing another CV clears its confirmation. Apply shows confirmed details for review. No live submission integration is enabled.

The check now creates a fictional profile in the standalone app, confirms 16 values, reloads and reads back the saved answers. It uses exact labels and available options for supported questions. The fixture explicitly declares its own fictional choices. It never uses the operator's browser profile.

| Form | Before | After | Still requires attention |
| --- | ---: | ---: | --- |
| think-cell | 8/9 | 8/9 | Recording choice |
| AutoScout24 | 10/11 | 10/11 | Privacy notice |
| Planet | 6/14 | 10/14 | Verified city, residency question and two demographic choices |
| Total | 24/34 | 28/34 | 6 questions |

Planet retained the explicitly confirmed first source of awareness, prior employment and exact work authorization choice. These are scoped to that employer. The fourth answer, how the candidate found this particular vacancy, is scoped to the posting. The city input cleared Berlin when offline autocomplete was blocked, so it earned no credit.

This measures local form completion. It includes an answer entered for this vacancy. It does not measure candidate effort, online validation or time saved. The questionnaire list is limited to tested templates. No personal data was sent to employers.

## Questions on Apply · 30 December 2026

Tracker → select a Greenhouse job → Apply. The browser requests the public question list for the exact posting. It sends no CV or answers. Review confirmed answers, answer missing prompts or skip them. Remember is off by default. Only recognised questions have a durable scope. Other supported text and single-choice answers clear on reload. Documents, city verification, demographics and legal acknowledgements need separate review.

Run `npm run build` then `node scripts/pilot/greenhouse-check.mjs` with Chrome installed. The script opens each posting in Matchmappe using an empty profile and captures its public question response. An offline browser replays that response with a fictional candidate. The employer page is separately loaded and sealed offline before entry. The script checks visible values, disables submission and writes screenshots under dist/greenhouse-check.

| Posting | Library only | Guided | Reused from earlier jobs | Remaining required |
| --- | ---: | ---: | ---: | --- |
| think-cell 5084230101 | 8/9 | 9/9 | 0 | None observed |
| AutoScout24 8218278003 | 10/11 | 10/11 | 6 | GDPR notice |
| Planet 8190766 | 10/14 | 11/14 | 6 | City autocomplete and two demographic questions |

Starting empty, the fictional candidate opted to remember 15 answers and gave two session-only answers. The candidate explicitly declined recording and answered No to the listed-residence question. These two answers explain the gain from 28 to 30. The 12 repeat entries avoided include optional LinkedIn fields. The counts measure filled controls before submission. Online validation, employer acceptance and time saved remain unmeasured.
