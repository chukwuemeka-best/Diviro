# DIVIRO

Notes, notices, library, Showcase and exam results for Nigerian primary and secondary schools.

- **App:** plain JavaScript web app (PWA). No build step. `index.html` is the entry point.
- **Database and sign-in:** Supabase (`supabase/migrations`).
- **Server functions:** `supabase/functions` (Backblaze B2 upload and download links, Paystack payments).
- **Files:** Backblaze B2.
- **Tests:** `node tests/functions.test.mjs` (server functions) and `node tests/ui.test.mjs` (every screen on phone and laptop, needs Playwright).

To go live, follow **DEPLOY.md**.
