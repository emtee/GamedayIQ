# Free beta launch plan

Written December 16, 2026. Goal: a small invited beta at no added monthly cost, on the existing Hetzner server (SSH alias `mechanic-hetzner`).

## Data rights

Free to download does not mean licensed to reuse. There is no application or fee for a free beta. The work is choosing sources whose licence allows it and crediting them. This is not legal advice.

| Source | Used for | Terms found | Action |
| --- | --- | --- | --- |
| [nflverse-data](https://github.com/nflverse/nflverse-data) releases | Not read directly yet | CC BY 4.0: reuse, including commercial, with credit and a licence link | Switch to this |
| [sleeper-dashboard-data](https://github.com/antonwilms/sleeper-dashboard-data) | Stats, rosters, schedule (today) | No licence file | Stop using |
| [nfldata](https://github.com/nflverse/nfldata) | Kickoff times | No licence file | Use the `schedules` release in nflverse-data |
| [Sleeper API](https://docs.sleeper.com/) | Optional roster import | Free for non-commercial use only | Keep off for now; ask Sleeper before charging |

Steps:

1. Read `stats_player_week_2026.csv`, `roster_2026.csv` and `schedules/games.csv` from nflverse-data releases. All three download links responded on December 16. Confirm that the columns and player IDs match what the app needs before switching.
2. Replace the bundled `data/nfl-2026.json` and `data/kickoffs-2026.json` with files built from those releases.
3. Add the CC BY 4.0 credit and licence link to the privacy page and `data/README.md`.
4. Before charging anyone: get legal advice on NFL-originated data (the licence does not settle upstream rights) and get Sleeper's written permission if import is on.

## Hosting

The server has 2 vCPUs, 3.7 GB RAM (about 2.6 GB available), 55 GB free disk, Docker, and nothing listening on ports 80 or 443. It runs other projects, which this plan does not touch.

| Need | Free choice |
| --- | --- |
| Compute | The existing server |
| HTTPS | Caddy with Let's Encrypt |
| Hostname | A DuckDNS subdomain (needs a sign-in), or `sslip.io` (no account) |
| Uptime alerts | UptimeRobot free tier, or similar |
| Backups | Daily SQLite backup on the server, copied to your Mac |

Steps:

1. Add a `Dockerfile` (Node 22 and Tesseract) and a compose file for the app and Caddy under `/opt/gamedayiq`. Both use host networking, because the app listens on loopback only. Run the app as a non-root user with a memory limit and `restart: unless-stopped`.
2. Allow ports 80 and 443 in `ufw`, and in the Hetzner Cloud firewall if one is attached.
3. Start with `GAMEDAY_ORIGIN=https://<hostname>`.
4. Back up daily with `sqlite3 .backup`, keep 14 days (the privacy page promises no longer), and restore one backup as a test.
5. Point an uptime check at the home page.
6. Test on an iPhone and an Android phone: keyboard, safe areas, screenshot upload, recovery key.
7. Optional: create a Google OAuth web client for the hostname and set `GOOGLE_CLIENT_ID`.

## Invite checklist

- [x] Privacy notice and contact address
- [x] Injury questions no longer answered with old statistics
- [ ] Data sources switched and credited
- [ ] Deployed with HTTPS
- [ ] Backup restored once
- [ ] Phone testing done

Next product work after launch: start/sit questions, and a way to read tester feedback.
