# Job Search Fieldbook

Job Search Fieldbook is a workflow for English-speaking professionals looking for full-time work in Germany. The first pilot focuses on Berlin. The goal is to help candidates decide which vacancies are worth pursuing and reuse their work from the first search through the interview.

## Workflow

Keep one record per vacancy. Carry forward the original posting, the reasons for pursuing it, the application actually submitted, and the details of each interview round.

```mermaid
flowchart TD
    A["Build a reusable candidate profile"] --> B["Find and verify vacancies"]
    B --> C["Review pay, language, location and fit"]
    C --> D{"Would the candidate pursue it?"}
    D -->|Clarify| E["Verify the open question"]
    E --> C
    D -->|Pass| F["Record the reason"]
    D -->|Pursue| G["Tailor the CV from verified experience"]
    G --> H["Candidate reviews and submits"]
    H -->|Interview invitation| I["Prepare for the actual round"]
    H --> J["Record the outcome"]
    I --> J
    F --> B
    J --> B
```

1. **Build the profile once.** Record target roles, working languages, location and remote preferences, and the candidate’s compensation floor. Distinguish base pay from total compensation. Turn the CV into a reusable set of verified skills, projects, and achievements. Ask which preferences are firm and where the candidate is flexible.
2. **Find and verify vacancies.** Search existing boards, aggregators, and employer career pages. Deduplicate by employer, role, and requisition or original posting URL. Check whether the employer is still accepting applications and confirm the location, work arrangement, employment type, working language, and mandatory qualifications. Record the source, query, and date checked. Mark unclear requirements explicitly.
3. **Decide before tailoring.** Show why the role fits, which requirements may be missing, and what needs clarification. Label compensation as **employer-disclosed**, **third-party benchmark**, or **unknown**, with the source, currency, period, and pay type when available. Ask about material uncertainties before drafting. Record why the candidate pursues, holds, or passes on a role.
4. **Tailor and track the application.** Select the strongest relevant achievements from the verified profile. Only ask about a gap if the answer could change the application. The candidate reviews and submits, then records the exact CV version, application date, and status alongside the vacancy.
5. **Prepare for the actual interview.** Use the recruiter’s instructions, the role, and the submitted CV. Pick two or three examples to rehearse, likely follow-up questions, and one or two relevant practice resources. Label inferred topics and carry forward questions about pay, scope, or working language.
6. **Improve the next shortlist.** Record the candidate’s feedback and any hiring outcomes. Ask before turning repeated feedback into a firm filter, then use the confirmed preference on the next search.

## Vacancy record

| Field | What to keep |
| --- | --- |
| Identity and source | Employer, role, requisition ID if available, original URL, discovery source and query, date checked |
| Eligibility and fit | Open status, location, work arrangement, employment type, language, required qualifications, evidence of fit, unknowns |
| Compensation | Range, currency, period, base or total pay, source and evidence type |
| Candidate decision | Pursue, clarify, or pass, with a short reason |
| Application and interview | CV version, submitted date, status, interview stage, prep resources, open questions, and outcome |

## Pilot

Use a spreadsheet and a candidate-owned CV profile. Compare the candidate’s usual search with this workflow on comparable sets of live vacancies. Track the time to a shortlist the candidate would act on, genuinely new roles they would pursue, issues caught before tailoring, and time to a CV they would submit. Run a second search to see whether it improves after feedback without requiring the candidate to repeat their preferences.

Use fixed rules for deduplication and clear filters, human review for uncertain evidence, and AI drafting where it helps express verified experience. Start with existing search sources and measure where more coverage or automation saves work. Use synthetic examples in this public repository and keep real CVs and candidate records private.
