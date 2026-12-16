import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import http from "node:http";
import { service, createHandler } from "../server.js";
import { migrate } from "../backend/database.js";
import {
  adminEmails,
  adminView,
  keyMatches,
  pruneRecords,
  recordVisit,
  trackSync,
  VISIT_GAP,
} from "../backend/admin.js";

const KEY = "k".repeat(40);
const digest = createHash("sha256").update(KEY).digest("hex");
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
// The stand-in verifier trusts the token; the real one checks Google's signature.
const credential = (claims) => b64({ alg: "none" }) + "." + b64(claims) + ".sig";
const cookieOf = (setCookie) => setCookie.split(";")[0];

function app(options = {}) {
  return service(":memory:", {
    clientId: "web-client",
    verifyGoogle: async (jwt) => JSON.parse(Buffer.from(jwt.split(".")[1], "base64url")).sub,
    admins: adminEmails("Boss@Example.test, second@example.test"),
    adminKeyDigest: digest,
    ...options,
  });
}
async function googleSession(a, claims) {
  const guest = await a.dispatch({ action: "state" });
  const cookie = cookieOf(guest.setCookie);
  const { nonce } = await a.dispatch({ action: "challenge", cookie });
  const done = await a.dispatch({
    action: "login",
    cookie,
    data: { credential: credential({ nonce, ...claims }) },
  });
  return cookieOf(done.setCookie);
}
const admin = (a, cookie, data, ip = "local") =>
  a.dispatch({ action: "admin", cookie, data, ip });

test("admin views are closed without an allowlisted Google account or admin key", async () => {
  const a = app({ adminKeyDigest: undefined });
  try {
    const access = await admin(a, "", { view: "access" });
    assert.deepEqual(
      { admin: access.admin, google: access.googleEnabled, key: access.keyEnabled },
      { admin: false, google: true, key: false },
    );
    await assert.rejects(admin(a, "", { view: "overview" }), { status: 403 });
    const guest = cookieOf((await a.dispatch({ action: "state" })).setCookie);
    await assert.rejects(admin(a, guest, { view: "users" }), { status: 403 });
    const other = await googleSession(a, {
      sub: "g-2",
      email: "other@example.test",
      email_verified: true,
    });
    const seen = await admin(a, other, { view: "access" });
    assert.equal(seen.signedInAs, "other@example.test");
    await assert.rejects(admin(a, other, { view: "overview" }), { status: 403 });
    // An allowlisted address that Google has not verified does not count.
    const unverified = await googleSession(a, {
      sub: "g-3",
      email: "boss@example.test",
      email_verified: false,
    });
    await assert.rejects(admin(a, unverified, { view: "overview" }), { status: 403 });
    await assert.rejects(a.dispatch({ action: "adminkey", data: { key: KEY } }), { status: 401 });
  } finally {
    a.close();
  }
});

test("an allowlisted Google admin sees users, visits and sync", async () => {
  const a = app();
  try {
    const guest = cookieOf((await a.dispatch({ action: "state" })).setCookie);
    await a.dispatch({
      action: "confirm",
      cookie: guest,
      data: { platform: "ESPN", scoring: "PPR", raw: "WR Justin Jefferson starter" },
    });
    const boss = await googleSession(a, {
      sub: "g-1",
      name: "Boss",
      email: "boss@example.test",
      email_verified: true,
    });
    const access = await admin(a, boss, { view: "access" });
    assert.equal(access.admin, true);
    assert.equal(access.via, "google");

    const overview = await admin(a, boss, { view: "overview" });
    assert.equal(overview.users.total, 2);
    assert.equal(overview.users.signedIn, 1);
    assert.equal(overview.users.guests, 1);
    assert.equal(overview.users.google, 1);
    assert.equal(overview.activity.day.visitors, 2);
    assert.equal(overview.daily.length, 14);
    assert.ok(overview.features.some((f) => f.event === "confirm"));

    // Signed-in users by default; guests only when asked for.
    assert.equal((await admin(a, boss, { view: "users" })).total, 1);
    const users = await admin(a, boss, { view: "users", kind: "all" });
    assert.equal(users.total, 2);
    const withRoster = users.users.find((u) => u.rosterPlayers === 1);
    assert.equal(withRoster.kind, "Guest");
    assert.equal(withRoster.platform, "ESPN");
    assert.ok(withRoster.created && withRoster.lastSeen);
    const found = await admin(a, boss, { view: "users", q: "BOSS@" });
    assert.deepEqual(found.users.map((u) => u.email), ["boss@example.test"]);
    assert.equal((await admin(a, boss, { view: "users", kind: "guest" })).total, 1);
    await assert.rejects(admin(a, boss, { view: "users", kind: "nope" }), { status: 400 });

    const detail = await admin(a, boss, { view: "user", id: withRoster.id });
    assert.equal(detail.team.players[0].name, "Justin Jefferson");
    assert.equal(detail.visits.length, 1);
    assert.ok(detail.visits[0].requests >= 2);
    await assert.rejects(admin(a, boss, { view: "user", id: "missing" }), { status: 404 });

    const visits = await admin(a, boss, { view: "visits" });
    assert.equal(visits.daily.length, 30);
    assert.ok(visits.visits.some((v) => v.email === "boss@example.test"));

    const sync = await admin(a, boss, { view: "sync" });
    assert.ok(sync.data.feed.players > 0);
    assert.equal(sync.runs[0].source, "Bundled snapshot");
    await assert.rejects(admin(a, boss, { view: "drop" }), { status: 400 });

    // Admin calls are not counted as visits.
    const before = (await admin(a, boss, { view: "overview" })).activity.day.visits;
    await admin(a, boss, { view: "users" });
    assert.equal((await admin(a, boss, { view: "overview" })).activity.day.visits, before);
  } finally {
    a.close();
  }
});

test("the admin key opens a 12-hour admin session, limits guesses and signs out", async () => {
  const a = app();
  try {
    assert.equal(keyMatches(KEY, digest), true);
    assert.equal(keyMatches("short", digest), false);
    assert.equal(keyMatches(KEY, "not-a-digest"), false);
    for (let i = 0; i < 5; i++)
      await assert.rejects(
        a.dispatch({ action: "adminkey", data: { key: "x".repeat(40) }, ip: "198.51.100.1" }),
        { status: 401 },
      );
    await assert.rejects(
      a.dispatch({ action: "adminkey", data: { key: KEY }, ip: "198.51.100.1" }),
      { status: 429 },
    );
    const opened = await a.dispatch({ action: "adminkey", data: { key: KEY }, ip: "198.51.100.2" });
    assert.match(opened.setCookie, /^gdiq_admin=[a-f0-9]{64}; HttpOnly; SameSite=Strict; Path=\/; Max-Age=43200$/);
    const cookie = cookieOf(opened.setCookie);
    assert.equal((await admin(a, cookie, { view: "access" })).via, "key");
    assert.equal((await admin(a, cookie, { view: "overview" })).users.total, 0);
    const closed = await a.dispatch({ action: "adminlogout", cookie });
    assert.match(closed.setCookie, /Max-Age=0/);
    await assert.rejects(admin(a, cookie, { view: "overview" }), { status: 403 });
  } finally {
    a.close();
  }
});

test("visits merge within 30 minutes, are pruned after 90 days and go with a deleted profile", () => {
  const db = new DatabaseSync(":memory:");
  try {
    migrate(db);
    const owner = db.prepare("INSERT INTO profiles(state) VALUES('{}')").run().lastInsertRowid;
    const t = Date.parse("2026-12-01T12:00:00Z");
    recordVisit(db, owner, t);
    recordVisit(db, owner, t + VISIT_GAP - 1000);
    recordVisit(db, owner, t + 2 * VISIT_GAP + 1000);
    const rows = db.prepare("SELECT requests FROM visits ORDER BY started").all();
    assert.deepEqual(rows.map((r) => r.requests), [2, 1]);
    pruneRecords(db, t + 91 * 86400000);
    assert.equal(db.prepare("SELECT count(*) AS n FROM visits").get().n, 0);
    recordVisit(db, owner, t);
    db.prepare("DELETE FROM profiles WHERE id=?").run(owner);
    assert.equal(db.prepare("SELECT count(*) AS n FROM visits").get().n, 0);
  } finally {
    db.close();
  }
});

test("sync runs record their outcome, failures and runs cut off by a restart", async () => {
  const db = new DatabaseSync(":memory:");
  try {
    migrate(db);
    const ok = await trackSync(db, "Scheduled refresh", async () => ({ feed: "unchanged" }));
    assert.deepEqual(ok, { feed: "unchanged" });
    await assert.rejects(
      trackSync(db, "Manual refresh", async () => {
        throw Object.assign(Error("Data provider returned 503."), {
          outcome: { feed: "failed: Data provider returned 503.", calendar: "updated" },
        });
      }),
      /503/,
    );
    db.prepare("INSERT INTO sync_runs(source,started,status) VALUES('Scheduled refresh',?,'running')").run(Date.now());
    migrate(db);
    const runs = adminView(db, { view: "sync" }).runs;
    assert.deepEqual(
      runs.map((r) => r.status),
      ["interrupted", "failed", "ok", "ok"],
    );
    assert.equal(runs[1].detail.error, "Data provider returned 503.");
    assert.equal(runs[1].detail.calendar, "updated");
    assert.ok(adminView(db, { view: "sync" }).nextRefresh > Date.now());
  } finally {
    db.close();
  }
});

test("the scheduled refresh logs a failed provider call", async () => {
  const a = service(":memory:", {
    request: async () => ({ ok: false, status: 503 }),
    adminKeyDigest: digest,
  });
  try {
    await assert.rejects(a.refresh());
    const cookie = cookieOf((await a.dispatch({ action: "adminkey", data: { key: KEY } })).setCookie);
    const last = (await admin(a, cookie, { view: "overview" })).lastSync;
    assert.equal(last.source, "Scheduled refresh");
    assert.equal(last.status, "failed");
    assert.match(last.detail.feed, /^failed: Data provider returned 503/);
  } finally {
    a.close();
  }
});

test("a version 4 database upgrades to 5 and keeps its profiles", () => {
  const db = new DatabaseSync(":memory:");
  try {
    migrate(db);
    db.exec(`DROP TABLE visits; DROP TABLE sync_runs; DROP TABLE admin_sessions;
      DROP TRIGGER profile_created; ALTER TABLE profiles DROP COLUMN created; PRAGMA user_version=4;`);
    db.prepare("INSERT INTO profiles(state) VALUES('{}')").run();
    migrate(db);
    assert.equal(db.prepare("PRAGMA user_version").get().user_version, 6);
    const old = db.prepare("SELECT created FROM profiles").get();
    assert.equal(old.created, null);
    db.prepare("INSERT INTO profiles(state) VALUES('{}')").run();
    assert.ok(db.prepare("SELECT created FROM profiles ORDER BY id DESC").get().created > 0);
  } finally {
    db.close();
  }
});

test("a refresh keeps one profile; a browser that loses its session still counts once", async () => {
  const a = app();
  const server = http.createServer();
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  const { port } = server.address();
  server.on("request", createHandler(a, port));
  const jar = new Map();
  const load = async () => {
    const cookie = [...jar].map(([k, v]) => k + "=" + v).join("; ");
    const r = await fetch(`http://127.0.0.1:${port}/api/state`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(cookie && { Cookie: cookie }) },
      body: "{}",
    });
    const set = r.headers.getSetCookie();
    for (const c of set) {
      const [k, v] = c.split(";")[0].split("=");
      jar.set(k, v);
    }
    return { set, profileId: (await r.json()).profileId };
  };
  try {
    const first = await load();
    assert.equal(first.set.length, 2);
    assert.match(first.set[0], /^gdiq=/);
    assert.match(first.set[1], /^gdiq_vid=[a-f0-9]{32}; HttpOnly; SameSite=Lax; Path=\/; Max-Age=34560000$/);
    for (let i = 0; i < 4; i++) {
      const again = await load();
      assert.equal(again.profileId, first.profileId);
      assert.equal(again.set.length, 0);
    }
    // Session gone (expired, signed out, or a second local copy reused the cookie name).
    jar.delete("gdiq");
    const fresh = await load();
    assert.notEqual(fresh.profileId, first.profileId);
    assert.deepEqual(fresh.set.map((c) => c.split("=")[0]), ["gdiq"]);
    const key = (await a.dispatch({ action: "adminkey", data: { key: KEY } })).setCookie;
    const overview = await admin(a, cookieOf(key), { view: "overview" });
    assert.equal(overview.users.guests, 2);
    assert.equal(overview.activity.day.visitors, 1);
    assert.equal(overview.users.browsers30d, 1);
  } finally {
    server.close();
    a.close();
  }
});
