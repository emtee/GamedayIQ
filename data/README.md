# NFL snapshot

The bundled 2026 snapshot contains regular-season player game logs, season roster names, positions and team abbreviations, schedule results and kickoff times. It seeds a new database; the server then refreshes from the same sources every 6 hours. The roster records team membership only and cannot establish injury or game-day availability. No player photos, logos, private league rosters or news are bundled.

Source: [nflverse-data](https://github.com/nflverse/nflverse-data) releases (`rosters/roster_<season>.csv`, `stats_player/stats_player_week_<season>.csv`, `schedules/games.csv`), © nflverse contributors, licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Player IDs are the Sleeper IDs carried in the nflverse roster. GameDayIQ keeps fantasy positions and selected fields. Kicker game logs are left out because nflverse fantasy points do not score kicking.

Rebuild the bundled files with `npm run data:bundle`. Refresh a local database with `npm run data:sync`; a failed or older download leaves the installed snapshot in place.

## Insights inputs

`nfl-2026.json` also keeps per-game targets, carries, touchdowns, target share, yards after catch, rushing first downs, passing EPA and CPOE (zero values omitted, except target share, where a zero is kept). `nfl-2025-summary.json` holds completed 2025 regular-season totals per player (games, PPR and standard points, targets, mean target share, last team, and per-team game and PPR splits), built from the same nflverse-data releases for 2025 and matched by Sleeper ID. Both feed the rule-based Insights page. `npm run data:bundle` rebuilds them together; the running server still refreshes the current season every six hours and rebuilds insights after each successful refresh.
