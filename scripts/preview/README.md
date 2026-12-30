# Offline application rehearsal

Run from the repo root with Node 22.13+, npm ci and Google Chrome.

1. Run `node --use-system-ca scripts/preview/capture.mjs` while the AutoScout24 vacancy is open. This GET-only step saves the public posting and browser resources in ignored .preview/. Keep this local and use only a trusted capture.
2. Run `npm run preview:application`. Select a PDF, check the import, answer the employer questions and inspect the form. This pilot supports Germany (+49). Import corrections affect suggestions only. The original PDF stays unchanged.
3. Close Chrome to end the temporary session. No account, tracker write or employer submission. The snapshot can outlive the vacancy.

Optional experiment: before opening the preview, set FIELDBOOK_MISTRAL_API_KEY in a separate process and run `node --use-system-ca scripts/preview/classify.mjs`. This sends only public question labels to Mistral EU. Run `npm run preview:application -- --mistral` to use the verified labels. A disagreement or stale mapping requires returning to local rules. No provider is needed for either replay.

For automated checks after building, set FIELDBOOK_TEST_CV to a local PDF with complete contact details and FIELDBOOK_TEST_SALARY to a sample salary. Run `node scripts/preview/run.mjs --check` with or without --mistral. The test driver simulates Yes to both office questions and the privacy acknowledgement. It checks review gating, field values, PDF digest and invalidation on edit. Optional FIELDBOOK_TEST_CONTACT is a JSON object of expected field values. Keep all personal data outside Git.

The isolated Chrome worker replays cached employer JavaScript offline. Network routes are sealed before filling, file events intercepted and submission disabled. This checks file selection, not server acceptance. No candidate data is written by the runner to the capture. Use only locally for this pilot.
