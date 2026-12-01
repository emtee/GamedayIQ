import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { IonApp, IonPage, IonContent, setupIonicReact } from "@ionic/react";
import "@ionic/react/css/core.css";
import "./generated.css";
import SlotForm from "./SlotForm.jsx";
import { empty, transition } from "./session.js";
import { starters, practice, parseRoster, edition } from "./coach.js";
setupIonicReact({ mode: "md", animated: false });
const standalone = location.protocol === "file:";
const labels = [
  "Roster review",
  "Postseason strategy",
  "Season briefing",
  "Rookie field guide",
];
const glyphs = ["▦", "⚑", "≋", "◎"];
async function call(action, data = {}) {
  const image = action === "ocr";
  const res = await fetch("/api/" + action, {
    method: "POST",
    headers: { "Content-Type": image ? data.type : "application/json" },
    body: image ? data : JSON.stringify(data),
  });
  const result = await res.json();
  if (!res.ok) throw Error(result.error || "Request failed. Retry when ready.");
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
function Roster({ team, onConfirm, busy }) {
  const [raw, setRaw] = useState(
    team?.players
      .map((p) => [p.position, p.name, p.role].join(" | "))
      .join("\n") || "",
  );
  const [platform, setPlatform] = useState(team?.platform || "ESPN"),
    [scoring, setScoring] = useState(team?.scoring || "Unknown");
  const [rows, setRows] = useState(null),
    [err, error] = useState(""),
    [loading, setLoading] = useState(false);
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
    <section className="panel">
      <h3>Roster review</h3>
      <p>
        One line per player. Check the spelling, position and status against
        your league.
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
      <small>Statuses: starter, bench, bye, out, locked or unknown.</small>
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
      {err && <p role="alert">{err}</p>}
      {rows && (
        <ul>
          {rows.map((p) => (
            <li key={p.id}>
              {p.position} · {p.name} · {p.role}
            </li>
          ))}
        </ul>
      )}
      <button
        className="primary"
        disabled={busy || loading}
        onClick={() => {
          try {
            if (rows) onConfirm({ raw, platform, scoring });
            else setRows(parseRoster(raw));
            error("");
          } catch (ex) {
            error(ex.message);
          }
        }}
      >
        {rows ? "Confirm reviewed roster" : "Review players"}
      </button>
    </section>
  );
}
function App() {
  const [state, setState] = useState(empty),
    [saved, setSaved] = useState(false),
    [busy, setBusy] = useState(!standalone),
    [input, setInput] = useState(""),
    [error, setError] = useState(""),
    [settings, showSettings] = useState(false),
    [code, setCode] = useState(""),
    [key, setKey] = useState(""),
    [deleting, setDeleting] = useState(false);
  const scroll = useRef(null),
    pending = useRef(false),
    retry = useRef(null),
    last = state.messages.at(-1);
  async function act(action, data = {}) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      const result = standalone
        ? {
            state:
              action === "delete"
                ? empty()
                : transition(structuredClone(state), action, data),
          }
        : await call(action, data);
      setState(result.state);
      setSaved(!!result.saved);
      if (result.recovery) setKey(result.recovery);
      if (action === "chat") setInput("");
      if (action === "logout" || action === "delete") {
        setKey("");
        setCode("");
        setDeleting(false);
        if (!standalone) await call("state");
      }
      if (action === "resume") {
        setCode("");
        setKey("");
        showSettings(false);
      }
      retry.current = null;
    } catch (ex) {
      setError(ex.message);
      retry.current = () => act(action, data);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  useEffect(() => {
    if (!standalone) act("state");
  }, []);
  useEffect(() => {
    if (last) scroll.current?.scrollToBottom?.(0);
  }, [last]);
  const chat = (q) => act("chat", { question: q });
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
  return (
    <IonApp>
      <IonPage>
        <header>
          <div className="bar flex items-center justify-between">
            <div className="brand">
              <span className="mark">G</span>GameDay <em>IQ</em>
            </div>
            <button
              className="profile"
              onClick={() => showSettings(!settings)}
              aria-expanded={settings}
            >
              {settings ? "Close" : saved ? "Saved profile" : "My session"}
            </button>
          </div>
        </header>
        <IonContent ref={scroll}>
          <main>
            {settings && (
              <section className="panel">
                <h2>Your session</h2>
                <p>
                  {standalone
                    ? "Offline preview. This window keeps your conversation in memory until it closes."
                    : "Your last 24 exchanges and confirmed roster stay in a private local session. A recovery key lets you resume a saved profile. Anyone with the key can open it."}
                </p>
                {!standalone && (
                  <>
                    {!saved && (
                      <>
                        <button disabled={busy} onClick={() => act("save")}>
                          Save this profile
                        </button>
                        <label>
                          Recovery key
                          <input
                            type="password"
                            value={code}
                            onChange={(e) => setCode(e.target.value)}
                          />
                        </label>
                        <button
                          disabled={!code || busy}
                          onClick={() => act("resume", { code })}
                        >
                          Resume saved profile
                        </button>
                      </>
                    )}
                    {saved && (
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
                <div className="chips">
                  <button onClick={exportData}>Export my data</button>
                  <button
                    disabled={busy}
                    onClick={() =>
                      deleting ? act("delete") : setDeleting(true)
                    }
                  >
                    {deleting ? "Confirm deletion" : "Delete my data"}
                  </button>
                  {deleting && (
                    <button onClick={() => setDeleting(false)}>Cancel</button>
                  )}
                </div>
              </section>
            )}
            {!last ? (
              <>
                <div className="hero">
                  <div>
                    <div className="eyebrow">
                      <i /> FOOTBALL COMPANION
                    </div>
                    <h1>
                      What’s the
                      <br />
                      <em>game plan?</em>
                    </h1>
                    <p>
                      Bring your roster, prep for the playoffs, or learn the
                      game one play at a time.
                    </p>
                  </div>
                  <Playbook />
                </div>
                <div className="starters">
                  {starters.map((s, i) => (
                    <button disabled={busy} key={s} onClick={() => chat(s)}>
                      <span className="tileIcon">{glyphs[i]}</span>
                      <span>
                        <small>{labels[i]}</small>
                        <strong>{s}</strong>
                      </span>
                      <b>↗</b>
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <div className="thread">
                {state.messages.map(({ question, reply }, i) => (
                  <article key={i}>
                    <p className="user">{question}</p>
                    <div className="eyebrow">
                      <i /> GAMEDAY IQ
                    </div>
                    <p className="reply">{reply.text}</p>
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
                            busy={busy}
                            onConfirm={(data) => act("confirm", data)}
                          />
                        )}
                        {reply.kind === "audit" && state.team && (
                          <details>
                            <summary>Roster evidence</summary>
                            <p>
                              {state.team.platform} · User-confirmed{" "}
                              {new Date(state.team.updated).toLocaleString()}
                            </p>
                            {state.team.players.map((p) => (
                              <div key={p.id}>
                                {p.position} · {p.name} · {p.role}
                              </div>
                            ))}
                          </details>
                        )}
                        {reply.kind === "audit" && state.team && (
                          <SlotForm
                            team={state.team}
                            goal={state.goal}
                            busy={busy}
                            submit={(data) => act("compare", data)}
                          />
                        )}
                        <div className="chips">
                          {reply.chips.map((c) => (
                            <button
                              disabled={busy}
                              key={c}
                              onClick={() => chat(c)}
                            >
                              {c}
                            </button>
                          ))}
                        </div>
                        <details>
                          <summary>Rate this session</summary>
                          <div className="chips">
                            {["Useful", "Needs work"].map((v) => (
                              <button
                                disabled={busy}
                                aria-pressed={state.feedback === v}
                                onClick={() => act("feedback", { value: v })}
                                key={v}
                              >
                                {v}
                                {state.feedback === v ? " ✓" : ""}
                              </button>
                            ))}
                          </div>
                        </details>
                      </>
                    )}
                  </article>
                ))}
              </div>
            )}
          </main>
        </IonContent>
        <footer>
          <div className="compose">
            {error && (
              <p role="alert">
                {error} <button onClick={() => retry.current?.()}>Retry</button>
              </p>
            )}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (input.trim()) chat(input.trim());
              }}
            >
              <button
                type="button"
                aria-label="Import roster"
                disabled={busy}
                onClick={() => chat("Import my roster")}
              >
                ＋
              </button>
              <input
                aria-label="Ask a football question"
                placeholder="Ask me anything about football"
                maxLength={1200}
                value={input}
                onChange={(e) => setInput(e.target.value)}
              />
              <button
                className="send"
                disabled={busy || !input.trim()}
                aria-label="Send question"
              >
                ↑
              </button>
            </form>
            <small aria-live="polite">
              {busy ? "Working…" : edition + " · Local demo"}
            </small>
          </div>
        </footer>
      </IonPage>
    </IonApp>
  );
}
createRoot(document.getElementById("root")).render(<App />);
