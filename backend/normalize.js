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
