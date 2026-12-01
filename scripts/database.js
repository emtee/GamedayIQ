import { DatabaseSync } from "node:sqlite";
import { migrate, installFeed } from "../backend/database.js";
import { fetchFeed } from "../backend/providers.js";
process.umask(0o077);
const db = new DatabaseSync(process.env.GAMEDAY_DB || "gameday.sqlite");
try {
  migrate(db);
  if (process.argv.includes("--refresh"))
    installFeed(db, await fetchFeed(Number(process.env.NFL_SEASON || 2026)));
  console.log({
    schema: db.prepare("PRAGMA user_version").get().user_version,
    players: db.prepare("SELECT count(*) AS n FROM nfl_players").get().n,
    feed: db.prepare("SELECT season,as_of FROM nfl_feed").get(),
  });
} finally {
  db.close();
}
