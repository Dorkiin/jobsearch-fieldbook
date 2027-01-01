# [Matchmappe](https://matchmappe.de)

Find jobs in Germany, tailor your CV and track your applications. Your CV and tracker stay in the browser where you created them.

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

## How it works

1. Set your target roles, working languages, location, and minimum pay.
2. Keep one record per vacancy. Check the original posting for pay, location, language, and must-haves. Label pay as posted, estimated, or unknown.
3. Tailor your CV for roles you’d pursue. Save the version you send.
4. If you get an interview, use the posting and submitted CV to pick examples, practise likely questions, and list what you still want to ask.
5. Keep track of why you passed or applied so the next shortlist is more useful.

## Pilot

Start with a spreadsheet. Compare it with your usual search. Track time spent, roles worth pursuing, and issues caught before tailoring.

## Import a CV

Choose **My CV → Import CV**. Open a text PDF, DOCX or ODT up to 10 MB. For older DOC files, save a DOCX copy. For scans, use OCR on your device and paste the text.

Compare the preview with your original before confirming. Check columns, images, dates and shared employer headings. Unmapped text stays at the end until you move or remove it.

The readers work locally, including offline. Confirming saves the edited CV and a copy of the extracted text in this browser. Keep your original file.

## Run the app

With Node.js 22.13 or later, run `npm ci` once, then `npm run dev`. Use **Find jobs → Refresh jobs** to load public employer listings. Run `npm run verify` to lint, type-check, test and build. Run `npm run verify:browser` with Google Chrome installed to test the built app on desktop and phone layouts. For mobile WebKit, run `npx playwright install webkit` once and then `npm run verify:webkit`.

For browser checks, run `node scripts/check-workflows.mjs` after verification. It opens the standalone build in Google Chrome and requires Playwright in the local or parent Node environment.
