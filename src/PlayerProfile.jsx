import React, { useState } from "react";

const positions = {
  QB: "Quarterback",
  RB: "Running back",
  FB: "Fullback",
  WR: "Wide receiver",
  TE: "Tight end",
  K: "Kicker",
};
const metrics = {
  pass: "Passing yards",
  rush: "Rushing yards",
  receive: "Receiving yards",
  receptions: "Receptions",
  ppr: "PPR points",
  standard: "Standard points",
};
function Jersey({ position, team }) {
  return (
    <svg className="profileJersey" aria-hidden="true" viewBox="0 0 180 174">
      <defs>
        <linearGradient id="jerseyFabric" x2=".82" y2="1">
          <stop stopColor="#d9efab" />
          <stop offset=".52" stopColor="#94bd64" />
          <stop offset="1" stopColor="#597747" />
        </linearGradient>
      </defs>
      <path
        d="M57 15 74 10q16 15 32 0l17 5 26 14 22 39-26 16-15-18 3 88q-40 9-86 0l3-88-15 18L9 68l22-39z"
        fill="url(#jerseyFabric)"
        stroke="#d8edb3"
        strokeWidth="2"
      />
      <g fill="none" stroke="#3f6241" strokeWidth="3">
        <path d="M56 16q7 21-8 44m76-44q-7 21 8 44M16 60l23 14m104 0 22-14M48 146q42 8 84 0M73 11q16 24 34 0" />
      </g>
      <g
        textAnchor="middle"
        fill="#193820"
        fontFamily="system-ui"
        fontWeight="900"
      >
        <text x="90" y="59" fontSize="12" letterSpacing="2">
          {team}
        </text>
        <text x="90" y="109" fontSize="48">
          {position}
        </text>
      </g>
    </svg>
  );
}
function Trend({ games }) {
  const recent = games.slice(-5);
  const values = recent.map((g) => g.ppr).filter(Number.isFinite);
  const low = Math.min(0, ...values),
    high = Math.max(0, ...values),
    range = high - low || 1;
  return (
    <section className="trendCard">
      <h3>Recent PPR points</h3>
      <div className="trendPlot">
        {recent.map((g) => (
          <div key={g.week}>
            <strong>{g.ppr ?? "—"}</strong>
            <div className="trendLane" aria-hidden="true">
              <i style={{ bottom: (-low / range) * 100 + "%" }} />
              {Number.isFinite(g.ppr) && (
                <b
                  style={{
                    bottom: ((Math.min(0, g.ppr) - low) / range) * 100 + "%",
                    height: (Math.abs(g.ppr) / range) * 100 + "%",
                  }}
                />
              )}
            </div>
            <small>W{g.week}</small>
          </div>
        ))}
      </div>
    </section>
  );
}
export function PlayerProfile({ result, date, onAsk, add }) {
  const [tab, setTab] = useState("Overview");
  const { player: p, season, source, asOf, schedule } = result;
  const g = p.games.at(-1);
  const primary =
    { QB: "pass", RB: "rush", FB: "rush", WR: "receive", TE: "receive" }[
      p.position
    ] || "ppr";
  const keys = [
    ...new Set([
      primary,
      "ppr",
      ...(p.position === "K" ? ["standard"] : []),
      "pass",
      "rush",
      "receive",
      "receptions",
    ]),
  ];
  return (
    <>
      <div className="identityHero">
        <div>
          <small>
            {season} season · {p.team || "Team unavailable"}
          </small>
          <h1>{p.name}</h1>
          <span>{positions[p.position] || p.position}</span>
        </div>
        <Jersey position={p.position} team={p.team} />
      </div>
      <div className="profileTabs" role="group" aria-label="Player views">
        {["Overview", "Stats", "Schedule"].map((t) => (
          <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>
            {t}
          </button>
        ))}
      </div>
      {tab === "Schedule" ? (
        <section className="profileCard">
          <h2>{p.team} schedule</h2>
          <small>
            Schedule snapshot {date(asOf.schedule)} · {source}
          </small>
          {schedule.length ? (
            schedule.map((game) => (
              <div className="statLine" key={game.week}>
                <span>W{game.week}</span>
                <strong>
                  {game.away} at {game.home}
                </strong>
                <span>
                  {game.awayScore == null || game.homeScore == null
                    ? "Score unavailable"
                    : game.awayScore + "–" + game.homeScore}
                </span>
              </div>
            ))
          ) : (
            <p>No games listed in this snapshot.</p>
          )}
        </section>
      ) : (
        <>
          {g ? (
            tab === "Overview" ? (
              <>
                <section className="profileCard">
                  <h2>Last recorded game</h2>
                  <small>
                    Week {g.week} · {g.team || p.team} vs{" "}
                    {g.opponent || "unknown opponent"}
                  </small>
                  <div className="metricGrid profileMetrics">
                    {keys.slice(0, 2).map((k) => (
                      <div key={k}>
                        <strong>{g[k] ?? "—"}</strong>
                        <small>{metrics[k]}</small>
                      </div>
                    ))}
                  </div>
                </section>
                <Trend games={p.games} />
              </>
            ) : (
              <section className="profileCard">
                <h2>Game log</h2>
                {p.games
                  .slice()
                  .reverse()
                  .map((line) => (
                    <details key={line.week}>
                      <summary>
                        Week {line.week} · vs {line.opponent || "—"}{" "}
                        <strong>{line.ppr ?? "—"} PPR</strong>
                      </summary>
                      <dl className="gameStats">
                        {keys.map((k) => (
                          <React.Fragment key={k}>
                            <dt>{metrics[k]}</dt>
                            <dd>{line[k] ?? "—"}</dd>
                          </React.Fragment>
                        ))}
                      </dl>
                    </details>
                  ))}
              </section>
            )
          ) : (
            <p>No weekly stat line is available for this player.</p>
          )}
          <p className="provenance">
            Observed results · {source} · Stats snapshot {date(asOf.stats)}
          </p>
        </>
      )}
      <div className="profileActions">
        <button
          className="primary"
          onClick={() => onAsk("Show stats for " + p.name)}
        >
          Discuss {p.name}
        </button>
        <button className="fadeEdge" onClick={() => add(p)}>
          Review for my roster
        </button>
      </div>
    </>
  );
}
