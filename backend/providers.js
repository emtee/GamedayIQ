import { createRemoteJWKSet, jwtVerify } from "jose";
import { normalize } from "./normalize.js";
import { installCalendar, installFeed } from "./database.js";
const googleKeys = createRemoteJWKSet(
  new URL("https://www.googleapis.com/oauth2/v3/certs"),
);
export async function googleSubject(...args) {
  return (await googleClaims(...args)).sub;
}

async function googleClaims(
  credential,
  nonce,
  { audience = process.env.GOOGLE_CLIENT_ID, keys = googleKeys } = {},
) {
  if (!audience || typeof credential !== "string" || !nonce)
    throw Error("Google sign-in is unavailable.");
  const { payload } = await jwtVerify(credential, keys, {
    algorithms: ["RS256"],
    issuer: ["https://accounts.google.com", "accounts.google.com"],
    audience,
    requiredClaims: ["sub", "exp", "iat", "nonce"],
    maxTokenAge: "10m",
  });
  if (
    payload.nonce !== nonce ||
    !payload.sub ||
    (payload.azp && payload.azp !== audience)
  )
    throw Error("Sign-in challenge mismatch.");
  return payload;
}
export async function json(url, request = fetch) {
  const res = await request(url, { signal: AbortSignal.timeout(20000) });
  if (!res.ok)
    throw Error(
      "Data provider returned " + res.status + ". Please retry later.",
    );
  return res.json();
}
export async function fetchFeed(season, request = fetch) {
  const base =
    "https://raw.githubusercontent.com/antonwilms/sleeper-dashboard-data/main/nflverse/";
  return normalize(
    ...(await Promise.all(
      ["roster", "gamelogs", "schedule"].map((f) =>
        json(base + f + "/" + season + ".json", request),
      ),
    )),
  );
}
export async function fetchCalendar(season, request = fetch) {
  const res = await request(
    "https://raw.githubusercontent.com/nflverse/nfldata/master/data/games.csv",
    { signal: AbortSignal.timeout(20000) },
  );
  if (!res.ok)
    throw Error(
      "Data provider returned " + res.status + ". Please retry later.",
    );
  const [header, ...lines] = (await res.text()).trim().split(/\r?\n/);
  // Every column read here precedes the file's free-text fields.
  const columns = header.replaceAll('"', "").split(",");
  const kickoffs = {};
  for (const line of lines) {
    const cells = line.replaceAll('"', "").split(",");
    const cell = (name) => cells[columns.indexOf(name)];
    if (cell("season") !== String(season) || cell("game_type") !== "REG")
      continue;
    const day = cell("gameday"),
      time = cell("gametime");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !/^(\d{2}:\d{2})?$/.test(time))
      throw Error("Unexpected NFL calendar format");
    kickoffs[cell("game_id")] = [day, time];
  }
  // A full regular season has 272 games; fewer suggests a truncated download.
  if (Object.keys(kickoffs).length < 272)
    throw Error("Incomplete NFL calendar");
  return { season, retrieved: new Date().toISOString().slice(0, 10), kickoffs };
}
// Each source installs on its own, so one outage does not hold back the other.
export async function refreshData(db, season, request = fetch) {
  const results = await Promise.allSettled([
    fetchFeed(season, request).then((feed) => installFeed(db, feed)),
    fetchCalendar(season, request).then((c) => installCalendar(db, c)),
  ]);
  const failed = results.find((r) => r.status === "rejected");
  if (failed) throw failed.reason;
}
export async function sleeperDraft(
  { league, username },
  playerById,
  request = fetch,
) {
  if (!/^\d{5,22}$/.test(league) || !/^\w{1,40}$/.test(username))
    throw Error("Enter your league ID and Sleeper username.");
  const base = "https://api.sleeper.app/v1/";
  const [user, settings, rosters] = await Promise.all(
    [
      "user/" + username,
      "league/" + league,
      "league/" + league + "/rosters",
    ].map((p) => json(base + p, request)),
  );
  const roster =
    Array.isArray(rosters) &&
    rosters.find((r) => user?.user_id && r.owner_id === user.user_id);
  if (!roster || settings?.sport !== "nfl" || !Array.isArray(roster.players))
    throw Error("No matching NFL fantasy roster was found.");
  const raw = roster.players
    .map((id) => {
      const p = playerById(String(id));
      if (p)
        return [
          p.position,
          p.name,
          roster.starters?.includes(id) ? "starter" : "bench",
        ].join(" | ");
      return "CHECK | Sleeper ID " + id + " | unknown";
    })
    .join("\n");
  const rec = settings.scoring_settings?.rec;
  return {
    raw,
    platform: "Sleeper",
    scoring:
      rec === 1
        ? "PPR"
        : rec === 0.5
          ? "Half-PPR"
          : rec === 0
            ? "Standard"
            : "Unknown",
    asOf: new Date().toISOString(),
  };
}
// Optional local inference only classifies a request. Every displayed fact comes from the local database or rules.
export async function classify(question, request = fetch) {
  if (!process.env.OLLAMA_MODEL) return question;
  try {
    const r = await request("http://127.0.0.1:11434/api/chat", {
      method: "POST",
      signal: AbortSignal.timeout(3500),
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: process.env.OLLAMA_MODEL,
        stream: false,
        format: "json",
        messages: [
          {
            role: "system",
            content:
              "Classify as scoring, waivers, playoffs, practice, roster, season, or other. Return JSON with intent only.",
          },
          { role: "user", content: question },
        ],
        options: { temperature: 0, num_predict: 24 },
      }),
    });
    const intent = JSON.parse((await r.json()).message.content).intent;
    return (
      {
        scoring: "Explain scoring",
        waivers: "What are waivers?",
        playoffs: "Playoff checklist",
        practice: "Try a practice lineup",
        roster: "Analyze my fantasy team",
        season: "Catch me up on the NFL",
      }[intent] || question
    );
  } catch {
    return question;
  }
}
