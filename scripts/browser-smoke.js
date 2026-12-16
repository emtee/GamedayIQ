import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
try {
  for (const viewport of [
    { width: 390, height: 844 },
    { width: 1440, height: 900 },
  ]) {
    // Each viewport gets an isolated cookie jar and disposable test profile.
    const context = await browser.newContext({
      viewport,
      locale: "en-US",
      colorScheme: "light",
      isMobile: viewport.width < 600,
      hasTouch: viewport.width < 600,
    });
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    // The session cookie arrives with the first state reply, which a remote host delays.
    const firstState = page.waitForResponse((r) => r.url().endsWith("/api/state"));
    await page.goto(process.env.GAMEDAY_TEST_URL || "http://127.0.0.1:8765");
    await firstState;
    await page.locator('html[data-theme="dark"]').waitFor();
    await page.getByText("Your football questions will appear here.").waitFor();
    const click = (name) =>
      page.getByRole("button", { name, exact: true }).click();
    const select = (name, value) =>
      page.getByRole("combobox", { name, exact: true }).selectOption(value);
    await page.getByRole("complementary", { name: "Guest session" }).waitFor();
    await page.getByRole("contentinfo").getByRole("link", { name: "Privacy and contact" }).waitFor();
    const sessionCookie = async () => (await context.cookies()).find(({ name }) => name === "gdiq")?.value;
    await click("My session");
    await page.getByRole("button", { name: "Save this profile", exact: true }).waitFor();
    const guest = await sessionCookie();
    assert.ok(guest);
    await page.reload();
    await click("My session");
    assert.equal(await sessionCookie(), guest, "guest continuity after reload");
    await click("Close");
    await page
      .getByRole("button", { name: /Teach me fantasy football/ })
      .click();
    await click("Try a practice lineup");
    await click("Start Alex Lane");
    await page.getByText(/Lane fits the goal/).waitFor();
    const count = await page.locator(".thread article").count();
    await click("GameDayIQ home");
    const history = page.getByRole("region", { name: "Recent Searches" });
    assert.equal(await history.getByRole("button").count(), 2);
    assert.match(await history.getByRole("button").first().innerText(), /Start Alex Lane/);
    await history.getByRole("button", { name: "Try a practice lineup" }).click();
    assert.equal(await page.locator(".thread article").count(), count);
    assert.equal(await page.locator("article:focus .user").textContent(), "Try a practice lineup");
    await click("Roster file options");
    await click("Import roster");
    await page
      .getByLabel("Player rows")
      .fill(
        "WR | Justin Jefferson | starter\nWR | Ja'Marr Chase | bench\nRB | Saquon Barkley | starter",
      );
    await select("Scoring", "PPR");
    await click("Review players");
    await click("Confirm reviewed roster");
    const assessment = page.getByRole("region", { name: "Roster assessment" });
    await assessment.getByRole("heading", { name: "You have one confirmed bench option." }).waitFor();
    assert.equal(await assessment.getByRole("listitem").count(), 2);
    await assessment.getByText("Roster evidence").click();
    await assessment.getByText(/3 players across 2 positions/).waitFor();
    await assessment.getByText("Roster evidence").click();
    await click("Useful");
    await page.getByRole("button", { name: "Useful", pressed: true }).waitFor();
    await click("Needs work");
    await page.getByRole("button", { name: "Needs work", pressed: true }).waitFor();
    await page.getByRole("button", { name: "Useful", pressed: false }).waitFor();
    const compare = page.getByRole("button", {name:"Compare one open lineup slot"});
    await compare.click();
    await page.getByRole("dialog", {name:"Compare a lineup slot"}).waitFor();
    await page.keyboard.press("Escape");
    assert.ok(await compare.evaluate(el => el === document.activeElement));
    await compare.click();
    await page.getByText(/Use your own point estimates for this week/).waitFor();
    await select("Player 2", { label: "Ja'Marr Chase" });
    for (const [name, value] of Object.entries({
      low0: "10",
      high0: "18",
      low1: "6",
      high1: "25",
    })) {
      await page.locator(`[name="${name}"]`).fill(value);
    }
    await page.getByLabel(/I checked that both players/).check();
    await click("Compare players");
    await page.getByRole("heading", { name: "Start Justin Jefferson" }).waitFor();
    const detail = page.getByText("Estimates and details");
    await detail.click();
    await page.getByText("10–18 pts").waitFor();
    await detail.click();
    await click("Main navigation");
    await click("My roster");
    await page.getByText("3 players", { exact: true }).waitFor();
    await click("Main navigation");
    await click("Players");
    await page.getByPlaceholder(/Justin Jefferson/).fill("Justin Jefferson");
    await page.getByRole("button", { name: /WR Justin Jefferson/ }).click();
    await page.getByRole("heading", { name: "Recent PPR points" }).waitFor();
    const provenance = page.getByText(/Observed results · .*Stats snapshot/);
    await provenance.waitFor();
    assert.match(
      await provenance.textContent(),
      /nflverse.*Stats snapshot\s+\w+ \d+, \d{4}/i,
    );
    await click("Stats");
    await page.getByText("Game log", {exact:true}).waitFor();
    await click("Schedule");
    await page.getByRole("heading",{name:"MIN schedule"}).waitFor();
    await click("Overview");
    await click("Discuss Justin Jefferson");
    await page.getByText(/Observed results from nflverse/).waitFor();
    await click("My session");
    await page.locator('ion-segment-button[value="light"]').click();
    await page.locator('html[data-theme="light"]').waitFor();
    await page.reload();
    await page.locator('html[data-theme="light"]').waitFor();
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await click("My session");
    assert.equal(await sessionCookie(), guest);
    await page.locator('ion-segment-button[value="dark"]').click();
    await page.locator('html[data-theme="dark"]').waitFor();
    await page.reload();
    await page.locator('html[data-theme="dark"]').waitFor();
    await click("My session");
    await click("Save this profile");
    const recovery = await page.locator("code").textContent();
    assert.equal(
      await sessionCookie(),
      guest,
      "first save retains the guest session",
    );
    await click("Sign out");
    await page
      .getByRole("button", { name: "Save this profile", exact: true })
      .waitFor();
    assert.notEqual(await sessionCookie(), guest);
    const signedOutGuest = await sessionCookie();
    await click("Close");
    await click("Main navigation");
    await click("My roster");
    await page.getByRole("button", { name: "Import my roster", exact: true }).waitFor();
    await click("My session");
    await page.getByLabel("Recovery key", { exact: true }).fill(recovery);
    await click("Resume saved profile");
    await click("Main navigation");
    await click("My roster");
    await page.getByText("3 players", { exact: true }).waitFor();
    await click("Saved profile");
    assert.notEqual(await sessionCookie(), signedOutGuest, "recovery rotates the session");
    const restored = await sessionCookie();
    await click("Delete my data");
    await click("Confirm deletion");
    await page
      .getByRole("button", { name: "Save this profile", exact: true })
      .waitFor();
    assert.notEqual(await sessionCookie(), restored);
    await page.getByLabel("Recovery key", { exact: true }).fill(recovery);
    await click("Resume saved profile");
    await page
      .getByRole("alert")
      .filter({ hasText: "not recognized" })
      .waitFor();
    await click("Main navigation");
    await click("My roster");
    await page
      .getByRole("button", { name: "Import my roster", exact: true })
      .waitFor();
    const base = process.env.GAMEDAY_TEST_URL || "http://127.0.0.1:8765";
    await page.goto(new URL("/?home=practice", base).href);
    const matchup = page.getByRole("region", { name: "MIN at NE" });
    await matchup.getByText(/Justin Jefferson on the sample roster/).waitFor();
    for (const theme of ["dark", "light"]) {
      if (theme === "light") {
        await click("My session");
        await page.locator('ion-segment-button[value="light"]').click();
        await click("Close");
      }
      await page.locator(`html[data-theme="${theme}"]`).waitFor();
      await matchup.getByRole("button", { name: /Check Justin Jefferson’s status/ }).click();
      await page.getByRole("heading", { name: "Justin Jefferson", exact: true }).waitFor();
      await click("GameDayIQ home");
    }
    await click("View full schedule and rankings");
    const week = page.getByRole("combobox", { name: "Schedule week" });
    await week.waitFor();
    // The current week moves with the calendar.
    const current = await week.inputValue();
    assert.match(current, /^([1-9]|1[0-8])$/);
    await page
      .locator("details[open]")
      .getByText(new RegExp("Week " + current + " schedule"))
      .waitFor();
    await page.getByText(/Fantasy rankings/).click();
    await page.getByText(/Top 10 by total recorded PPR points/).waitFor();
    await page.goto(base);
    await click("Analyze my fantasy team");
    await page.getByLabel("Player rows").fill(
      "WR | Alex Lane | bye\nWR | Jordan Reedley | bench",
    );
    await select("Platform", "Practice");
    await click("Review players");
    await click("Confirm reviewed roster");
    await click("Close roster alert");
    await click("GameDayIQ home");
    await page.getByRole("button", { name: /Check whether Jordan Reedley/ }).click();
    await page.locator("button:focus").filter({ hasText: "Jordan Reedley" }).waitFor();
    assert.deepEqual(errors, []);
    console.log(
      `${viewport.width} × ${viewport.height} Chrome journeys passed`,
    );
    await context.close();
  }
  // Insights journey. Both viewports above share one local IP, so wait for a fresh
  // rate-limit minute instead of pushing the shared 90-requests-per-minute budget.
  await new Promise((r) => setTimeout(r, 61000 - (Date.now() % 60000)));
  for (const viewport of [
    { width: 390, height: 844 },
    { width: 1440, height: 900 },
  ]) {
    const context = await browser.newContext({ viewport, locale: "en-US" });
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(process.env.GAMEDAY_TEST_URL || "http://127.0.0.1:8765");
    const click = (name) =>
      page.getByRole("button", { name, exact: true }).click();
    await page.getByText("Your football questions will appear here.").waitFor();
    await click("Main navigation");
    await click("Insights");
    await page.getByRole("heading", { name: "Insights" }).waitFor();
    await page.locator(".insightCard").first().waitFor();
    assert.ok((await page.locator(".insightCard").count()) >= 12);
    await click("Hidden stats");
    await page.getByText("Hidden stat", { exact: true }).first().waitFor();
    await click("All");
    await page.locator(".insightCard").first().getByRole("button", { name: "Ask about this" }).click();
    await page.getByText(/^What stands out about /).last().waitFor();
    await page.getByText(/Open Insights for more/).last().waitFor();
    assert.deepEqual(errors, []);
    console.log(`${viewport.width} × ${viewport.height} Insights journey passed`);
    await context.close();
  }
} finally {
  await browser.close();
}
