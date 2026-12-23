# LumaDesk on Vercel

Deploy this repository as a Vercel project with the root directory at the repository root. The static interface is in `public` and the server API runs in `api`.

## Google Sheets

Create a Google Cloud service account in a project with the Google Sheets API enabled. Share only the LumaDesk spreadsheet with the service account email as Editor. Do not enable domain-wide delegation. The spreadsheet needs these tabs and headers in row 1:

- Tickets — id, room, title, description, technician, status, created, updated
- Messages — ticketId, text, role, date
- Events — id, title, date, type
- Forms — id, restaurant, requester, pic, phone, date, status, created

## Vercel environment variables

Set these as server-side variables for Production and redeploy.

| Variable | Value |
| --- | --- |
| GOOGLE_SHEET_ID | Spreadsheet ID from its URL |
| GOOGLE_SERVICE_ACCOUNT_JSON | Complete service account JSON, stored as a secret |
| TECH_USERNAME | Technician login name, defaults to admin |
| TECH_PASSWORD | A strong unique password |
| SESSION_SECRET | At least 32 random characters |

Keep credentials out of Git and browser code. Restrict spreadsheet sharing to trusted operators and the service account. The public form is at /report and the technician login at /login. The app fails closed when credentials are missing.

Google Sheets and Vercel have usage limits. For a busy public service, add a durable rate limiter and move to a transactional database. The in-memory login throttle is best effort across serverless instances. Concurrent edits of the same ticket can overwrite each other.
