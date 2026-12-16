# NFL snapshot

The bundled 2026 snapshot contains observed regular-season player game logs, season roster names, positions and team abbreviations, and schedule results. Each family carries its upstream generation timestamp. Player IDs use the mirror’s Sleeper crosswalk. The season roster records membership in the source snapshot and cannot establish injury or game-day availability.

Attribution: nflverse contributors (weekly player statistics and rosters), Lee Sharpe and nflverse (schedules), and Anton Wilms (JSON normalization and identifier joins). GameDayIQ selects fantasy positions and fields and combines the three families. See the upstream [data catalog](https://github.com/antonwilms/sleeper-dashboard-data/blob/main/data-catalog.md), [nflverse-data license and exceptions](https://github.com/nflverse/nflverse-data), and [schedule source](https://github.com/nflverse/nfldata). This local evaluation snapshot requires a dataset-specific rights review before commercial redistribution. No player photos, league logos, private league rosters or news are bundled.

Regenerate with npm run data:sync. It reads roster/2026.json, gamelogs/2026.json and schedule/2026.json under nflverse/ in antonwilms/sleeper-dashboard-data and updates SQLite atomically. A failed refresh preserves the prior snapshot.

The same refresh reads kickoff dates and times from data/games.csv in [nflverse/nfldata](https://github.com/nflverse/nfldata). The bundled kickoffs-2026.json covers a new database and is used when it is newer than the last refreshed calendar.
