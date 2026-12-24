# Deploy Fern Dental

## What runs where

GitHub Pages serves the Armenian interface. The Cloudflare Worker validates requests and uses D1 as the source of truth. A private Google Sheet publishes the dentist-approved configuration through an owner-authorized Apps Script trigger. Once deployed, all three run in the cloud. There are no LLM, SMS, or email dependencies. Confirmations appear inside the app. A callback creates a task for reception.

Use Workers Free and D1 Free. Requests and database operations stop working if free quotas are exhausted. Check usage in Cloudflare. There is no uptime SLA in this delivery. See [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/) and [D1 limits and pricing](https://developers.cloudflare.com/d1/platform/pricing/).

## One-time installation

1. Use a clinic-owned Cloudflare account and a private Google Sheet owned by the clinic. Start in preview mode with fictional data. Leave the public clinic phone blank until approved. When the clinic authorizes launch, confirm its names, openings and advice, set CLINIC_MODE to live, and redeploy the Worker. This version uses Yerevan time (UTC+04:00) throughout. Slots start on quarter hours. Every configured dentist offers every listed service.
2. From this checkout, use Node 24.10+ or 26 and Wrangler 4.36+. Run the tests, sign in to Cloudflare, then create the database.

       node --test clinic.test.mjs
       npx wrangler@4 login
       npx wrangler@4 d1 create fern-clinic

3. Put the returned database ID in `wrangler.jsonc`. Use the actual Pages origin for `SITE_ORIGIN`. The origin excludes the repository path. Keep the rate-limit namespace ID unique in your account. Apply the initial schema to the new database once. For subsequent upgrades, apply new incremental SQL files after a backup.

       npx wrangler@4 d1 execute fern-clinic --remote --file=0001_clinic.sql
       npx wrangler@4 deploy
       npx wrangler@4 secret put SYNC_SECRET
       npx wrangler@4 secret put STAFF_KEYS

   Generate independent random secrets (at least 32 random bytes) with a password manager. Enter a single secret for sheet sync. Enter a JSON object mapping each staff identifier to its own secret for STAFF_KEYS, e.g. `{"reception-1":"<generated key>"}`. Deliver staff keys privately. Remove a staff entry to revoke it. Confirmation records include the staff identifier and confirmation time. Keep secrets out of Git, Pages, issue trackers, and sheet cells.
4. In the private spreadsheet, open Extensions → Apps Script. Put the contents of `ClinicSheet.gs` in the bound project. In Project Settings → Script properties set `API_URL` to the HTTPS Worker origin and `SYNC_SECRET` to the matching sync secret. Run `install` once and complete Google's authorization as the clinic owner. This creates the Armenian tabs, menu, edit trigger and five-minute recovery trigger. The initial sample rows are for review. Leave «Կապ» empty until the clinic supplies its approved public number. Review every tab, then run `syncNow`. Verify «Վիճակ» shows a successful timestamp and GET /config returns the approved schedule. If replacing the Worker clear script property LAST_OK before syncing. [Google trigger behavior](https://developers.google.com/apps-script/guides/triggers/installable)
5. Set `window.FERN_API` in `endpoint.js` to the HTTPS Worker origin (no trailing slash). Serve the branch from a staging origin configured in its own Worker before production cutover. Use separate D1 databases, sheet copies, and keys for staging and production. Test on a phone and another device with fictional information. Then merge the verified upgrade into the Pages publishing branch. Keep the previous commit available to roll back the frontend.
6. Verify two phones cannot reserve overlapping times. Reschedule one visit, cancel it, verify a newly added sheet closure, submit and close a callback, and confirm a finished staging visit as staff. Recover the same patient history on a second device with the patient's private key. Verify a different key cannot read it.

## Operations and data handling

The browser holds the patient's private access key. Possession of this key grants access to the associated visits and loyalty status. The app provides reveal, restore, and disconnect controls. Reuse the same key for a family's loyalty history. On a shared device, save the key privately and disconnect before leaving. There is no identity verification by phone and there is no automated lost-key reset. Reception can find appointments by date. The staff key stays in the page while the staff screen is open. For a clinic deployment use a dedicated origin with no unrelated applications, restrict sheet editors, review the applicable patient-data hosting arrangements, and set a clinic-owned retention and deletion policy before collecting real data.

Changes to shifts, services and closures update new offers after a successful sheet sync. Existing bookings retain their appointment details. Reception must contact affected families when changing a previously booked shift. The UI refreshes every 30 seconds and the write rechecks the latest stored settings. Failed config updates retain the previous valid settings. Invalid or missing configuration prevents bookings. Overflow uses remaining slot counts, alternatives through the 90-day horizon, callback requests and per-location rate limiting. The assistant gives rule-based responses; symptom questions remain in the browser. Urgent guidance was checked against [NHS dental abscess guidance](https://www.nhs.uk/conditions/dental-abscess/). Have the clinic review Armenian advice before launch.

Both loyalty counters use completed visits. Only authenticated clinic staff may mark completion after the scheduled treatment end. A child visit requires explicit staff confirmation. The two-month rule uses the actual clinic visit date, includes both boundaries and clamps month-end dates. Rewards indicate eligibility; reception handles fulfillment. No customer-provided completion or child flag is trusted.

Monitor Cloudflare request errors and D1 usage, and check the sheet status after schedule edits. Use D1 Time Travel and test restore into a separate environment before go-live. Keep any exports in clinic-approved private storage. Exclude patient data and secrets from support tickets. Document clinic staffing, account recovery, access revocation, backup/restore, retention and incident response ownership before serving real patients.

## Original demo audit

Published baseline d096482 contained only index.html and README.md. The app hardcoded six slots, used browser localStorage for bookings and had no shared identity, server validation, database or clinic confirmation. Old browser demo records are fictional and do not migrate to the clinic database.
