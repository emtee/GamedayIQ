import React, { useEffect, useState } from "react";
import { GoogleLogin } from "./SignIn.jsx";

// Admin-only pages for users, visit history and data sync. The server checks access on every call.
const TABS = ["Overview", "Users", "Visits", "Sync"];
const when = (ms) =>
  ms
    ? new Date(ms).toLocaleString(undefined, {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      })
    : "—";
const ago = (ms) => {
  if (!ms) return "never";
  const m = Math.round((Date.now() - ms) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return m + " min ago";
  if (m < 48 * 60) return Math.round(m / 60) + " h ago";
  return Math.round(m / 1440) + " days ago";
};
const minutes = (a, b) => Math.max(1, Math.round((b - a) / 60000)) + " min";
const isoDate = (iso) => (iso ? when(Date.parse(iso)) : "—");

function Stat({ label, value, note }) {
  return (
    <div className="adminStat">
      <small>{label}</small>
      <strong>{value}</strong>
      {note && <span>{note}</span>}
    </div>
  );
}

function Bars({ days }) {
  const max = Math.max(1, ...days.map((d) => d.visits));
  return (
    <div className="adminBars" role="img" aria-label="Visits per day">
      {days.map((d) => (
        <div key={d.day} title={d.day + ": " + d.visits + " visits, " + d.visitors + " people"}>
          <span style={{ height: (d.visits / max) * 100 + "%" }} />
          <small>{d.day.slice(8)}</small>
        </div>
      ))}
    </div>
  );
}

function Who({ u }) {
  return (
    <>
      <span className="adminWho">{u.name || u.email || u.user || u.id}</span>
      {u.email && u.name && <small className="adminMuted"> {u.email}</small>}
      <small className={"adminKind kind-" + u.kind.replace(/\s/g, "")}>{u.kind}</small>
    </>
  );
}

function Overview({ call }) {
  const [d, set] = useState(null);
  useEffect(() => {
    call("admin", { view: "overview" }).then(set, () => set(false));
  }, []);
  if (d === null) return <p className="adminMuted">Loading…</p>;
  if (!d) return <p role="alert">Could not load the overview.</p>;
  const last = d.lastSync;
  return (
    <>
      <section className="adminGrid">
        <Stat label="Signed-in users" value={d.users.signedIn} note={d.users.google + " Google · " + d.users.recovery + " recovery key"} />
        <Stat label="Guest profiles" value={d.users.guests} note="not signed in, removed after 7 days" />
        <Stat label="Browsers today" value={d.activity.day.visitors} note={d.activity.day.visits + " visits"} />
        <Stat label="Browsers this week" value={d.activity.week.visitors} note={d.activity.week.visits + " visits"} />
        <Stat label="Browsers this month" value={d.activity.month.visitors} note={d.activity.month.visits + " visits"} />
        <Stat label="Reminders on" value={d.users.reminders} />
        <Stat
          label="Last data sync"
          value={last ? last.status : "none yet"}
          note={last ? last.source + ", " + ago(last.started) : ""}
        />
      </section>
      <h2>Visits, last 14 days</h2>
      <Bars days={d.daily} />
      <h2>Features used, last 7 days</h2>
      {d.features.length ? (
        <table className="adminTable">
          <tbody>
            {d.features.map((f) => (
              <tr key={f.event}>
                <td>{f.event}</td>
                <td className="num">{f.count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="adminMuted">No activity yet.</p>
      )}
    </>
  );
}

function UserDetail({ call, id, back }) {
  const [d, set] = useState(null);
  useEffect(() => {
    call("admin", { view: "user", id }).then(set, () => set(false));
  }, [id]);
  if (d === null) return <p className="adminMuted">Loading…</p>;
  if (!d) return <p role="alert">Could not load this user.</p>;
  const u = d.user;
  return (
    <>
      <button className="adminLink" onClick={back}>← All users</button>
      <h2>
        <Who u={u} />
      </h2>
      <section className="adminGrid">
        <Stat label="Profile created" value={when(u.created)} note={u.created ? "" : "before tracking began"} />
        <Stat label="Last seen" value={ago(u.lastSeen)} />
        <Stat label="Visits" value={u.visits} note="last 90 days" />
        <Stat label="Questions asked" value={d.messages} />
        <Stat label="Signed-in devices" value={d.sessions} />
        <Stat label="Reminder" value={u.reminder ? "On" : "Off"} />
      </section>
      <p className="adminMuted">Profile ID {u.id}</p>
      <h2>Roster</h2>
      {d.team ? (
        <>
          <p className="adminMuted">
            {d.team.platform} · {d.team.scoring} · {d.team.players.length} players
            {d.team.updated && " · updated " + isoDate(d.team.updated)}
          </p>
          <table className="adminTable">
            <thead>
              <tr><th>Player</th><th>Pos</th><th>Role</th><th>Matched</th></tr>
            </thead>
            <tbody>
              {d.team.players.map((p, i) => (
                <tr key={i}>
                  <td>{p.name}</td>
                  <td>{p.position}</td>
                  <td>{p.role}</td>
                  <td>{p.matched ? "Yes" : "No"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      ) : (
        <p className="adminMuted">No roster confirmed.</p>
      )}
      <h2>Visits</h2>
      <VisitTable visits={d.visits} />
    </>
  );
}

function Users({ call }) {
  const [q, setQ] = useState(""),
    [kind, setKind] = useState("signedin"),
    [offset, setOffset] = useState(0),
    [d, set] = useState(null),
    [open, setOpen] = useState(null);
  useEffect(() => {
    const t = setTimeout(
      () => call("admin", { view: "users", q, kind, offset }).then(set, () => set(false)),
      q ? 250 : 0,
    );
    return () => clearTimeout(t);
  }, [q, kind, offset]);
  if (open) return <UserDetail call={call} id={open} back={() => setOpen(null)} />;
  return (
    <>
      <div className="adminFilters">
        <input
          type="search"
          placeholder="Search name, email or profile ID"
          value={q}
          onChange={(e) => {
            setOffset(0);
            setQ(e.target.value);
          }}
        />
        <select
          value={kind}
          onChange={(e) => {
            setOffset(0);
            setKind(e.target.value);
          }}
        >
          <option value="signedin">Signed in</option>
          <option value="google">Google</option>
          <option value="recovery">Recovery key</option>
          <option value="guest">Guests</option>
          <option value="all">Everyone</option>
        </select>
      </div>
      {d === null && <p className="adminMuted">Loading…</p>}
      {d === false && <p role="alert">Could not load users.</p>}
      {d && (
        <>
          <p className="adminMuted">
            {d.total} {kind === "guest" ? "guest profiles" : kind === "all" ? "profiles" : "users"}
          </p>
          <table className="adminTable">
            <thead>
              <tr><th>User</th><th>Last seen</th><th className="num">Visits</th><th>Roster</th></tr>
            </thead>
            <tbody>
              {d.users.map((u) => (
                <tr key={u.id} className="adminRow" onClick={() => setOpen(u.id)}>
                  <td>
                    <button className="adminLink" onClick={() => setOpen(u.id)}>
                      <Who u={u} />
                    </button>
                  </td>
                  <td>{ago(u.lastSeen)}</td>
                  <td className="num">{u.visits}</td>
                  <td>{u.rosterPlayers ? u.rosterPlayers + " · " + u.platform : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <Pager offset={offset} size={50} more={offset + 50 < d.total} go={setOffset} />
        </>
      )}
    </>
  );
}

function Pager({ offset, size, more, go }) {
  if (!offset && !more) return null;
  return (
    <div className="adminPager">
      <button disabled={!offset} onClick={() => go(Math.max(0, offset - size))}>Newer</button>
      <button disabled={!more} onClick={() => go(offset + size)}>Older</button>
    </div>
  );
}

function VisitTable({ visits, showUser }) {
  if (!visits.length) return <p className="adminMuted">No visits recorded.</p>;
  return (
    <table className="adminTable">
      <thead>
        <tr>
          {showUser && <th>User</th>}
          <th>Started</th>
          <th>Length</th>
          <th className="num">Requests</th>
        </tr>
      </thead>
      <tbody>
        {visits.map((v, i) => (
          <tr key={i}>
            {showUser && (
              <td>
                <Who u={v} />
              </td>
            )}
            <td>{when(v.started)}</td>
            <td>{minutes(v.started, v.lastSeen)}</td>
            <td className="num">{v.requests}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Visits({ call }) {
  const [offset, setOffset] = useState(0),
    [d, set] = useState(null);
  useEffect(() => {
    call("admin", { view: "visits", offset }).then(set, () => set(false));
  }, [offset]);
  if (d === null) return <p className="adminMuted">Loading…</p>;
  if (!d) return <p role="alert">Could not load visits.</p>;
  return (
    <>
      <h2>Visits, last 30 days</h2>
      <Bars days={d.daily} />
      <p className="adminMuted">
        A visit is one stretch of use with no gap over 30 minutes. A browser is counted once,
        even when it starts a new guest profile. Kept for 90 days.
      </p>
      <VisitTable visits={d.visits} showUser />
      <Pager offset={offset} size={50} more={d.more} go={setOffset} />
    </>
  );
}

function Sync({ call }) {
  const [d, set] = useState(null);
  useEffect(() => {
    call("admin", { view: "sync" }).then(set, () => set(false));
  }, []);
  if (d === null) return <p className="adminMuted">Loading…</p>;
  if (!d) return <p role="alert">Could not load sync status.</p>;
  const { feed, calendars, history, insights } = d.data;
  return (
    <>
      <p className="adminMuted">
        The server refreshes from nflverse on start and every {d.refreshEvery / 3600000} hours.
        {d.nextRefresh && " Next run due around " + when(d.nextRefresh) + "."}
      </p>
      <h2>Data now</h2>
      <table className="adminTable">
        <tbody>
          <tr>
            <th>Season feed</th>
            <td>{feed ? feed.season + " · " + feed.players + " players · format " + feed.format : "Not installed"}</td>
          </tr>
          {feed &&
            Object.entries(feed.asOf).map(([k, v]) => (
              <tr key={k}>
                <th>Source: {k}</th>
                <td>{isoDate(v)}</td>
              </tr>
            ))}
          {calendars.map((c) => (
            <tr key={"c" + c.season}>
              <th>Kickoffs {c.season}</th>
              <td>{c.games} games · retrieved {c.retrieved}</td>
            </tr>
          ))}
          {history.map((h) => (
            <tr key={"h" + h.season}>
              <th>Last-season summary {h.season}</th>
              <td>{h.players} players · as of {isoDate(h.as_of)}</td>
            </tr>
          ))}
          <tr>
            <th>Insights</th>
            <td>{insights ? insights.cards + " cards · built " + isoDate(insights.built) : "Not built"}</td>
          </tr>
        </tbody>
      </table>
      <h2>Sync history</h2>
      {d.runs.length ? (
        <table className="adminTable">
          <thead>
            <tr><th>Started</th><th>Run</th><th>Result</th><th>Details</th></tr>
          </thead>
          <tbody>
            {d.runs.map((r) => (
              <tr key={r.id}>
                <td>{when(r.started)}</td>
                <td>{r.source}</td>
                <td className={"status-" + r.status}>{r.status}</td>
                <td className="adminDetail">
                  {r.detail?.error && <div>{r.detail.error}</div>}
                  {r.detail?.feed && <div>Stats and rosters: {r.detail.feed}</div>}
                  {r.detail?.calendar && <div>Kickoffs: {r.detail.calendar}</div>}
                  {r.finished && <small className="adminMuted">took {Math.max(0, Math.round((r.finished - r.started) / 1000))} s</small>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="adminMuted">No sync runs recorded yet. The first one is logged on the next server start.</p>
      )}
    </>
  );
}

function SignInPanel({ call, access, recheck }) {
  const [key, setKey] = useState(""),
    [msg, setMsg] = useState(""),
    [busy, setBusy] = useState(false);
  // Google sign-in needs an app session first, so open one before asking for a challenge.
  const withSession = async (action, data) => {
    if (action === "challenge") await call("state");
    return call(action, data);
  };
  async function signIn(credential) {
    setMsg("");
    try {
      await call("login", { credential });
      recheck();
    } catch (e) {
      setMsg(e.message);
    }
  }
  async function useKey(e) {
    e.preventDefault();
    setBusy(true);
    setMsg("");
    try {
      await call("adminkey", { key: key.trim() });
      setKey("");
      recheck();
    } catch (err) {
      setMsg(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="adminSignIn">
      <h1>Admin sign-in</h1>
      {access.signedInAs && (
        <p role="alert">{access.signedInAs} is not on the admin list.</p>
      )}
      {access.googleEnabled && (
        <GoogleLogin call={withSession} signIn={signIn} />
      )}
      {access.keyEnabled && (
        <form onSubmit={useKey}>
          <label htmlFor="adminKey">Admin key</label>
          <input
            id="adminKey"
            type="password"
            autoComplete="current-password"
            value={key}
            onChange={(e) => setKey(e.target.value)}
          />
          <button disabled={busy || key.trim().length < 32}>Open admin</button>
        </form>
      )}
      {!access.googleEnabled && !access.keyEnabled && (
        <p>Admin sign-in is not set up on this server yet.</p>
      )}
      {msg && <p role="alert">{msg}</p>}
      <p className="adminMuted">
        <a href="./">Back to GameDayIQ</a>
      </p>
    </section>
  );
}

export function Admin({ call }) {
  const [access, setAccess] = useState(null),
    [tab, setTab] = useState("Overview"),
    [error, setError] = useState("");
  const recheck = () =>
    call("admin", { view: "access" }).then(setAccess, (e) => setError(e.message));
  useEffect(() => {
    document.title = "GameDayIQ admin";
    recheck();
  }, []);
  async function signOut() {
    if (access.via === "key") await call("adminlogout").catch(() => {});
    else await call("logout").catch(() => {});
    recheck();
  }
  // A 403 mid-session means access ended (sign-out elsewhere, allowlist change).
  const guarded = (action, data) =>
    call(action, data).catch((e) => {
      if (e.status === 403 || e.status === 401) recheck();
      throw e;
    });
  return (
    <div className="admin">
      {error && <p role="alert">{error}</p>}
      {access === null && !error && <p className="adminMuted">Checking access…</p>}
      {access && !access.admin && <SignInPanel call={call} access={access} recheck={recheck} />}
      {access?.admin && (
        <>
          <header className="adminHeader">
            <strong>
              GameDay<em>IQ</em> admin
            </strong>
            <nav>
              {TABS.map((t) => (
                <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>
                  {t}
                </button>
              ))}
            </nav>
            <span className="adminMuted">
              {access.via === "key" ? "Admin key" : access.signedInAs}{" "}
              <button className="adminLink" onClick={signOut}>Sign out</button>
            </span>
          </header>
          <main className="adminMain">
            {tab === "Overview" && <Overview call={guarded} />}
            {tab === "Users" && <Users call={guarded} />}
            {tab === "Visits" && <Visits call={guarded} />}
            {tab === "Sync" && <Sync call={guarded} />}
          </main>
        </>
      )}
    </div>
  );
}
