# Fern Dental · Ֆեռն Դենթալ

Armenian-language clinic booking and reception, backed by Cloudflare D1. This branch is the upgrade candidate. The existing Pages demo remains available until the clinic backend is connected.

- Patients can reserve, reschedule, cancel, recover their visit history on another device and see rewards.
- The clinic edits availability and Armenian FAQ content in a private Google Sheet. Reception confirms completed visits, records child attendance, and handles callbacks.
- All booking writes revalidate the active schedule in SQLite. Visits and callback contacts stay in the database. The assistant runs entirely on deterministic rules.

[Deployment and operations](SETUP.md) · [Աղյուսակի ուղեցույց կլինիկայի համար](DENTIST-GUIDE.md)

Run the database and authorization tests with Node 24.10 or newer:

    node --test clinic.test.mjs

The clinic phone starts empty. Preview mode is for fictional data. The Pages URL becomes the database-backed app after configuring the Worker endpoint and promoting this branch.
