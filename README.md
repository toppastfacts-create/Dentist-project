# Fern Dental clinic preview

The Russian patient and staff interfaces run on Cloudflare Workers with D1. Deploy from this branch with Wrangler using `wrangler deploy --config wrangler.jsonc`. This configuration targets the existing preview database. Keep staff credentials, pairing images and sheet credentials private. Use fictional patient details.

- Patient booking: https://fern-dental-booking-preview.toppastfacts.workers.dev/
- Staff dashboard: https://fern-dental-booking-preview.toppastfacts.workers.dev/admin
- The deployable client is in public/. The Worker is in worker.mjs. Run node --test clinic.test.mjs to verify the database rules.
- Patients create a personal card, save its recovery key and use it for later bookings. Refreshing closes the card. Close it before handing a device to anyone. Older saved keys still access their original records. Staff must review mixed legacy profiles individually.
- Scan a patient QR on a paired staff phone to check appointment status and confirmed bonus counts. Pair a staff phone privately using issue-phone.py. Tickets expire after 30 minutes and work once. The staff session lasts 30 days.
- The private sheet uses an installable edit trigger and five-minute retry. Keep its existing tab names and IDs. Enter custom display text in Russian. The visible booking page refreshes availability every five seconds.
