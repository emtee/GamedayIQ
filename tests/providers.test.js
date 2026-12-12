import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { generateKeyPair, SignJWT } from "jose";
import { googleSubject, sleeperDraft } from "../backend/providers.js";
import { service } from "../server.js";
import { migrate, installFeed, catalog } from "../backend/database.js";

test("signed Google credential links guest, rotates session, rejects replay and restores the account", async () => {
  const { publicKey, privateKey } = await generateKeyPair("RS256");
  const app = service(":memory:", {
    clientId: "web-client",
    verifyGoogle: (jwt, nonce) =>
      googleSubject(jwt, nonce, { audience: "web-client", keys: publicKey }),
  });
  const call = (action, cookie, data = {}) =>
    app.dispatch({ action, cookie, data });
  const sign = (nonce, sub = "account-100") =>
    new SignJWT({ nonce })
      .setProtectedHeader({ alg: "RS256" })
      .setIssuer("https://accounts.google.com")
      .setSubject(sub)
      .setAudience("web-client")
      .setIssuedAt()
      .setExpirationTime("3m")
      .sign(privateKey);
  try {
    const guest = await call("state");
    const cookie = guest.setCookie;
    await call("confirm", cookie, {
      platform: "ESPN",
      scoring: "PPR",
      raw: "WR Justin Jefferson starter",
    });
    const challenge = await call("challenge", cookie);
    const credential = await sign(challenge.nonce);
    await assert.rejects(
      call("login", cookie, { credential: await sign("wrong") }),
      /verify/,
    );
    const saved = await call("login", cookie, { credential });
    assert.ok(saved.googleLinked);
    assert.equal(saved.profileId, guest.profileId);
    assert.notEqual(saved.setCookie, cookie);
    await assert.rejects(call("chat", cookie, { question: "roster" }));
    await assert.rejects(call("login", saved.setCookie, { credential }));
    await call("logout", saved.setCookie);
    const second = await call("state");
    const next = await call("challenge", second.setCookie);
    const restored = await call("login", second.setCookie, {
      credential: await sign(next.nonce),
    });
    assert.equal(restored.profileId, guest.profileId);
    assert.equal(restored.state.team.players[0].name, "Justin Jefferson");
  } finally {
    app.close();
  }
});
test("migration is repeatable and preserves old guest context; failed refresh rolls back", () => {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec(
      "CREATE TABLE profiles(id INTEGER PRIMARY KEY,recovery TEXT UNIQUE,state TEXT NOT NULL); INSERT INTO profiles VALUES(1,NULL,'{}')",
    );
    migrate(db);
    const id = db.prepare("SELECT public_id FROM profiles").get().public_id;
    migrate(db);
    assert.equal(
      db.prepare("SELECT public_id FROM profiles").get().public_id,
      id,
    );
    const prior = catalog(db, { query: "Justin Jefferson" });
    assert.ok(prior.players[0].id);
    assert.throws(() =>
      installFeed(db, {
        season: 2026,
        // Newer timestamps, so the install is attempted and must roll back.
        asOf: { ...prior.asOf, stats: "2099-01-01T00:00:00Z" },
        players: [{}],
        games: [],
      }),
    );
    assert.deepEqual(catalog(db, { query: "Justin Jefferson" }), prior);
  } finally {
    db.close();
  }
});
test("Sleeper adapter selects owner and imports confirmed statuses; unknown IDs require correction", async () => {
  const req = async (url) => ({
    ok: true,
    json: async () =>
      url.includes("/user/")
        ? { user_id: "abc" }
        : url.endsWith("rosters")
          ? [
              { owner_id: "abc", players: ["1", "2"], starters: ["1"] },
              { owner_id: "z", players: ["3"] },
            ]
          : { sport: "nfl", scoring_settings: { rec: 0.5 } },
  });
  const result = await sleeperDraft(
    { league: "12345", username: "manager" },
    (id) => (id === "1" ? { position: "WR", name: "Example Player" } : null),
    req,
  );
  assert.equal(result.scoring, "Half-PPR");
  assert.match(result.raw, /Example Player \| starter/);
  assert.match(result.raw, /CHECK \| Sleeper ID 2/);
});

test("waiver review respects ownership, explicit availability and observed scoring", async () => {
  const app = service(":memory:");
  try {
    const cookie = app.handle({ action: "state" }).setCookie;
    app.handle({
      action: "confirm",
      cookie,
      data: {
        raw: "WR Justin Jefferson starter",
        platform: "Yahoo",
        scoring: "PPR",
      },
    });
    const data = { raw: "Josh Allen", goal: "Chase upside", available: true };
    const result = app.handle({ action: "waivers", cookie, data });
    assert.ok(result.rows[0].n >= 2);
    assert.throws(() =>
      app.handle({
        action: "waivers",
        cookie,
        data: { ...data, available: false },
      }),
    );
    assert.throws(
      () =>
        app.handle({
          action: "waivers",
          cookie,
          data: { ...data, raw: "Justin Jefferson" },
        }),
      /already/,
    );
  } finally {
    app.close();
  }
});

import {
  configureBriefing,
  dueBriefings,
  unsubscribe,
} from "../backend/briefings.js";
test("deadline reminder honors quiet time, deduplicates, and supports unsubscribe", () => {
  const db = new DatabaseSync(":memory:");
  try {
    migrate(db);
    db.prepare("INSERT INTO profiles(state) VALUES(?)").run(
      JSON.stringify({ team: { players: [{}] } }),
    );
    const day = new Date();
    day.setUTCDate(day.getUTCDate() + 1);
    day.setUTCHours(18, 0, 0, 0);
    configureBriefing(db, 1, {
      enabled: true,
      email: "tester@example.invalid",
      deadline: day.toISOString(),
      quietFrom: 22,
      quietUntil: 7,
    });
    const quiet = new Date(day);
    quiet.setUTCHours(3);
    assert.deepEqual(dueBriefings(db, quiet), []);
    const awake = new Date(day);
    awake.setUTCHours(12);
    const due = dueBriefings(db, awake);
    assert.equal(due.length, 1);
    assert.equal(dueBriefings(db, awake).length, 0);
    unsubscribe(db, due[0].stop);
    assert.equal(db.prepare("SELECT COUNT(*) n FROM alerts").get().n, 0);
  } finally {
    db.close();
  }
});
