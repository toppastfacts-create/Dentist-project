# Fern Dental — developer handoff

Fern Dental is a Russian-language booking and reception preview. Patients choose a dentist, service and slot, manage visits on their device, request callbacks, and see loyalty progress. Staff use a separate page to confirm completed visits and handle callbacks. The clinic phone is intentionally blank. Use fictional data in the preview.

## Existing deployment

- Patient app: https://fern-dental-booking-preview.toppastfacts.workers.dev/
- Staff: https://fern-dental-booking-preview.toppastfacts.workers.dev/admin
- Repository: https://github.com/toppastfacts-create/Dentist-project/tree/clinic-operations
- The archive contains the deployable Worker and public assets. The repository uses wrangler.jsonc for the existing preview. The archive uses wrangler.json for independent staging.
- Ask the owner to grant individual Cloudflare, repository and private Google Sheet access through the respective services. Share credentials and pairing images privately. The archive contains sample configuration, with no live database export.

## Code map

entry.mjs connects the same-origin frontend and API. worker.mjs handles availability, booking writes, staff access, device sessions and sheet sync. public/ contains the patient and staff pages. init.sql initializes a fresh D1 database with sample configuration and the phone-session table. The separate 0001_clinic.sql is used by the tests. ClinicSheet.gs is a portable installer for a fresh sheet using the preview's sync protocol. DENTIST-GUIDE.md explains the Armenian tabs for reception.

## Run locally

From the extracted directory, install Node 24.10+ (tested with Node 26) and Wrangler 4.36+ on PATH. No frontend build is required.

    node --test clinic.test.mjs
    wrangler d1 execute fern-dental-staging-db --local --file init.sql
    wrangler dev --local

Open the local address printed by Wrangler. Apply init.sql once to an empty database. For local staff testing define STAFF_KEYS in an ignored .dev.vars file as a JSON string mapping owner to a random staff key of at least 32 characters.

## Deploy an independent staging environment

1. Sign into the intended free Cloudflare account with wrangler login. Run wrangler d1 create fern-dental-staging-db. Copy its database_id into wrangler.json and choose your own Worker name. Keep DB and LIMIT as the binding names.
2. Run wrangler d1 execute fern-dental-staging-db --remote --file init.sql on the new empty database. Run wrangler deploy. The Worker serves its static assets and API from the same origin.
3. Run wrangler secret put STAFF_KEYS and supply a JSON object such as {"owner":"<fresh random secret>"} privately. Use an independent key per staff identity. Leave CLINIC_MODE set to preview.
4. Create a private staging Google Sheet. Open Extensions → Apps Script, paste ClinicSheet.gs, then set the API_URL script property to your new HTTPS Worker origin. Run install as the sheet owner and complete Google's permission review. It creates the tabs and triggers plus a private sync credential in script properties. Read the SHA-256 fingerprint from Վիճակ!B2 and enter that value with wrangler secret put SYNC_FINGERPRINT. Run syncNow and check Վիճակ!A2 for Թարմացված է. Repeat installation on a new sheet only when provisioning its own environment.
5. For the existing deployment, preserve the bound script, database, authorized triggers and secrets. Back up the database and plan incremental migrations before applying changes. Review hosting terms, access, retention and clinic authorization before processing real patients.

## Phone access

The owner can use the staff key or pair a trusted phone. For a new private QR, install Python and run python -m pip install qrcode pypng. From the project directory, with Wrangler on PATH and the staging config selected, run:

    python issue-phone.py https://YOUR-WORKER.workers.dev fern-dental-staging-db PRIVATE-OUTPUT-PATH.png

Use a private output location outside source control. Scan within 30 minutes. A ticket can be exchanged once. The server sets an HttpOnly, Secure, SameSite=Strict cookie lasting 30 days. Logout revokes the session. Removing a staff identity from STAFF_KEYS disables sessions for that identity. To revoke devices before reusing an identity, delete that actor's rows from staff_devices.

## Acceptance checks

- Book a fictional visit from one browser. A second browser must lose overlapping slots, including cleanup time. Verify reschedule, cancellation and restored availability.
- Change a Monday opening in Ժամեր from 09:00 to 10:00. Confirm the sync timestamp and check the same dentist, service and Monday on the patient page. Restore 09:00 and verify again. Open booking pages poll every five seconds. The sheet also retries every five minutes.
- Confirm anonymous staff access is denied. Scan a test QR, check the reception schedule, verify a second scan opens the dashboard in the paired browser and the used ticket fails in a fresh browser, log out and check staff access is denied again.
- Submit a fictional callback and close it in reception. Confirm a past, finished visit and check both loyalty counters. Only staff-confirmed visits count. The frequent-visit window uses two calendar months; the child reward requires three visits with confirmed child attendance.
- The assistant uses Russian rules and sheet FAQs. No LLM service or paid messaging provider is required. The app displays all appointment times in Yerevan time.

## Russian preview and patient cards

Open the patient page and choose «Мои визиты» to display the personal QR. Scan it with a phone already signed in to the staff page. Staff see current visit times, cancellation status and confirmed loyalty counts. The reference is a digest of the patient recovery key. The QR does not contain the key. Keep the recovery key for switching phones. Each patient explicitly creates or unlocks a card. Refreshing the page closes the card.

Public assets use UTF-8. public/ru.mjs translates the current Armenian sheet entries for display. Write new custom announcements and FAQ entries in Russian for this preview. Keep sheet column and tab names intact.

The visible booking page refreshes available starts every five seconds and when reopened. Each booking write independently checks conflicts with D1. A cancelled visit returns its slot to the available list when other scheduling constraints permit.

Verification included a live fictional booking, refusal of an overlapping booking, staff-only card lookup, zero bonuses for an unconfirmed visit, cancellation and release of the time. The local test suite also covers buffers and both confirmed-visit loyalty rules.


## Appointment report and admin recovery

Open «Записи» in the private spreadsheet to see date, time, dentist and status. The report refreshes every five minutes and covers upcoming visits and the last 30 days. Edit working hours in «Ժամեր». Use the controls below to manage appointments in the sheet. Keep the clinic number empty.

For staging, set the Apps Script API_URL property to your Worker origin. After install(), copy the report fingerprint from Վիճակ!B3 into the Worker secret REPORT_FINGERPRINT. The separate report credential lives in Script Properties. Generate a separate high-entropy staff recovery key and store it as the Worker secret ADMIN_RECOVERY_KEY. The staff member can paste it into «Ключ сотрудника» on another device to open a 30-day session. Store the key in a private password manager.

For a new staging sheet run install() as the administrator, then set SHEET_ACTION_FINGERPRINT on the Worker to the verifier in Վիճակ!B4. Protect the admin controls and restrict script edit access to trusted administrators. The report credential is read-only.


## Reschedule or cancel in «Записи»

1. In H2 select the booked visit. Its date and time identify the current booking.
2. For a move, enter the target date in H3 (DD.MM.YYYY or YYYY-MM-DD) and the Yerevan time in H4 (HH:MM). Choose «Перенести» in H5. For cancellation, choose «Отменить визит» in H5.
3. Read H6 for the result. Typing in H6 only edits the displayed message. A successful move says «Визит перенесён». Check the new appointment date in the staff dashboard.
4. If the move fails, check «Ժամեր» for a shift with the dentist code and weekday, then check the patient page for a free slot. A weekday row without a dentist code is ignored. Completing that row creates a recurring shift. A failed move preserves the original appointment.
