import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("http://127.0.0.1:8765");
  const click = (name) =>
    page.getByRole("button", { name, exact: false }).last().click();
  await click("Teach me fantasy football");
  await click("Try a practice lineup");
  await click("Start Alex Lane");
  await page.getByText(/Lane fits the goal/).waitFor();
  await click("Import roster");
  await click("Use practice roster");
  await click("Review players");
  await click("Confirm reviewed roster");
  await page.getByText(/3 players across 2 positions/).waitFor();
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  assert.deepEqual(errors, []);
  console.log("390 × 844 Chrome journeys passed");
} finally {
  await browser.close();
}
