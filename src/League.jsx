import React, { useState, useEffect, useRef } from "react";
import { IonSegment, IonSegmentButton } from "@ionic/react";
import { Icon } from "./Icon.jsx";
import { PlayerProfile } from "./PlayerProfile.jsx";
const date = (s) =>
  new Date(s).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
export function Appearance({ visible }) {
  const [mode, setMode] = useState(() => {
    try {
      return localStorage.getItem("gdiq-appearance") || "dark";
    } catch {
      return "dark";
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
  if (!visible) return null;
  return (
    <section className="appearanceCard" aria-labelledby="appearance-title">
      <h2 id="appearance-title">Appearance</h2>
      <IonSegment
        mode="ios"
        aria-label="Appearance"
        value={mode}
        onIonChange={(event) => {
          if (["dark", "light", "system"].includes(event.detail.value))
            setMode(event.detail.value);
        }}
      >
        {[
          ["dark", "moon", "Dark"],
          ["light", "sun", "Light"],
          ["system", "device", "Device"],
        ].map(([value, icon, label]) => (
          <IonSegmentButton
            mode="ios"
            key={value}
            value={value}
            layout="icon-start"
          >
            <span>
              <Icon name={icon} />
              {label}
            </span>
          </IonSegmentButton>
        ))}
      </IonSegment>
    </section>
  );
}
export function Players({
  call,
  initialName = "",
  initialId = "",
  onAsk,
  add,
}) {
  const [q, setQ] = useState(initialName),
    [id, select] = useState(initialId),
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
  return (
    <section className="playerExplorer">
      {id ? (
        <button className="playerBack fadeEdge" onClick={() => select("")}>
          ← Player search
        </button>
      ) : (
        <>
          <h1 className="screenTitle">Players</h1>
          <label className="catalogSearch">
            <Icon name="search" />
            <input
              aria-label="Search name or team"
              placeholder="e.g. Justin Jefferson or MIN"
              value={q}
              maxLength={80}
              onChange={(e) => setQ(e.target.value)}
            />
          </label>
        </>
      )}
      {error && (
        <p role="alert">
          {error} <button onClick={() => refresh(retry + 1)}>Retry</button>
        </p>
      )}
      {!error && !result && <p role="status">Loading player data…</p>}
      {result?.players && !id && (
        <>
          <p>
            <small>
              {result.season} season roster · {date(result.asOf.rosters)} ·
              Showing up to 60 matches
            </small>
          </p>
          <div className="catalogRows">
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
      {id && result?.player && (
        <PlayerProfile
          key={id}
          result={result}
          date={date}
          onAsk={onAsk}
          add={add}
        />
      )}
    </section>
  );
}
function WeekSelector({ week, onSelect }) {
  const strip = useRef(null);
  useEffect(() => {
    const active = strip.current?.querySelector('[aria-pressed="true"]');
    if (active)
      strip.current.scrollLeft =
        active.offsetLeft -
        (strip.current.clientWidth - active.offsetWidth) / 2;
  }, [week]);
  return (
    <section className="weekSelector" aria-label="Matchup week">
      <div className="sectionHeading">
        <h2>Matchup week</h2>
        <div className="weekArrows">
          <button
            aria-label="Previous week"
            disabled={week === 1}
            onClick={() => onSelect(week - 1)}
          >
            ‹
          </button>
          <button
            aria-label="Next week"
            disabled={week === 18}
            onClick={() => onSelect(week + 1)}
          >
            ›
          </button>
        </div>
      </div>
      <div className="weekStrip" ref={strip}>
        {Array.from({ length: 18 }, (_, i) => i + 1).map((w) => (
          <button
            key={w}
            className="fadeEdge"
            aria-pressed={w === week}
            onClick={() => onSelect(w)}
          >
            Week {w}
          </button>
        ))}
      </div>
    </section>
  );
}
export function Team({ team, edit, inspect, call, week, setWeek, focusPlayerId }) {
  const focusedRow = useRef(null);
  useEffect(() => {
    if (!focusPlayerId || !focusedRow.current) return;
    const frame = requestAnimationFrame(() => {
      focusedRow.current?.focus({ preventScroll: true });
      focusedRow.current?.scrollIntoView({ block: "center" });
    });
    return () => cancelAnimationFrame(frame);
  }, [team, focusPlayerId]);
  const [brief, setBrief] = useState(null),
    [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    setBrief(null);
    setError("");
    if (team)
      call("week", week ? { week } : {})
        .then((result) => {
          if (!active) return;
          setBrief(result);
          if (!week) setWeek(result.week);
        })
        .catch((e) => active && setError(e.message));
    return () => {
      active = false;
    };
  }, [team, week]);
  if (!team)
    return (
      <section className="rosterView">
        <h1 className="screenTitle">My roster</h1>
        <div className="rosterSummary">
          <p>
            Bring in your fantasy roster to review lineup choices and weekly
            matchups.
          </p>
          <button className="primary" onClick={edit}>
            Import my roster
          </button>
        </div>
      </section>
    );
  const groups = {
    Starters: [],
    Bench: [],
    Availability: [],
    "Needs review": [],
  };
  const practice = team.platform === "Practice";
  for (const p of team.players) {
    const group =
      (!practice && !p.nflId) || p.role === "unknown"
        ? "Needs review"
        : { starter: "Starters", bench: "Bench" }[p.role] || "Availability";
    groups[group].push(p);
  }
  const weekly = new Map(
    (brief?.week === week ? brief.rows : []).map((r) => [r.id, r]),
  );
  return (
    <section className="rosterView">
      <h1 className="screenTitle">My roster</h1>
      <div className="rosterSummary">
        <div>
          <small>
            {team.platform} · {team.scoring} scoring
          </small>
          <h2>{team.players.length} players</h2>
          <span>Confirmed {date(team.updated)}</span>
        </div>
        <button className="fadeEdge" onClick={edit}>
          Edit roster
        </button>
      </div>
      {week && <WeekSelector week={week} onSelect={setWeek} />}
      {error && <p role="alert">{error}</p>}
      {brief?.week === week ? (
        <p className="rosterSource">
          {brief.season} · Schedule {date(brief.asOf.schedule)} · Stats{" "}
          {date(brief.asOf.stats)} · {brief.source}
        </p>
      ) : (
        !error && <p role="status">Loading {week ? "week " + week : "this week"}…</p>
      )}
      {Object.entries(groups).map(
        ([label, players]) =>
          players.length > 0 && (
            <section className="rosterGroup" key={label}>
              <h2>
                {label} <small>{players.length}</small>
              </h2>
              <ul>
                {players.map((p) => {
                  const line = weekly.get(p.id);
                  const unmatched = !practice && !p.nflId;
                  return (
                    <li key={p.id}>
                      <button
                        ref={p.id === focusPlayerId ? focusedRow : null}
                        onClick={() =>
                          unmatched || practice
                            ? edit()
                            : inspect(p.name, p.nflId)
                        }
                      >
                        <span className="position">{p.position}</span>
                        <span className="rosterName">
                          <strong>{p.name}</strong>
                          <small>
                            {unmatched
                              ? p.role + " · Check name and position"
                              : practice
                                ? p.role + " · Practice player"
                                : (line?.opponent
                                    ? "vs " + line.opponent + " · "
                                    : "") + (line?.observation || p.role)}
                          </small>
                        </span>
                        <span className="rowAction">
                          {unmatched || practice
                            ? "Edit"
                            : p.role === "starter" || p.role === "bench"
                              ? "↗"
                              : p.role + " ↗"}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ),
      )}
      <Waivers call={call} team={team} />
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
        className="spacedFields"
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
        <button className="primary" disabled={busy}>
          Review shortlist
        </button>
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
