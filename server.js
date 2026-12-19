import http from "node:http";
import { Socket } from "node:net";
import { DatabaseSync } from "node:sqlite";
import { createHash, randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { resolve, extname, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { decodeJwt } from "jose";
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
} from "./backend/database.js";
import { insightsPage } from "./backend/insights.js";
import {
  adminEmails,
  adminView,
  keyMatches,
  pruneRecords,
  recordVisit,
  trackSync,
  REFRESH_EVERY,
} from "./backend/admin.js";
import {
  googleSubject,
  sleeperDraft,
  classify,
  refreshData,
} from "./backend/providers.js";
import {
  preferences,
  configureBriefing,
  deliverBriefings,
  sendMail,
  unsubscribe,
} from "./backend/briefings.js";
import { recoveryKey, normalizeKey } from "./backend/recovery.js";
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
    admins = adminEmails(),
    adminKeyDigest = process.env.GAMEDAY_ADMIN_KEY_SHA256,
  } = {},
) {
  const db = new DatabaseSync(filename);
  migrate(db);
  const limits = new Map();
  function throttle(ip, bucket = "", max = 90) {
    const minute = Math.floor(Date.now() / 60000);
    if (limits.get("minute") !== minute) {
      limits.clear();
      limits.set("minute", minute);
    }
    const name = bucket + ip;
    limits.set(name, (limits.get(name) || 0) + 1);
    if (limits.get(name) > max) throw failure("Pause a moment and retry.", 429);
  }
  // Failed recovery-key attempts per address, reset each hour.
  const misses = new Map();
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
    expectedProfileId,
  }) {
    throttle(ip);
    const key = hash(
      /(?:^|;\s*)gdiq=([a-f0-9]{64})(?:;|$)/.exec(cookie)?.[1] || "",
    );
    // One random ID per browser, kept across guest profiles, only for counting unique visitors.
    let visitor = /(?:^|;\s*)gdiq_vid=([a-f0-9]{32})(?:;|$)/.exec(cookie)?.[1],
      setVisitor;
    // Only the app-load call sets it, because that response always carries the cookie.
    if (!visitor && action === "state") {
      visitor = randomBytes(16).toString("hex");
      setVisitor = "gdiq_vid=" + visitor + "; HttpOnly; SameSite=Lax; Path=/; Max-Age=34560000";
    }
    let profile = db
      .prepare(
        "SELECT p.* FROM profiles p JOIN sessions s ON p.id=s.owner WHERE s.key=? AND s.expires>?",
      )
      .get(key, Date.now());
    const profileMatches = (id) =>
      typeof id === "string" && id.length > 0 && profile?.public_id === id;
    if (
      (expectedProfileId !== undefined && !profileMatches(expectedProfileId)) ||
      (Object.hasOwn(data, "expectedProfileId") && !profileMatches(data.expectedProfileId))
    ) {
      throw Object.assign(
        failure("The active session no longer matches the profile for this retry. Reload the companion before starting the action again.", 409),
        { code: "PROFILE_MISMATCH" },
      );
    }
    let setCookie, recovery;
    if (action === "resume") {
      const hour = Math.floor(Date.now() / 3600000);
      const miss = misses.get(ip);
      if (miss?.hour === hour && miss.count >= 10)
        throw failure("Too many recovery attempts. Try again in an hour.", 429);
      const saved =
        typeof data.code === "string" &&
        db
          .prepare("SELECT * FROM profiles WHERE recovery=?")
          .get(hash(normalizeKey(data.code)));
      if (!saved) {
        if (misses.size > 10000) misses.clear();
        misses.set(ip, {
          hour,
          count: miss?.hour === hour ? miss.count + 1 : 1,
        });
        throw failure("That recovery key was not recognized.", 401);
      }
      db.prepare("DELETE FROM sessions WHERE key=?").run(key);
      profile = saved;
      setCookie = session(saved.id);
    } else if (!profile) {
      if (action !== "state")
        throw failure("Open or reload the companion to start a session.", 401);
      db.exec(
        "DELETE FROM sessions WHERE expires < unixepoch('subsec')*1000; DELETE FROM profiles WHERE recovery IS NULL AND id NOT IN (SELECT owner FROM identities) AND id NOT IN (SELECT owner FROM sessions)",
      );
      pruneRecords(db);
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
    // "authorize" is an internal pre-check that is always followed by the real action.
    if (action !== "authorize") recordVisit(db, profile.id, Date.now(), visitor ?? null);
    const id = () =>
      db.prepare("SELECT public_id FROM profiles WHERE id=?").get(profile.id)
        .public_id;
    const identity = () =>
      db.prepare("SELECT account FROM identities WHERE owner=?").get(profile.id);
    const linked = () => !!identity();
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
    if (action === "insights") {
      db.prepare(
        "INSERT INTO metrics VALUES(date('now'),?,1) ON CONFLICT(day,event) DO UPDATE SET count=count+1",
      ).run(data.cursor ? "insights_more" : "insights");
      return insightsPage(db, data);
    }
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
      return weeklyBrief(
        db,
        JSON.parse(profile.state).team,
        data.week ?? weekboard(db).week,
      );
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
          db.prepare("INSERT INTO identities(subject, owner) VALUES(?,?)").run(
            data.subject,
            profile.id,
          );
          db.prepare("DELETE FROM sessions WHERE owner=?").run(profile.id);
          db.prepare("UPDATE profiles SET recovery=NULL WHERE id=?").run(
            profile.id,
          );
          profile.recovery = null;
        }
        if (data.googleAccount)
          db.prepare("UPDATE identities SET account=? WHERE owner=?").run(
            JSON.stringify(data.googleAccount),
            profile.id,
          );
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
      recovery = recoveryKey();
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
    const google = identity();
    return {
      state,
      saved: !!profile.recovery || !!google,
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
      googleLinked: !!google,
      googleAccount: google?.account ? JSON.parse(google.account) : undefined,
      sleeperEnabled,
      setCookie,
      setVisitor,
      recovery,
    };
  }
  // Admin access: a Google profile whose verified email is allowlisted, or an admin-key session.
  function adminAccess(cookie = "") {
    const now = Date.now();
    const adminKey = /(?:^|;\s*)gdiq_admin=([a-f0-9]{64})(?:;|$)/.exec(cookie)?.[1];
    if (
      adminKey &&
      db
        .prepare("SELECT 1 FROM admin_sessions WHERE key=? AND expires>?")
        .get(hash(adminKey), now)
    )
      return { admin: true, via: "key", email: "" };
    const key = /(?:^|;\s*)gdiq=([a-f0-9]{64})(?:;|$)/.exec(cookie)?.[1];
    const row =
      key &&
      db
        .prepare(
          "SELECT i.account FROM sessions s JOIN identities i ON i.owner=s.owner WHERE s.key=? AND s.expires>?",
        )
        .get(hash(key), now);
    let email = "";
    try {
      email = String(JSON.parse(row?.account || "null")?.email || "").toLowerCase();
    } catch {}
    return email && admins.has(email)
      ? { admin: true, via: "google", email }
      : { admin: false, via: "", email };
  }
  function admin({ action, data = {}, cookie = "", ip = "local" }) {
    throttle(ip);
    if (action === "adminkey") {
      // Few tries per minute, on top of the general limit.
      throttle(ip, "adminkey:", 5);
      if (!keyMatches(data.key, adminKeyDigest))
        throw failure("That admin key was not recognized.", 401);
      const value = token();
      db.prepare("INSERT INTO admin_sessions VALUES(?,?)").run(
        hash(value),
        Date.now() + 12 * 3600000,
      );
      return {
        admin: true,
        setCookie: "gdiq_admin=" + value + "; HttpOnly; SameSite=Strict; Path=/; Max-Age=43200",
      };
    }
    if (action === "adminlogout") {
      const value = /(?:^|;\s*)gdiq_admin=([a-f0-9]{64})(?:;|$)/.exec(cookie)?.[1];
      if (value) db.prepare("DELETE FROM admin_sessions WHERE key=?").run(hash(value));
      return {
        ok: true,
        setCookie: "gdiq_admin=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0",
      };
    }
    const access = adminAccess(cookie);
    if (data.view === "access")
      return {
        admin: access.admin,
        via: access.via,
        signedInAs: access.email,
        googleEnabled: !!clientId,
        keyEnabled: /^[a-f0-9]{64}$/i.test(adminKeyDigest || ""),
      };
    if (!access.admin) throw failure("Admin access only.", 403);
    return adminView(db, data);
  }
  async function dispatch(ctx) {
    if (["admin", "adminkey", "adminlogout"].includes(ctx.action)) return admin(ctx);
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
      let googleAccount;
      try {
        // The verifier authenticated this exact credential before we read its display claims.
        const claims = decodeJwt(ctx.data.credential);
        if (claims.sub === subject) {
          googleAccount = {
            name: typeof claims.name === "string" ? claims.name.trim() : "",
            email: claims.email_verified === true && typeof claims.email === "string"
              ? claims.email.trim()
              : "",
          };
        }
      } catch {
        // Subject-only verifier adapters can return a subject for opaque credentials.
      }
      return handle({
        ...ctx,
        verified: verifiedLogin,
        data: { subject, nonce: challenge.nonce, googleAccount },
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
    refresh: (source = "Scheduled refresh") =>
      trackSync(db, source, () =>
        refreshData(db, Number(process.env.NFL_SEASON || 2026), request),
      ),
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
// The public HTTPS origin served by a reverse proxy on this machine, if any.
export function publicOrigin(value) {
  if (!value) return null;
  const url = new URL(value);
  if (url.protocol !== "https:")
    throw Error("GAMEDAY_ORIGIN must be an https origin.");
  return url;
}
export function createHandler(app, port, origin = process.env.GAMEDAY_ORIGIN) {
  const site = publicOrigin(origin);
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
      const proxied = !!site && req.headers.host === site.host;
      if (
        !proxied &&
        !["127.0.0.1:" + port, "localhost:" + port].includes(req.headers.host)
      )
        throw failure("Local connections only.", 403);
      if (req.method === "GET" && new URL(req.url, "http://localhost").pathname === "/admin/") {
        res.writeHead(301, { Location: "/admin", "Cache-Control": "no-store" });
        return res.end();
      }
      if (req.method === "GET" && !req.url.startsWith("/api/")) {
        // The admin page is a view of the same single-page app.
        const path = resolve(
          dist,
          "." +
            decodeURIComponent(
              new URL(req.url, "http://localhost").pathname,
            ).replace(/^\/(?:admin)?$/, "/index.html"),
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
        req.headers.origin !==
          (proxied ? site.origin : "http://" + req.headers.host)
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
        // Behind the proxy every socket is local. The proxy appends the real client last.
        ip:
          (proxied &&
            req.headers["x-forwarded-for"]?.split(",").at(-1).trim()) ||
          req.socket.remoteAddress,
        expectedProfileId: req.headers["x-expected-profile-id"],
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
      const { setCookie, setVisitor, ...result } = await app.dispatch({
        ...context,
        action,
        data,
      });
      const cookies = [setCookie, setVisitor]
        .filter(Boolean)
        .map((c) => c + (proxied ? "; Secure" : ""));
      if (cookies.length) res.setHeader("Set-Cookie", cookies);
      send(200, JSON.stringify(result));
    } catch (err) {
      send(err.status || 400, JSON.stringify({
        error: err.message,
        code: err.code === "PROFILE_MISMATCH" ? err.code : undefined,
      }));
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
      setInterval(refresh, REFRESH_EVERY).unref();
      const brief = () =>
        app
          .brief(
            publicOrigin(process.env.GAMEDAY_ORIGIN)?.origin ||
              "http://127.0.0.1:" + port,
          )
          .catch(() => console.warn("Briefing worker unavailable."));
      brief();
      setInterval(brief, 60000).unref();
    });
}
