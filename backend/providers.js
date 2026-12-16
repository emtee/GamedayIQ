import { createRemoteJWKSet, jwtVerify } from "jose";
import { normalize, parseCsv, summarizeSeason } from "./normalize.js";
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
const RELEASES = "https://github.com/nflverse/nflverse-data/releases/download/";
const GAMES = RELEASES + "schedules/games.csv";
// Returns the body and when the provider last changed it (or now, if unknown).
async function text(url, request) {
  const res = await request(url, { signal: AbortSignal.timeout(30000) });
  if (!res.ok)
    throw Error(
      "Data provider returned " + res.status + ". Please retry later.",
    );
  const modified = Date.parse(res.headers?.get?.("last-modified"));
  return {
    body: await res.text(),
    at: new Date(Number.isFinite(modified) ? modified : Date.now()).toISOString(),
  };
}
export async function fetchFeed(season, request = fetch) {
  const [roster, stats, games] = await Promise.all(
    [
      RELEASES + "rosters/roster_" + season + ".csv",
      RELEASES + "stats_player/stats_player_week_" + season + ".csv",
      GAMES,
    ].map((u) => text(u, request)),
  );
  return normalize(
    season,
    parseCsv(roster.body),
    parseCsv(stats.body),
    parseCsv(games.body),
    { rosters: roster.at, stats: stats.at, schedule: games.at },
  );
}
// Completed-season totals for last-season comparisons on the Insights page.
export async function fetchHistory(season, request = fetch) {
  const [roster, stats] = await Promise.all(
    [
      RELEASES + "rosters/roster_" + season + ".csv",
      RELEASES + "stats_player/stats_player_week_" + season + ".csv",
    ].map((u) => text(u, request)),
  );
  return summarizeSeason(
    season,
    parseCsv(roster.body),
    parseCsv(stats.body),
    stats.at,
  );
}
export async function fetchCalendar(season, request = fetch) {
  const { body } = await text(GAMES, request);
  const kickoffs = {};
  for (const g of parseCsv(body)) {
    if (g.season !== String(season) || g.game_type !== "REG") continue;
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(g.gameday) ||
      !/^(\d{2}:\d{2})?$/.test(g.gametime)
    )
      throw Error("Unexpected NFL calendar format");
    kickoffs[g.game_id] = [g.gameday, g.gametime];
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
  // What each source did, for the admin sync history.
  const said = (r, changed) =>
    r.status === "rejected"
      ? "failed: " + String(r.reason?.message || r.reason)
      : changed(r.value)
        ? "updated"
        : "unchanged";
  const outcome = {
    season,
    feed: said(results[0], (v) => v !== false),
    calendar: said(results[1], () => true),
  };
  const failed = results.find((r) => r.status === "rejected");
  if (failed) {
    const error = failed.reason instanceof Error ? failed.reason : Error(String(failed.reason));
    throw Object.assign(error, { outcome });
  }
  return outcome;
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
