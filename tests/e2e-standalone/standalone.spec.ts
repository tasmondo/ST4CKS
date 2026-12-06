/**
 * Standalone demo build (dist/standalone, `npm run demo:standalone`), served
 * as static files with no server routes. Checks every view loads without
 * errors, playback, and the simulated flows, including "Run ingestion",
 * which runs the real pipeline in the browser.
 */
import { test, expect, type Page } from "@playwright/test";

const errorsOf = (page: Page) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  return errors;
};
const go = async (page: Page, hash: string) => {
  await page.evaluate((h) => (window.location.hash = h), hash);
  await page.waitForTimeout(150);
};

test("every view renders from static files", async ({ page }) => {
  const errors = errorsOf(page);
  await page.goto("/");
  await expect(page.getByTestId("week-label")).toBeVisible();
  await expect(page.getByTestId("mode-badge")).toHaveText(/demo/i);
  for (const [hash, check] of [
    ["archive", "archive-list"],
    ["crate-2026-W48", "week-label"],
    ["turntable", null],
    ["collection", null],
    ["preferences", "integration-status"],
    ["account", "sim-signin"],
    ["admin-sources", "admin-sources"],
    ["admin-runs", "sim-ingest"],
    ["admin-review", "admin-review"],
    ["admin-duplicates", "admin-duplicates"],
    ["admin-matching", "admin-matching"],
    ["admin-publishing-2026-W48", "sim-publish"],
    ["admin-health", "admin-health"],
    ["demo-guide", "standalone-note"],
  ] as const) {
    await go(page, hash);
    if (check) await expect(page.getByTestId(check), hash).toBeVisible();
    await expect(page.locator("main h1").first(), hash).toBeVisible();
  }
  // Header navigation uses hash links.
  await page.getByRole("navigation", { name: "Primary" }).first().getByRole("link", { name: "Archive" }).click();
  await expect(page).toHaveURL(/#archive$/);
  await page.getByTestId("archive-list").getByRole("link").nth(1).click();
  await expect(page).toHaveURL(/#crate-2026-W\d\d$/);
  expect(errors).toEqual([]);
});

test("playback, save, simulated account, export and in-browser ingestion", async ({ page }) => {
  const errors = errorsOf(page);
  await page.goto("/");
  // Find a playable record and play it.
  for (let i = 0; i < 40; i++) {
    await page.getByTestId("crate-inspect").click();
    if ((await page.getByTestId("inspector").locator('[data-testid^="play-"]').count()) > 0) break;
    await page.getByTestId("inspector-close").click();
    await page.getByTestId("crate-next").click();
  }
  await page.getByTestId("inspector").getByTestId("save-release").click();
  await expect(page.getByTestId("inspector").getByTestId("save-release")).toHaveAttribute("aria-pressed", "true");
  await page.getByTestId("inspector").locator('[data-testid^="play-"]').first().click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __CR4TES_DECK__?: { velocity: number } }).__CR4TES_DECK__?.velocity ?? 0), { timeout: 15_000 }).toBeGreaterThan(100);

  await go(page, "account");
  await page.getByTestId("sim-signin").click();
  await page.getByTestId("sim-signin-link").click();
  await expect(page.getByTestId("sim-account")).toBeVisible();

  await go(page, "preferences");
  await page.getByTestId("sim-music-connect").click();
  await page.getByTestId("sim-consent-allow").click();
  await go(page, "discover");
  await page.getByTestId("sim-export-open").click();
  await page.getByTestId("sim-export-run").click();
  await expect(page.getByTestId("sim-export-report")).toHaveAttribute("data-status", "created");
  await page.getByRole("link", { name: "View it in the simulated library" }).click();
  await expect(page).toHaveURL(/#preferences$/);
  await expect(page.getByTestId("sim-playlists")).toBeVisible();

  await go(page, "admin-runs");
  await page.getByTestId("sim-ingest-run").click();
  const result = page.getByTestId("sim-ingest-result");
  await expect(result).toBeVisible({ timeout: 30_000 });
  await expect(result).toContainText(/\d+ items from \d+ sources/);
  await expect(page.getByTestId("sim-ingest")).toContainText("nothing is saved.");

  await go(page, "demo-guide");
  for (const step of ["save", "account", "connect", "export", "ingest"]) await expect(page.locator(`[data-step="${step}"]`)).toHaveAttribute("data-done", "true");
  expect(errors).toEqual([]);
});
