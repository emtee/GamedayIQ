// Rebuilds the bundled snapshot that seeds a new database, from nflverse-data.
import { writeFileSync } from "node:fs";
import { fetchCalendar, fetchFeed } from "../backend/providers.js";
const season = Number(process.env.NFL_SEASON || 2026);
const [feed, calendar] = await Promise.all([
  fetchFeed(season),
  fetchCalendar(season),
]);
const out = (name, value, indent) =>
  writeFileSync(
    new URL("../data/" + name, import.meta.url),
    JSON.stringify(value, null, indent) + (indent ? "\n" : ""),
  );
out(`nfl-${season}.json`, feed);
out(`kickoffs-${season}.json`, { season, source: "nflverse-data schedules", ...calendar }, 1);
console.log({ players: feed.players.length, games: feed.games.length, asOf: feed.asOf });
