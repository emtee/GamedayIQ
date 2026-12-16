# Free beta launch plan

Written December 16, 2026. Goal: a small invited beta at no added monthly cost, on the existing Hetzner server (SSH alias `mechanic-hetzner`).

## Data rights

Free to download does not mean licensed to reuse. There is no application or fee for a free beta. The work is choosing sources whose licence allows it and crediting them. This is not legal advice.

| Source | Used for | Terms found | Status |
| --- | --- | --- | --- |
| [nflverse-data](https://github.com/nflverse/nflverse-data) releases | Stats, rosters, schedule and kickoffs, read directly | CC BY 4.0: reuse, including commercial, with credit | In use since December 16 |
| [Sleeper API](https://docs.sleeper.com/) | Optional roster import | Free for non-commercial use only | Keep off for now; ask Sleeper before charging |

The app no longer reads the `sleeper-dashboard-data` mirror or the `nfldata` repository. The mirror was itself built from the nflverse files above; reading them directly gives the same players and scores, plus three players the mirror failed to match.

Steps:

1. Done: the refresh reads `roster_<season>.csv`, `stats_player_week_<season>.csv` and `schedules/games.csv` from nflverse-data, matching players by the Sleeper ID in the nflverse roster.
2. Done: `npm run data:bundle` rebuilt `data/nfl-2026.json` and `data/kickoffs-2026.json` from those releases.
3. Done: credit to nflverse on the privacy page; full credit and licence link in `data/README.md`.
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
- [x] Deployed with HTTPS (December 16, 2026)
- [x] Backup restored once
- [ ] Phone testing done

Next product work after launch: start/sit questions, and a way to read tester feedback.

## Running deployment

https://gameday.157-180-90-49.sslip.io, from `/opt/gamedayiq` on the server. `deploy/.env` there sets `GAMEDAY_HOST`. A daily cron job (`/etc/cron.d/gamedayiq-backup`) runs `deploy/backup.sh`. Backups stay on the server, so copying them off it is still to do, as is an uptime check.

The admin area is at `/admin`. It stays closed until admin settings are added to `deploy/.env`; see [admin.md](admin.md).

To redeploy the committed code:

```bash
git archive HEAD | ssh mechanic-hetzner 'tar -xf - -C /opt/gamedayiq && cd /opt/gamedayiq/deploy && docker compose up -d --build'
```
