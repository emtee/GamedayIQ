import React, { useState, useEffect } from "react";
const date = (s) =>
  new Date(s).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
export function Appearance() {
  const [mode, setMode] = useState(() => {
    try {
      return localStorage.getItem("gdiq-appearance") || "system";
    } catch {
      return "system";
    }
  });
  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: light)");
    const apply = () => {
      const value =
        mode === "system" ? (media.matches ? "light" : "dark") : mode;
      document.documentElement.dataset.theme = value;
      document
        .querySelector('meta[name="theme-color"]')
        ?.setAttribute("content", value === "light" ? "#f4f7f0" : "#101510");
    };
    apply();
    media.addEventListener?.("change", apply);
    try {
      localStorage.setItem("gdiq-appearance", mode);
    } catch {}
    return () => media.removeEventListener?.("change", apply);
  }, [mode]);
  return (
    <label>
      Appearance
      <select value={mode} onChange={(e) => setMode(e.target.value)}>
        <option value="system">Device setting</option>
        <option value="light">Light</option>
        <option value="dark">Dark</option>
      </select>
    </label>
  );
}
export function Players({ call, initialName = "", onAsk, add }) {
  const [q, setQ] = useState(initialName),
    [id, select] = useState(""),
    [result, setResult] = useState(null),
    [error, setError] = useState(""),
    [retry, refresh] = useState(0);
  useEffect(() => {
    let active = true;
    setError("");
    setResult(null);
    const timer = setTimeout(
      () =>
        call("catalog", id ? { id } : { query: q })
          .then((r) => {
            if (active) setResult(r);
          })
          .catch((e) => {
            if (active) setError(e.message);
          }),
      id ? 0 : 120,
    );
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [id, q, retry]);
  const p = result?.player,
    g = p?.games.at(-1),
    recent = p?.games.slice(-5) || [];
  return (
    <section>
      <div className="eyebrow">NFL • Player index</div>
      <h1 className="screenTitle">{p ? p.name : "Players"}</h1>
      {id ? (
        <button onClick={() => select("")}>← Player search</button>
      ) : (
        <label>
          Search name or team
          <input
            placeholder="e.g. Justin Jefferson or MIN"
            value={q}
            maxLength={80}
            onChange={(e) => setQ(e.target.value)}
          />
        </label>
      )}
      {error && (
        <p role="alert">
          {error} <button onClick={() => refresh(retry + 1)}>Retry</button>
        </p>
      )}
      {!error && !result && <p role="status">Loading player data…</p>}
      {result && !id && (
        <>
          <p>
            <small>
              {result.season} season roster · {date(result.asOf.rosters)} ·
              Showing up to 60 matches
            </small>
          </p>
          <div className="playerList">
            {result.players.map((p) => (
              <button key={p.id} onClick={() => select(p.id)}>
                <span className="position">{p.position}</span>
                <strong>{p.name}</strong>
                <span>{p.team} ↗</span>
              </button>
            ))}
          </div>
          {!result.players.length && (
            <p>No matching player in the season roster.</p>
          )}
        </>
      )}
      {p && (
        <>
          <div className="playerBanner">
            <div>
              <span className="eyebrow">
                {p.team} • {result.season} SEASON ROSTER
              </span>
              <h2>{p.name}</h2>
            </div>
            <b>{p.position}</b>
          </div>
          {g ? (
            <>
              <h3>
                Week {g.week} against {g.opponent}
              </h3>
              <div className="metricGrid">
                {[
                  ["PPR points", g.ppr],
                  ["Pass yards", g.pass],
                  ["Rush yards", g.rush],
                  ["Rec. yards", g.receive],
                ].map(([k, v]) => (
                  <div key={k}>
                    <small>{k}</small>
                    <strong>{v ?? "—"}</strong>
                  </div>
                ))}
              </div>
              <h3>Recent PPR points</h3>
              <div className="bars">
                {recent.map((g) => (
                  <div key={g.week}>
                    <span>{g.ppr ?? "—"}</span>
                    <i
                      style={{
                        height: Math.max(
                          3,
                          (Math.max(0, g.ppr) /
                            Math.max(1, ...recent.map((r) => r.ppr))) *
                            68,
                        ),
                      }}
                    />
                    <small>W{g.week}</small>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <p>No weekly stat line is available for this player.</p>
          )}
          <p>
            <small>
              Observed results · {result.source} · Stats snapshot{" "}
              {date(result.asOf.stats)}
            </small>
          </p>
          <details>
            <summary>{p.team} schedule</summary>
            {result.schedule.map((g) => (
              <p key={g.week}>
                Week {g.week} · {g.away} at {g.home} ·{" "}
                {g.awayScore === null
                  ? "Score unavailable"
                  : g.awayScore + "–" + g.homeScore}
              </p>
            ))}
            <small>Schedule snapshot {date(result.asOf.schedule)}</small>
          </details>
          <button onClick={() => add(p)}>Review for my roster</button>{" "}
          <button onClick={() => onAsk("Show stats for " + p.name)}>
            Discuss {p.name}
          </button>
        </>
      )}
    </section>
  );
}
export function Team({ team, edit, inspect, call }) {
  const [week, W] = useState(13),
    [brief, B] = useState(null),
    [error, E] = useState("");
  useEffect(() => {
    let active = true;
    B(null);
    E("");
    if (team)
      call("week", { week })
        .then((v) => active && B(v))
        .catch((e) => active && E(e.message));
    return () => {
      active = false;
    };
  }, [team, week]);
  return (
    <section>
      <div className="eyebrow">Fantasy team</div>
      <h1 className="screenTitle">My roster</h1>
      {team ? (
        <>
          <div className="playerBanner">
            <div>
              <small>
                {team.platform} • {team.scoring} scoring
              </small>
              <h2>{team.players.length} players</h2>
            </div>
            <b>{team.scoring === "Unknown" ? "—" : team.scoring}</b>
          </div>
          <p>
            <small>Confirmed {date(team.updated)}</small>
          </p>
          <label>
            Matchup week
            <select value={week} onChange={(e) => W(Number(e.target.value))}>
              {Array.from({ length: 18 }, (_, i) => (
                <option key={i} value={i + 1}>
                  Week {i + 1}
                </option>
              ))}
            </select>
          </label>
          {error && <p role="alert">{error}</p>}
          {brief && (
            <p>
              <small>
                {brief.season} · Schedule {date(brief.asOf.schedule)} · Stats{" "}
                {date(brief.asOf.stats)} · {brief.source}
              </small>
            </p>
          )}
          <div className="playerList">
            {team.players.map((p) => (
              <button key={p.id} onClick={() => inspect(p.name)}>
                <span className="position">{p.position}</span>
                <strong>
                  {p.name}
                  <small className="playerNote">
                    {brief?.rows.find((r) => r.id === p.id)?.opponent &&
                      "vs " +
                        brief.rows.find((r) => r.id === p.id).opponent +
                        " · "}
                    {brief?.rows.find((r) => r.id === p.id)?.observation}
                  </small>
                </strong>
                <span>{p.role} ↗</span>
              </button>
            ))}
          </div>
          <Waivers call={call} team={team} />
        </>
      ) : (
        <p>
          Import the players from your fantasy league to review lineup choices
          and track their observed NFL performance.
        </p>
      )}
      <button className="primary" onClick={edit}>
        {team ? "Edit roster" : "Import my roster"}
      </button>
    </section>
  );
}
export function SleeperImport({ call, load }) {
  const [league, L] = useState(""),
    [username, U] = useState(""),
    [status, S] = useState(""),
    [busy, B] = useState(false);
  return (
    <details>
      <summary>Read from Sleeper</summary>
      <label>
        League ID
        <input value={league} onChange={(e) => L(e.target.value)} />
      </label>
      <label>
        Your Sleeper username
        <input value={username} onChange={(e) => U(e.target.value)} />
      </label>
      <button
        disabled={busy || !league || !username}
        onClick={async () => {
          B(true);
          try {
            const d = await call("sleeper", { league, username });
            load(d);
            S(
              "Fetched " +
                new Date(d.asOf).toLocaleString() +
                ". Review rows before confirming.",
            );
          } catch (e) {
            S(e.message);
          } finally {
            B(false);
          }
        }}
      >
        {busy ? "Fetching…" : "Fetch roster"}
      </button>
      <p role="status">{status}</p>
    </details>
  );
}

function Waivers({ call, team }) {
  const [raw, R] = useState(""),
    [goal, G] = useState("Protect a lead"),
    [result, S] = useState(null),
    [error, E] = useState(""),
    [busy, B] = useState(false);
  if (team.scoring === "Unknown") return null;
  return (
    <details>
      <summary>Compare available waiver players</summary>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          B(true);
          E("");
          S(null);
          try {
            S(await call("waivers", { raw, goal, available: true }));
          } catch (ex) {
            E(ex.message);
          } finally {
            B(false);
          }
        }}
      >
        <label>
          Available players on your league platform
          <textarea
            required
            maxLength={1500}
            value={raw}
            onChange={(e) => {
              R(e.target.value);
              S(null);
            }}
            placeholder="One full player name per line"
          />
        </label>
        <label>
          Goal
          <select
            value={goal}
            onChange={(e) => {
              G(e.target.value);
              S(null);
            }}
          >
            <option>Protect a lead</option>
            <option>Chase upside</option>
          </select>
        </label>
        <label>
          <input type="checkbox" required style={{ width: "auto" }} /> I
          confirmed these players are available in my league.
        </label>
        <button disabled={busy}>Review shortlist</button>
      </form>
      {error && <p role="alert">{error}</p>}
      {result && (
        <>
          <p>
            {result.measure} across up to three recent games in {result.scoring}{" "}
            scoring. Recheck the claim deadline and availability.
          </p>
          <ol>
            {result.rows.map((p) => (
              <li key={p.name}>
                {p.name} · {p.position} · {p.value ?? "Insufficient history"}{" "}
                {p.value !== null ? "points" : ""}
              </li>
            ))}
          </ol>
          <small>
            {result.source} · {date(result.asOf)} · Historical performance
          </small>
        </>
      )}
    </details>
  );
}
