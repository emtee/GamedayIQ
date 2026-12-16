import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import http from "node:http";
import { service, createHandler, publicOrigin } from "../server.js";

function post(port, headers, body = {}, action = "state") {
  return new Promise((ok, no) => {
    const req = http.request(
      {
        port,
        host: "127.0.0.1",
        method: "POST",
        path: "/api/" + action,
        headers: { "Content-Type": "application/json", ...headers },
      },
      (res) => {
        let text = "";
        res.on("data", (c) => (text += c));
        res.on("end", () =>
          ok({
            status: res.statusCode,
            cookie: res.headers["set-cookie"]?.[0],
            body: JSON.parse(text),
          }),
        );
      },
    );
    req.on("error", no);
    req.end(JSON.stringify(body));
  });
}
async function serve(origin, run) {
  const app = service(":memory:");
  const server = http.createServer();
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  const { port } = server.address();
  server.on("request", createHandler(app, port, origin));
  try {
    await run(port);
  } finally {
    server.close();
    app.close();
  }
}

test("a configured public origin gets secure cookies and per-client limits", () =>
  serve("https://beta.example.test", async (port) => {
    const from = (ip) => ({
      Host: "beta.example.test",
      Origin: "https://beta.example.test",
      "X-Forwarded-For": ip,
    });
    const first = await post(port, from("203.0.113.1"));
    assert.equal(first.status, 200);
    assert.match(first.cookie, /; Secure$/);
    for (let i = 0; i < 89; i++) await post(port, from("203.0.113.1"));
    assert.equal((await post(port, from("203.0.113.1"))).status, 429);
    assert.equal((await post(port, from("203.0.113.2"))).status, 200);
    const foreign = { ...from("203.0.113.3"), Origin: "https://evil.test" };
    assert.equal((await post(port, foreign)).status, 403);
  }));

test("without a public origin only local hosts are served", () =>
  serve(undefined, async (port) => {
    const outside = await post(port, { Host: "beta.example.test" });
    assert.equal(outside.status, 403);
    const local = await post(port, { Host: "127.0.0.1:" + port });
    assert.doesNotMatch(local.cookie, /Secure/);
    assert.throws(() => publicOrigin("http://beta.example.test"), /https/);
  }));

test("injury questions about a named player are not answered with statistics", async () => {
  const app = service(":memory:");
  try {
    const cookie = app.handle({ action: "state" }).setCookie;
    const ask = (question) =>
      app
        .handle({ action: "chat", cookie, data: { question } })
        .state.messages.at(-1).reply.text;
    for (const q of [
      "Is Saquon Barkley injured?",
      "Is Saquon Barkley hurt?",
      "Any news on Saquon Barkley this season?",
    ])
      assert.match(ask(q), /verified injury or news feed/, q);
    assert.match(ask("What did Saquon Barkley score?"), /PPR points/);
  } finally {
    app.close();
  }
});

test("a roster with no chosen week opens on the current schedule week", () => {
  const app = service(":memory:");
  try {
    const cookie = app.handle({ action: "state" }).setCookie;
    app.handle({
      action: "confirm",
      cookie,
      data: {
        raw: "WR Justin Jefferson starter",
        platform: "ESPN",
        scoring: "PPR",
      },
    });
    const current = app.handle({ action: "weekboard", cookie }).week;
    assert.equal(app.handle({ action: "week", cookie }).week, current);
    assert.equal(
      app.handle({ action: "week", cookie, data: { week: 3 } }).week,
      3,
    );
  } finally {
    app.close();
  }
});

test("the privacy notice ships with the app and names a contact", () => {
  const page = readFileSync(
    new URL("../public/privacy.html", import.meta.url),
    "utf8",
  );
  assert.match(page, /mailto:amit\.scorpio42@gmail\.com/);
});
