// Parses RFC 4180 CSV (quoted fields may hold commas, quotes and newlines).
export function parseCsv(text) {
  const rows = [];
  let row = [],
    cell = "",
    quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') (cell += '"'), i++;
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") row.push(cell), (cell = "");
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell), rows.push(row), (row = []), (cell = "");
    } else cell += c;
  }
  if (cell || row.length) row.push(cell), rows.push(row);
  const [header = [], ...body] = rows;
  return body
    .filter((r) => r.length > 1)
    .map((r) => Object.fromEntries(header.map((k, i) => [k, r[i] ?? ""])));
}

const FANTASY = ["QB", "RB", "WR", "TE", "K", "FB"];
const num = (v) => (v === "" || v === "NA" ? null : Number(v));
// Bump when the stored per-game fields change, so existing databases reinstall the snapshot.
export const FORMAT = 2;

// Deeper per-game fields used by the Insights feed, from an nflverse weekly stats row.
// Zero or absent values are omitted to keep the snapshot small; read them with `?? 0`.
export function depth(s) {
  const out = {
    attempts: num(s.attempts),
    passTd: num(s.passing_tds),
    epa: num(s.passing_epa),
    cpoe: num(s.passing_cpoe),
    carries: num(s.carries),
    rushTd: num(s.rushing_tds),
    rushFd: num(s.rushing_first_downs),
    targets: num(s.targets),
    recTd: num(s.receiving_tds),
    yac: num(s.receiving_yards_after_catch),
    targetShare: num(s.target_share),
  };
  // Missing values are omitted. Zeros are omitted too, except target share, where an
  // explicit 0 is a real observation that must count toward the season average.
  for (const k of Object.keys(out))
    if (!Number.isFinite(out[k]) || (out[k] === 0 && k !== "targetShare"))
      delete out[k];
  for (const k of ["epa", "cpoe", "targetShare"])
    if (k in out) out[k] = +out[k].toFixed(4);
  return out;
}

// Maps nflverse player IDs to Sleeper IDs for fantasy positions, from roster rows.
function sleeperIds(rosterRows, season) {
  const bySleeper = new Map();
  const sleeperOf = new Map();
  for (const r of rosterRows) {
    if (String(r.season) !== String(season) || !/^\d+$/.test(r.sleeper_id))
      continue;
    if (!r.full_name || !FANTASY.includes(r.position)) continue;
    bySleeper.set(r.sleeper_id, r);
    if (r.gsis_id) sleeperOf.set(r.gsis_id, r.sleeper_id);
  }
  return { bySleeper, sleeperOf };
}

// Builds the app's feed from nflverse's own files: the season roster (which
// carries each player's Sleeper ID), weekly player stats and the schedule.
export function normalize(season, rosterRows, statRows, gameRows, asOf) {
  const { bySleeper, sleeperOf } = sleeperIds(rosterRows, season);
  const games = new Map();
  for (const s of statRows) {
    if (String(s.season) !== String(season) || s.season_type !== "REG")
      continue;
    const id = sleeperOf.get(s.player_id);
    // nflverse fantasy points leave out kicking, so a kicker's 0 would mislead.
    if (!id || bySleeper.get(id).position === "K") continue;
    if (!games.has(id)) games.set(id, []);
    games.get(id).push({
      week: num(s.week),
      opponent: s.opponent_team,
      team: s.team,
      ppr: num(s.fantasy_points_ppr),
      standard: num(s.fantasy_points),
      receptions: num(s.receptions),
      pass: num(s.passing_yards),
      rush: num(s.rushing_yards),
      receive: num(s.receiving_yards),
      ...depth(s),
    });
  }
  const players = [...bySleeper].map(([id, p]) => ({
    id,
    name: p.full_name,
    position: p.position,
    team: p.team,
    games: (games.get(id) || []).sort((a, b) => a.week - b.week),
  }));
  const schedule = gameRows
    .filter((g) => String(g.season) === String(season) && g.game_type === "REG")
    .map((g) => ({
      week: num(g.week),
      home: g.home_team,
      away: g.away_team,
      homeScore: num(g.home_score),
      awayScore: num(g.away_score),
    }));
  if (
    !players.length ||
    !players.some((p) => p.games.length) ||
    schedule.length < 272
  )
    throw Error("Incomplete NFL feed");
  return {
    season,
    format: FORMAT,
    source: "nflverse",
    asOf,
    players,
    games: schedule,
  };
}

// Season-level totals for a completed season, used for last-season comparisons.
export function summarizeSeason(season, rosterRows, statRows, asOf) {
  if (!Number.isInteger(season) || !Number.isFinite(Date.parse(asOf)))
    throw Error("Unexpected NFL history format");
  const { bySleeper, sleeperOf } = sleeperIds(rosterRows, season);
  const byPlayer = new Map();
  for (const s of statRows) {
    if (String(s.season) !== String(season) || s.season_type !== "REG")
      continue;
    const id = sleeperOf.get(s.player_id);
    if (!id || bySleeper.get(id).position === "K") continue;
    if (!byPlayer.has(id)) byPlayer.set(id, []);
    byPlayer.get(id).push(s);
  }
  const players = [];
  for (const [id, rows] of byPlayer) {
    const games = rows.sort((a, b) => num(a.week) - num(b.week));
    const sum = (k) => games.reduce((a, g) => a + (num(g[k]) || 0), 0);
    const shares = games.map((g) => num(g.target_share)).filter(Number.isFinite);
    const teams = [...new Set(games.map((g) => g.team))];
    const p = bySleeper.get(id);
    players.push({
      id,
      name: p.full_name,
      position: p.position,
      team: games.at(-1).team,
      games: games.length,
      ppr: +sum("fantasy_points_ppr").toFixed(2),
      standard: +sum("fantasy_points").toFixed(2),
      targets: sum("targets"),
      targetShare: shares.length
        ? +(shares.reduce((a, b) => a + b, 0) / shares.length).toFixed(4)
        : null,
      // Per-team splits, so team-labelled comparisons average only that team's games.
      teams: Object.fromEntries(
        teams.map((team) => {
          const own = games.filter((g) => g.team === team);
          return [
            team,
            {
              games: own.length,
              ppr: +own
                .reduce((a, g) => a + (num(g.fantasy_points_ppr) || 0), 0)
                .toFixed(2),
            },
          ];
        }),
      ),
    });
  }
  if (!players.length) throw Error("Incomplete NFL history");
  return { season, format: FORMAT, source: "nflverse", asOf, players };
}
