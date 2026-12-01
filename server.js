import http from "node:http";
import { Socket } from "node:net";
import { DatabaseSync } from "node:sqlite";
import { createHash, randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { resolve, extname, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { empty, transition } from "./src/session.js";

const hash = (s) => createHash("sha256").update(s).digest("hex");
const token = () => randomBytes(32).toString("hex");
const failure = (message, status = 400) =>
  Object.assign(Error(message), { status });
export function service(filename = "gameday.sqlite") {
  const db = new DatabaseSync(filename);
  db.exec(
    "PRAGMA foreign_keys=ON; CREATE TABLE IF NOT EXISTS profiles(id INTEGER PRIMARY KEY,recovery TEXT UNIQUE,state TEXT NOT NULL); CREATE TABLE IF NOT EXISTS sessions(key TEXT PRIMARY KEY, owner INTEGER REFERENCES profiles(id) ON DELETE CASCADE, expires INTEGER); CREATE TABLE IF NOT EXISTS metrics(day TEXT, event TEXT, count INTEGER, PRIMARY KEY(day,event));",
  );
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
  function handle({ action, data = {}, cookie = "", ip = "local" }) {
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
        "DELETE FROM sessions WHERE expires < unixepoch('subsec')*1000; DELETE FROM profiles WHERE recovery IS NULL AND id NOT IN (SELECT owner FROM sessions)",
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
    let state = JSON.parse(profile.state);
    if (action === "save") {
      if (profile.recovery)
        throw failure("This profile already has a recovery key.");
      recovery = token();
      profile.recovery = hash(recovery);
      db.prepare("UPDATE profiles SET recovery=? WHERE id=?").run(
        profile.recovery,
        profile.id,
      );
    } else if (action === "delete" || action === "logout") {
      if (action === "delete" || !profile.recovery)
        db.prepare("DELETE FROM profiles WHERE id=?").run(profile.id);
      else db.prepare("DELETE FROM sessions WHERE key=?").run(key);
      return {
        state: empty(),
        saved: false,
        setCookie: "gdiq=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0",
      };
    } else if (!["state", "resume", "ocr"].includes(action)) {
      state = transition(state, action, data);
      db.prepare("UPDATE profiles SET state=? WHERE id=?").run(
        JSON.stringify(state),
        profile.id,
      );
    }
    db.prepare(
      "INSERT INTO metrics VALUES(date('now'),?,1) ON CONFLICT(day,event) DO UPDATE SET count=count+1",
    ).run(action);
    return { state, saved: !!profile.recovery, setCookie, recovery };
  }
  return { handle, close: () => db.close() };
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
        "Referrer-Policy": "no-referrer",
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
      const { setCookie, ...result } = app.handle({ ...context, action, data });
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
  const server = http.createServer(
    createHandler(service(process.env.GAMEDAY_DB || "gameday.sqlite"), port),
  );
  if (process.env.GAMEDAY_CONNECTED_FD) {
    const socket = new Socket({
      fd: Number(process.env.GAMEDAY_CONNECTED_FD),
      readable: true,
      writable: true,
    });
    server.emit("connection", socket);
  } else
    server.listen(port, "127.0.0.1", () =>
      console.log("GameDay IQ at http://127.0.0.1:" + port),
    );
}
