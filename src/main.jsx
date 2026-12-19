import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { IonApp, IonPage, IonContent, setupIonicReact } from "@ionic/react";
import "@ionic/react/css/core.css";
import "./generated.css";
import { Appearance, Players, Team, SleeperImport } from "./League.jsx";
import { Reminder } from "./Reminder.jsx";
import { GoogleLogin } from "./SignIn.jsx";
import { AccountMenu } from "./AccountMenu.jsx";
import { MainNavigation } from "./MainNavigation.jsx";
import { Icon } from "./Icon.jsx";
import { ComposerTools } from "./ComposerTools.jsx";
import { LineupCard } from "./LineupCard.jsx";
import { WeekBoard, HomeWeek, AlertBell } from "./WeekBoard.jsx";
import { PracticeScenarios } from "./PracticeScenarios.jsx";
import { Insights } from "./Insights.jsx";
import SlotForm from "./SlotForm.jsx";
import { Admin } from "./Admin.jsx";
import { empty, transition } from "./session.js";
import { starters, practice, parseRoster, rosterTakeaway, edition } from "./coach.js";
setupIonicReact({ mode: "md", animated: false });
const standalone = location.protocol === "file:";
function invalidateRetry(failure) {
  return failure?.retry
    ? { action: failure.action, message: failure.message, afterSignIn: true }
    : failure;
}
async function call(action, data = {}, expectedProfileId) {
  const image = action === "ocr";
  const headers = { "Content-Type": image ? data.type : "application/json" };
  if (expectedProfileId !== undefined)
    headers["X-Expected-Profile-Id"] = expectedProfileId;
  const res = await fetch("/api/" + action, {
    method: "POST",
    headers,
    body: image
      ? data
      : JSON.stringify(expectedProfileId === undefined ? data : { ...data, expectedProfileId }),
  });
  const result = await res.json();
  if (!res.ok) {
    const error = Error(result.error || "Request failed. Retry when ready.");
    error.code = result.code;
    error.status = res.status;
    throw error;
  }
  return result;
}
function Playbook() {
  return (
    <div className="field" aria-hidden="true">
      <svg viewBox="0 0 320 145">
        <defs>
          <pattern
            id="yard"
            width="40"
            height="145"
            patternUnits="userSpaceOnUse"
          >
            <path d="M0 0V145 M17 33h6m-6 79h6" stroke="#607563" fill="none" />
          </pattern>
        </defs>
        <rect width="320" height="145" fill="url(#yard)" />
        <g fill="none" stroke="#c5f572" strokeWidth="2.7">
          <path
            d="M49 111V63q0-14 15-14h30l47-30m-15 1 15-1-6 14M111 111V86l42-25h53l33-29m-14 0 14 0-1 13"
            strokeDasharray="6 4"
          />
          {[49, 80, 111, 142, 173].map((x) => (
            <circle key={x} cx={x} cy="118" r="5" />
          ))}
        </g>
        <path
          d="m200 88 8 8m0-8-8 8m49-20 8 8m0-8-8 8"
          stroke="#83978b"
          strokeWidth="2"
        />
      </svg>
    </div>
  );
}
function RosterAssessment({ reply, team }) {
  const assessment = reply.assessment ?? (team && rosterTakeaway(team));
  const positions = new Set(team?.players.map(p => p.position)).size;
  return (
    <section className="decisionCard assessmentCard" aria-label="Roster assessment">
      <p className="assessmentLabel">Roster assessment</p>
      <h3>{assessment?.headline ?? reply.text.split(". ")[0] + "."}</h3>
      {assessment && <ul className="assessmentActions">
        {assessment.actions.map(action => <li key={action}>{action}</li>)}
      </ul>}
      <details className="evidenceDisclosure">
        <summary><Icon name="file" />Roster evidence</summary>
        {team ? (
          <>
            <p>{team.players.length} {team.players.length === 1 ? "player" : "players"} across {positions} {positions === 1 ? "position" : "positions"} · {team.scoring === "Unknown" ? "Scoring unconfirmed" : team.scoring + " scoring"}</p>
            <p>{team.platform} · Confirmed {new Date(team.updated).toLocaleString()}</p>
            <ul>{team.players.map(p => <li key={p.id}>{p.position} · {p.name} · {p.role}</li>)}</ul>
            <p>Opponent, league slots and verified projections are unavailable. Lineup optimization and playoff odds are pending.</p>
          </>
        ) : <p>{reply.text}</p>}
      </details>
    </section>
  );
}
function RecentSearches({ messages, onOpen }) {
  const recent = [];
  const seen = new Set();
  for (
    let index = messages.length - 1;
    index >= 0 && recent.length < 2;
    index--
  ) {
    const { question, reply } = messages[index];
    if (question === "Confirm reviewed roster" && reply.kind === "audit")
      continue;
    if (
      question === "Compare one open lineup slot" &&
      reply.kind === "comparison"
    )
      continue;
    if (seen.has(question)) continue;
    seen.add(question);
    recent.push({ question, index });
  }
  return (
    <section className="recentSearches" aria-labelledby="recent-title">
      <h2 id="recent-title">Recent Searches</h2>
      {recent.length ? (
        <ul>
          {recent.map(({ question, index }) => (
            <li key={index}>
              <button onClick={() => onOpen(index)}>
                <span className="conversationIcon" aria-hidden="true">
                  <Icon name="chat" />
                </span>
                <span className="historyQuestion">{question}</span>
                <Icon name="right" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p>Your football questions will appear here.</p>
      )}
    </section>
  );
}
function Roster({
  team,
  onConfirm,
  busy,
  sleeperEnabled,
  draftPlayer,
  draftText,
}) {
  const [raw, setRaw] = useState(() => {
    if (draftText != null) return draftText;
    const rows = (team?.players || []).map((p) =>
      [p.position, p.name, p.role].join(" | "),
    );
    if (
      draftPlayer &&
      !team?.players.some(
        (p) =>
          p.name.toLowerCase() === draftPlayer.name.toLowerCase() &&
          p.position === draftPlayer.position,
      )
    )
      rows.push(
        [draftPlayer.position, draftPlayer.name, "unknown"].join(" | "),
      );
    return rows.join("\n");
  });
  const [platform, setPlatform] = useState(team?.platform || "ESPN"),
    [scoring, setScoring] = useState(team?.scoring || "Unknown");
  const [rows, setRows] = useState(null),
    [err, error] = useState(""),
    [loading, setLoading] = useState(false);
  const [editing, setEditing] = useState(null);
  const [correction, setCorrection] = useState("");
  async function review(text) {
    setLoading(true);
    error("");
    try {
      const reviewed =
        standalone || platform === "Practice"
          ? parseRoster(text)
          : (await call("review", { raw: text, platform })).players;
      setRows(reviewed);
      setRaw(text);
      setEditing(null);
    } catch (ex) {
      error(ex.message);
    } finally {
      setLoading(false);
    }
  }
  async function upload(e) {
    const file = e.target.files[0];
    if (!file) return;
    setLoading(true);
    error("");
    setRows(null);
    try {
      if (
        file.size > 2097152 ||
        !["image/png", "image/jpeg"].includes(file.type)
      )
        throw Error("Choose a PNG or JPEG under 2 MB.");
      setRaw((await call("ocr", file)).raw);
    } catch (ex) {
      error(ex.message);
    } finally {
      setLoading(false);
      e.target.value = "";
    }
  }
  return (
    <section className="panel importCard" aria-label="Roster review">
      <h3>{rows ? "Review your players" : "Import your roster"}</h3>
      <fieldset className="importFields" disabled={loading || busy}>
        {!rows && (
          <>
            {sleeperEnabled && (
              <SleeperImport
                call={call}
                load={(d) => {
                  setRaw(d.raw);
                  setPlatform(d.platform);
                  setScoring(d.scoring);
                  setRows(null);
                }}
              />
            )}
            <p>
              One line per player. Check the spelling, position and status
              against your league.
            </p>
            <div className="pair">
              {[
                [
                  platform,
                  setPlatform,
                  ["ESPN", "Yahoo", "Sleeper", "Other", "Practice"],
                  "Platform",
                ],
                [
                  scoring,
                  setScoring,
                  ["Unknown", "PPR", "Half-PPR", "Standard"],
                  "Scoring",
                ],
              ].map(([v, set, opts, label]) => (
                <label key={label}>
                  {label}
                  <select
                    value={v}
                    onChange={(e) => {
                      set(e.target.value);
                      setRows(null);
                    }}
                  >
                    {opts.map((o) => (
                      <option key={o}>{o}</option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
            <label>
              Player rows
              <textarea
                value={raw}
                maxLength={8000}
                rows={4}
                placeholder="WR | Full name | bench"
                onChange={(e) => {
                  setRaw(e.target.value);
                  setRows(null);
                }}
              />
            </label>
            <small>
              Statuses: starter, bench, bye, out, locked or unknown.
            </small>
            <div className="chips">
              <button
                onClick={() => {
                  setRaw(practice);
                  setPlatform("Practice");
                  setScoring("PPR");
                  setRows(null);
                  error("");
                }}
              >
                Use practice roster
              </button>
              {!standalone && (
                <label className="upload">
                  {loading ? "Reading image…" : "Read screenshot"}
                  <input
                    aria-label="Roster screenshot"
                    type="file"
                    accept="image/png,image/jpeg"
                    disabled={loading}
                    onChange={upload}
                  />
                </label>
              )}
            </div>
            <small>
              {standalone
                ? "Screenshot reading is available on the local server."
                : "Upload only your roster. Crop out account details. Images are processed in memory."}
            </small>
          </>
        )}
        {rows && (
          <>
            <p>
              {platform} · {scoring} scoring · {rows.length} players
            </p>
            <ul className="reviewRows">
              {rows.map((p, index) => (
                <li key={p.id}>
                  <div className="reviewIdentity">
                    <span className="position">{p.position}</span>
                    <div>
                      <strong>{p.name}</strong>
                      <small>
                        {p.role} ·{" "}
                        {platform === "Practice"
                          ? "Practice player"
                          : standalone
                            ? "Offline entry"
                            : p.nflId
                              ? "Matched"
                              : "Needs review"}
                      </small>
                    </div>
                    <button
                      aria-label={"Edit " + p.name}
                      onClick={() => {
                        setEditing(index);
                        setCorrection([p.position, p.name, p.role].join(" | "));
                      }}
                    >
                      Edit
                    </button>
                  </div>
                  {editing === index && (
                    <div className="rowEditor">
                      <label>
                        Position | name | status
                        <input
                          autoFocus
                          value={correction}
                          onChange={(e) => setCorrection(e.target.value)}
                        />
                      </label>
                      <div className="cardActions">
                        <button
                          disabled={!correction.trim()}
                          onClick={() => {
                            const lines = rows.map((player, i) =>
                              i === index
                                ? correction
                                : [
                                    player.position,
                                    player.name,
                                    player.role,
                                  ].join(" | "),
                            );
                            review(lines.join("\n"));
                          }}
                        >
                          Apply correction
                        </button>
                        <button onClick={() => setEditing(null)}>Cancel</button>
                      </div>
                    </div>
                  )}
                </li>
              ))}
            </ul>
            {!standalone &&
              platform !== "Practice" &&
              rows.some((p) => !p.nflId) && (
                <small>
                  Check the name and position on flagged rows. You can keep an
                  unmatched player on your roster. NFL stats require a catalog
                  match.
                </small>
              )}
          </>
        )}
        {err && <p role="alert">{err}</p>}
        <div className="cardActions">
          <button
            className="primary"
            disabled={editing !== null}
            onClick={() =>
              rows ? onConfirm({ raw, platform, scoring }) : review(raw)
            }
          >
            {rows ? "Confirm reviewed roster" : "Review players"}
          </button>
          {rows && (
            <button
              onClick={() => {
                setRows(null);
                setEditing(null);
                error("");
              }}
            >
              Back to import
            </button>
          )}
        </div>
      </fieldset>
      {loading && <p role="status">Reading roster…</p>}
    </section>
  );
}
function App() {
  const [state, setState] = useState(empty),
    [saved, setSaved] = useState(false),
    [busy, setBusy] = useState(!standalone),
    [input, setInput] = useState(""),
    [requestFailure, setRequestFailure] = useState(null),
    [loginError, setLoginError] = useState(""),
    [settings, showSettings] = useState(false),
    [guestHidden, hideGuest] = useState(() => {
      try {
        return localStorage.getItem("gdiq-guest-notice") === "hidden";
      } catch {
        return false;
      }
    }),
    [code, setCode] = useState(""),
    [key, setKey] = useState(""),
    [deleting, setDeleting] = useState(false);
  // null opens the current week, which the server works out from the schedule.
  const [matchupWeek, setMatchupWeek] = useState(null);
  const [weekEntry, setWeekEntry] = useState(null);
  const [rosterFocus, setRosterFocus] = useState(null);
  const practiceHome = new URLSearchParams(location.search).get("home") === "practice";
  function openHomeWeek(week) {
    setWeekEntry({week});
    setScreen("This week");
  }
  const [draftText, setDraftText] = useState(null);
  const [draftPlayer, setDraftPlayer] = useState(null),
    [welcome, showWelcome] = useState(true);
  const [screen, setScreen] = useState(!standalone && new URLSearchParams(location.search).has("scenario") ? "Practice scenarios" : "Companion"),
    [name, searchName] = useState(""),
    [playerId, setPlayerId] = useState(""),
    [account, setAccount] = useState({});
  function openPlayer(player, id) {
    searchName(player);
    setPlayerId(id || "");
    setScreen("Players");
  }
  function openHomeRoster(id, week) {
    if (week) setMatchupWeek(week);
    setRosterFocus(id || null);
    setScreen("My roster");
  }
  const [stopToken, clearStop] = useState(() =>
    new URLSearchParams(location.search).get("unsubscribe"),
  );
  const scroll = useRef(null),
    pending = useRef(false),
    queuedLogin = useRef(null),
    signInVersion = useRef(0),
    last = state.messages.at(-1);
  const home = !settings && screen === "Companion" && (welcome || !last);
  const requestedExchange = useRef(null);
  const signInAttempt = signInVersion.current;
  function signIn(credential) {
    if (signInAttempt === signInVersion.current)
      return act("login", { credential });
  }
  async function act(action, data = {}, expectedProfileId) {
    const originatingProfileId = expectedProfileId ?? account.profileId;
    if (pending.current) {
      if (action === "login") queuedLogin.current = data;
      return;
    }
    pending.current = true;
    setBusy(true);
    if (action === "login") setLoginError("");
    else if (!["logout", "delete", "resume"].includes(action)) setRequestFailure(null);
    let retryAction = action;
    let retryVersion = signInVersion.current;
    try {
      const result = standalone
        ? {
            state:
              action === "delete"
                ? empty()
                : transition(structuredClone(state), action, data),
          }
        : await call(action, data, expectedProfileId);
      if (action === "login") {
        signInVersion.current += 1;
        setRequestFailure(invalidateRetry);
      }
      if (action === "logout" || action === "delete" || action === "resume") {
        signInVersion.current += 1;
        setLoginError(queuedLogin.current ? "The session changed before Google sign-in could finish. You can start Google sign-in again from the sign-in panel." : "");
        queuedLogin.current = null;
        setRequestFailure(null);
      }
      if (action === "compare")
        requestedExchange.current = result.state.messages.length - 1;
      setState(result.state);
      setAccount(result);
      setSaved(!!result.saved);
      if (result.recovery) setKey(result.recovery);
      if (action === "chat") setInput("");
      if (action === "logout" || action === "delete") {
        setMatchupWeek(null);
        setDraftText(null);
        setDraftPlayer(null);
        setKey("");
        setCode("");
        setDeleting(false);
        if (!standalone) {
          retryAction = "state";
          retryVersion = signInVersion.current;
          const session = await call("state");
          setAccount(session);
        }
      }
      if (action === "resume" || action === "login") {
        setMatchupWeek(null);
        setDraftText(null);
        setDraftPlayer(null);
        setCode("");
        setKey("");
        showSettings(false);
      }
    } catch (ex) {
      if (action === "login") {
        setLoginError(ex.message + " Start Google sign-in again to retry.");
      } else if (ex.code === "PROFILE_MISMATCH") {
        setRequestFailure({ action: retryAction, message: ex.message });
      } else if (!standalone && retryAction !== "state" && !originatingProfileId) {
        setRequestFailure({
          action: retryAction,
          message: ex.message + " Reload the companion to establish your session before starting the action again.",
        });
      } else {
        setRequestFailure({
          action: retryAction,
          message: ex.message,
          retry: () => {
            if (signInVersion.current !== retryVersion) return;
            return act(
              retryAction,
              data,
              standalone || retryAction === "state" ? undefined : originatingProfileId,
            );
          },
        });
      }
    } finally {
      pending.current = false;
      const login = queuedLogin.current;
      queuedLogin.current = null;
      if (login) {
        await act("login", login);
      } else {
        setBusy(false);
      }
    }
  }
  useEffect(() => {
    const clearLegacyFragment = () => {
      const fragment = location.hash.slice(1);
      if (/^(?:(?:profile(?:[-_]?id)?)[=:/-])?[a-f\d]{32}$/i.test(fragment))
        history.replaceState(history.state, "", location.pathname + location.search);
    };
    clearLegacyFragment();
    window.addEventListener("hashchange", clearLegacyFragment);
    if (!standalone) act("state");
    return () => window.removeEventListener("hashchange", clearLegacyFragment);
  }, []);
  useEffect(() => {
    if (home || settings || screen !== "Companion") {
      scroll.current?.scrollToTop?.(0);
    } else if (!settings && screen === "Companion" && last) {
      const target = document.getElementById(
        "exchange-" + requestedExchange.current,
      );
      requestedExchange.current = null;
      if (target) {
        target.focus({ preventScroll: true });
        target.scrollIntoView({ block: "start" });
      } else {
        scroll.current?.scrollToBottom?.(0);
      }
    }
  }, [home, last, screen, settings]);
  const chat = (q, player = null, raw = null) => {
    setDraftText(raw);
    setDraftPlayer(player);
    showWelcome(false);
    setScreen("Companion");
    showSettings(false);
    return act("chat", { question: q });
  };
  function exportData() {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(state, null, 2)], { type: "application/json" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "my-gameday-context.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const composer = (
    <div className="compose">
      {requestFailure && (
        <p role="alert">
          {requestFailure.action === "confirm" && "Your roster was not saved. "}
          {requestFailure.action === "save" && "Your profile was not saved. "}
          {requestFailure.message}{" "}
          {requestFailure.afterSignIn && (requestFailure.action === "confirm"
            ? "Review and save the roster again in your signed-in account."
            : requestFailure.action === "save"
              ? "Save this profile creates a guest recovery key. Your Google-linked profile is already saved and can be recovered by signing in with Google."
              : "Start the action again in your signed-in account if you still need it.")}
          {requestFailure.retry && <button disabled={busy} onClick={requestFailure.retry}>Retry</button>}
        </p>
      )}
      {loginError && <p role="alert">{loginError}</p>}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (input.trim()) chat(input.trim());
        }}
      >
        <input
          aria-label="Ask a football question"
          placeholder="Ask about football…"
          maxLength={1200}
          value={input}
          onChange={(e) => setInput(e.target.value)}
        />
        <ComposerTools
          key={account.profileId || "guest"}
          busy={busy}
          offline={standalone}
          readImage={async (file) => (await call("ocr", file)).raw}
          onImport={(raw) => chat("Import my roster", null, raw)}
          onDictate={(text) =>
            setInput((current) =>
              [current.trim(), text.trim()]
                .filter(Boolean)
                .join(" ")
                .slice(0, 1200),
            )
          }
        />
        <button
          className="send"
          hidden={!input.trim()}
          disabled={busy || !input.trim()}
          aria-label="Send question"
        >
          <Icon name="send" />
        </button>
      </form>
      <small aria-live="polite">
        {busy
          ? "Working…"
          : standalone
            ? edition + " · Offline preview"
            : home
              ? ""
              : "NFL statistics • Source dates on player cards"}
      </small>
    </div>
  );
  return (
    <IonApp>
      <IonPage>
        <header className="floatingControls">
          <div className="controlRow">
            {home ? (
              <h1 id="welcome-title">Hey, coach</h1>
            ) : (
              <button
                className="roundControl"
                aria-label="GameDayIQ home"
                title="Companion home"
                onClick={() => {
                  setScreen("Companion");
                  showSettings(false);
                  showWelcome(true);
                }}
              >
                <Icon name="home" />
              </button>
            )}
            <div className="headerActions">
              {!standalone && <AlertBell team={state.team} profile={account.profileId} review={()=>{showSettings(false);openHomeRoster();}}/>}
              {account.googleLinked && (
                <AccountMenu
                  account={account.googleAccount}
                  busy={busy}
                  signOut={() => act("logout")}
                />
              )}
              <button
                className="roundControl"
                aria-label={
                  settings ? "Close" : account.googleLinked ? "Session settings" : saved ? "Saved profile" : "My session"
                }
                title={settings ? "Close session settings" : "Session settings"}
                onClick={() => showSettings(!settings)}
                aria-expanded={settings}
              >
                <Icon name={settings ? "close" : "session"} />
              </button>
              {!standalone && (
                <MainNavigation
                  current={settings ? null : screen}
                  navigate={(v) => {
                    showSettings(false);
                    setWeekEntry(null);
                    setRosterFocus(null);
                    setScreen(v);
                    if (v === "Companion") showWelcome(true);
                    searchName("");
                    setPlayerId("");
                  }}
                />
              )}
            </div>
          </div>
        </header>
        <IonContent ref={scroll} className={home ? "homeSurface" : undefined}>
          <main>
            {stopToken && (
              <section className="panel">
                <h2>Lineup reminders</h2>
                <button
                  disabled={busy}
                  onClick={async () => {
                    try {
                      await call("unsubscribe", { token: stopToken });
                      clearStop(null);
                      history.replaceState(null, "", location.pathname);
                      await act("state");
                    } catch (e) {
                      setRequestFailure({ message: e.message });
                    }
                  }}
                >
                  Confirm unsubscribe
                </button>
              </section>
            )}
            {home && !standalone && !account.googleLinked && !saved && !guestHidden && (
              <aside className="guestNotice" aria-label="Guest session">
                <Icon name="session" />
                <div>
                  <strong>You're browsing as a guest</strong>
                  <p>Save your profile to keep your roster and pick it up again later.</p>
                  <div className="guestActions">
                    {account.googleEnabled ? (
                      <GoogleLogin
                        key={signInAttempt}
                        call={call}
                        disabled={busy}
                        signIn={signIn}
                      />
                    ) : (
                      <button onClick={() => showSettings(true)}>
                        Save profile <Icon name="right" />
                      </button>
                    )}
                  </div>
                </div>
                <button
                  className="noticeClose"
                  aria-label="Dismiss guest notice"
                  onClick={() => {
                    hideGuest(true);
                    try {
                      localStorage.setItem("gdiq-guest-notice", "hidden");
                    } catch {}
                  }}
                >
                  <Icon name="close" />
                </button>
              </aside>
            )}
            <Appearance visible={settings} />
            {settings && (
              <section className="panel sessionCard">
                <h2>Your session</h2>
                <Reminder account={account} call={call} update={setAccount} />
                <p>
                  {standalone
                    ? "Offline preview. This window keeps your conversation in memory until it closes."
                    : "Your last 24 exchanges and confirmed roster stay in a private session. A recovery key lets you resume a saved profile. Anyone with the key can open it."}
                </p>
                {!standalone && (
                  <>
                    {account.googleEnabled && !account.googleLinked && (
                      <GoogleLogin
                        key={signInAttempt}
                        call={call}
                        disabled={busy}
                        signIn={signIn}
                      />
                    )}
                    {!saved && (
                      <>
                        <button
                          className="saveProfile"
                          disabled={busy}
                          onClick={() => act("save")}
                        >
                          Save this profile
                        </button>
                        <label className="recoveryField">
                          Recovery key
                          <input
                            type="password"
                            placeholder="e.g. swift-golden-linebacker-4821"
                            autoCapitalize="none"
                            value={code}
                            onChange={(e) => setCode(e.target.value)}
                          />
                        </label>
                        <button
                          className="resumeProfile"
                          disabled={!code || busy}
                          onClick={() => act("resume", { code })}
                        >
                          Resume saved profile
                        </button>
                      </>
                    )}
                    {saved && !account.googleLinked && (
                      <button disabled={busy} onClick={() => act("logout")}>
                        Sign out
                      </button>
                    )}
                    {key && (
                      <p>
                        Keep this private recovery key <code>{key}</code>
                      </p>
                    )}
                  </>
                )}
                <div className="dataActions">
                  <button className="exportAction" onClick={exportData}>
                    <Icon name="download" />
                    Export my data
                  </button>
                  <button
                    className="deleteAction"
                    disabled={busy}
                    onClick={() =>
                      deleting ? act("delete") : setDeleting(true)
                    }
                  >
                    <Icon name="trash" />
                    {deleting ? "Confirm deletion" : "Delete my data"}
                  </button>
                  {deleting && (
                    <button onClick={() => setDeleting(false)}>Cancel</button>
                  )}
                </div>
              </section>
            )}
            {!settings && screen === "This week" && account.profileId && <WeekBoard call={call} team={state.team} review={()=>openHomeRoster()} initialWeek={weekEntry?.week} fromHome={!!weekEntry}/>}
            {!settings && screen === "Insights" && account.profileId && <Insights call={call} onPlayer={openPlayer} onAsk={(q) => chat(q)}/>}
            {!settings && screen === "Practice scenarios" && <PracticeScenarios Assessment={RosterAssessment}/>}
            {!settings && screen === "Players" && (
              <Players
                call={call}
                initialName={name}
                initialId={playerId}
                add={(p) => chat("Update my roster", p)}
                onAsk={chat}
              />
            )}
            {!settings && screen === "My roster" && (
              <Team
                week={matchupWeek}
                setWeek={setMatchupWeek}
                call={call}
                team={state.team}
                edit={() => chat("Update my roster")}
                focusPlayerId={rosterFocus}
                inspect={openPlayer}
              />
            )}
            {!settings &&
              screen === "Companion" &&
              (!last || welcome ? (
                <section
                  className="companionHome"
                  aria-labelledby="welcome-title"
                >
                  {composer}
                  {!standalone && account.profileId && (
                    <HomeWeek
                      call={call}
                      team={state.team}
                      practice={practiceHome}
                      openWeek={openHomeWeek}
                      openPlayer={openPlayer}
                      openRoster={openHomeRoster}
                    />
                  )}
                  <div className="homeShortcuts">
                    <button disabled={busy} onClick={() => chat(starters[3])}>
                      {starters[3]}
                    </button>
                    {last && (
                      <button onClick={() => showWelcome(false)}>
                        Resume conversation
                      </button>
                    )}
                  </div>
                  <div className="journeyGrid">
                    {starters.slice(0, 3).map((starter, index) => (
                      <button
                        className="journeyTile"
                        key={starter}
                        disabled={busy}
                        onClick={() => chat(starter)}
                      >
                        {index === 0 ? (
                          <Playbook />
                        ) : (
                          <span className="journeySymbol">
                            <Icon name={index === 1 ? "flag" : "news"} />
                          </span>
                        )}
                        <strong>{starter}</strong>
                        <span className="tileArrow" aria-hidden="true">
                          <Icon name="right" />
                        </span>
                      </button>
                    ))}
                  </div>
                  <RecentSearches
                    messages={state.messages}
                    onOpen={(index) => {
                      requestedExchange.current = index;
                      showWelcome(false);
                    }}
                  />
                </section>
              ) : (
                <div className="thread">
                  {state.messages.map(({ question, reply }, i) => (
                    <article key={i} id={"exchange-" + i} tabIndex={-1}>
                      <p className="user">{question}</p>
                      <div className="eyebrow">
                        <i /> GAMEDAY IQ
                      </div>
                      {reply.kind === "audit" ? (
                        <RosterAssessment reply={reply} team={i === state.messages.length - 1 ? state.team : null} />
                      ) : reply.kind === "comparison" ? (
                        <LineupCard reply={reply} />
                      ) : (
                        <p className="reply">{reply.text}</p>
                      )}
                      {reply.kind === "practice" && (
                        <div className="comparison">
                          <div>
                            <small>WR · Practice</small>
                            <strong>Alex Lane</strong>Steadier volume
                          </div>
                          <div>
                            <small>WR · Practice</small>
                            <strong>Jordan Reedley</strong>Deep targets
                          </div>
                        </div>
                      )}
                      {i === state.messages.length - 1 && (
                        <>
                          {reply.kind === "import" && (
                            <Roster
                              team={state.team}
                              sleeperEnabled={account.sleeperEnabled}
                              key={JSON.stringify([account.profileId, signInAttempt, draftText])}
                              draftText={draftText}
                              draftPlayer={draftPlayer}
                              busy={busy}
                              onConfirm={(data) => act("confirm", data)}
                            />
                          )}
                          {reply.kind === "audit" && state.team && (
                            <SlotForm
                              team={state.team}
                              error={requestFailure?.action === "compare" ? requestFailure.message : ""}
                              goal={state.goal}
                              busy={busy}
                              submit={(data) => act("compare", data)}
                            />
                          )}
                          <div
                            className="followups"
                            role="group"
                            aria-label="Follow-up questions"
                          >
                            {reply.chips.map((c) => (
                              <button
                                disabled={busy}
                                className="fadeEdge"
                                key={c}
                                onClick={() => chat(c)}
                              >
                                {c}
                              </button>
                            ))}
                          </div>
                          <div
                            className="replyFeedback"
                            role="group"
                            aria-label="Rate this session"
                          >
                            {[
                              ["Useful", "thumbUp"],
                              ["Needs work", "thumbDown"],
                            ].map(([value, icon]) => (
                              <button
                                key={value}
                                disabled={busy}
                                aria-label={value}
                                title={value}
                                aria-pressed={state.feedback === value}
                                onClick={() => act("feedback", { value })}
                              >
                                <Icon name={icon} />
                              </button>
                            ))}
                          </div>
                        </>
                      )}
                    </article>
                  ))}
                </div>
              ))}
            {(home || settings) && (
              <div className="pageFooter" role="contentinfo">
                {!standalone && <a href="./privacy.html">Privacy and contact</a>}
                <span>© 2026 GameDayIQ</span>
              </div>
            )}
          </main>
        </IonContent>
        {!home && <footer>{composer}</footer>}
      </IonPage>
    </IonApp>
  );
}
const adminPage = !standalone && location.pathname === "/admin";
createRoot(document.getElementById("root")).render(
  adminPage ? <Admin call={call} /> : <App />,
);
