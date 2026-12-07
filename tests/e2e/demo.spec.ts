/**
 * Simulated full-functionality demo (demo mode, no credentials): demo
 * account with simulated sync, simulated music-service export and
 * idempotent re-export, simulated admin actions, and reset. Outside
 * Settings the only demo labelling is the header's "Demo" badge, which
 * leads to Settings, where the simulated services are listed and badged.
 */
import { test, expect, type Page } from "@playwright/test";

/** Visible text of the page outside the header badge. */
async function pageCopy(page: Page): Promise<string> {
  return page.evaluate(() => {
    const clone = document.body.cloneNode(true) as HTMLElement;
    clone.querySelector('[data-testid="mode-badge"]')?.remove();
    clone.querySelectorAll("script, style, template").forEach((e) => e.remove());
    const titles = [...clone.querySelectorAll("[title], [aria-label], [placeholder]")].map((e) => [e.getAttribute("title"), e.getAttribute("aria-label"), e.getAttribute("placeholder")].join(" "));
    return `${clone.innerText ?? clone.textContent} ${titles.join(" ")}`;
  });
}

const SHOTS = "test-results/demo";

test("simulated demo: account, export, re-export, admin and reset", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));

  // Mode badge leads to the demo section of Settings.
  await page.goto("/");
  await expect(page.getByTestId("mode-badge")).toHaveText("Demo");
  await page.getByTestId("mode-badge").click();
  await expect(page).toHaveURL(/\/settings#demo$/);
  await expect(page.getByTestId("demo-steps")).toBeVisible();
  await expect(page.locator('[data-step="account"]')).toHaveAttribute("data-done", "false");

  // Demo account: two-step simulated magic link, collection import, then synced changes.
  await page.goto("/auth");
  await page.getByLabel("Display name").fill("Test Digger");
  await page.getByTestId("sim-signin").click();
  await page.getByTestId("sim-signin-link").click();
  await expect(page.getByTestId("sim-account")).toContainText("Test Digger");

  await page.goto("/");
  await page.getByTestId("crate-inspect").click();
  await page.getByTestId("inspector").getByTestId("save-release").click();
  await expect(page.getByTestId("inspector").getByTestId("save-release")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("inspector").getByTestId("release-save-status")).toHaveAttribute("data-saving", "false");
  await page.goto("/collection");
  await expect(page.getByText(/synced to your account in this browser/)).toBeVisible();
  await page.goto("/auth");
  await expect(page.getByTestId("sim-sync")).toContainText(/[1-9]\d* changes synced/);

  // Settings: the real Spotify card stays honestly unavailable; the simulated service is separate.
  await page.goto("/settings");
  await expect(page.getByRole("button", { name: "Connect Spotify" })).toBeDisabled();
  await expect(page.getByTestId("integration-status").locator('[data-state="simulated"]')).toHaveCount(1);
  await expect(page.getByTestId("simulated-badge").first()).toBeVisible();
  await page.getByTestId("sim-music-connect").click();
  await expect(page.getByTestId("sim-consent")).toBeVisible();
  await page.getByTestId("sim-consent-allow").click();
  await expect(page.getByTestId("sim-music-status")).toContainText("Test Digger");

  // Export this week's crate.
  await page.goto("/");
  await page.getByTestId("sim-export-open").click();
  const dialog = page.getByTestId("sim-export");
  await dialog.getByTestId("sim-export-run").click();
  const report = dialog.getByTestId("sim-export-report");
  await expect(report).toHaveAttribute("data-status", "created");
  await expect(report).toContainText(/Playlist created with \d+ tracks/);
  await expect(report).toContainText(/need review/);
  await page.screenshot({ path: `${SHOTS}/export.png` });

  // Re-export: idempotent.
  await dialog.getByTestId("sim-export-run").click();
  await expect(report).toHaveAttribute("data-status", "already_exported");
  await dialog.getByTestId("sim-export-close").click();

  // Edit in the "service", then re-export: never overwritten.
  await page.goto("/settings");
  const playlists = page.getByTestId("sim-playlists");
  await expect(playlists.locator(":scope > li")).toHaveCount(1);
  await playlists.getByRole("button", { name: "Simulate an edit" }).click();
  await expect(playlists).toContainText("edited in the service");
  await page.goto("/");
  await page.getByTestId("sim-export-open").click();
  await page.getByTestId("sim-export-run").click();
  await expect(page.getByTestId("sim-export-report")).toHaveAttribute("data-status", "manually_modified");
  await page.getByTestId("sim-export-close").click();

  // Admin: review decision, source toggle + ingestion run, republish.
  await page.goto("/admin?tab=review");
  const firstReview = page.locator('[data-testid^="sim-review-"]').first();
  await firstReview.getByRole("button", { name: "Dismiss" }).click();
  await expect(firstReview).toHaveAttribute("data-decision", "dismissed");

  await page.goto("/admin?tab=runs");
  await page.getByTestId("sim-ingest-run").click();
  const result = page.getByTestId("sim-ingest-result");
  await expect(result).toBeVisible({ timeout: 30_000 });
  const before = Number((await result.textContent())!.match(/(\d+) items/)![1]);

  await page.goto("/admin?tab=sources");
  const toggle = page.locator('[data-testid^="sim-source-toggle-"]', { hasText: "Disable" }).first();
  await toggle.click();
  await expect(page.getByText("changed in this browser")).toHaveCount(1);
  await page.goto("/admin?tab=runs");
  await page.getByTestId("sim-ingest-run").click();
  await expect(result).toBeVisible({ timeout: 30_000 });
  await expect(result).toContainText(/disabled/i);
  const after = Number((await result.textContent())!.match(/(\d+) items/)![1]);
  expect(after).toBeLessThan(before);

  await page.goto("/admin?tab=publishing");
  await expect(page.getByTestId("sim-publish-version")).toHaveText("v1");
  await page.getByTestId("sim-publish-run").click();
  await expect(page.getByTestId("sim-publish-version")).toHaveText("v2");

  // Guide shows progress; reset clears everything.
  await page.goto("/demo"); // the old guide address leads to Settings
  await expect(page).toHaveURL(/\/settings#demo$/);
  for (const step of ["account", "connect", "export", "reexport", "review", "ingest", "publish", "save"]) await expect(page.locator(`[data-step="${step}"]`)).toHaveAttribute("data-done", "true");
  await page.screenshot({ path: `${SHOTS}/guide.png`, fullPage: true });
  await page.getByTestId("demo-reset").click();
  await expect(page.getByText("Demo reset.")).toBeVisible();
  await expect(page.locator('[data-done="true"]')).toHaveCount(0);
  await page.reload();
  await expect(page.locator('[data-done="true"]')).toHaveCount(0);
  await page.goto("/auth");
  await expect(page.getByTestId("sim-signin")).toBeVisible();

  expect(errors).toEqual([]);
});

test("outside Settings, the header's Demo badge is the only demo labelling", async ({ page }) => {
  const banned = /\b(demo|demonstration|simulated?|simulation|fictional)\b|published crates are never altered/i;
  // Open the export dialog and an inspector too, so their copy is checked.
  for (const path of ["/", "/archive", "/crates/2026-W48", "/turntable", "/collection", "/auth", "/admin", "/admin?tab=runs", "/admin?tab=sources", "/admin?tab=publishing", "/admin?tab=matching", "/admin?tab=health"]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    expect(await pageCopy(page), path).not.toMatch(banned);
  }
  await page.goto("/");
  await page.getByTestId("crate-inspect").click();
  expect(await pageCopy(page), "inspector").not.toMatch(banned);
  await page.getByTestId("inspector-close").click();
  await page.getByTestId("sim-export-open").click();
  expect(await pageCopy(page), "export dialog").not.toMatch(banned);
  // Settings keeps the full details.
  await page.goto("/settings");
  await expect(page.getByTestId("demo-section")).toContainText("fictional");
  await expect(page.getByTestId("demo-section")).toContainText("simulated");
});

test("simulated demo API is unavailable for anything but the fixture run", async ({ request }) => {
  const bad = await request.post("/api/demo/ingest", { data: { persist: true } });
  expect(bad.status()).toBe(400);
});
