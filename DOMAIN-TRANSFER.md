# Matchmappe workspace backup and restore

Use [matchmappe.de/app](https://matchmappe.de/app) to transfer your saved workspace between browser profiles or devices. The app keeps personal records in the browser. Closing a site address leaves its browser storage behind.

1. Save pending edits. Close other Matchmappe tabs in the source profile.
2. Open **My CV > Local data > Download workspace backup**. Choose **Prepare encrypted copy** and download the file. Store the code separately.
3. In an empty profile on the destination device, open [Matchmappe](https://matchmappe.de/app) and choose **Import saved workspace**. Select the file, enter the code, then check the CV and tracker counts before saving.
4. Reload. Verify your CV, tailored drafts, tracker, saved searches and contacts. Keep the source until you have checked the copy. Changes in one browser do not sync to another.

Only the saved personal workspace is copied. This includes reusable answers and application
notes. The original attachment, unconfirmed edits, demo, public vacancy cache, model cache,
temporary credentials and recovery copies stay out. Saved data is plain text in each browser.
Each file is encrypted and authenticated with AES-GCM using a fresh random 128-bit key and
96-bit IV. The transfer code is the key. Anyone with both can read the file.

## Stop and recovery

- Wrong code, invalid file, storage failure or locked workspace: keep the original and retry
  after addressing the warning. A new download has its own new code.
- If the destination already has data, use a separate empty browser profile and inspect the
  two workspaces separately. There is no automatic merge. Never clear a destination to proceed.
- If the source is missing, check the exact original hostname, browser and device.
  Recovery copies stay with that origin. Resolve any local recovery warning there first.

Never send a CV, transfer file or code to support.

## Release check

Run `npm run verify` and `npm run verify:browser`. The transfer test uses two isolated browser profiles, fictional records and a local build. It checks access to existing records with a configured storage prefix and restores into a fresh profile. Invalid files, incorrect codes and interrupted writes must leave the original intact.
