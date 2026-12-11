import React, { useEffect, useRef, useState } from "react";

const SEEN = "gdiq-insights-seen";
const date = (iso) =>
  new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });

export function InsightCard({ card, onPlayer, onAsk }) {
  return (
    <article className={"insightCard tone-" + card.tone} aria-label={card.tag + ": " + card.player}>
      <div className="insightTop">
        <span className="insightTag">{card.tag}</span>
        {card.week && <small>Through Week {card.week}</small>}
      </div>
      <div className="insightWho">
        <button className="insightPlayer" onClick={() => onPlayer(card.player, card.playerId)}>
          {card.player}
        </button>
        <small>{card.meta}</small>
      </div>
      <p className="insightHeadline">{card.headline}</p>
      <dl className="insightCompare">
        {card.compare.map((x, i) => (
          <div key={x.label}>
            <dt>{x.label}</dt>
            <dd className={i === 1 ? "now" : undefined}>{x.value}</dd>
          </div>
        ))}
      </dl>
      <p className="insightWhy">{card.why}</p>
      <div className="insightFoot">
        <small>Source: nflverse game logs</small>
        <button className="insightAsk" onClick={() => onAsk("What stands out about " + card.player + "?")}>
          Ask about this
        </button>
      </div>
    </article>
  );
}

export function Insights({ call, onPlayer, onAsk }) {
  const [category, setCategory] = useState(null),
    [position, setPosition] = useState(null),
    [cards, setCards] = useState([]),
    [meta, setMeta] = useState(null),
    [next, setNext] = useState(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [retry, setRetry] = useState(0),
    [fresh, setFresh] = useState(false);
  const sentinel = useRef(null),
    request = useRef(0);
  function load(cursor) {
    const id = ++request.current;
    setLoading(true);
    setError("");
    return call("insights", { category, position, cursor })
      .then((r) => {
        if (id !== request.current) return;
        setCards((c) => (cursor ? [...c, ...r.cards] : r.cards));
        setNext(r.next);
        setMeta(r);
        if (!cursor) {
          let seen = null;
          try {
            seen = localStorage.getItem(SEEN);
            localStorage.setItem(SEEN, r.asOf);
          } catch {}
          setFresh(!!seen && seen !== r.asOf);
        }
      })
      .catch((e) => id === request.current && setError(e.message))
      .finally(() => id === request.current && setLoading(false));
  }
  useEffect(() => {
    setCards([]);
    setNext(null);
    load(0);
  }, [category, position, retry]);
  useEffect(() => {
    if (!sentinel.current || next == null || loading || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) load(next);
    }, { rootMargin: "400px" });
    observer.observe(sentinel.current);
    return () => observer.disconnect();
  }, [next, loading]);
  const chip = (label, active, pick) => (
    <button key={label} aria-pressed={active} onClick={pick}>
      {label}
    </button>
  );
  return (
    <section className="insightsFeed" aria-labelledby="insights-title">
      <h1 className="screenTitle" id="insights-title">Insights</h1>
      <p className="insightsMeta">
        {meta
          ? meta.season + " season through Week " + meta.latestWeek + " · stats updated " + date(meta.asOf)
          : "Player trends and hidden stats"}
      </p>
      <div className="insightChips" role="group" aria-label="Filter by type">
        {chip("All", !category, () => setCategory(null))}
        {(meta?.categories || ["Breakouts", "Movers", "Hidden stats", "Usage", "This week"]).map((c) =>
          chip(c, category === c, () => setCategory(category === c ? null : c)),
        )}
      </div>
      <div className="insightChips" role="group" aria-label="Filter by position">
        {chip("All positions", !position, () => setPosition(null))}
        {(meta?.positions || ["QB", "RB", "WR", "TE"]).map((p) =>
          chip(p, position === p, () => setPosition(position === p ? null : p)),
        )}
      </div>
      {fresh && <p className="insightFresh">Updated since your last visit</p>}
      {error && (
        <p role="alert">
          {error} <button onClick={() => setRetry(retry + 1)}>Retry</button>
        </p>
      )}
      <div className="insightList">
        {cards.map((c) => (
          <InsightCard key={c.id} card={c} onPlayer={onPlayer} onAsk={onAsk} />
        ))}
      </div>
      {loading && <p role="status">Loading insights…</p>}
      {!loading && !error && !cards.length && <p>No insights match these filters yet.</p>}
      {next != null && !loading && (
        <button ref={sentinel} className="insightMore" onClick={() => load(next)}>
          Load more insights
        </button>
      )}
      {meta && (
        <p className="insightsMeta">
          Computed from {meta.source}. Trades, signings and injuries may not show until players appear in game logs.
        </p>
      )}
    </section>
  );
}
