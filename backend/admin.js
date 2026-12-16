import { createHash, timingSafeEqual } from "node:crypto";

// Admin area: who may see it, plus the visit and sync records it reads.
const DAY = 86400000;
export const VISIT_GAP = 30 * 60000;
export const KEEP_DAYS = 90;
const PAGE = 50;
// Unique people: the browser ID where we have one, else the profile.
const WHO = "coalesce(visitor,'profile:'||owner)";
const hash = (s) => createHash("sha256").update(s).digest("hex");
const json = (s) => {
  try {
    return s ? JSON.parse(s) : undefined;
  } catch {
    return undefined;
  }
};

// Comma-separated, case-insensitive. Only verified Google emails ever match.
export function adminEmails(value = process.env.GAMEDAY_ADMIN_EMAILS) {
  return new Set(
    (value || "")
      .split(",")
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean),
  );
}

// The optional admin key is stored only as its SHA-256 hex digest.
export function keyMatches(key, digest = process.env.GAMEDAY_ADMIN_KEY_SHA256) {
  if (typeof key !== "string" || key.length < 32 || !/^[a-f0-9]{64}$/i.test(digest || ""))
    return false;
  return timingSafeEqual(
    Buffer.from(hash(key), "hex"),
    Buffer.from(digest.toLowerCase(), "hex"),
  );
}

// A visit is a run of requests from one profile with no gap longer than 30 minutes.
// `visitor` is the browser's long-lived random ID, so one browser counts once
// even when its guest profile is replaced (expiry, sign-out, a second local copy).
export function recordVisit(db, owner, now = Date.now(), visitor = null) {
  const last = db
    .prepare("SELECT id,last_seen FROM visits WHERE owner=? ORDER BY last_seen DESC LIMIT 1")
    .get(owner);
  if (last && now - last.last_seen < VISIT_GAP)
    db.prepare("UPDATE visits SET last_seen=?,requests=requests+1,visitor=coalesce(visitor,?) WHERE id=?").run(
      now,
      visitor,
      last.id,
    );
  else
    db.prepare("INSERT INTO visits(owner,started,last_seen,requests,visitor) VALUES(?,?,?,1,?)").run(
      owner,
      now,
      now,
      visitor,
    );
}

export function pruneRecords(db, now = Date.now()) {
  const cutoff = now - KEEP_DAYS * DAY;
  db.prepare("DELETE FROM visits WHERE last_seen<?").run(cutoff);
  db.prepare("DELETE FROM sync_runs WHERE started<?").run(cutoff);
  db.prepare("DELETE FROM admin_sessions WHERE expires<?").run(now);
}

export function logSync(db, source, status, detail, started = Date.now(), finished = Date.now()) {
  db.prepare(
    "INSERT INTO sync_runs(source,started,finished,status,detail) VALUES(?,?,?,?,?)",
  ).run(source, started, finished, status, JSON.stringify(detail ?? null));
}

// Wraps a data refresh so each run leaves a row: running, then ok or failed.
export async function trackSync(db, source, run) {
  const id = db
    .prepare("INSERT INTO sync_runs(source,started,status) VALUES(?,?,'running')")
    .run(source, Date.now()).lastInsertRowid;
  const finish = (status, detail) =>
    db
      .prepare("UPDATE sync_runs SET finished=?,status=?,detail=? WHERE id=?")
      .run(Date.now(), status, JSON.stringify(detail ?? null), id);
  try {
    const outcome = await run();
    finish("ok", outcome);
    return outcome;
  } catch (e) {
    finish("failed", { error: String(e?.message || e), ...(e?.outcome || {}) });
    throw e;
  }
}

function kind(row) {
  if (row.subject) return "Google";
  if (row.recovery) return "Recovery key";
  return "Guest";
}

function userRow(row) {
  const account = json(row.account) || {};
  const state = json(row.state) || {};
  return {
    id: row.public_id,
    kind: kind(row),
    name: account.name || "",
    email: account.email || "",
    created: row.created ?? null,
    firstSeen: row.first_seen ?? null,
    lastSeen: row.last_seen ?? null,
    visits: row.visits ?? 0,
    platform: state.team?.platform || "",
    rosterPlayers: state.team?.players?.length || 0,
    reminder: !!row.reminder,
  };
}

const USERS = `SELECT p.id,p.public_id,p.recovery,p.state,p.created,i.subject,i.account,
  (SELECT count(*) FROM visits v WHERE v.owner=p.id) AS visits,
  (SELECT min(started) FROM visits v WHERE v.owner=p.id) AS first_seen,
  (SELECT max(last_seen) FROM visits v WHERE v.owner=p.id) AS last_seen,
  (SELECT 1 FROM alerts a WHERE a.owner=p.id) AS reminder
  FROM profiles p LEFT JOIN identities i ON i.owner=p.id`;

function daily(db, days, now) {
  const since = now - days * DAY;
  const rows = db
    .prepare(
      `SELECT date(started/1000,'unixepoch') AS day,count(*) AS visits,count(DISTINCT ${WHO}) AS visitors
       FROM visits WHERE started>=? GROUP BY day ORDER BY day`,
    )
    .all(since);
  const byDay = new Map(rows.map((r) => [r.day, r]));
  const out = [];
  for (let i = days - 1; i >= 0; i--) {
    const day = new Date(now - i * DAY).toISOString().slice(0, 10);
    const r = byDay.get(day);
    out.push({ day, visits: r?.visits || 0, visitors: r?.visitors || 0 });
  }
  return out;
}

function activity(db, since, now) {
  return db
    .prepare(`SELECT count(*) AS visits,count(DISTINCT ${WHO}) AS visitors FROM visits WHERE last_seen>=?`)
    .get(now - since);
}

function dataStatus(db) {
  const feed = db.prepare("SELECT season,source,as_of,format FROM nfl_feed").get();
  const calendars = db
    .prepare("SELECT season,retrieved,kickoffs FROM nfl_calendar ORDER BY season DESC")
    .all()
    .map((c) => ({
      season: c.season,
      retrieved: c.retrieved,
      games: Object.keys(json(c.kickoffs) || {}).length,
    }));
  const history = db
    .prepare("SELECT season,source,as_of,format,(SELECT count(*) FROM nfl_history h WHERE h.season=m.season) AS players FROM nfl_history_meta m ORDER BY season DESC")
    .all();
  const insights = db.prepare("SELECT built_from,built FROM insights_meta").get();
  return {
    feed: feed && {
      season: feed.season,
      source: feed.source,
      asOf: json(feed.as_of) || {},
      format: feed.format ?? 1,
      players: db.prepare("SELECT count(*) AS n FROM nfl_players").get().n,
    },
    calendars,
    history,
    insights: insights && {
      built: insights.built,
      cards: db.prepare("SELECT count(*) AS n FROM insights").get().n,
    },
  };
}

function syncRuns(db, limit) {
  return db
    .prepare("SELECT id,source,started,finished,status,detail FROM sync_runs ORDER BY started DESC,id DESC LIMIT ?")
    .all(limit)
    .map((r) => ({ ...r, detail: json(r.detail) ?? null }));
}

export const REFRESH_EVERY = 6 * 3600000;

// Read-only views for the admin page. `view` picks one; unknown views are rejected.
export function adminView(db, data = {}, now = Date.now()) {
  const view = data.view;
  if (view === "overview") {
    const count = (sql) => db.prepare(sql).get().n;
    const lastScheduled = db
      .prepare("SELECT started FROM sync_runs WHERE source='Scheduled refresh' ORDER BY started DESC LIMIT 1")
      .get();
    return {
      users: {
        total: count("SELECT count(*) AS n FROM profiles"),
        signedIn: count(
          "SELECT count(*) AS n FROM profiles WHERE recovery IS NOT NULL OR id IN (SELECT owner FROM identities)",
        ),
        guests: count(
          "SELECT count(*) AS n FROM profiles WHERE recovery IS NULL AND id NOT IN (SELECT owner FROM identities)",
        ),
        google: count("SELECT count(*) AS n FROM identities"),
        recovery: count(
          "SELECT count(*) AS n FROM profiles WHERE recovery IS NOT NULL AND id NOT IN (SELECT owner FROM identities)",
        ),
        browsers30d: count(
          `SELECT count(DISTINCT ${WHO}) AS n FROM visits WHERE last_seen>=${Math.floor(now - 30 * DAY)}`,
        ),
        reminders: count("SELECT count(*) AS n FROM alerts"),
        activeSessions: db
          .prepare("SELECT count(*) AS n FROM sessions WHERE expires>?")
          .get(now).n,
      },
      activity: {
        day: activity(db, DAY, now),
        week: activity(db, 7 * DAY, now),
        month: activity(db, 30 * DAY, now),
      },
      daily: daily(db, 14, now),
      features: db
        .prepare("SELECT event,sum(count) AS count FROM metrics WHERE day>=date(?/1000,'unixepoch') GROUP BY event ORDER BY count DESC")
        .all(now - 7 * DAY),
      lastSync: syncRuns(db, 1)[0] || null,
      nextRefresh: lastScheduled ? lastScheduled.started + REFRESH_EVERY : null,
      feedAsOf: dataStatus(db).feed?.asOf || null,
    };
  }
  if (view === "users") {
    const offset = Math.max(0, Math.floor(Number(data.offset) || 0));
    const q = typeof data.q === "string" ? data.q.trim().toLowerCase().slice(0, 100) : "";
    const filter = {
      all: "",
      signedin: " WHERE i.subject IS NOT NULL OR p.recovery IS NOT NULL",
      google: " WHERE i.subject IS NOT NULL",
      recovery: " WHERE i.subject IS NULL AND p.recovery IS NOT NULL",
      guest: " WHERE i.subject IS NULL AND p.recovery IS NULL",
    }[data.kind || "signedin"];
    if (filter === undefined) throw Object.assign(Error("Unknown user filter."), { status: 400 });
    let rows = db
      .prepare(`SELECT * FROM (${USERS}${filter}) ORDER BY last_seen IS NULL,last_seen DESC,id DESC`)
      .all()
      .map(userRow);
    if (q)
      rows = rows.filter((u) =>
        [u.id, u.name, u.email].some((v) => v.toLowerCase().includes(q)),
      );
    return { total: rows.length, offset, users: rows.slice(offset, offset + PAGE) };
  }
  if (view === "user") {
    const row = db.prepare(`${USERS} WHERE p.public_id=?`).get(String(data.id || ""));
    if (!row) throw Object.assign(Error("No such user."), { status: 404 });
    const state = json(row.state) || {};
    return {
      user: userRow(row),
      team: state.team
        ? {
            platform: state.team.platform || "",
            scoring: state.team.scoring || "",
            updated: state.team.updated || "",
            players: (state.team.players || []).map((p) => ({
              name: p.name,
              position: p.position || "",
              role: p.role || "",
              matched: !!p.nflId,
            })),
          }
        : null,
      messages: state.messages?.length || 0,
      sessions: db
        .prepare("SELECT count(*) AS n FROM sessions WHERE owner=? AND expires>?")
        .get(row.id, now).n,
      visits: db
        .prepare("SELECT started,last_seen,requests FROM visits WHERE owner=? ORDER BY started DESC LIMIT 100")
        .all(row.id)
        .map((v) => ({ started: v.started, lastSeen: v.last_seen, requests: v.requests })),
    };
  }
  if (view === "visits") {
    const offset = Math.max(0, Math.floor(Number(data.offset) || 0));
    const rows = db
      .prepare(
        `SELECT v.started,v.last_seen,v.requests,p.public_id,p.recovery,i.subject,i.account
         FROM visits v JOIN profiles p ON p.id=v.owner LEFT JOIN identities i ON i.owner=p.id
         ORDER BY v.started DESC LIMIT ? OFFSET ?`,
      )
      .all(PAGE + 1, offset);
    return {
      offset,
      more: rows.length > PAGE,
      daily: daily(db, 30, now),
      visits: rows.slice(0, PAGE).map((r) => {
        const account = json(r.account) || {};
        return {
          started: r.started,
          lastSeen: r.last_seen,
          requests: r.requests,
          user: r.public_id,
          kind: kind(r),
          name: account.name || "",
          email: account.email || "",
        };
      }),
    };
  }
  if (view === "sync") {
    const lastScheduled = db
      .prepare("SELECT started FROM sync_runs WHERE source='Scheduled refresh' ORDER BY started DESC LIMIT 1")
      .get();
    return {
      data: dataStatus(db),
      runs: syncRuns(db, 50),
      refreshEvery: REFRESH_EVERY,
      nextRefresh: lastScheduled ? lastScheduled.started + REFRESH_EVERY : null,
    };
  }
  throw Object.assign(Error("Unknown admin view."), { status: 400 });
}
