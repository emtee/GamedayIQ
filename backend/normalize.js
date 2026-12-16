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

// Builds the app's feed from nflverse's own files: the season roster (which
// carries each player's Sleeper ID), weekly player stats and the schedule.
export function normalize(season, rosterRows, statRows, gameRows, asOf) {
  const bySleeper = new Map();
  const sleeperOf = new Map();
  for (const r of rosterRows) {
    if (String(r.season) !== String(season) || !/^\d+$/.test(r.sleeper_id))
      continue;
    if (!r.full_name || !FANTASY.includes(r.position)) continue;
    bySleeper.set(r.sleeper_id, r);
    if (r.gsis_id) sleeperOf.set(r.gsis_id, r.sleeper_id);
  }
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
  return { season, source: "nflverse", asOf, players, games: schedule };
}
