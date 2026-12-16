# Admin area

Written December 16, 2026. The admin area lives at `/admin` on the same host as the app, for example `https://<host>/admin`. It is read-only for now.

## Pages

| Page | Shows |
| --- | --- |
| Overview | User counts (Google, recovery key, guests), people active today, this week and this month, visits per day for 14 days, feature use for 7 days, the last data sync |
| Users | Every profile with its kind, name and email (Google only), last seen, visit count and roster size. Search and filter by kind. Open a user to see their roster, visits, question count and signed-in devices. Question text is not shown. |
| Visits | Visits per day for 30 days, then each visit: who, when it started, how long it lasted, how many requests |
| Sync | What data is installed now (season feed and source timestamps, kickoffs, last-season summary, Insights cards), the refresh schedule, and the history of every sync run with its result |

A visit is one stretch of use from one profile with no gap longer than 30 minutes. Opening the app without a session cookie (a new browser, a private window, cleared cookies, or a second local copy on another port, since browsers share localhost cookies across ports) starts a guest profile. So the Users tab lists signed-in users by default, guests are counted separately, and activity counts browsers: on its first load each browser gets a `gdiq_vid` cookie holding only a random ID, kept up to 400 days, which stays the same when its guest profile is replaced. A browser can't read a device's MAC address, so this ID is the closest stable signal; clearing cookies or using a private window still looks like a new browser. Visits and sync runs are kept for 90 days. A deleted profile takes its visits with it, and guest profiles that expire after 7 days do too.

## Who can open it

Access is checked by the server on every request. Two ways in, both set in `deploy/.env` on the server:

1. **Google sign-in (preferred).** Set `GOOGLE_CLIENT_ID` (the Google OAuth web client for the host) and `GAMEDAY_ADMIN_EMAILS`, a comma-separated list of Google emails. Only emails Google marks as verified count. Sign in on the admin page with one of those accounts.
2. **Admin key (works without a Google client).** Run `npm run admin:key` on your own computer. Keep the key it prints in your password manager and put the `GAMEDAY_ADMIN_KEY_SHA256=` line it prints in `deploy/.env`. The server stores only that digest. An admin-key sign-in lasts 12 hours, and wrong keys are limited to 5 tries a minute per address.

Leave both unset and the admin area stays closed. After changing `deploy/.env`, run `docker compose up -d` in `deploy/` to restart with the new settings.

## Data model

Schema versions 5 and 6 add:

- `profiles.created`: set for new profiles; older profiles show "before tracking began".
- `visits(owner, started, last_seen, requests, visitor)`; `visitor` (version 6) is the browser ID.
- `sync_runs(source, started, finished, status, detail)`: written by the scheduled refresh, `npm run data:sync` and the bundled snapshot install. A run still marked running at startup is marked interrupted.
- `admin_sessions(key, expires)`: hashed admin-key sessions.

A database at version 6 can't be opened by an older build, so roll back by restoring a backup.

## Adding a page

Add a view to `adminView` in `backend/admin.js`, a tab in `src/Admin.jsx`, and a test in `tests/admin.test.js`.
