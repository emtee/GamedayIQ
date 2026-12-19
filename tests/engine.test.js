import test from "node:test";
import assert from "node:assert/strict";
import {
  parseRoster,
  respond,
  practice,
  starters,
  audit,
} from "../src/coach.js";
import { service } from "../server.js";
test("all starters return relevant actions", () =>
  assert.deepEqual(
    starters.map((s) => respond(s).kind),
    ["import", "answer", "answer", "answer"],
  ));
test("unconfirmed and duplicate players require review", () => {
  for (const raw of [
    "WR",
    "unknown player",
    "WR | A | any",
    "WR A bench\nWR | a | bench",
    "",
  ])
    assert.throws(() => parseRoster(raw));
});
test("audit respects confirmed status and unknown scoring", () => {
  const team = {
    players: parseRoster("RB Ada bye\nWR | Bea | locked"),
    scoring: "Unknown",
  };
  assert.match(audit(team).text, /Ada \(bye\)/);
  assert.match(audit(team).text, /Bea \(locked\)/);
  assert.match(audit(team).text, /Confirm your league scoring/);
});
test("practice decision depends on the preceding exercise", () => {
  assert.match(respond("Start Alex Lane", null, "practice").text, /steadier/);
  assert.match(respond("Start Alex Lane", null, "").text, /Open the practice/);
});
test("private context survives save and resume and is removed by deletion", () => {
  const app = service(":memory:");
  const api = (action, cookie, data) => app.handle({ action, cookie, data });
  try {
    const a = api("state").setCookie,
      b = api("state").setCookie;
    api("confirm", a, { raw: practice, platform: "Practice", scoring: "PPR" });
    assert.equal(api("state", b).state.team, null);
    const key = api("save", a).recovery;
    api("logout", a);
    assert.throws(() => api("chat", a, { question: "football" }));
    assert.throws(() => api("resume", b, { code: "bogus" }));
    const resumed = api("resume", b, { code: key });
    assert.equal(resumed.state.team.players.length, 3);
    api("delete", resumed.setCookie);
    assert.throws(() => api("resume", b, { code: key }));
  } finally {
    app.close();
  }
});
test("readable recovery keys resume loosely typed and limit failed guesses", () => {
  const app = service(":memory:");
  const api = (action, cookie, data, ip) =>
    app.handle({ action, cookie, data, ip });
  try {
    const a = api("state").setCookie;
    const key = api("save", a).recovery;
    assert.match(key, /^[a-z]+-[a-z]+-[a-z]+-\d{4}$/);
    api("logout", a);
    const b = api("state").setCookie;
    const loose = "  " + key.toUpperCase().replaceAll("-", " ") + " ";
    assert.ok(api("resume", b, { code: loose }).setCookie);
    const c = api("state").setCookie;
    for (let i = 0; i < 10; i++)
      assert.throws(
        () => api("resume", c, { code: "wrong-guess-" + i }, "203.0.113.9"),
        /not recognized/,
      );
    assert.throws(
      () => api("resume", c, { code: key }, "203.0.113.9"),
      /Too many recovery attempts/,
    );
    assert.ok(api("resume", c, { code: key }, "203.0.113.10").setCookie);
  } finally {
    app.close();
  }
});
test("bounded guest request rate", () => {
  const app = service(":memory:");
  try {
    const cookie = app.handle({ action: "state" }).setCookie;
    for (let i = 1; i < 90; i++) app.handle({ action: "state", cookie });
    assert.throws(() => app.handle({ action: "state", cookie }), /Pause/);
  } finally {
    app.close();
  }
});
import { compareSlot } from "../src/comparison.js";
test("same estimated ranges give goal-dependent choices and respect locks", () => {
  const team = { players: parseRoster(practice), scoring: "PPR" };
  const data = {
    first: team.players[0].id,
    second: team.players[1].id,
    rangeA: [8, 14],
    rangeB: [4, 21],
    eligible: true,
    goal: "Protect a lead",
  };
  assert.match(compareSlot(team, data).text, /^Alex Lane/);
  assert.match(
    compareSlot(team, { ...data, goal: "Chase upside" }).text,
    /^Jordan Reedley/,
  );
  assert.match(
    compareSlot(team, { ...data, rangeB: [8, 16] }).text,
    /^Both players/,
  );
  assert.throws(() => compareSlot(team, { ...data, eligible: false }));
  assert.throws(() => compareSlot(team, { ...data, rangeA: [15, 8] }));
  team.players[0].role = "locked";
  assert.throws(() => compareSlot(team, data));
});

test("old roster statuses are withheld pending a refresh", () => {
  const team = {
    players: parseRoster(practice),
    scoring: "PPR",
    updated: "2000-01-01T00:00:00Z",
  };
  assert.equal(audit(team).kind, "refresh");
  assert.throws(() => compareSlot(team, {}), /Refresh/);
});
