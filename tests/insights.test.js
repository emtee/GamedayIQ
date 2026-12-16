import test from "node:test";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { service } from "../server.js";
import { migrate, installFeed, installHistory } from "../backend/database.js";
import { insightsPage, topInsights } from "../backend/insights.js";
import { depth, summarizeSeason } from "../backend/normalize.js";

const game = (week, team, fields) => ({
  week,
  opponent: "OPP",
  team,
  ppr: 0,
  standard: 0,
  receptions: 0,
  pass: 0,
  rush: 0,
  receive: 0,
  ...fields,
});
const weeks = (n, team, fields) =>
  Array.from({ length: n }, (_, i) => game(i + 1, team, fields(i)));

function fixtureDb() {
  const db = new DatabaseSync(":memory:");
  migrate(db);
  installHistory(db, {
    season: 2025,
    source: "fixture",
    asOf: "2026-01-10T00:00:00Z",
    players: [
      { id: "1", name: "Riser Back", position: "RB", team: "CAR", games: 10, ppr: 84, standard: 70, targets: 20, targetShare: 0.05 },
      { id: "2", name: "Mover Back", position: "RB", team: "SEA", games: 10, ppr: 113, standard: 100, targets: 20, targetShare: 0.05, teams: { SEA: { games: 10, ppr: 113 } } },
      // Split season: 3 games with ATL, then 9 with MIN. Only the MIN games count for MIN.
      { id: "5", name: "Split Passer", position: "QB", team: "MIN", games: 12, ppr: 150, standard: 150, targets: 0, targetShare: 0, teams: { ATL: { games: 3, ppr: 60 }, MIN: { games: 9, ppr: 90 } } },
      { id: "3", name: "Usage Wideout", position: "WR", team: "GB", games: 10, ppr: 50, standard: 40, targets: 40, targetShare: 0.12 },
    ],
  });
  installFeed(db, {
    season: 2026,
    source: "fixture",
    asOf: { rosters: "2099-01-01T00:00:00Z", stats: "2099-01-01T00:00:00Z", schedule: "2099-01-01T00:00:00Z" },
    players: [
      { id: "1", name: "Riser Back", position: "RB", team: "CAR", games: weeks(8, "CAR", () => ({ ppr: 22, carries: 15, rushFd: 5 })) },
      { id: "2", name: "Mover Back", position: "RB", team: "KC", games: weeks(8, "KC", () => ({ ppr: 23.9 })) },
      // One explicit zero-share game: the average is 7 × 0.32 / 8 = 0.28, not 0.32.
      { id: "3", name: "Usage Wideout", position: "WR", team: "GB", games: weeks(8, "GB", (i) => ({ ppr: 17.2, targetShare: i === 0 ? 0 : 0.32, receive: 60, yac: 30 })) },
      { id: "5", name: "Split Passer", position: "QB", team: "LV", games: weeks(8, "LV", () => ({ ppr: 16, attempts: 32, epa: 4 })) },
      { id: "4", name: "Hot Hand", position: "WR", team: "DAL", games: weeks(6, "DAL", (i) => ({ ppr: i < 3 ? 8 : 24 })) },
    ],
    games: [{ week: 1, home: "CAR", away: "KC", homeScore: 1, awayScore: 0 }],
  });
  return db;
}

test("insight cards are computed from the stored game logs", () => {
  const db = fixtureDb();
  try {
    const cards = insightsPage(db, {}).cards;
    const by = (type, player) => cards.find((c) => c.type === type && c.player === player);
    const breakout = by("breakout", "Riser Back");
    assert.deepEqual(breakout.compare.map((x) => x.value), ["8.4", "22.0"]);
    assert.match(breakout.headline, /^Up 13\.6 PPR points per game/);
    const move = by("team", "Mover Back");
    assert.equal(move.meta, "RB · SEA → KC");
    assert.deepEqual(move.compare.map((x) => x.value), ["11.3", "23.9"]);
    assert.match(move.headline, /More than doubled/);
    assert.equal(by("breakout", "Mover Back"), undefined, "team changers are not double counted as breakouts");
    const usage = by("usage", "Usage Wideout");
    assert.deepEqual(usage.compare.map((x) => x.value), ["12%", "28%"]);
    const split = by("team", "Split Passer");
    assert.equal(split.meta, "QB · MIN → LV");
    assert.deepEqual(split.compare.map((x) => x.value), ["10.0", "16.0"], "prior average uses MIN games only");
    assert.equal(cards.filter((c) => c.type === "epa").length, 0, "a lone qualifying QB gets no ranking card");
    const streak = by("streak", "Hot Hand");
    assert.match(streak.headline, /^3 straight games with 20\+ PPR/);
    assert.ok(cards.every((c) => c.week === 8 || c.week === 6));
  } finally {
    db.close();
  }
});

test("bundled snapshot produces varied, well-formed cards with filters and paging", () => {
  const db = new DatabaseSync(":memory:");
  try {
    migrate(db);
    const first = insightsPage(db, {});
    assert.equal(first.cards.length, 12);
    assert.ok(first.next > 0);
    assert.ok(new Set(first.cards.map((c) => c.type)).size >= 5);
    const all = [];
    for (let cursor = 0; cursor != null; ) {
      const page = insightsPage(db, { cursor });
      all.push(...page.cards);
      cursor = page.next;
    }
    assert.ok(all.length >= 40);
    const perPlayer = {};
    for (const c of all) {
      perPlayer[c.playerId] = (perPlayer[c.playerId] || 0) + 1;
      const text = [c.headline, c.why, c.meta, ...c.compare.flatMap((x) => [x.label, x.value])].join(" ");
      assert.doesNotMatch(text, /undefined|NaN|null|Infinity/, c.id);
      assert.equal(c.compare.length, 2);
    }
    assert.ok(Object.values(perPlayer).every((n) => n <= 2));
    const rbs = insightsPage(db, { category: "Hidden stats", position: "RB" });
    assert.ok(rbs.cards.length && rbs.cards.every((c) => c.position === "RB" && c.category === "Hidden stats"));
    assert.equal(insightsPage(db, { category: "Bogus" }).cards.length, 12, "unknown filters are ignored");
  } finally {
    db.close();
  }
});

test("insights API serves sessions and chat answers from insight cards", () => {
  const app = service(":memory:");
  try {
    const cookie = app.handle({ action: "state" }).setCookie;
    assert.throws(() => app.handle({ action: "insights" }), /start a session/);
    const page = app.handle({ action: "insights", cookie, data: { position: "QB" } });
    assert.ok(page.cards.length && page.cards.every((c) => c.position === "QB"));
    const top = page.cards[0];
    const reply = app.handle({
      action: "chat",
      cookie,
      data: { question: "What stands out about " + top.player + "?" },
    }).state.messages.at(-1).reply;
    assert.equal(reply.kind, "evidence");
    assert.ok(reply.text.includes(top.headline), reply.text);
    const general = app.handle({ action: "chat", cookie, data: { question: "Show me insights" } }).state.messages.at(-1).reply;
    assert.match(general.text, /Observed results from nflverse/);
  } finally {
    app.close();
  }
});

test("roster insight questions prefer the confirmed roster", () => {
  const db = fixtureDb();
  try {
    const cards = topInsights(db, ["3"], 4);
    assert.ok(cards.length && cards.every((c) => c.playerId === "3"));
  } finally {
    db.close();
  }
});

test("snapshot fields keep explicit zero target shares and omit missing values", () => {
  assert.deepEqual(depth({ target_share: "0", carries: "0" }), { targetShare: 0 });
  assert.deepEqual(depth({ carries: "3", targets: "NA", passing_epa: "" }), { carries: 3 });
  const row = (week, team, ppr, share) => ({
    player_id: "00-9",
    season: "2025",
    season_type: "REG",
    week: String(week),
    team,
    fantasy_points_ppr: String(ppr),
    fantasy_points: String(ppr),
    targets: "1",
    target_share: share,
  });
  const prior = summarizeSeason(
    2025,
    [{ season: "2025", sleeper_id: "9", gsis_id: "00-9", full_name: "Zero Share", position: "WR", team: "B" }],
    [row(3, "B", 6, "NA"), row(1, "A", 10, "0.2"), row(2, "B", 4, "0")],
    "2026-01-10T00:00:00Z",
  ).players[0];
  assert.equal(prior.targetShare, 0.1, "zero counts, missing is skipped");
  assert.equal(prior.team, "B", "last team comes from the latest week");
  assert.deepEqual(prior.teams, { A: { games: 1, ppr: 10 }, B: { games: 2, ppr: 10 } });
});

test("a failed card build rolls back the feed and keeps the previous cards", () => {
  const db = fixtureDb();
  try {
    const feed = () => db.prepare("SELECT as_of FROM nfl_feed").get().as_of;
    const before = { feed: feed(), cards: insightsPage(db, {}).cards };
    const newer = { rosters: "2099-02-01T00:00:00Z", stats: "2099-02-01T00:00:00Z", schedule: "2099-02-01T00:00:00Z" };
    assert.throws(
      () =>
        installFeed(
          db,
          { season: 2026, source: "fixture", asOf: newer, players: [{ id: "1", name: "Riser Back", position: "RB", team: "CAR", games: [] }], games: [] },
          { build: () => { throw Error("card build failed"); } },
        ),
      /card build failed/,
    );
    assert.equal(feed(), before.feed);
    assert.deepEqual(insightsPage(db, {}).cards, before.cards);
    assert.equal(db.prepare("SELECT count(*) n FROM nfl_players").get().n, 5);
  } finally {
    db.close();
  }
});

test("reinstalling an identical snapshot writes nothing", () => {
  const db = new DatabaseSync(":memory:");
  try {
    migrate(db);
    const bundled = JSON.parse(readFileSync(new URL("../data/nfl-2026.json", import.meta.url), "utf8"));
    const changes = () => db.prepare("SELECT total_changes() AS n").get().n;
    const start = changes();
    assert.equal(installFeed(db, bundled), false);
    migrate(db);
    assert.equal(changes(), start);
    assert.equal(installFeed(db, { ...bundled, format: bundled.format + 1 }), true, "a richer format reinstalls");
  } finally {
    db.close();
  }
});
