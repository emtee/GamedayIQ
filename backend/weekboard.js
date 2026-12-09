import { readFileSync } from "node:fs";
const calendar = JSON.parse(
  readFileSync(new URL("../data/kickoffs-2026.json", import.meta.url)),
);

function scheduledGames(feed) {
  const dates = feed.season === calendar.season ? calendar.kickoffs : {};
  return JSON.parse(feed.games).map((g) => {
    const [day, time] =
      dates[
        [feed.season, String(g.week).padStart(2, "0"), g.away, g.home].join("_")
      ] || [];
    return { ...g, day, time };
  });
}

export function rosterMatchup(db, team, practice = false) {
  const feed = db.prepare("SELECT * FROM nfl_feed").get();
  const today = practice ? new Date("2026-12-08T12:00:00Z") : new Date();
  const eastern = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(today);
  const lookup = db.prepare("SELECT team FROM nfl_players WHERE id=?");
  const sample = practice
    ? db
        .prepare(
          "SELECT id FROM nfl_players WHERE name=? AND position=? AND team=?",
        )
        .get("Justin Jefferson", "WR", "MIN")
    : null;
  const players = practice
    ? [{ name: "Justin Jefferson", team: "MIN", nflId: sample?.id }]
    : (team?.players || [])
        .filter((p) => ["starter", "bench"].includes(p.role) && p.nflId)
        .map((p) => ({ ...p, team: lookup.get(p.nflId)?.team }));
  const kickoff = (game) => game.day + " " + (game.time || "00:00");
  const game = scheduledGames(feed)
    .filter(
      (game) =>
        game.day &&
        kickoff(game) > eastern &&
        (practice || game.homeScore == null || game.awayScore == null) &&
        players.some(
          (p) => p.team && (p.team === game.home || p.team === game.away),
        ),
    )
    .sort((a, b) => kickoff(a).localeCompare(kickoff(b)))[0];
  const player =
    game && players.find((p) => p.team === game.home || p.team === game.away);
  return {
    game: game || null,
    player: player?.name ?? null,
    playerId: player?.nflId ?? null,
  };
}

export function weekboard(db, selected, today = new Date()) {
  const feed = db.prepare("SELECT * FROM nfl_feed").get();
  const games = scheduledGames(feed);
  const date = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(today);
  const weeks = [...new Set(games.map((g) => g.week))].sort((a, b) => a - b);
  // The first week with games still to play includes Thursday's result through Monday.
  const current =
    weeks.find((w) => games.some((g) => g.week === w && g.day >= date)) ??
    (games.some((g) => g.day)
      ? weeks.at(-1)
      : (games.find((g) => g.homeScore == null)?.week ?? weeks.at(-1)));
  const week = selected ?? current;
  if (!weeks.includes(week)) throw Error("Choose a regular-season week.");
  const leaders = db
    .prepare("SELECT name,position,games FROM nfl_players")
    .all()
    .flatMap((player) => {
      const logs = JSON.parse(player.games).filter(
        (g) => g.week <= week && Number.isFinite(g.ppr),
      );
      return logs.length
        ? [
            {
              name: player.name,
              position: player.position,
              points: Math.round(logs.reduce((n, g) => n + g.ppr, 0) * 10) / 10,
              through: logs.at(-1).week,
            },
          ]
        : [];
    })
    .sort((a, b) => b.points - a.points || a.name.localeCompare(b.name))
    .slice(0, 10);
  return {
    season: feed.season,
    week,
    weeks,
    source: feed.source,
    asOf: JSON.parse(feed.as_of),
    calendarDate: feed.season === calendar.season ? calendar.retrieved : null,
    games: games
      .filter((g) => g.week === week)
      .sort((a, b) =>
        ((a.day || "") + (a.time || "")).localeCompare(
          (b.day || "") + (b.time || ""),
        ),
      ),
    leaders,
  };
}
