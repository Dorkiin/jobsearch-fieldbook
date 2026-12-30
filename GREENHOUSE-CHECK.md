# Greenhouse dry run | 30 December 2026

Run `node --use-system-ca scripts/pilot/greenhouse-check.mjs` with Chrome and Playwright installed. Public job and form URLs are fixed to three vacancies and may expire. Screenshots go to dist/greenhouse-check. This standalone test uses synthetic values only. It does not read a Fieldbook profile or invoke the sandbox submitter.

| Vacancy | Required fields filled | Candidate handoff |
| --- | ---: | --- |
| [think-cell Analytics Engineer](https://job-boards.eu.greenhouse.io/thinkcellsoftware/jobs/5084230101) | 8/9 | Interview recording choice |
| [AutoScout24 Expert Data Analyst](https://job-boards.greenhouse.io/autoscout24/jobs/8218278003) | 10/11 | Privacy notice acknowledgement |
| [Planet Software Engineer](https://job-boards.greenhouse.io/planetlabs/jobs/8190766) | 6/14 | City, two sourcing questions, prior employment, residency, work authorization and two demographic selections with a non-disclosure option described by the form |

Counts use visible asterisks, one per question, including country code and CV. The optional letter is excluded. Salary, availability, workplace and placeholder profile answers came from the fictional fixture. The placeholder URL and email were not validated online. These are local fill counts, not acceptance rates.

The test loads public forms and static assets, switches the browser offline before filling, blocks network requests and disables submission. It verifies the retained CV and letter text on all three forms. A separate local file-selection probe read back six matching TXT files but could not complete upload while offline. Email validation and upload preparation started before submission. Obtain approval before entering personal data on an employer site.

The staging shortlist only contained Planet among Greenhouse employers. The other vacancies were retrieved from the same existing public boards. No eligibility or candidate fit is implied. No challenge, server validation, submission or receipt was tested.
