import http from "node:http";
import { Socket } from "node:net";
import { DatabaseSync } from "node:sqlite";
import { createHash, randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { resolve, extname, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { weekboard, rosterMatchup } from "./backend/weekboard.js";
import { parseRoster } from "./src/coach.js";
import { empty, transition } from "./src/session.js";

import {
  migrate,
  catalog,
  contextAnswer,
  enrichRoster,
  weeklyBrief,
  waiverShortlist,
  installFeed,
} from "./backend/database.js";
import {
  googleSubject,
  sleeperDraft,
  classify,
  fetchFeed,
} from "./backend/providers.js";
import {
  preferences,
  configureBriefing,
  deliverBriefings,
  sendMail,
  unsubscribe,
} from "./backend/briefings.js";
const verifiedLogin = Symbol("verified Google identity");
const hash = (s) => createHash("sha256").update(s).digest("hex");
const token = () => randomBytes(32).toString("hex");
const failure = (message, status = 400) =>
  Object.assign(Error(message), { status });
export function service(
  filename = "gameday.sqlite",
  {
    verifyGoogle = googleSubject,
    clientId = process.env.GOOGLE_CLIENT_ID,
    sleeperEnabled = process.env.SLEEPER_AUTHORIZED === "1",
    request = fetch,
  } = {},
) {
  const db = new DatabaseSync(filename);
  migrate(db);
  const limits = new Map();
  function session(owner) {
    const key = token();
    db.prepare("INSERT INTO sessions VALUES(?,?,?)").run(
      hash(key),
      owner,
      Date.now() + 7 * 86400000,
    );
    return (
      "gdiq=" + key + "; HttpOnly; SameSite=Strict; Path=/; Max-Age=604800"
    );
  }
  function handle({
    action,
    data = {},
    cookie = "",
    ip = "local",
    verified,
    routeIntent,
  }) {
    const minute = Math.floor(Date.now() / 60000);
    if (limits.get("minute") !== minute) {
      limits.clear();
      limits.set("minute", minute);
    }
    limits.set(ip, (limits.get(ip) || 0) + 1);
    if (limits.get(ip) > 90) throw failure("Pause a moment and retry.", 429);
    const key = hash(
      /(?:^|;\s*)gdiq=([a-f0-9]{64})(?:;|$)/.exec(cookie)?.[1] || "",
    );
    let profile = db
      .prepare(
        "SELECT p.* FROM profiles p JOIN sessions s ON p.id=s.owner WHERE s.key=? AND s.expires>?",
      )
      .get(key, Date.now());
    let setCookie, recovery;
    if (action === "resume") {
      const saved =
        typeof data.code === "string" &&
        db
          .prepare("SELECT * FROM profiles WHERE recovery=?")
          .get(hash(data.code.trim()));
      if (!saved) throw failure("That recovery key was not recognized.", 401);
      db.prepare("DELETE FROM sessions WHERE key=?").run(key);
      profile = saved;
      setCookie = session(saved.id);
    } else if (!profile) {
      if (action !== "state")
        throw failure("Open or reload the companion to start a session.", 401);
      db.exec(
        "DELETE FROM sessions WHERE expires < unixepoch('subsec')*1000; DELETE FROM profiles WHERE recovery IS NULL AND id NOT IN (SELECT owner FROM identities) AND id NOT IN (SELECT owner FROM sessions)",
      );
      const result = db
        .prepare("INSERT INTO profiles(state) VALUES(?)")
        .run(JSON.stringify(empty()));
      profile = {
        id: result.lastInsertRowid,
        state: JSON.stringify(empty()),
        recovery: null,
      };
      setCookie = session(profile.id);
    }
    const id = () =>
      db.prepare("SELECT public_id FROM profiles WHERE id=?").get(profile.id)
        .public_id;
    const linked = () =>
      !!db
        .prepare("SELECT owner FROM identities WHERE owner=?")
        .get(profile.id);
    const trial = (process.env.PRO_TRIAL_IDS || "").split(",").includes(id());
    if (action === "reminder") {
      if (
        data.enabled !== false &&
        (!trial || (!profile.recovery && !linked()))
      )
        throw failure("Reminders require a saved trial profile.", 403);
      return { reminder: configureBriefing(db, profile.id, data) };
    }
    if (action === "unsubscribe") {
      unsubscribe(db, data.token);
      return { ok: true };
    }
    if (action === "review") {
      if (typeof data.raw !== "string" || data.raw.length > 8000)
        throw failure("Roster text must be under 8,000 characters.");
      const team = { platform: data.platform, players: parseRoster(data.raw) };
      enrichRoster(db, team);
      return { players: team.players };
    }
    if (action === "catalog") return catalog(db, data);
    if (action === "waivers") {
      if (
        data.available !== true ||
        !["Protect a lead", "Chase upside"].includes(data.goal)
      )
        throw failure("Confirm availability and select a goal.");
      return waiverShortlist(
        db,
        JSON.parse(profile.state).team,
        data.raw,
        data.goal,
      );
    }
    if (action === "rostermatchup")
      return rosterMatchup(db, JSON.parse(profile.state).team, data.practice === true);
    if (action === "weekboard") {
      const players = JSON.parse(profile.state).team?.players || [];
      const teamFor = db.prepare("SELECT team FROM nfl_players WHERE id=?");
      return {...weekboard(db, data.week), rosterTeams: [...new Set(players.filter(p => p.nflId).map(p => teamFor.get(p.nflId)?.team).filter(Boolean))]};
    }
    if (action === "week")
      return weeklyBrief(db, JSON.parse(profile.state).team, data.week);
    if (action === "challenge") {
      if (!clientId)
        throw failure(
          "Google sign-in requires a configured Web client ID.",
          503,
        );
      const nonce = token();
      db.prepare("INSERT OR REPLACE INTO challenges VALUES(?,?,?)").run(
        key,
        nonce,
        Date.now() + 300000,
      );
      return { nonce, clientId };
    }
    if (action === "login") {
      if (verified !== verifiedLogin)
        throw failure("Credential verification required.", 401);
      db.exec("BEGIN IMMEDIATE");
      try {
        const consumed = db
          .prepare(
            "DELETE FROM challenges WHERE session_key=? AND nonce=? AND expires>?",
          )
          .run(key, data.nonce, Date.now());
        if (!consumed.changes)
          throw failure("Request a new sign-in challenge.", 401);
        const existing = db
          .prepare(
            "SELECT p.* FROM identities i JOIN profiles p ON p.id=i.owner WHERE i.subject=?",
          )
          .get(data.subject);
        if (linked() && existing?.id !== profile.id)
          throw failure("Sign out before switching accounts.", 409);
        if (existing) profile = existing;
        else {
          db.prepare("INSERT INTO identities VALUES(?,?)").run(
            data.subject,
            profile.id,
          );
          db.prepare("DELETE FROM sessions WHERE owner=?").run(profile.id);
          db.prepare("UPDATE profiles SET recovery=NULL WHERE id=?").run(
            profile.id,
          );
          profile.recovery = null;
        }
        db.prepare("DELETE FROM sessions WHERE key=?").run(key);
        setCookie = session(profile.id);
        db.exec("COMMIT");
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
    }
    let state = JSON.parse(profile.state);
    if (action === "save") {
      if (profile.recovery || linked())
        throw failure("This profile already has a recovery key.");
      recovery = token();
      profile.recovery = hash(recovery);
      db.prepare("UPDATE profiles SET recovery=? WHERE id=?").run(
        profile.recovery,
        profile.id,
      );
    } else if (action === "delete" || action === "logout") {
      if (action === "delete" || (!profile.recovery && !linked()))
        db.prepare("DELETE FROM profiles WHERE id=?").run(profile.id);
      else db.prepare("DELETE FROM sessions WHERE key=?").run(key);
      return {
        state: empty(),
        saved: false,
        setCookie: "gdiq=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0",
      };
    } else if (
      !["state", "resume", "ocr", "login", "authorize"].includes(action)
    ) {
      state = transition(state, action, data);
      if (action === "confirm") {
        enrichRoster(db, state.team);
        if (state.team.players.some((p) => p.nflId))
          state.messages.at(-1).reply.chips.unshift("My roster stats");
      }
      if (action === "chat") {
        const message = state.messages.at(-1);
        const direct = contextAnswer(db, data.question, state.team);
        if (direct) message.reply = direct;
        else if (
          routeIntent &&
          routeIntent !== data.question &&
          message.reply.text.startsWith("I can explain")
        ) {
          message.reply =
            contextAnswer(db, routeIntent, state.team) ||
            transition(
              { ...state, messages: state.messages.slice(0, -1) },
              "chat",
              { question: routeIntent },
            ).messages.at(-1).reply;
        }
      }
      db.prepare("UPDATE profiles SET state=? WHERE id=?").run(
        JSON.stringify(state),
        profile.id,
      );
    }
    db.prepare(
      "INSERT INTO metrics VALUES(date('now'),?,1) ON CONFLICT(day,event) DO UPDATE SET count=count+1",
    ).run(action);
    return {
      state,
      saved: !!profile.recovery || linked(),
      profileId: id(),
      trial,
      reminder: preferences(db, profile.id),
      reminderStatus: db
        .prepare(
          "SELECT status FROM briefings WHERE owner=? ORDER BY created DESC LIMIT 1",
        )
        .get(profile.id)?.status,
      mailEnabled: process.env.GAMEDAY_SENDMAIL === "1",
      googleEnabled: !!clientId,
      googleLinked: linked(),
      sleeperEnabled,
      setCookie,
      recovery,
    };
  }
  async function dispatch(ctx) {
    if (ctx.action === "login") {
      handle({ ...ctx, action: "authorize" });
      const key = hash(
        /(?:^|;\s*)gdiq=([a-f0-9]{64})(?:;|$)/.exec(ctx.cookie || "")?.[1] ||
          "",
      );
      const challenge = db
        .prepare(
          "SELECT nonce FROM challenges WHERE session_key=? AND expires>?",
        )
        .get(key, Date.now());
      if (!challenge) throw failure("Request a fresh sign-in challenge.", 401);
      let subject;
      try {
        subject = await verifyGoogle(ctx.data.credential, challenge.nonce, {
          audience: clientId,
        });
      } catch {
        throw failure("Google could not verify the sign-in. Retry.", 401);
      }
      return handle({
        ...ctx,
        verified: verifiedLogin,
        data: { subject, nonce: challenge.nonce },
      });
    }
    if (ctx.action === "sleeper") {
      handle({ ...ctx, action: "authorize" });
      if (!sleeperEnabled)
        throw failure(
          "Sleeper import is awaiting data-use permission. Paste your roster to continue.",
          503,
        );
      return sleeperDraft(
        ctx.data,
        (id) =>
          db
            .prepare("SELECT name,position FROM nfl_players WHERE id=?")
            .get(id),
        request,
      );
    }
    if (ctx.action === "chat" && process.env.OLLAMA_MODEL) {
      handle({ ...ctx, action: "authorize" });
      if (
        typeof ctx.data.question !== "string" ||
        ctx.data.question.length > 1200
      )
        throw failure("Invalid question.");
      return handle({
        ...ctx,
        routeIntent: await classify(ctx.data.question, request),
      });
    }
    return handle(ctx);
  }
  return {
    handle,
    dispatch,
    brief: (origin) =>
      deliverBriefings(
        db,
        process.env.GAMEDAY_SENDMAIL === "1" ? sendMail : null,
        origin,
      ),
    refresh: async () =>
      installFeed(db, await fetchFeed(Number(process.env.NFL_SEASON || 2026))),
    close: () => db.close(),
  };
}
async function ocr(buffer) {
  const png = buffer
    .subarray(0, 8)
    .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  if (!png && !buffer.subarray(0, 3).equals(Buffer.from([255, 216, 255])))
    throw failure("Upload a PNG or JPEG screenshot.");
  return new Promise((ok, no) => {
    const child = spawn("tesseract", ["stdin", "stdout", "--psm", "6"], {
      timeout: 12000,
      stdio: ["pipe", "pipe", "ignore"],
      env: { ...process.env, OMP_THREAD_LIMIT: "1" },
    });
    let output = "";
    child.stdout.on("data", (chunk) => {
      output += chunk;
      if (output.length > 16000) child.kill();
    });
    child.on("error", () =>
      no(failure("OCR unavailable. Paste or type the roster instead.", 503)),
    );
    child.on("close", (code) =>
      code === 0 && output.trim()
        ? ok(output.slice(0, 8000))
        : no(
            failure(
              "Could not read this image. Paste the roster or retry with a clearer crop.",
            ),
          ),
    );
    child.stdin.on("error", () => {});
    child.stdin.end(buffer);
  });
}
export function createHandler(app, port) {
  const dist = fileURLToPath(new URL("./dist/", import.meta.url));
  return async (req, res) => {
    const send = (code, body, type = "application/json") => {
      res.writeHead(code, {
        "Content-Type": type,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "strict-origin-when-cross-origin",
        "X-Frame-Options": "DENY",
      });
      res.end(body);
    };
    try {
      if (
        !["127.0.0.1:" + port, "localhost:" + port].includes(req.headers.host)
      )
        throw failure("Local connections only.", 403);
      if (req.method === "GET" && !req.url.startsWith("/api/")) {
        const path = resolve(
          dist,
          "." +
            decodeURIComponent(
              new URL(req.url, "http://localhost").pathname,
            ).replace(/^\/$/, "/index.html"),
        );
        if (!path.startsWith(resolve(dist) + sep))
          throw failure("Invalid path.");
        const mime = {
          ".html": "text/html",
          ".js": "text/javascript",
          ".css": "text/css",
          ".svg": "image/svg+xml",
          ".png": "image/png",
          ".webmanifest": "application/manifest+json",
        };
        let file;
        try {
          file = await readFile(path);
        } catch {
          throw failure("File unavailable. Run npm run build.", 404);
        }
        return send(
          200,
          file,
          mime[extname(path)] || "application/octet-stream",
        );
      }
      if (req.method !== "POST" || !/^\/api\/[a-z]+$/.test(req.url))
        throw failure("Unknown route.", 404);
      if (
        req.headers.origin &&
        req.headers.origin !== "http://" + req.headers.host
      )
        throw failure("Origin rejected.", 403);
      const action = req.url.slice(5),
        isImage = action === "ocr";
      if (
        !(
          isImage ? ["image/jpeg", "image/png"] : ["application/json"]
        ).includes(req.headers["content-type"])
      )
        throw failure("Unsupported content type.", 415);
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > (isImage ? 2 * 1024 * 1024 : 24000))
          throw failure("Request too large.", 413);
        chunks.push(chunk);
      }
      const body = Buffer.concat(chunks);
      const context = {
        cookie: req.headers.cookie,
        ip: req.socket.remoteAddress,
      };
      if (isImage) {
        if (!context.cookie) throw failure("Start a session first.", 401);
        app.handle({ ...context, action: "ocr" });
        return send(200, JSON.stringify({ raw: await ocr(body) }));
      }
      let data;
      try {
        data = JSON.parse(body);
      } catch {
        throw failure("Invalid JSON.");
      }
      if (!data || typeof data !== "object" || Array.isArray(data))
        throw failure("Invalid request.");
      const { setCookie, ...result } = await app.dispatch({
        ...context,
        action,
        data,
      });
      if (setCookie) res.setHeader("Set-Cookie", setCookie);
      send(200, JSON.stringify(result));
    } catch (err) {
      send(err.status || 400, JSON.stringify({ error: err.message }));
    }
  };
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.umask(0o077);
  const port = Number(process.env.PORT || 8765);
  const app = service(process.env.GAMEDAY_DB || "gameday.sqlite");
  const server = http.createServer(createHandler(app, port));
  if (process.env.GAMEDAY_CONNECTED_FD) {
    const socket = new Socket({
      fd: Number(process.env.GAMEDAY_CONNECTED_FD),
      readable: true,
      writable: true,
    });
    server.emit("connection", socket);
  } else
    server.listen(port, "127.0.0.1", () => {
      console.log("GameDayIQ at http://127.0.0.1:" + port);
      const refresh = () =>
        app
          .refresh()
          .catch(() =>
            console.warn(
              "NFL refresh unavailable; retaining timestamped snapshot.",
            ),
          );
      refresh();
      setInterval(refresh, 6 * 3600000).unref();
      const brief = () =>
        app
          .brief("http://127.0.0.1:" + port)
          .catch(() => console.warn("Briefing worker unavailable."));
      brief();
      setInterval(brief, 60000).unref();
    });
}
