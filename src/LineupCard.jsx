import React from "react";
import { Icon } from "./Icon.jsx";

export function LineupCard({ reply }) {
  const options = reply.options;
  if (!options?.length)
    return (
      <section className="decisionCard">
        <h3>Lineup comparison</h3>
        <p>{reply.text}</p>
      </section>
    );
  const pick = options.find((p) => p.preferred);
  const protect = reply.goal === "Protect a lead";
  const other = options.find((p) => p !== pick);
  return (
    <section
      className="decisionCard assessmentCard"
      aria-label="Lineup comparison"
    >
      <p className="assessmentLabel">Lineup comparison · {reply.goal}</p>
      <h3>{pick ? "Start " + pick.name : "Either player fits your goal"}</h3>
      <p className="pickReason">
        {pick
          ? protect
            ? `Your low estimate for ${pick.name} beats ${other.name}’s. That gives you the stronger floor to protect your lead.`
            : `Your high estimate for ${pick.name} beats ${other.name}’s. That gives you more upside when chasing points.`
          : `Your ${protect ? "low" : "high"} estimates are tied. Check each player’s availability before choosing.`}
      </p>
      <details className="evidenceDisclosure">
        <summary>
          <Icon name="compare" />
          Estimates and details
        </summary>
        <div className="estimatePair">
          {options.map((p) => (
            <div key={p.name}>
              <strong>{p.name}</strong>
              <span>{p.range.join("–")} pts</span>
            </div>
          ))}
        </div>
        <p>
          Your estimates
          {reply.scoring ? " · " + reply.scoring + " scoring" : ""}. Actual
          points can fall outside these ranges. Confirm eligibility and kickoff
          locks on your league platform.
        </p>
      </details>
    </section>
  );
}
