import { readFileSync } from "node:fs";
import { asksAvailability } from "../src/coach.js";
import { logSync } from "./admin.js";
import { ensureInsights, writeInsights, playerInsights, topInsights } from "./insights.js";
export function migrate(db) {
  db.exec("PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; BEGIN IMMEDIATE");
  try {
    db.exec(`CREATE TABLE IF NOT EXISTS profiles(id INTEGER PRIMARY KEY,recovery TEXT UNIQUE,state TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS sessions(key TEXT PRIMARY KEY,owner INTEGER REFERENCES profiles(id) ON DELETE CASCADE,expires INTEGER);
      CREATE TABLE IF NOT EXISTS metrics(day TEXT,event TEXT,count INTEGER,PRIMARY KEY(day,event));
      CREATE TABLE IF NOT EXISTS nfl_calendar(season INTEGER PRIMARY KEY,retrieved TEXT NOT NULL,kickoffs TEXT NOT NULL);`);
    const version = db.prepare("PRAGMA user_version").get().user_version;
    if (version > 6)
      throw Error("Database requires a newer application version.");
    if (version === 0)
      db.exec(`
      ALTER TABLE profiles ADD COLUMN public_id TEXT;
      UPDATE profiles SET public_id=lower(hex(randomblob(16)));
      CREATE UNIQUE INDEX profile_public_id ON profiles(public_id);
      CREATE TRIGGER assign_public_id AFTER INSERT ON profiles WHEN NEW.public_id IS NULL BEGIN UPDATE profiles SET public_id=lower(hex(randomblob(16))) WHERE id=NEW.id; END;
      CREATE TABLE identities(subject TEXT PRIMARY KEY,owner INTEGER UNIQUE NOT NULL REFERENCES profiles(id) ON DELETE CASCADE);
      CREATE TABLE challenges(session_key TEXT PRIMARY KEY REFERENCES sessions(key) ON DELETE CASCADE,nonce TEXT NOT NULL,expires INTEGER NOT NULL);
      CREATE TABLE nfl_players(id TEXT PRIMARY KEY,name TEXT NOT NULL,position TEXT NOT NULL,team TEXT,games TEXT NOT NULL);
      CREATE INDEX nfl_names ON nfl_players(name COLLATE NOCASE);
      CREATE TABLE nfl_feed(id INTEGER PRIMARY KEY CHECK(id=1),season INTEGER,source TEXT,as_of TEXT,games TEXT);
      PRAGMA user_version=1;`);
    if (version < 2)
      db.exec(`CREATE TABLE alerts(owner INTEGER PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,email TEXT NOT NULL,deadline TEXT NOT NULL,quiet_from INTEGER NOT NULL,quiet_until INTEGER NOT NULL);
      CREATE TABLE briefings(event TEXT PRIMARY KEY,owner INTEGER REFERENCES alerts(owner) ON DELETE CASCADE,stop_key TEXT UNIQUE,created TEXT,status TEXT);
      PRAGMA user_version=2;`);
    if (version < 3)
      db.exec(`ALTER TABLE identities ADD COLUMN account TEXT;
      PRAGMA user_version=3;`);
    if (version < 4)
      db.exec(`CREATE TABLE nfl_history(season INTEGER NOT NULL,id TEXT NOT NULL,summary TEXT NOT NULL,PRIMARY KEY(season,id));
      CREATE TABLE nfl_history_meta(season INTEGER PRIMARY KEY,source TEXT,as_of TEXT,format INTEGER);
      ALTER TABLE nfl_feed ADD COLUMN format INTEGER;
      CREATE TABLE insights(id TEXT PRIMARY KEY,rank INTEGER NOT NULL,category TEXT NOT NULL,position TEXT NOT NULL,player_id TEXT NOT NULL,card TEXT NOT NULL);
      CREATE INDEX insights_rank ON insights(rank);
      CREATE INDEX insights_player ON insights(player_id,rank);
      CREATE TABLE insights_meta(id INTEGER PRIMARY KEY CHECK(id=1),built_from TEXT,built TEXT);
      PRAGMA user_version=4;`);
    if (version < 5)
      db.exec(`ALTER TABLE profiles ADD COLUMN created INTEGER;
      CREATE TRIGGER profile_created AFTER INSERT ON profiles WHEN NEW.created IS NULL BEGIN UPDATE profiles SET created=CAST(unixepoch('subsec')*1000 AS INTEGER) WHERE id=NEW.id; END;
      CREATE TABLE visits(id INTEGER PRIMARY KEY,owner INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,started INTEGER NOT NULL,last_seen INTEGER NOT NULL,requests INTEGER NOT NULL);
      CREATE INDEX visits_owner ON visits(owner,last_seen);
      CREATE INDEX visits_started ON visits(started);
      CREATE TABLE sync_runs(id INTEGER PRIMARY KEY,source TEXT NOT NULL,started INTEGER NOT NULL,finished INTEGER,status TEXT NOT NULL,detail TEXT);
      CREATE INDEX sync_runs_started ON sync_runs(started);
      CREATE TABLE admin_sessions(key TEXT PRIMARY KEY,expires INTEGER NOT NULL);
      PRAGMA user_version=5;`);
    if (version < 6)
      db.exec(`ALTER TABLE visits ADD COLUMN visitor TEXT;
      CREATE INDEX visits_visitor ON visits(visitor,started);
      PRAGMA user_version=6;`);
    // A run still marked running at startup was cut off by a restart.
    db.exec("UPDATE sync_runs SET status='interrupted' WHERE status='running'");
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
  const history = JSON.parse(
    readFileSync(new URL("../data/nfl-2025-summary.json", import.meta.url), "utf8"),
  );
  const stored = db
    .prepare("SELECT as_of,format FROM nfl_history_meta WHERE season=?")
    .get(history.season);
  if (!stored || stored.as_of !== history.asOf || (stored.format ?? 1) < (history.format ?? 1))
    installHistory(db, history);
  const bundled = JSON.parse(
    readFileSync(new URL("../data/nfl-2026.json", import.meta.url), "utf8"),
  );
  const installed = db.prepare("SELECT season,as_of,format FROM nfl_feed").get();
  // Install the bundled snapshot on first run, or when it is newer or richer than the installed feed.
  if (!installed || isNewer(bundled, installed)) {
    const started = Date.now();
    installFeed(db, bundled);
    logSync(db, "Bundled snapshot", "ok", { feed: "updated", season: bundled.season, asOf: bundled.asOf }, started);
  }
  ensureInsights(db);
}
function isNewer(feed, installed) {
  if (feed.season !== installed.season) return feed.season > installed.season;
  const asOf = JSON.parse(installed.as_of);
  if (Object.entries(asOf).some(([k, v]) => Date.parse(feed.asOf[k]) < Date.parse(v)))
    return false;
  return (
    Object.entries(asOf).some(([k, v]) => Date.parse(feed.asOf[k]) > Date.parse(v)) ||
    (feed.format ?? 1) > (installed.format ?? 1)
  );
}
export function installHistory(db, history) {
  db.exec("BEGIN IMMEDIATE");
  try {
    db.prepare("DELETE FROM nfl_history WHERE season=?").run(history.season);
    const insert = db.prepare("INSERT INTO nfl_history VALUES(?,?,?)");
    for (const p of history.players)
      insert.run(history.season, p.id, JSON.stringify(p));
    db.prepare("INSERT OR REPLACE INTO nfl_history_meta VALUES(?,?,?,?)").run(
      history.season,
      history.source,
      history.asOf,
      history.format ?? 1,
    );
    // History feeds the season comparisons, so rebuild cards in the same transaction.
    if (db.prepare("SELECT id FROM nfl_feed").get()) writeInsights(db);
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
export function installFeed(db, feed, { build } = {}) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const previous = db.prepare("SELECT season,as_of,format FROM nfl_feed").get();
    if (
      previous &&
      (feed.season < previous.season ||
        (feed.season === previous.season &&
          Object.entries(JSON.parse(previous.as_of)).some(
            ([k, v]) => Date.parse(feed.asOf[k]) < Date.parse(v),
          )))
    )
      throw Error("Incoming snapshot is older than the installed feed.");
    if (previous && !isNewer(feed, previous)) {
      // Identical season, source timestamps and format: nothing to rewrite.
      db.exec("COMMIT");
      return false;
    }
    db.exec("DELETE FROM nfl_players");
    const insert = db.prepare("INSERT INTO nfl_players VALUES(?,?,?,?,?)");
    for (const p of feed.players)
      insert.run(p.id, p.name, p.position, p.team, JSON.stringify(p.games));
    db.prepare("INSERT OR REPLACE INTO nfl_feed VALUES(1,?,?,?,?,?)").run(
      feed.season,
      feed.source,
      JSON.stringify(feed.asOf),
      JSON.stringify(feed.games),
      feed.format ?? 1,
    );
    writeInsights(db, build);
    db.exec("COMMIT");
    return true;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
export function installCalendar(db, { season, retrieved, kickoffs }) {
  db.prepare("INSERT OR REPLACE INTO nfl_calendar VALUES(?,?,?)").run(
    season,
    retrieved,
    JSON.stringify(kickoffs),
  );
}
export function catalog(db, data) {
  const feed = db.prepare("SELECT * FROM nfl_feed").get();
  const meta = {
    season: feed.season,
    source: feed.source,
    asOf: JSON.parse(feed.as_of),
  };
  if (data.id) {
    const player = db
      .prepare("SELECT * FROM nfl_players WHERE id=?")
      .get(String(data.id));
    if (!player) throw Error("Player is absent from this snapshot.");
    return {
      ...meta,
      player: { ...player, games: JSON.parse(player.games) },
      schedule: JSON.parse(feed.games).filter(
        (g) => g.home === player.team || g.away === player.team,
      ),
    };
  }
  const query = String(data.query || "")
    .trim()
    .slice(0, 80);
  const players = db
    .prepare(
      "SELECT id,name,position,team FROM nfl_players WHERE instr(lower(name),lower(?))>0 OR upper(team)=upper(?) ORDER BY json_array_length(games)>0 DESC,name LIMIT 60",
    )
    .all(query, query);
  return { ...meta, players };
}
export function contextAnswer(db, question, team) {
  const q = question.toLowerCase();
  if (asksAvailability.test(q)) return null;
  if (/catch me up|season briefing|latest scores|schedule/.test(q)) {
    const feed = db.prepare("SELECT * FROM nfl_feed").get(),
      games = JSON.parse(feed.games);
    const final = games.filter(
      (g) => g.homeScore !== null && g.awayScore !== null,
    );
    if (!final.length) return null;
    const week = Math.max(...final.map((g) => g.week));
    return {
      version: 1,
      kind: "evidence",
      text:
        "The latest scores in the " +
        feed.season +
        " schedule snapshot are from Week " +
        week +
        ". " +
        final
          .filter((g) => g.week === week)
          .slice(-4)
          .map(
            (g) =>
              g.away + " " + g.awayScore + " at " + g.home + " " + g.homeScore,
          )
          .join(" · ") +
        ". Source: " +
        feed.source +
        ", " +
        JSON.parse(feed.as_of).schedule +
        ". Later games may have finished since this update.",
      chips: ["Get me playoff-ready", "Analyze my fantasy team"],
    };
  }
  const names = db
    .prepare(
      "SELECT id,name,position FROM nfl_players WHERE instr(?,lower(name))>0",
    )
    .all(q);
  const asksInsight = /insight|did you know|stands? out|unusual|surpris|hidden stat/.test(q);
  if (asksInsight) {
    const rosterIds =
      team && team.platform !== "Practice"
        ? team.players.map((p) => p.nflId).filter(Boolean)
        : [];
    const cards = names.length
      ? names.slice(0, 3).flatMap((p) => playerInsights(db, p.id, 2))
      : topInsights(db, rosterIds.length ? rosterIds : null, 4);
    if (cards.length) return insightAnswer(db, cards, !names.length && rosterIds.length > 0);
    if (!names.length) return null;
  }
  const chosen = names.length
    ? names
    : /roster stats|my player stats/.test(q) && team
      ? team.players.flatMap((p) =>
          db
            .prepare(
              "SELECT id,name,position FROM nfl_players WHERE lower(name)=lower(?) AND position=?",
            )
            .all(p.name, p.position),
        )
      : null;
  if (!chosen?.length) return null;
  if (!names.length && team.platform === "Practice") return null;
  const facts = chosen.slice(0, 4).map((p) => {
    const { player } = catalog(db, { id: p.id }),
      g = player.games.at(-1);
    return g
      ? p.name +
          " (Week " +
          g.week +
          " vs " +
          g.opponent +
          "): " +
          g.ppr +
          " PPR points, " +
          g.pass +
          " passing, " +
          g.rush +
          " rushing and " +
          g.receive +
          " receiving yards."
      : p.name + " has no recorded regular-season line in this snapshot.";
  });
  const extra = names.length
    ? chosen.slice(0, 2).flatMap((p) => playerInsights(db, p.id, 1))
    : [];
  if (extra.length)
    facts.push(
      ...extra.map((c) => "Did you know: " + c.player + " — " + lower(c.headline)),
    );
  const feed = db.prepare("SELECT * FROM nfl_feed").get();
  return {
    version: 1,
    kind: "evidence",
    text:
      facts.join(" ") +
      " Observed results from " +
      feed.source +
      " as of " +
      JSON.parse(feed.as_of).stats +
      ". Check current availability before lineup changes.",
    chips: ["Playoff checklist", "Analyze my fantasy team"],
  };
}
const lower = (s) => s.charAt(0).toLowerCase() + s.slice(1);
function insightAnswer(db, cards, roster) {
  const feed = db.prepare("SELECT source,as_of FROM nfl_feed").get();
  const lines = cards.map(
    (c, i) =>
      (cards[i - 1]?.player === c.player
        ? "Also: " + c.headline
        : c.player + " (" + c.meta + "): " + c.headline) +
      " " +
      c.compare.map((x) => x.label + " " + x.value).join(", ") +
      ".",
  );
  return {
    version: 1,
    kind: "evidence",
    text:
      (roster ? "From your roster: " : "") +
      lines.join(" ") +
      " Observed results from " +
      feed.source +
      " as of " +
      JSON.parse(feed.as_of).stats +
      ". Open Insights for more.",
    chips: ["Show me insights", "Analyze my fantasy team"],
  };
}
export function enrichRoster(db, team) {
  if (team.platform === "Practice") return;
  const find = db.prepare(
    "SELECT id FROM nfl_players WHERE name=? COLLATE NOCASE AND position=?",
  );
  for (const p of team.players) {
    const matches = find.all(p.name, p.position);
    if (matches.length === 1) p.nflId = matches[0].id;
  }
}
export function weeklyBrief(db, team, week) {
  if (!team) throw Error("Confirm your fantasy roster first.");
  if (!Number.isInteger(week) || week < 1 || week > 18)
    throw Error("Choose a regular-season week from 1 to 18.");
  const rows = team.players.map((p) => {
    if (!p.nflId)
      return { ...p, opponent: null, observation: "Player match pending" };
    const { player, schedule } = catalog(db, { id: p.nflId });
    const game = schedule.find((g) => g.week === week);
    const lines = player.games.filter((g) => g.week < week).slice(-3);
    const values = lines
      .map((g) =>
        team.scoring === "PPR"
          ? g.ppr
          : team.scoring === "Standard"
            ? g.standard
            : team.scoring === "Half-PPR" &&
                g.standard != null &&
                g.receptions != null
              ? g.standard + g.receptions * 0.5
              : null,
      )
      .filter(Number.isFinite);
    const observation = values.length
      ? "Last " +
        values.length +
        " recorded game" +
        (values.length === 1 ? "" : "s") +
        " before W" +
        week +
        ": " +
        (values.reduce((a, b) => a + b, 0) / values.length).toFixed(1) +
        " points/game in " +
        team.scoring +
        "."
      : "No comparable scoring history.";
    return {
      ...p,
      opponent: game
        ? game.home === player.team
          ? game.away
          : game.home
        : null,
      observation: game
        ? observation
        : "No game listed for " +
          player.team +
          " this week. Check bye and current team.",
    };
  });
  const meta = db.prepare("SELECT season,source,as_of FROM nfl_feed").get();
  return {
    week,
    rows,
    season: meta.season,
    source: meta.source,
    asOf: JSON.parse(meta.as_of),
  };
}

export function waiverShortlist(db, team, raw, goal) {
  if (!team || !["PPR", "Half-PPR", "Standard"].includes(team.scoring))
    throw Error(
      "Confirm your roster and league scoring before reviewing waivers.",
    );
  if (typeof raw !== "string" || raw.length > 1500)
    throw Error("Enter up to 15 available names.");
  const names = [
    ...new Set(
      raw
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  ];
  if (!names.length || names.length > 15)
    throw Error("Enter 1 to 15 available players, one per line.");
  const rows = [];
  for (const name of names) {
    if (team.players.some((p) => p.name.toLowerCase() === name.toLowerCase()))
      throw Error(name + " is already on your roster.");
    const matches = db
      .prepare("SELECT * FROM nfl_players WHERE name=? COLLATE NOCASE")
      .all(name);
    if (matches.length !== 1)
      throw Error("Check the full player name for " + name + ".");
    const p = matches[0],
      last = JSON.parse(p.games).slice(-3);
    const points = last
      .map((g) =>
        team.scoring === "Standard"
          ? g.standard
          : team.scoring === "PPR"
            ? g.ppr
            : g.receptions != null && g.standard != null
              ? g.standard + g.receptions / 2
              : null,
      )
      .filter(Number.isFinite);
    if (points.length < 2) {
      rows.push({
        name: p.name,
        position: p.position,
        value: null,
        n: points.length,
      });
      continue;
    }
    rows.push({
      name: p.name,
      position: p.position,
      value:
        goal === "Chase upside" ? Math.max(...points) : Math.min(...points),
      n: points.length,
    });
  }
  rows.sort(
    (a, b) =>
      (b.value ?? -Infinity) - (a.value ?? -Infinity) ||
      a.name.localeCompare(b.name),
  );
  const asOf = JSON.parse(
    db.prepare("SELECT as_of FROM nfl_feed").get().as_of,
  ).stats;
  return {
    rows,
    source: "nflverse",
    asOf,
    measure:
      goal === "Chase upside"
        ? "Highest observed score"
        : "Lowest observed score",
    scoring: team.scoring,
  };
}
