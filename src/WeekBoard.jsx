import React, { useState, useEffect, useRef } from "react";
import { Icon } from "./Icon.jsx";

export function rosterNotice(team) {
  if (!team) return null;
  if (Date.now() - Date.parse(team.updated) > 7 * 86400000)
    return {
      title: "Refresh your roster for this week",
      body: "Your last confirmation was over a week ago. Review roles and availability before making a start decision.",
    };
  const flagged = ["out", "bye", "locked", "unknown"]
    .map((role) => team.players.find((p) => p.role === role))
    .find(Boolean);
  if (flagged) {
    const peer = team.players.find(
      (p) => p.role === "bench" && p.position === flagged.position,
    );
    const action =
      flagged.role === "locked"
        ? "Leave the locked slot in place and review your remaining open slots."
        : flagged.role === "unknown"
          ? "Confirm this player’s role on your league platform."
          : peer
            ? "Check whether " +
              peer.name +
              " is eligible to cover the open slot."
            : "Check your bench or available waivers for eligible cover.";
    return {
      rosterId: (["bye", "out"].includes(flagged.role) && peer ? peer : flagged)
        .id,
      title:
        flagged.name +
        {
          bye: " has a bye",
          out: " is marked out",
          locked: " is marked locked",
          unknown: " needs a role check",
        }[flagged.role],
      body: action,
    };
  }
  if (team.scoring === "Unknown")
    return {
      title: "Confirm your scoring format",
      body: "Add your league’s scoring before comparing players.",
    };
  if (!team.players.some((p) => p.role === "bench"))
    return {
      title: "Check your bench cover",
      body: "No bench players were included in your confirmed roster. Review backup options before kickoff.",
    };
  return null;
}
export function RosterNotification({ team, profile, review }) {
  const notice = rosterNotice(team);
  const token =
    notice &&
    JSON.stringify([profile, team.updated, notice.title, notice.body]);
  const [closed, setClosed] = useState("");
  let seen = false;
  try {
    seen = sessionStorage.getItem("gdiq-notice:" + profile) === token;
  } catch {}
  if (!notice || closed === token || seen) return null;
  function dismiss() {
    setClosed(token);
    try {
      sessionStorage.setItem("gdiq-notice:" + profile, token);
    } catch {}
  }
  return (
    <aside className="rosterNotice" aria-label="Roster notification">
      <div role="status">
        <small>Roster alert</small>
        <strong>{notice.title}</strong>
        <p>{notice.body}</p>
      </div>
      <button
        onClick={() => {
          dismiss();
          review();
        }}
      >
        Review roster <Icon name="right" />
      </button>
      <button
        className="noticeClose"
        aria-label="Dismiss roster alert"
        onClick={dismiss}
      >
        <Icon name="close" />
      </button>
    </aside>
  );
}
export function AlertBell({ team, profile, review }) {
  const notice = rosterNotice(team);
  const panel = useRef(null);
  const token = notice
    ? JSON.stringify([team.updated, notice.title, notice.body])
    : "";
  useEffect(() => {
    if (!token || !profile || !panel.current) return;
    try {
      const key = "gdiq-popup:" + profile;
      if (sessionStorage.getItem(key) !== token) {
        panel.current.showPopover();
        sessionStorage.setItem(key, token);
      }
    } catch {}
  }, [token, profile]);
  if (!notice) return null;
  return (
    <>
      <button
        className="roundControl"
        aria-label="Roster alerts"
        aria-controls="roster-alert-pop"
        onClick={() => panel.current?.togglePopover()}
      >
        <Icon name="bell" />
      </button>
      <aside
        popover="auto"
        ref={panel}
        id="roster-alert-pop"
        className="rosterNotice alertPopover"
        aria-label="Roster suggestion"
      >
        <small>Roster alert</small>
        <strong>{notice.title}</strong>
        <p>{notice.body}</p>
        <button
          onClick={() => {
            panel.current.hidePopover();
            review();
          }}
        >
          Review roster <Icon name="right" />
        </button>
        <button
          className="noticeClose"
          aria-label="Close roster alert"
          onClick={() => panel.current.hidePopover()}
        >
          <Icon name="close" />
        </button>
      </aside>
    </>
  );
}
const hasScore = (g) =>
  Number.isFinite(g.homeScore) && Number.isFinite(g.awayScore);
function gameTime(g) {
  if (!g.day) return "Kickoff time unavailable";
  const day = new Date(g.day + "T12:00:00Z").toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
  return day + (g.time ? " · " + g.time + " ET" : "");
}
export function HomeWeek({
  call,
  team,
  practice,
  openWeek,
  openPlayer,
  openRoster,
}) {
  const [preview, setPreview] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const result = await call("rostermatchup", { practice });
        if (active) {
          setPreview(result);
          setFailed(false);
        }
      } catch {
        if (active) setFailed(true);
      }
    }
    load();
    const timer = setInterval(load, 60000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [call, team, practice]);
  const { game, player, playerId } = preview || {};
  const notice = practice ? null : rosterNotice(team);
  const action =
    notice?.body ||
    (game
      ? `Check ${player}’s status and lineup slot before kickoff.`
      : team
        ? "Check kickoff times and player availability on your league platform."
        : "Confirm a roster to see which kickoffs matter to your lineup.");
  const followAction =
    notice || !game
      ? () => openRoster(notice?.rosterId, game?.week)
      : () => openPlayer(player, playerId);
  return (
    <section
      className="decisionCard homeWeek"
      aria-labelledby="home-week-title"
    >
      <p className="assessmentLabel">
        {practice ? "Practice example" : "This week"}
      </p>
      <h2 id="home-week-title">
        {game ? `${game.away} at ${game.home}` : "Your next roster game"}
      </h2>
      {game ? (
        <p className="homeWeekGame">
          {gameTime(game)} · {player} on{" "}
          {practice ? "the sample roster" : "your roster"}
        </p>
      ) : (
        <p className="homeWeekGame">
          {failed
            ? "Matchup details are temporarily unavailable."
            : !preview
              ? "Checking upcoming games…"
              : team
                ? "No upcoming kickoff found for your eligible matched players."
                : "Add your team to see a matchup here."}
        </p>
      )}
      <button
        type="button"
        className="homeWeekAction fadeEdge"
        onClick={followAction}
      >
        <Icon name="flag" />
        <span>{action}</span>
        <Icon name="right" />
      </button>
      <button
        className="fadeEdge"
        onClick={() => openWeek(game?.week)}
        aria-label="View full schedule and rankings"
      >
        Full schedule and rankings <Icon name="right" />
      </button>
    </section>
  );
}

export function WeekBoard({ call, team, review, initialWeek, fromHome }) {
  const [week, setWeek] = useState(initialWeek ?? null),
    [board, setBoard] = useState(null),
    [error, setError] = useState(""),
    [retry, refresh] = useState(0);
  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const data = await call("weekboard", { week });
        if (active) {
          setBoard(data);
          setError("");
        }
      } catch (e) {
        if (active) setError(e.message);
      }
    }
    load();
    const timer = setInterval(load, 60000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [week, retry, call]);
  const notice = rosterNotice(team);
  const teams = new Set(board?.rosterTeams);
  const pending = board?.games.filter((g) => !hasScore(g)) || [];
  const featured =
    pending.find((g) => teams.has(g.away) || teams.has(g.home)) ||
    pending[0] ||
    board?.games.at(-1);
  return (
    <section className="weeklyPage">
      <h1>This week in football</h1>
      {error && (
        <p role="alert">
          {error} <button onClick={() => refresh((n) => n + 1)}>Retry</button>
        </p>
      )}
      {board ? (
        <>
          <label className="weekChoice">
            NFL regular season
            <select
              aria-label="Schedule week"
              value={board.week}
              onChange={(e) => setWeek(Number(e.target.value))}
            >
              {board.weeks.map((w) => (
                <option key={w} value={w}>
                  {board.season} · Week {w}
                </option>
              ))}
            </select>
          </label>
          {featured && (
            <section className="decisionCard assessmentCard">
              <p className="assessmentLabel">
                {hasScore(featured)
                  ? "Score from this week"
                  : teams.has(featured.away) || teams.has(featured.home)
                    ? "On your roster’s schedule"
                    : "On the schedule"}
              </p>
              <h2>
                {featured.away} at {featured.home}
              </h2>
              <p>
                {gameTime(featured)}
                {hasScore(featured)
                  ? " · " + featured.awayScore + "–" + featured.homeScore
                  : ""}
              </p>
            </section>
          )}
          {notice && (
            <section className="weeklyAdvice">
              <h3>{notice.title}</h3>
              <p>{notice.body}</p>
              <button onClick={review}>
                Review roster <Icon name="right" />
              </button>
            </section>
          )}
          <details className="weeklyDetail" open={fromHome || undefined}>
            <summary>
              Week {board.week} schedule{" "}
              <small>{board.games.length} games</small>
            </summary>
            {board.games.map((g) => (
              <div className="boardRow" key={g.away + g.home}>
                <strong>
                  {g.away} at {g.home}
                </strong>
                <span>
                  {gameTime(g)}
                  {hasScore(g) ? " · " + g.awayScore + "–" + g.homeScore : ""}
                </span>
              </div>
            ))}
          </details>
          <details className="weeklyDetail">
            <summary>
              Fantasy rankings <small>Season PPR points</small>
            </summary>
            <p>
              Top 10 by total recorded PPR points through the selected week or
              latest available stats.
            </p>
            {board.leaders.map((p, i) => (
              <div className="boardRow" key={p.name + p.position + i}>
                <strong>
                  {i + 1}. {p.name}
                </strong>
                <span>
                  {p.position} · {p.points} pts
                </span>
              </div>
            ))}
            {!board.leaders.length && <p>No recorded points yet.</p>}
          </details>
          <small>
            Scores updated {board.asOf.schedule.slice(0, 10)} · Stats{" "}
            {board.asOf.stats.slice(0, 10)} · {board.source}.
            {board.calendarDate &&
              " Kickoff times from nflverse as of " + board.calendarDate + "."}
          </small>
        </>
      ) : (
        !error && <p role="status">Loading the weekly schedule…</p>
      )}
    </section>
  );
}
