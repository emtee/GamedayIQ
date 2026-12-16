// Sample availability and workload are fictional. IDs are internal to this exercise.
export const edition = "Practice scenario · 2 Dec 2026";
export const starters = [
  "Analyze my fantasy team",
  "Get me playoff-ready",
  "Catch me up on the NFL",
  "Teach me fantasy football",
];
const positions = ["QB", "RB", "WR", "TE", "K", "DST"];
export const practice =
  "WR | Alex Lane | starter\nWR | Jordan Reedley | bench\nRB | Casey Banks | starter";
export function parseRoster(raw) {
  const lines = raw
    .trim()
    .split(/\r?\n/)
    .filter((line) => line.trim());
  if (!raw.trim() || lines.length > 60)
    throw Error("Enter between 1 and 60 player rows.");
  const seen = new Set();
  return lines.map((line, i) => {
    const parts = line.trim().split(/\s*\|\s*/);
    const match =
      /^(QB|RB|WR|TE|K|D\/ST|DST)\s+(.+?)(?:\s+(starter|bench|locked|bye|out))?$/i.exec(
        line.trim(),
      );
    const [pos, name, status = "unknown"] =
      parts.length > 1 ? parts : match ? match.slice(1) : ["", line.trim()];
    const position = pos.toUpperCase().replace("D/ST", "DST");
    if (
      parts.length > 3 ||
      !positions.includes(position) ||
      !name?.trim() ||
      name.length > 80
    )
      throw Error(
        "Check row " +
          (i + 1) +
          ". Use position | full player name | status. Confirm unclear names from your original roster.",
      );
    const role = (status || "unknown").toLowerCase();
    if (!["starter", "bench", "locked", "bye", "out", "unknown"].includes(role))
      throw Error("Check the status on row " + (i + 1) + ".");
    const id = position + ":" + name.trim().toLowerCase().replace(/\s+/g, " ");
    if (seen.has(id))
      throw Error(
        "Duplicate player on row " +
          (i + 1) +
          ". Review the name and position.",
      );
    seen.add(id);
    return { id, name: name.trim(), position, role };
  });
}
const answer = (text, chips = [], kind = "answer") => ({
  version: 1,
  kind,
  text,
  chips,
});
export function rosterTakeaway(team) {
  const flags = team.players.filter((p) =>
    ["bye", "out", "locked"].includes(p.role),
  );
  const benchCount = team.players.filter((p) => p.role === "bench").length;
  const first = flags[0];
  const headline = first
    ? flags.length === 1
      ? first.name +
        {
          bye: " has a bye.",
          out: " is listed as out.",
          locked: " is locked.",
        }[first.role]
      : flags.length + " players have lineup restrictions."
    : benchCount === 1
      ? "You have one confirmed bench option."
      : benchCount
        ? "You have " + benchCount + " confirmed bench options."
        : "Your roster has no confirmed bench cover.";
  return {
    headline,
    actions: [
      flags.length
        ? "Review flagged players on your league platform."
        : "Check starter availability before kickoff.",
      team.scoring === "Unknown"
        ? "Confirm your league’s scoring format."
        : benchCount
          ? "Check which open slots your bench can fill."
          : "Identify an eligible backup for your starters.",
    ],
  };
}
export function audit(team) {
  if (team.updated && Date.now() - Date.parse(team.updated) > 7 * 86400000)
    return answer(
      "This roster was last confirmed over a week ago. Refresh the player rows and locked, bye or out statuses before using this week’s advice.",
      ["Update my roster", "Playoff checklist"],
      "refresh",
    );
  const counts = {};
  for (const p of team.players)
    counts[p.position] = (counts[p.position] || 0) + 1;
  const flags = team.players.filter((p) =>
    ["bye", "out", "locked"].includes(p.role),
  );
  const bench = team.players.filter((p) => p.role === "bench");
  const reply = answer(
    "Your roster has " +
      team.players.length +
      " players across " +
      Object.keys(counts).length +
      " positions. " +
      (flags.length
        ? "Review " +
          flags.map((p) => p.name + " (" + p.role + ")").join(", ") +
          " on your league platform before changing starters."
        : "Check bye weeks, kickoff locks and injury reports before setting starters.") +
      " " +
      (bench.length
        ? "Your confirmed bench includes " +
          bench.map((p) => p.name).join(", ") +
          "."
        : "No bench cover was identified in this import.") +
      " " +
      (team.scoring === "Unknown"
        ? "Confirm your league scoring before comparing players."
        : "You confirmed " + team.scoring + " scoring.") +
      " Opponent, league slots and verified projections are unavailable, so lineup optimization and playoff odds are pending.",
    ["Explain scoring", "Playoff checklist", "Update my roster"],
    "audit",
  );
  return { ...reply, assessment: rosterTakeaway(team) };
}
// GameDayIQ has no injury or news source, so these must never be answered with statistics.
export const asksAvailability =
  /\b(injur\w*|hurt|healthy|health|questionable|doubtful|inactive|concussion|news)\b/i;
export function respond(question, team, stage = "") {
  const q = question.toLowerCase().trim();
  if (
    /update my roster|analyze|analyse|import|upload|my team|my roster/.test(q)
  )
    return team && !/update|import|upload/.test(q)
      ? audit(team)
      : answer(
          "Choose your league platform, then paste or upload the roster. Review every player before confirming. Your league stays on its original platform.",
          [],
          "import",
        );
  if (/practice|exercise/.test(q))
    return answer(
      "Practice league • one open WR slot, full PPR. Both fictional receivers are eligible and unlocked. Lane has a steadier target share. Reedley sees fewer passes but runs deeper routes. You are defending a lead. Who would you start?",
      ["Start Alex Lane", "Start Jordan Reedley"],
      "practice",
    );
  if (/start alex lane|start jordan reedley/.test(q))
    return answer(
      stage !== "practice"
        ? "Open the practice matchup to see both players and the league rules."
        : q.includes("alex")
          ? "Lane fits the goal. A catch earns one PPR point, so steadier targets can help protect a lead. Reedley is an alternative if you need upside. Neither workload guarantees points."
          : "Reedley offers a path to a bigger play, with more risk of a low score. Protecting a lead favors Lane’s steadier opportunities. If you were trailing, that tradeoff could change.",
      ["Try a practice lineup", "Explain scoring"],
    );
  if (asksAvailability.test(q))
    return answer(
      "I don’t have a verified injury or news feed, so I can’t tell you who is hurt or will play. Check your league platform and the team’s official injury report before kickoff.",
      ["Playoff checklist"],
    );
  if (/catch me up|season|current|standings/.test(q))
    return answer(
      "I don’t have a verified injury or news feed. In a season-long league, weekly head-to-head results determine playoff seeding under your league rules. Check the final regular-season week, tiebreakers and player bye weeks on your platform.",
      ["Playoff checklist", "Try a practice lineup"],
    );
  if (/playoff|deadline/.test(q))
    return answer(
      "Start with your league’s playoff weeks and tiebreaker. Check each starter’s bye and kickoff, then look for eligible bench cover. " +
        (team
          ? "Review your confirmed roster for gaps."
          : "Import your team to see which positions have backup options."),
      [
        team ? "Analyze my fantasy team" : "Import my roster",
        "What are waivers?",
      ],
    );
  if (/waiver|free agent/.test(q))
    return answer(
      "Waivers give league members a chance to claim an available player. Check eligibility, budget or priority, and the processing deadline on your platform. I need a confirmed list of available players before suggesting an addition.",
      ["Analyze my fantasy team"],
    );
  if (/scoring|ppr|point/.test(q))
    return answer(
      "PPR means one point per reception. A receiver with four catches for 40 yards scores 8 points in a league awarding one point per 10 receiving yards and one per catch, before bonuses. Half-PPR makes that 6. Confirm your league settings.",
      ["Try a practice lineup"],
    );
  if (/teach|new|beginner|fantasy|first lineup/.test(q))
    return answer(
      "You pick real NFL players for a fantasy lineup. Their game stats earn points under your league’s rules. Only starters count. Try choosing between two practice receivers to see how a manager makes that decision.",
      ["Try a practice lineup", "Explain scoring"],
    );
  if (/down|touchdown|quarterback/.test(q))
    return answer(
      "An offense normally gets four downs to gain ten yards. Reaching the line to gain earns another set of downs. A touchdown is worth six NFL points. Your fantasy league scores individual players under its own rules.",
      ["Teach me fantasy football"],
    );
  return answer(
    "I can explain scoring, downs, waivers and lineup decisions, or review a roster you confirm. For current player comparisons I need verified data. Which part of your question should we work through?",
    ["Explain scoring", "Analyze my fantasy team", "Try a practice lineup"],
  );
}
