import React, { useState } from "react";
import { compareSlot } from "./comparison.js";
import { audit, parseRoster } from "./coach.js";
import { LineupCard } from "./LineupCard.jsx";
import { RosterNotification } from "./WeekBoard.jsx";
import SlotForm from "./SlotForm.jsx";

const scenarios = [
  [
    "floor",
    "Protect a lead",
    "Compare two eligible receivers by their lower estimates.",
  ],
  [
    "ceiling",
    "Chase upside",
    "Compare the same receivers when you need a bigger finish.",
  ],
  ["tie-low", "Equal floors", "Both receivers share a lower estimate."],
  ["tie-high", "Equal ceilings", "Both receivers share an upper estimate."],
  [
    "negative",
    "Negative floor",
    "Compare a risky range that includes negative points.",
  ],
  ["half", "Half-PPR", "Review a start decision in half-PPR scoring."],
  [
    "standard",
    "Standard scoring",
    "Review a start decision without reception points.",
  ],
  [
    "bye",
    "Bye with cover",
    "A receiver has a bye and a bench option at the same position.",
  ],
  [
    "out",
    "Out without cover",
    "An unavailable receiver has no matching backup.",
  ],
  ["locked", "Locked player", "One player’s lineup slot has already locked."],
  [
    "multiple",
    "Multiple restrictions",
    "Out, bye and locked players appear on the same roster.",
  ],
  [
    "role",
    "Unconfirmed role",
    "A player’s roster status still needs confirmation.",
  ],
  ["bench", "No bench", "The imported roster includes only starters."],
  [
    "unknown",
    "Unknown scoring",
    "The league format needs confirmation before comparing.",
  ],
  ["stale", "Stale roster", "The roster was last confirmed eight days ago."],
  ["empty", "Empty roster", "Start from a session with no confirmed players."],
];
const lineups = {
  bye: "WR | Alex Lane | bye\nWR | Jordan Reedley | bench",
  out: "WR | Alex Lane | out\nRB | Casey Banks | bench",
  locked: "WR | Alex Lane | locked\nWR | Jordan Reedley | bench",
  multiple:
    "WR | Alex Lane | bye\nRB | Casey Banks | out\nTE | Robin Hill | locked\nRB | Taylor North | bench",
  role: "TE | Robin Hill | unknown\nWR | Alex Lane | starter",
  bench: "WR | Alex Lane | starter\nRB | Casey Banks | starter",
};
function seed(id) {
  if (id === "empty") return {};
  const team = {
    platform: "Practice",
    scoring:
      { unknown: "Unknown", standard: "Standard", half: "Half-PPR" }[id] ||
      "PPR",
    updated:
      new Date(Date.now() - (id === "stale" ? 8 : 0) * 86400000)
        .toISOString()
        .slice(0, 10) + "T00:00:00Z",
    players: parseRoster(
      lineups[id] ||
        "WR | Alex Lane | starter\nWR | Jordan Reedley | bench\nRB | Casey Banks | starter",
    ),
  };
  if (lineups[id] || ["unknown", "stale"].includes(id))
    return { team, reply: audit(team) };
  const input = {
    first: team.players[0].id,
    second: team.players[1].id,
    rangeA: [10, 18],
    rangeB: [
      id === "tie-low" ? 10 : id === "negative" ? -2 : 6,
      id === "tie-high" ? 18 : 25,
    ],
    goal: ["ceiling", "tie-high"].includes(id)
      ? "Chase upside"
      : "Protect a lead",
    eligible: true,
  };
  return { team, reply: compareSlot(team, input) };
}
export function PracticeScenarios({ Assessment }) {
  const initial = new URLSearchParams(location.search).get("scenario");
  const [id, choose] = useState(
    scenarios.some(([key]) => key === initial) ? initial : "floor",
  );
  const [custom, setCustom] = useState(null),
    [err, setErr] = useState(""),
    [reviewing, setReviewing] = useState(false);
  const { team, reply: original } = seed(id),
    reply = custom || original;
  return (
    <section className="weeklyPage">
      <h1>Practice scenarios</h1>
      <p>
        Explore fictional rosters and estimates in a local practice session.
      </p>
      <label className="weekChoice">
        Choose a scenario
        <select
          value={id}
          onChange={(e) => {
            choose(e.target.value);
            setCustom(null);
            setErr("");
            setReviewing(false);
          }}
        >
          {scenarios.map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <p>{scenarios.find(([key]) => key === id)[2]}</p>
      <div className="thread" key={id}>
        {reply?.kind === "comparison" ? (
          <LineupCard reply={reply} />
        ) : reply?.kind === "audit" ? (
          <Assessment team={team} reply={reply} />
        ) : (
          <p className="decisionCard">
            {reply?.text ||
              "Import and confirm your players to get a lineup recommendation."}
          </p>
        )}
        {team && (
          <RosterNotification
            team={team}
            profile={"practice-" + id}
            review={() => setReviewing(true)}
          />
        )}
        {reviewing && (
          <ul>
            {team.players.map((p) => (
              <li key={p.id}>
                {p.name} · {p.position} · {p.role}
              </li>
            ))}
          </ul>
        )}
        {team && id !== "stale" && (
          <SlotForm
            key={id + String(!!custom)}
            team={team}
            goal={reply?.goal}
            busy={false}
            error={err}
            submit={(data) => {
              try {
                setCustom(compareSlot(team, data));
                setErr("");
                document.querySelector(".lineupDialog[open]")?.close();
              } catch (e) {
                setErr(e.message);
              }
            }}
          />
        )}
      </div>
    </section>
  );
}
