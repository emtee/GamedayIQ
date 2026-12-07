import React, { useRef, useState } from "react";
import { Icon } from "./Icon.jsx";
export default function SlotForm({ team, goal, busy, submit, error }) {
  const modal = useRef(null);
  const options = team.players.filter((p) =>
    ["bench", "starter"].includes(p.role),
  );
  const [first, selectFirst] = useState(options[0]?.id || ""),
    [second, selectSecond] = useState("");
  const peers = options.filter(
    (p) =>
      p.id !== first &&
      p.position === options.find((x) => x.id === first)?.position,
  );
  if (
    team.scoring === "Unknown" ||
    !options.some((p) =>
      options.some((q) => q.id !== p.id && q.position === p.position),
    )
  )
    return null;
  function compare(e) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    submit({
      first,
      second,
      rangeA: [Number(f.get("low0")), Number(f.get("high0"))],
      rangeB: [Number(f.get("low1")), Number(f.get("high1"))],
      goal: f.get("goal"),
      eligible: f.has("eligible"),
    });
  }
  return (
    <>
      <button
        type="button"
        className="compareTrigger fadeEdge"
        aria-haspopup="dialog"
        onClick={() => modal.current.showModal()}
      >
        <Icon name="compare" />
        Compare one open lineup slot
        <Icon name="right" />
      </button>
      <dialog
        className="lineupDialog"
        ref={modal}
        aria-labelledby="lineup-title"
      >
        <div className="dialogHeading">
          <h2 id="lineup-title">Compare a lineup slot</h2>
          <button
            type="button"
            className="dialogClose"
            aria-label="Close lineup comparison"
            onClick={() => modal.current.close()}
          >
            <Icon name="close" />
          </button>
        </div>
        <form className="spacedFields slotFields" onSubmit={compare}>
          <p>
            Use your own point estimates for this week under {team.scoring}{" "}
            scoring.
          </p>
          {[
            [
              first,
              options,
              (v) => {
                selectFirst(v);
                selectSecond("");
              },
            ],
            [second, peers, selectSecond],
          ].map(([v, players, set], i) => (
            <div key={i}>
              <label>
                Player {i + 1}
                <select
                  required
                  value={v}
                  onChange={(e) => set(e.target.value)}
                >
                  <option value="">Choose a player</option>
                  {players.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
              <div className="pair">
                {["low", "high"].map((k) => (
                  <label key={k}>
                    {k === "low" ? "Lower" : "Upper"} estimate
                    <input
                      type="number"
                      step=".1"
                      min="-50"
                      max="150"
                      required
                      name={k + i}
                    />
                  </label>
                ))}
              </div>
            </div>
          ))}
          <label>
            Matchup goal
            <select name="goal" defaultValue={goal || "Protect a lead"}>
              <option>Protect a lead</option>
              <option>Chase upside</option>
            </select>
          </label>
          <label>
            <input
              style={{ width: "auto" }}
              type="checkbox"
              name="eligible"
              required
            />{" "}
            I checked that both players can start in this slot and are unlocked.
          </label>
          {error && <p role="alert">{error}</p>}
          <button className="primary" disabled={busy}>
            Compare players
          </button>
        </form>
      </dialog>
    </>
  );
}
