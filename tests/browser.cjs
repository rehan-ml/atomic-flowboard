// Run with npm-installed Playwright, or set PLAYWRIGHT_PATH to an existing installation.
const { chromium } = require(process.env.PLAYWRIGHT_PATH || "playwright");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
(async () => {
  const server = process.env.BASE_URL ? null : spawn(process.execPath, ["server.js"], {
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
    env: { ...process.env, PORT: "4178" },
  });
  server?.stderr.on("data", (data) => process.stderr.write(data));
  if (server) await new Promise((resolve, reject) => {
    server.stdout.once("data", resolve);
    server.once("error", reject);
    server.once("exit", (code) => reject(Error("Test server exited: " + code)));
  });
  const browser = await chromium.launch({
    headless: true,
    channel: process.env.BROWSER_CHANNEL || "msedge",
  });
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  try {
    await page.goto(process.env.BASE_URL || "http://127.0.0.1:4178");
    await page.locator(".card").first().waitFor();
    assert.equal(await page.locator(".card").count(), 6);
    await page.screenshot({ path: "test-results/desktop.png", fullPage: true });
    // CRUD and actual reload persistence.
    await page
      .getByRole("button", { name: "Add card to Backlog", exact: true })
      .click();
    await page
      .getByLabel("Card title", { exact: true })
      .fill("Ship the assessment");
    await page
      .getByLabel("Description", { exact: true })
      .fill("Check the demo and explain the architecture.");
    await page.getByLabel("Due date", { exact: true }).fill("2026-12-17");
    await page
      .getByRole("button", { name: "+ Add checklist item", exact: true })
      .click();
    await page.getByLabel("Checklist item text").fill("Prepare a walkthrough");
    await page
      .getByRole("button", { name: "Save changes", exact: true })
      .click();
    assert.equal(await page.locator(".card").count(), 7);
    await page.reload();
    await page
      .getByRole("heading", { name: "Ship the assessment", exact: true })
      .waitFor();
    const card = page
      .locator(".card")
      .filter({ hasText: "Ship the assessment" });
    await card.click();
    await page.getByLabel("Checklist item complete").check();
    await page
      .locator("#editor select[name=listId]")
      .selectOption(
        await page.locator(".list").nth(1).getAttribute("data-list-id"),
      );
    await page
      .getByRole("button", { name: "Save changes", exact: true })
      .click();
    assert.equal(
      await page.locator(".list").nth(1).locator(".card").count(),
      3,
    );
    // Real drag gesture between lists.
    await page
      .locator(".list")
      .nth(1)
      .locator(".card")
      .filter({ hasText: "Ship the assessment" })
      .dragTo(page.locator(".list").nth(2).locator(".cards"));
    assert.equal(
      await page.locator(".list").nth(2).locator(".card").count(),
      2,
    );
    await page.reload();
    await page.locator(".card").first().waitFor();
    assert.equal(
      await page.locator(".list").nth(2).locator(".card").count(),
      2,
    );
    // Keyboard/move selector is the touch alternative to native desktop dragging.
    await page.getByLabel("Search cards").fill("Ship the assessment");
    assert.equal(await page.locator(".card").count(), 1);
    await page.getByRole("button", { name: "Clear", exact: true }).click();
    await page.getByLabel("Filter by priority").selectOption("high");
    assert.equal(await page.locator(".card").count(), 2);
    await page.getByRole("button", { name: "Clear", exact: true }).click();
    // Deletion and undo.
    await page
      .locator(".card")
      .filter({ hasText: "Ship the assessment" })
      .click();
    await page.locator("#delete-item").click();
    await page.locator("#confirm-ok").click();
    assert.equal(await page.locator(".card").count(), 6);
    await page.keyboard.press("Control+z");
    assert.equal(await page.locator(".card").count(), 7);
    // Export/import round trip, and no overwrite on invalid input.
    const downloadPromise = page.waitForEvent("download");
    await page.locator("#export").click();
    const download = await downloadPromise;
    await download.saveAs("test-results/backup.json");
    await page
      .locator("#import-file")
      .setInputFiles("test-results/backup.json");
    await page.locator("#confirm-ok").click();
    assert.equal(await page.locator(".card").count(), 7);
    await page
      .locator("#import-file")
      .setInputFiles({
        name: "invalid.json",
        mimeType: "application/json",
        buffer: Buffer.from('{"version":1}'),
      });
    await page.waitForFunction(() =>
      document.querySelector("#toast").textContent.includes("Import failed"),
    );
    assert.equal(await page.locator(".card").count(), 7);
    // Board/list creation, whitespace input, and safe text rendering.
    await page
      .getByRole("button", { name: "Create board", exact: true })
      .click();
    await page.getByLabel("Board name", { exact: true }).fill("Second project");
    await page
      .getByRole("button", { name: "Save changes", exact: true })
      .click();
    assert.equal(await page.locator(".list").count(), 3);
    assert.equal(await page.locator(".card").count(), 0);
    await page.locator("#add-list").click();
    await page.getByLabel("List name", { exact: true }).fill("Release");
    await page
      .getByRole("button", { name: "Save changes", exact: true })
      .click();
    assert.equal(await page.locator(".list").count(), 4);
    await page
      .getByRole("button", { name: "Add card to Release", exact: true })
      .click();
    await page
      .getByLabel("Card title", { exact: true })
      .fill("<img src=x onerror=alert(1)>");
    await page
      .getByRole("button", { name: "Save changes", exact: true })
      .click();
    assert.equal(await page.locator(".card img").count(), 0);
    await page.locator(".board-link").first().click();
    await page.locator("#summary-button").click();
    await page
      .getByRole("heading", { name: "Where things stand", exact: true })
      .waitFor();
    await page.screenshot({ path: "test-results/brief.png", fullPage: true });
    await page.locator("#brief [data-close]").click();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: "test-results/mobile.png", fullPage: true });
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    );
    await page.setViewportSize({ width: 1440, height: 1000 });
    console.log(
      "PASS: browser CRUD, refresh, drag/drop, filters, checklist, move selector, undo, export/import, board/list creation, XSS-safe rendering, responsive layout.",
    );
    if (process.env.TEST_AI === "1") {
      await page.locator("#summary-button").click();
      await page.locator("#generate-ai").click();
      await page.waitForFunction(
        () => !document.querySelector("#generate-ai").disabled,
        {},
        { timeout: 480000 },
      );
      const status = await page.locator("#ai-status").innerText();
      console.log("AI status:", status);
      assert.ok(
        await page.locator("#ai-output").isVisible(),
        "AI summary did not complete: " + status,
      );
      console.log("AI summary:", await page.locator("#ai-output").innerText());
      await page.screenshot({
        path: "test-results/ai-summary.png",
        fullPage: true,
      });
    }
    assert.deepEqual(errors, []);
    console.log("PASS: no uncaught browser exceptions.");
  } finally {
    await browser.close();
    server?.kill();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
