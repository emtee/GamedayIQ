// Regenerates the bundled offline snapshots in data/ from the upstream mirror.
import { writeFileSync, renameSync } from "node:fs";
import { fetchFeed, fetchHistory } from "../backend/providers.js";
const season = Number(process.env.NFL_SEASON || 2026);
const write = (name, value) => {
  const target = new URL("../data/" + name, import.meta.url);
  const temp = new URL("../data/." + name + ".tmp", import.meta.url);
  writeFileSync(temp, JSON.stringify(value));
  renameSync(temp, target);
};
const [feed, history] = await Promise.all([
  fetchFeed(season),
  fetchHistory(season - 1),
]);
write("nfl-" + season + ".json", feed);
write("nfl-" + (season - 1) + "-summary.json", history);
console.log({
  season,
  players: feed.players.length,
  stats: feed.asOf.stats,
  history: history.players.length,
});
