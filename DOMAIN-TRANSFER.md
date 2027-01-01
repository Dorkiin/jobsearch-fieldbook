# Matchmappe domain transfer · release checklist

Preparation only. No account lookup, central copy, redirect or background import.
Run `npm run verify` and `npm run verify:browser` before proposing a release.
The transfer test serves the local build on two intercepted origins. It uses fictional
data, a fresh browser context and no production traffic.

## Before release

1. Keep the Render subdomain and the previous custom domain serving the app over HTTPS.
   Never force a redirect. A new hostname cannot read another site's saved workspace.
2. Verify the signed-off build on both sides. Test the links, browser storage locks,
   listing refresh and decryption using a disposable browser profile. Confirm the
   candidate can cancel without a write. Never ask for a candidate's file or code.
3. Keep the new site reachable without a transfer. Existing users on either host may
   continue working there. The optional counters measure CV import events only.

## Candidate instructions for the proposed release

1. Use the same browser profile and old address where you saved your work.
   Finish import review and save pending edits. Close other tabs for that site.
2. In **My CV → Local data**, select **Copy workspace to matchmappe.de**.
   Prepare the encrypted copy. Download it and keep the code separately before closing.
3. Open **https://matchmappe.de** in a regular browser window. Select **Import saved workspace**
   on the welcome page or under **My CV → Local data**. Choose your own file, enter
   the code, review the counts and confirm only if they match. Nothing goes to a server.
4. Reload. Check your CV, tailored drafts, tracker, saved searches and contacts.
   Keep the source until you have verified the copy. Future changes are independent.
   Delete the download and clear the copied code when you no longer need them.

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
- If release verification fails, stop promotion and restore the last working frontend
  on both addresses. The existing storage format and original site remain usable.
  No one should send a CV, transfer file or code to support.
