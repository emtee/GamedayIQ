import http from "node:http";
import { Socket } from "node:net";
import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { build } from "esbuild";
import { service } from "../server.js";
// Component integration runs the actual React/Ionic application and local session service.
// jsdom has no layout engine, so phone geometry is checked in the separate browser smoke.
test("rendered guest, practice, import, feedback and save controls", async () => {
  const bundle = await build({
    entryPoints: ["src/main.jsx"],
    bundle: true,
    format: "iife",
    write: false,
    outdir: "out",
    loader: { ".woff2": "dataurl" },
    logLevel: "silent",
    define: { "process.env.NODE_ENV": '"production"' },
  });
  const dom = new JSDOM('<div id="root"></div>', {
    url: "http://localhost:8765",
    runScripts: "outside-only",
    pretendToBeVisual: true,
  });
  const w = dom.window;
  const fd = process.env.GAMEDAY_UI_TEST_FD;
  const app = fd ? null : service(":memory:");
  const agent = new http.Agent({ keepAlive: true, maxSockets: 1 });
  if (fd)
    agent.createConnection = () =>
      new Socket({ fd: Number(fd), readable: true, writable: true });
  function requestServer(path, options) {
    return new Promise((resolve, reject) => {
      const req = http.request(
        {
          host: "127.0.0.1",
          port: 8765,
          path,
          method: "POST",
          agent,
          headers: { ...options.headers, Cookie: cookie },
        },
        (res) => {
          const chunks = [];
          res.on("data", (c) => chunks.push(c));
          res.on("error", reject);
          if (res.headers["set-cookie"])
            cookie = res.headers["set-cookie"][0].split(";")[0];
          res.on("end", () =>
            resolve({
              ok: res.statusCode === 200,
              json: async () => JSON.parse(Buffer.concat(chunks)),
            }),
          );
        },
      );
      req.on("error", reject);
      req.end(options.body);
    });
  }
  let cookie = "";
  Object.assign(w, {
    structuredClone,
    fetch: async (path, options) => {
      if (fd) return requestServer(path, options);
      const result = await app.dispatch({
        action: path.slice(5),
        data: JSON.parse(options.body),
        cookie,
      });
      if (result.setCookie) cookie = result.setCookie;
      return { ok: true, json: async () => result };
    },
    matchMedia: () => ({
      matches: false,
      addListener() {},
      removeListener() {},
    }),
  });
  const tick = () => new Promise((r) => setTimeout(r, 30));
  async function click(text) {
    for (let i = 0; i < 30; i++) {
      const button = [...w.document.querySelectorAll("button")].findLast(
        (b) => (b.textContent.includes(text) || b.getAttribute("aria-label") === text) && !b.disabled,
      );
      if (button) {
        button.click();
        await tick();
        return;
      }
      await tick();
    }
    assert.fail("Could not activate " + text);
  }
  try {
    w.eval(bundle.outputFiles.find((x) => x.path.endsWith(".js")).text);
    await click("Main navigation");
    await click("Players");
    const input = w.document.querySelector('input[placeholder*="Justin"]');
    const setter = Object.getOwnPropertyDescriptor(
      w.HTMLInputElement.prototype,
      "value",
    ).set;
    setter.call(input, "Justin Jefferson");
    input.dispatchEvent(new w.Event("input", { bubbles: true }));
    await click("Justin Jefferson");
    for (let i = 0; i < 25 && !w.document.querySelector(".metricGrid"); i++)
      await tick();
    assert.match(w.document.body.textContent, /Recent PPR points/);
    await click("Discuss Justin Jefferson");
    assert.match(
      w.document.querySelector(".thread").textContent,
      /Observed results/,
    );
    w.document.querySelector('[aria-label="Ask a football question"]').focus();
    const composer = w.document.querySelector(
      '[aria-label="Ask a football question"]',
    );
    setter.call(composer, "Teach me fantasy football");
    composer.dispatchEvent(new w.Event("input", { bubbles: true }));
    w.document
      .querySelector("footer form")
      .dispatchEvent(
        new w.Event("submit", { bubbles: true, cancelable: true }),
      );
    await tick();
    await click("Try a practice lineup");
    await click("Start Alex Lane");
    assert.match(w.document.body.textContent, /Lane fits the goal/);
    w.document.querySelector('[aria-label="Roster file options"]').click();
    await tick();
    w.document.querySelector('[aria-label="Import roster"]').click();
    await tick();
    await click("Use practice roster");
    await click("Review players");
    await click("Confirm reviewed roster");
    assert.match(w.document.body.textContent, /3 players across 2 positions/);
    await click("Useful");
    await click("My session");
    w.document.querySelector("ion-segment").dispatchEvent(new w.CustomEvent("ionChange", { detail: {value:"light"}, bubbles:true }));
    await tick();
    assert.equal(w.document.documentElement.dataset.theme, "light");
    assert.equal(w.localStorage.getItem("gdiq-appearance"), "light");
    await click("Save this profile");
    assert.match(
      w.document.querySelector("code").textContent,
      /^[a-z]+-[a-z]+-[a-z]+-\d{4}$/,
    );
  } finally {
    dom.window.close();
    app?.close();
    agent.destroy();
  }
});
