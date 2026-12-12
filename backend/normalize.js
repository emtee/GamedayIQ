// Bump when the stored per-game fields change, so existing databases reinstall the snapshot.
export const FORMAT = 2;
export function normalize(roster, logs, schedule) {
  const season = Number(roster.season);
  if (
    !Number.isInteger(season) ||
    [roster, logs, schedule].some(
      (x) =>
        x.season !== season ||
        x.schemaVersion !== 1 ||
        !Number.isFinite(Date.parse(x.generatedAt)),
    )
  )
    throw Error("Unexpected NFL feed format");
  const players = Object.entries(roster.players)
    .filter(
      ([, p]) =>
        p.fullName && ["QB", "RB", "WR", "TE", "K", "FB"].includes(p.position),
    )
    .map(([id, p]) => {
      const games = (logs.players[id]?.games || [])
        .filter((g) => g.seasonType === "REG")
        .map((g) => ({
          week: g.week,
          opponent: g.opponent,
          team: g.team,
          ppr: g.fantasyPointsPpr,
          standard: g.fantasyPoints,
          receptions: g.receptions,
          pass: g.passingYards,
          rush: g.rushingYards,
          receive: g.receivingYards,
          ...depth(g),
        }))
        .sort((a, b) => a.week - b.week);
      return {
        id,
        name: p.fullName,
        position: p.position,
        team: p.team,
        games,
      };
    });
  const games = schedule.games
    .filter((g) => g.gameType === "REG")
    .map((g) => ({
      week: g.week,
      home: g.homeTeam,
      away: g.awayTeam,
      homeScore: g.homeScore,
      awayScore: g.awayScore,
    }));
  if (!players.length || !players.some((p) => p.games.length) || !games.length)
    throw Error("Incomplete NFL feed");
  return {
    season,
    format: FORMAT,
    source: "nflverse via sleeper-dashboard-data",
    asOf: {
      rosters: roster.generatedAt,
      stats: logs.generatedAt,
      schedule: schedule.generatedAt,
    },
    players,
    games,
  };
}

// Deeper per-game fields used by the Insights feed. Zero or absent values are omitted to keep the snapshot small; read them with `?? 0`.
const num = (v) => (Number.isFinite(v) ? v : null);
export function depth(g) {
  const out = {
    attempts: num(g.attempts),
    passTd: num(g.passingTds),
    epa: num(g.passingEpa),
    cpoe: num(g.passingCpoe),
    carries: num(g.carries),
    rushTd: num(g.rushingTds),
    rushFd: num(g.rushingFirstDowns),
    targets: num(g.targets),
    recTd: num(g.receivingTds),
    yac: num(g.receivingYardsAfterCatch),
    targetShare: num(g.targetShare),
  };
  // Missing values are omitted. Zeros are omitted too, except target share, where an
  // explicit 0 is a real observation that must count toward the season average.
  for (const k of Object.keys(out))
    if (out[k] === null || (out[k] === 0 && k !== "targetShare")) delete out[k];
  for (const k of ["epa", "cpoe", "targetShare"])
    if (k in out) out[k] = +out[k].toFixed(4);
  return out;
}
// Season-level totals for a completed season, used for last-season comparisons.
export function summarizeSeason(logs) {
  const season = Number(logs.season);
  if (
    !Number.isInteger(season) ||
    logs.schemaVersion !== 1 ||
    !Number.isFinite(Date.parse(logs.generatedAt)) ||
    !logs.players
  )
    throw Error("Unexpected NFL history format");
  const players = [];
  for (const [id, p] of Object.entries(logs.players)) {
    const games = (p.games || []).filter((g) => g.seasonType === "REG");
    if (!games.length) continue;
    const sum = (k) => games.reduce((a, g) => a + (Number(g[k]) || 0), 0);
    const shares = games.map((g) => g.targetShare).filter(Number.isFinite);
    players.push({
      id,
      name: p.name,
      position: p.position,
      team: games.at(-1).team,
      games: games.length,
      ppr: +sum("fantasyPointsPpr").toFixed(2),
      standard: +sum("fantasyPoints").toFixed(2),
      targets: sum("targets"),
      targetShare: shares.length
        ? +(shares.reduce((a, b) => a + b, 0) / shares.length).toFixed(4)
        : null,
      // Per-team splits, so team-labelled comparisons average only that team's games.
      teams: Object.fromEntries(
        [...new Set(games.map((g) => g.team))].map((team) => {
          const own = games.filter((g) => g.team === team);
          return [
            team,
            {
              games: own.length,
              ppr: +own.reduce((a, g) => a + (Number(g.fantasyPointsPpr) || 0), 0).toFixed(2),
            },
          ];
        }),
      ),
    });
  }
  if (!players.length) throw Error("Incomplete NFL history");
  return {
    season,
    format: FORMAT,
    source: "nflverse via sleeper-dashboard-data",
    asOf: logs.generatedAt,
    players,
  };
}
