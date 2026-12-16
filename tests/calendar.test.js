import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { migrate } from "../backend/database.js";
import { fetchCalendar, refreshData } from "../backend/providers.js";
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
    assert.notEqual(weekboard(db, 14).calendarDate, bundled.retrieved);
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
