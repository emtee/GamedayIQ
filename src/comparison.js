// The manager supplies ranges in their own league's scoring system.
export function compareSlot(team, input) {
  if (!team || team.scoring === "Unknown")
    throw Error("Confirm the roster and scoring first.");
  if (team.updated && Date.now() - Date.parse(team.updated) > 7 * 86400000)
    throw Error("Refresh this roster before comparing players for this week.");
  const choices = [input.first, input.second].map((id) =>
    team.players.find((p) => p.id === id),
  );
  if (
    choices.some((p) => !p || !["starter", "bench"].includes(p.role)) ||
    choices[0].id === choices[1].id ||
    choices[0].position !== choices[1].position
  )
    throw Error("Choose two distinct, eligible players at the same position.");
  if (input.eligible !== true)
    throw Error(
      "Confirm both players are eligible for this open slot and unlocked.",
    );
  const ranges = [input.rangeA, input.rangeB];
  if (
    !ranges.every(
      (r) =>
        Array.isArray(r) &&
        r.length === 2 &&
        r.every(
          (n) =>
            typeof n === "number" && Number.isFinite(n) && n >= -50 && n <= 150,
        ) &&
        r[0] <= r[1],
    )
  )
    throw Error(
      "Enter a lower and upper point estimate for each player in ascending order.",
    );
  if (!["Protect a lead", "Chase upside"].includes(input.goal))
    throw Error("Select a matchup goal.");
  const index = input.goal === "Protect a lead" ? 0 : 1;
  const metric = index === 0 ? "lower estimate" : "upper estimate";
  const pick = ranges[1][index] > ranges[0][index] ? 1 : 0;
  const tied = ranges[0][index] === ranges[1][index];
  const text = tied
    ? "Both players have the same " +
      metric +
      ". Your chosen goal gives no preference."
    : choices[pick].name +
      (index === 0 ? " is the steadier choice" : " offers more upside") +
      " based on the higher " +
      metric +
      ". " +
      choices[1 - pick].name +
      " is the alternative.";
  return {
    version: 1,
    kind: "comparison",
    goal: input.goal,
    scoring: team.scoring,
    options: choices.map((p, i) => ({
      name: p.name,
      range: ranges[i],
      preferred: !tied && i === pick,
    })),
    text:
      text +
      " You supplied " +
      choices
        .map((p, i) => p.name + " at " + ranges[i].join("–") + " points")
        .join(" and ") +
      " under " +
      team.scoring +
      " scoring. Actual outcomes can fall outside either range. Recheck availability on your platform before kickoff.",
    chips: ["Analyze my fantasy team", "Playoff checklist"],
  };
}
