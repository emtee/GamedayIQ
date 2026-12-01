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
    logLevel: "silent",
    define: { "process.env.NODE_ENV": '"production"' },
  });
  const dom = new JSDOM('<div id="root"></div>', {
    url: "http://localhost:8765",
    runScripts: "outside-only",
    pretendToBeVisual: true,
  });
  const w = dom.window;
  const app = service(":memory:");
  let cookie = "";
  Object.assign(w, {
    structuredClone,
    fetch: async (path, options) => {
      const result = app.handle({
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
        (b) => b.textContent.includes(text) && !b.disabled,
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
    await click("Teach me fantasy football");
    await click("Try a practice lineup");
    await click("Start Alex Lane");
    assert.match(w.document.body.textContent, /Lane fits the goal/);
    w.document.querySelector('[aria-label="Import roster"]').click();
    await tick();
    await click("Use practice roster");
    await click("Review players");
    await click("Confirm reviewed roster");
    assert.match(w.document.body.textContent, /3 players across 2 positions/);
    await click("Useful");
    await click("My session");
    await click("Save this profile");
    assert.match(
      w.document.querySelector("code").textContent,
      /^[a-f0-9]{64}$/,
    );
  } finally {
    dom.window.close();
    app.close();
  }
});
