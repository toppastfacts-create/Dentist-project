# Fern Dental on your phone

## Book a test appointment

1. Open https://fern-dental-booking-preview.toppastfacts.workers.dev/ and select «Запись».
2. For a first visit choose «Создать личную карту». Save the private recovery key and tap «Я сохранил ключ». The booking form opens. Returning patients enter their saved key and select «Открыть мою карту». Use the same card to keep loyalty progress.
3. Choose a service, dentist, date and available time. Enter a fictional name and number for this preview. Press «Подтвердить запись» once. Check the date and time in «Мои визиты».
4. Show the patient QR at reception. Staff can check the name, booked time and confirmed bonuses. Keep the recovery key private. On a shared device use «Закрыть мою карту» before handing it over.

## Connect a staff phone

1. Have the owner display a fresh private staff setup QR on a second screen. Scan it within 30 minutes with the phone camera and open it in the regular browser you plan to use.
2. Bookmark https://fern-dental-booking-preview.toppastfacts.workers.dev/admin. Open that bookmark for future shifts. The session lasts up to 30 days. Signing out or clearing site data ends access. A new browser needs a fresh setup QR or the staff key.
3. Staff-key fallback: enter the private key under «Ключ сотрудника» and submit the form. This also connects the browser for up to 30 days.
4. Choose the appointment date to see its patients. Future bookings also appear in the upcoming list. Scanning a patient card on a connected phone opens that patient's visits. Select «Открыть расписание на…» to jump to their day.
5. Confirm completed visits after their end time and mark child attendance when applicable. Close handled callback requests. The open dashboard refreshes every 15 seconds.

## Check that a booking reached the database

Cloudflare D1 stores appointments. Use the protected staff dashboard and select the appointment date in Yerevan time. A new booking should appear on the next refresh. A cancellation updates its status and releases eligible times. The Google Sheet's «Վիճակ» timestamp records a clinic configuration sync. It does not track booking writes.


## Appointment report and admin recovery

Open «Записи» in the private spreadsheet to see date, time, dentist and status. The report refreshes every five minutes and covers upcoming visits and the last 30 days. Edit working hours in «Ժամեր». Use the controls below to manage appointments in the sheet. Keep the clinic number empty.

For staging, set the Apps Script API_URL property to your Worker origin. After install(), copy the report fingerprint from Վիճակ!B3 into the Worker secret REPORT_FINGERPRINT. The separate report credential lives in Script Properties. Generate a separate high-entropy staff recovery key and store it as the Worker secret ADMIN_RECOVERY_KEY. The staff member can paste it into «Ключ сотрудника» on another device to open a 30-day session. Store the key in a private password manager.


## Reschedule or cancel in «Записи»

1. In H2 select the booked visit. Its date and time identify the current booking.
2. For a move, enter the target date in H3 (DD.MM.YYYY or YYYY-MM-DD) and the Yerevan time in H4 (HH:MM). Choose «Перенести» in H5. For cancellation, choose «Отменить визит» in H5.
3. Read H6 for the result. Typing in H6 only edits the displayed message. A successful move says «Визит перенесён». Check the new appointment date in the staff dashboard.
4. If the move fails, check «Ժամեր» for a shift with the dentist code and weekday, then check the patient page for a free slot. A weekday row without a dentist code is ignored. Completing that row creates a recurring shift. A failed move preserves the original appointment.

For a one-time shift, enter the dentist code, the exact date as YYYY-MM-DD in the weekday column of Ժամեր, and the start and end times. Allow time for the service and its buffer. A dated shift opens only that date. Editing hours affects availability. Use the appointment controls to move a booked visit.
