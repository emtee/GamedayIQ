import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { migrate } from "../backend/database.js";
import { fetchCalendar, fetchFeed, refreshData } from "../backend/providers.js";
import { weekboard } from "../backend/weekboard.js";

const bundled = JSON.parse(
  readFileSync(new URL("../data/kickoffs-2026.json", import.meta.url)),
);
const moved = Object.keys(bundled.kickoffs).find((id) =>
  id.startsWith("2026_14_"),
);
const csv = (rows) =>
  ["game_id,season,game_type,week,gameday,weekday,gametime"]
    .concat(
      rows.map(
        ([id, [day, time]]) => `${id},2026,REG,14,${day},Sunday,${time}`,
      ),
    )
    .join("\n");
const full = Object.entries({
  ...bundled.kickoffs,
  [moved]: ["2026-12-14", "23:45"],
});
const calendarOnly = (body) => async (url) =>
  url.endsWith("games.csv")
    ? { ok: true, text: async () => body }
    : { ok: false, status: 503 };
const times = (db) => weekboard(db, 14).games.map((g) => g.time);

test("refresh applies a moved kickoff even when the stats feed is down", async () => {
  const db = new DatabaseSync(":memory:");
  try {
    migrate(db);
    assert.ok(!times(db).includes("23:45"));
    await assert.rejects(refreshData(db, 2026, calendarOnly(csv(full))), /503/);
    assert.ok(times(db).includes("23:45"));
    assert.equal(
      weekboard(db, 14).calendarDate,
      new Date().toISOString().slice(0, 10),
    );
    await assert.rejects(refreshData(db, 2026, calendarOnly(csv([]))));
    assert.ok(times(db).includes("23:45"));
  } finally {
    db.close();
  }
});

test("a truncated or malformed calendar is rejected", async () => {
  await assert.rejects(
    fetchCalendar(2026, calendarOnly(csv(full.slice(0, 100)))),
    /Incomplete/,
  );
  await assert.rejects(
    fetchCalendar(2026, calendarOnly(csv([["x", ["soon", ""]]]))),
    /format/,
  );
});

test("the nflverse feed maps stats to Sleeper IDs and skips kicker zeros", async () => {
  const files = {
    "roster_2026.csv":
      'season,team,position,full_name,gsis_id,sleeper_id,headshot_url\n2026,MIN,WR,Justin Jefferson,00-1,6794,"https://x/a,b"\n2026,PIT,K,Chris Boswell,00-2,1945,\n2026,DAL,LB,Not Fantasy,00-3,9,',
    "stats_player_week_2026.csv":
      "player_id,season,week,season_type,team,opponent_team,fantasy_points,fantasy_points_ppr,receptions,passing_yards,rushing_yards,receiving_yards\n00-1,2026,2,REG,MIN,CHI,10.5,16.5,6,0,0,105\n00-1,2026,1,REG,MIN,GB,3,5,2,0,0,30\n00-2,2026,1,REG,PIT,CIN,0,0,0,0,0,0",
    "games.csv":
      "game_id,season,game_type,week,gameday,gametime,away_team,away_score,home_team,home_score\n" +
      Array.from(
        { length: 272 },
        (_, i) => `g${i},2026,REG,1,2026-09-10,20:20,GB,NA,MIN,NA`,
      ).join("\n"),
  };
  const request = async (url) => ({
    ok: true,
    headers: new Headers({ "last-modified": "Wed, 16 Dec 2026 10:00:00 GMT" }),
    text: async () => files[url.split("/").pop()],
  });
  const feed = await fetchFeed(2026, request);
  const jj = feed.players.find((p) => p.id === "6794");
  assert.deepEqual(jj.games.map((g) => [g.week, g.ppr]), [[1, 5], [2, 16.5]]);
  assert.deepEqual(feed.players.find((p) => p.id === "1945").games, []);
  assert.ok(!feed.players.some((p) => p.id === "9"));
  assert.equal(feed.games[0].homeScore, null);
  assert.equal(feed.asOf.stats, "2026-12-16T10:00:00.000Z");
});
