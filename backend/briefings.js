import { createHash, randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
const digest = (s) => createHash("sha256").update(s).digest("hex");
export function preferences(db, owner) {
  const row = db
    .prepare(
      "SELECT email,deadline,quiet_from AS quietFrom,quiet_until AS quietUntil FROM alerts WHERE owner=?",
    )
    .get(owner);
  return row || null;
}
export function configureBriefing(db, owner, data) {
  if (data.enabled === false) {
    db.prepare("DELETE FROM alerts WHERE owner=?").run(owner);
    return null;
  }
  if (
    data.enabled !== true ||
    typeof data.email !== "string" ||
    data.email.length > 254 ||
    !/^[-A-Za-z0-9._+]+@[-A-Za-z0-9.]+\.[A-Za-z]{2,}$/.test(data.email)
  )
    throw Error("Enter an email address and opt in.");
  const time = Date.parse(data.deadline);
  if (
    !Number.isFinite(time) ||
    time <= Date.now() ||
    time > Date.now() + 45 * 86400000
  )
    throw Error("Choose a future lineup deadline within 45 days.");
  if (
    ![data.quietFrom, data.quietUntil].every(
      (x) => Number.isInteger(x) && x >= 0 && x <= 23,
    )
  )
    throw Error("Choose valid UTC quiet hours.");
  db.prepare(
    "INSERT INTO alerts(owner,email,deadline,quiet_from,quiet_until) VALUES(?,?,?,?,?) ON CONFLICT(owner) DO UPDATE SET email=excluded.email,deadline=excluded.deadline,quiet_from=excluded.quiet_from,quiet_until=excluded.quiet_until",
  ).run(
    owner,
    data.email,
    new Date(time).toISOString(),
    data.quietFrom,
    data.quietUntil,
  );
  return preferences(db, owner);
}
export function unsubscribe(db, token) {
  if (typeof token === "string" && /^[0-9a-f]{64}$/.test(token))
    db.prepare(
      "DELETE FROM alerts WHERE owner IN(SELECT owner FROM briefings WHERE stop_key=?)",
    ).run(digest(token));
}
export function dueBriefings(db, now = new Date()) {
  const rows = db
    .prepare(
      "SELECT a.*,p.public_id,p.state FROM alerts a JOIN profiles p ON a.owner=p.id",
    )
    .all();
  const asOf = JSON.parse(db.prepare("SELECT as_of FROM nfl_feed").get().as_of);
  const due = [];
  for (const row of rows) {
    const hour = now.getUTCHours(),
      from = row.quiet_from,
      until = row.quiet_until;
    if (
      from < until
        ? hour >= from && hour < until
        : from > until && (hour >= from || hour < until)
    )
      continue;
    const team = JSON.parse(row.state).team;
    if (!team) continue;
    const remaining = Date.parse(row.deadline) - now.getTime();
    if (remaining <= 0 || remaining > 24 * 3600000) continue;
    const key = digest([row.owner, row.deadline, row.email].join("/"));
    const stop = randomBytes(32).toString("hex");
    const inserted = db
      .prepare(
        "INSERT OR IGNORE INTO briefings(event,owner,stop_key,created,status) VALUES(?,?,?,?,?)",
      )
      .run(key, row.owner, digest(stop), now.toISOString(), "queued");
    if (inserted.changes)
      due.push({
        key,
        stop,
        to: row.email,
        deadline: row.deadline,
        count: team.players.length,
        asOf: asOf.stats,
      });
  }
  return due;
}
export async function deliverBriefings(db, send, origin) {
  for (const item of dueBriefings(db)) {
    if (!send) {
      db.prepare(
        "UPDATE briefings SET status='local preview' WHERE event=?",
      ).run(item.key);
      continue;
    }
    // Claim once before transport. Ambiguous delivery requires operator review to avoid duplicate mail.
    db.prepare("UPDATE briefings SET status='sending' WHERE event=?").run(
      item.key,
    );
    try {
      await send(
        item.to,
        "GameDayIQ lineup reminder",
        "Your confirmed lineup deadline is " +
          item.deadline +
          ". Review your " +
          item.count +
          " roster entries, bye weeks and locks on your league platform. Stats snapshot: " +
          item.asOf +
          ".\n\nOpen GameDayIQ: " +
          origin +
          "\nManage this reminder: " +
          origin +
          "/?unsubscribe=" +
          item.stop,
      );
      db.prepare("UPDATE briefings SET status='sent' WHERE event=?").run(
        item.key,
      );
    } catch {
      db.prepare(
        "UPDATE briefings SET status='delivery requires review' WHERE event=?",
      ).run(item.key);
    }
  }
}
export function sendMail(to, subject, body) {
  return new Promise((resolve, reject) => {
    const p = spawn("/usr/sbin/sendmail", ["-i", "-t"], {
      stdio: ["pipe", "ignore", "ignore"],
      timeout: 15000,
    });
    p.on("error", reject);
    p.stdin.on("error", reject);
    p.on("close", (code) =>
      code === 0 ? resolve() : reject(Error("Mail transport unavailable.")),
    );
    p.stdin.end(
      "To: " +
        to +
        "\nSubject: " +
        subject +
        "\nContent-Type: text/plain; charset=UTF-8\n\n" +
        body +
        "\n",
    );
  });
}
