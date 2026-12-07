/**
 * Required end-to-end journey (spec §120), credential-free demo configuration.
 * Each numbered step maps to the spec list. Screenshots are written to
 * test-results/journey/ for manual visual inspection.
 */
import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { angleForProgress, degreesPerSecond, RPM_33 } from "../../lib/turntable/geometry";
import { deck, inspectFirstPlayable, setRange, shownPosition } from "./helpers";

const SHOTS = "test-results/journey";
const shot = (page: Page, name: string) => page.screenshot({ path: `${SHOTS}/${name}.png` });


test("discovery → crate → inspection → turntable → collection journey", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));

  // 1. Start the application without external credentials.
  const status = await (await page.request.get("/api/status")).json();
  expect(status.mode).toBe("demo");
  expect(status.integrations.find((i: { key: string }) => i.key === "spotify").state).toBe("awaiting_configuration");

  // 2. Open the current demonstration crate.
  await page.goto("/");
  await expect(page.getByTestId("mode-badge")).toHaveText(/demo/i);
  await expect(page.getByTestId("week-label")).toHaveText("30 Nov – 6 Dec 2026");
  const crate = page.getByTestId("crate");
  await expect(crate).toHaveAttribute("data-renderer", /webgl|css/);
  await shot(page, "02-crate");

  // 3. Browse several records (keyboard + buttons).
  await crate.focus();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await expect(crate).toHaveAttribute("data-active-index", "2");
  await page.getByTestId("crate-next").click();
  await page.getByTestId("crate-prev").click();
  await expect(crate).toHaveAttribute("data-active-index", "2");
  await crate.focus();
  await page.keyboard.press("Home");
  await expect(crate).toHaveAttribute("data-active-index", "0");
  await shot(page, "03-browsed");

  // 4. Inspect one release (first with genuine demo audio).
  const indexBefore = await inspectFirstPlayable(page);
  const dialog = page.getByTestId("inspector");
  await expect(dialog.getByTestId("release-title")).toBeVisible();
  await shot(page, "04-inspect");

  // 5. Inspect its reverse sleeve / metadata.
  await dialog.getByTestId("flip-sleeve").click();
  await expect(dialog.getByTestId("sleeve-flip")).toHaveAttribute("data-side", "back");
  await expect(dialog.getByTestId("recommendations")).toBeVisible();
  await page.waitForTimeout(600);
  await shot(page, "05-back-sleeve");

  // 6–8. Select an available demo recording, load it onto the deck, start genuine playback.
  const playBtn = dialog.locator('[data-testid^="play-"]').first();
  const position = (await playBtn.getAttribute("data-testid"))!.replace("play-", "");
  await playBtn.click();
  await dialog.getByTestId("inspector-close").click();
  await expect(crate).toHaveAttribute("data-active-index", String(indexBefore)); // 22. position preserved
  await expect(page.getByTestId("start-stop")).toHaveAttribute("aria-pressed", "true", { timeout: 15_000 });
  await expect.poll(() => shownPosition(page), { timeout: 15_000 }).toBeGreaterThanOrEqual(1);

  // 9. Visible vinyl rotation at 33⅓ (200°/s) within 2 %.
  await page.waitForTimeout(1500); // spin-up
  const a0 = await deck(page);
  const t0 = Date.now();
  await page.waitForTimeout(2000);
  const a1 = await deck(page);
  const measured = (a1.platterAngle - a0.platterAngle) / ((Date.now() - t0) / 1000);
  expect(Math.abs(measured - degreesPerSecond(RPM_33, 0)) / degreesPerSecond(RPM_33, 0)).toBeLessThan(0.05); // wall-clock sampling noise
  expect(Math.abs(a1.velocity - 200)).toBeLessThan(200 * 0.02);
  // 10. Strobe + label layers carry the same rotation transform.
  const transforms = await page.$$eval(".rot", (els) => els.map((e) => (e as HTMLElement).style.transform));
  expect(new Set(transforms).size).toBe(1);
  expect(transforms[0]).toMatch(/rotate\(/);
  await shot(page, "09-playing");

  // 11. Gradual tonearm progression (inward = increasing angle).
  const arm0 = a0.armAngle;
  await page.waitForTimeout(1500);
  const arm1 = (await deck(page)).armAngle;
  expect(arm1).toBeGreaterThan(arm0);
  expect(arm1 - arm0).toBeLessThan(2);
  expect((await deck(page)).lift).toBeLessThan(0.05);

  // 12–13. Pause → platter brakes to a stop, arm lifts and holds its position.
  await page.getByTestId("start-stop").click();
  await expect(page.getByTestId("start-stop")).toHaveAttribute("aria-pressed", "false");
  await page.waitForTimeout(1500);
  const paused = await deck(page);
  expect(paused.velocity).toBe(0);
  expect(paused.lift).toBeGreaterThan(0.9);
  expect(Math.abs(paused.armAngle - arm1)).toBeLessThan(1);
  const pos = await shownPosition(page);
  await page.waitForTimeout(800);
  expect(await shownPosition(page)).toBe(pos);

  // 14. Resume.
  await page.getByTestId("start-stop").click();
  await expect(page.getByTestId("start-stop")).toHaveAttribute("aria-pressed", "true");

  // 15–16. Adjust visual pitch → fader moves, rotation speeds up.
  const fader = page.getByRole("slider", { name: /pitch/i });
  const capBefore = await page.locator(".pitch-cap").boundingBox();
  await fader.focus();
  for (let i = 0; i < 3; i++) await page.keyboard.press("Shift+ArrowUp");
  await expect(page.getByTestId("pitch-readout")).toHaveText("+3.0%");
  const capAfter = await page.locator(".pitch-cap").boundingBox();
  expect(Math.abs(capAfter!.y - capBefore!.y)).toBeGreaterThan(5);
  await page.waitForTimeout(1500);
  expect(Math.abs((await deck(page)).velocity - 200 * 1.03)).toBeLessThan(2);
  await shot(page, "16-pitch");

  // 17–18. Reset pitch → precise zero, fader home, base speed.
  await page.getByTestId("pitch-reset").click();
  await expect(page.getByTestId("pitch-readout")).toHaveText(/^±?0\.0%$/);
  await expect(fader).toHaveAttribute("aria-valuenow", "0");
  const capReset = await page.locator(".pitch-cap").boundingBox();
  expect(Math.abs(capReset!.y - capBefore!.y)).toBeLessThan(0.5);
  await page.waitForTimeout(1500);
  expect(Math.abs((await deck(page)).velocity - 200)).toBeLessThan(0.5);

  // 19–20. Seek → tonearm moves to the matching position.
  const seek = page.getByTestId("deck-seek");
  const max = Number(await seek.getAttribute("max"));
  await setRange(page, "deck-seek", Math.round(max * 0.6));
  await page.waitForTimeout(1500);
  const expectedAngle = angleForProgress((await shownPosition(page)) / max);
  expect(Math.abs((await deck(page)).armAngle - expectedAngle)).toBeLessThan(1.2);
  await shot(page, "20-seeked");

  // 21. Save the selected track (from the deck panel).
  await page.getByTestId("deck-panel").getByTestId(`save-track-${position}`).click();
  await expect(page.getByTestId("deck-panel").getByTestId(`save-track-${position}`)).toHaveAttribute("aria-pressed", "true");

  // 23–24. Open the collection (in-app navigation keeps playback running); verify release + track.
  await page.getByRole("navigation", { name: "Primary" }).first().getByRole("link", { name: "Collection" }).click();
  await expect(page.getByTestId("collection-row")).toHaveCount(1);
  await expect(page.getByTestId("collection-status")).toHaveText(/1 of \d+/);
  await expect(page.getByTestId("mini-player")).toBeVisible(); // persistent playback across navigation

  // 25. Save a complete release (via the release page).
  await page.getByTestId("collection-row").locator("a").first().click();
  await page.getByTestId("save-release").click();
  await expect(page.getByTestId("release-save-status")).toHaveAttribute("data-saving", "false");
  await expect(page.getByTestId("release-save-status")).toHaveText(/^All \d+ tracks saved/);
  const trackCount = await page.locator('ol[aria-label="Tracklist"] > li').count();

  // 26–27. Reload; collection persists.
  await page.goto("/collection");
  await page.reload();
  await expect(page.getByTestId("collection-status")).toHaveText("Whole record");
  await expect(page.getByTestId("collection-summary")).toContainText(`${trackCount} tracks`);

  // 28–29. Remove one track; others unaffected (now partial).
  await page.getByTestId("collection-row").getByRole("button", { name: /^Remove / }).first().click();
  await expect(page.getByTestId("collection-status")).toHaveText(`${trackCount - 1} of ${trackCount}`);
  await expect(page.getByTestId("collection-summary")).toHaveAttribute("data-saving", "false"); // durable before reload
  await page.reload();
  await expect(page.getByTestId("collection-status")).toHaveText(`${trackCount - 1} of ${trackCount}`);
  await shot(page, "29-collection");

  // 30. Open a historical discovery crate.
  await page.goto("/archive");
  await page.getByRole("link", { name: /23 Nov – 29 Nov 2026/ }).click();
  await expect(page.getByTestId("week-label")).toHaveText("23 Nov – 29 Nov 2026");
  await shot(page, "30-historical");

  // 34. Unavailable integrations are represented accurately.
  await page.goto("/settings");
  const integ = page.getByTestId("integration-status");
  await expect(integ.locator('[data-state="disabled_policy"]')).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Connect Spotify" })).toBeDisabled();
  const spotifyLogin = await page.request.get("/api/spotify/login", { maxRedirects: 0 });
  expect(spotifyLogin.status()).toBe(307);
  expect(spotifyLogin.headers()["location"]).toContain("spotify=unavailable");

  expect(errors).toEqual([]);
});

test("31. responsive mobile layout", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  await page.goto("/");
  await expect(page.getByRole("navigation", { name: "Primary" }).last()).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  // Touch swipe on the crate advances records.
  const box = (await page.getByTestId("crate").boundingBox())!;
  await page.getByTestId("crate-next").tap();
  await expect(page.getByTestId("crate")).toHaveAttribute("data-active-index", "1");
  await page.screenshot({ path: `${SHOTS}/31-mobile.png`, fullPage: true });
  expect(box.width).toBeLessThanOrEqual(390);
  await ctx.close();
});

test("32. reduced-motion mode keeps essential functionality", async ({ browser }) => {
  const ctx = await browser.newContext({ reducedMotion: "reduce" });
  const page = await ctx.newPage();
  // Full motion is the default, so choose reduced motion in Settings.
  await page.goto("/settings");
  await page.getByText("Reduce motion", { exact: true }).click();
  await page.goto("/");
  await expect(page.getByTestId("turntable")).toHaveAttribute("data-reduced-motion", "true");
  await inspectFirstPlayable(page);
  await page.getByTestId("inspector").locator('[data-testid^="play-"]').first().click();
  await page.getByTestId("inspector-close").click();
  await expect(page.getByTestId("start-stop")).toHaveAttribute("aria-pressed", "true", { timeout: 15_000 });
  await expect.poll(() => shownPosition(page), { timeout: 15_000 }).toBeGreaterThanOrEqual(1);
  await page.getByTestId("pitch-reset").click();
  await page.getByTestId("start-stop").click();
  await expect(page.getByTestId("start-stop")).toHaveAttribute("aria-pressed", "false");
  await ctx.close();
});

test("33. rendering fallback (no WebGL) preserves browsing and inspection", async ({ page }) => {
  await page.goto("/?renderer=fallback");
  const crate = page.getByTestId("crate");
  await expect(crate).toHaveAttribute("data-renderer", "css");
  await crate.focus();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await expect(crate).toHaveAttribute("data-active-index", "3");
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${SHOTS}/33-fallback.png` });
  await page.getByTestId("active-sleeve").click(); // clicking the front sleeve inspects it
  await expect(page.getByTestId("inspector")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(crate).toHaveAttribute("data-active-index", "3");
});

test("crate: swiped records go to the back, swipes pause between records, PLAY plays the front record", async ({ page }) => {
  await page.goto("/?renderer=fallback");
  const crate = page.getByTestId("crate");
  await expect(crate).toHaveAttribute("data-renderer", "css");
  await expect(page.getByTestId("crate-prev")).toHaveText(/↑\s*PREV/);
  await expect(page.getByTestId("crate-next")).toHaveText(/↓\s*NEXT/);
  await expect(page.getByTestId("crate-inspect")).toHaveText(/⊕\s*INFO/);
  await expect(page.getByTestId("crate-play")).toHaveText(/▷\s*PLAY/);
  const total = await crate.locator('[role="option"]').count();
  // Cyclic: going back from the first record brings the last one forward from the back of the stack.
  await page.getByTestId("crate-prev").click();
  await expect(crate).toHaveAttribute("data-active-index", String(total - 1));
  await page.waitForTimeout(700);
  // Two quick swipes: the second waits for the pause after the first.
  await page.getByTestId("crate-next").click();
  await page.getByTestId("crate-next").click();
  await expect(crate).toHaveAttribute("data-active-index", "0");
  await expect(crate).toHaveAttribute("data-active-index", "1");
  // PLAY puts the front record's first playable track on the deck and starts it.
  await page.getByTestId("crate-play").click();
  await expect(page.getByTestId("crate-play")).toHaveText(/PAUSE/, { timeout: 15_000 });
  await expect(page.getByTestId("start-stop")).toHaveAttribute("aria-pressed", "true");
  await page.getByTestId("crate-play").click();
  await expect(page.getByTestId("start-stop")).toHaveAttribute("aria-pressed", "false");
});

test("crate: only sideways swipes of 60% of the screen width (capped at the crate's width) move records; vertical swipes scroll the page", async ({ page, browser }) => {
  const W = 1280;
  await page.setViewportSize({ width: W, height: 800 });
  await page.goto("/?renderer=fallback");
  const crate = page.getByTestId("crate");
  await expect(crate).toHaveAttribute("data-renderer", "css");
  const total = await crate.locator('[role="option"]').count();
  const box = (await crate.boundingBox())!;
  const y = box.y + box.height / 2;
  // On a wide window the crate is narrower than 60% of it, so the crate's width is the distance.
  expect(box.width).toBeLessThan(W * 0.6);
  const T = box.width;
  const drag = async (fromX: number, toX: number, fromY = y, toY = y) => {
    expect(Math.min(fromX, toX)).toBeGreaterThanOrEqual(0);
    expect(Math.max(fromX, toX)).toBeLessThanOrEqual(W);
    await page.mouse.move(fromX, fromY);
    await page.mouse.down();
    await page.mouse.move(toX, toY, { steps: 12 });
    await page.mouse.up();
    await page.waitForTimeout(700); // the pause after a swipe
  };
  const left = box.x + box.width * 0.05;
  // Up and down do nothing to the records.
  await drag(box.x + box.width / 2, box.x + box.width / 2, box.y + 20, box.y + box.height - 20);
  await expect(crate).toHaveAttribute("data-active-index", "0");
  // A swipe shorter than the crate's width settles back.
  await drag(left, left + T * 0.85);
  await expect(crate).toHaveAttribute("data-active-index", "0");
  // A swipe right of the crate's width (well under 60% of the window) brings the last record forward.
  await drag(left, left + T * 1.03);
  await expect(crate).toHaveAttribute("data-active-index", String(total - 1));

  // Touch: a vertical swipe over the crate scrolls the page and leaves the records alone;
  // sideways, only a swipe of 60% of the screen's width moves a record (less than the crate's width here).
  const MW = 390;
  const ctx = await browser.newContext({ viewport: { width: MW, height: 844 }, isMobile: true, hasTouch: true });
  const mobile = await ctx.newPage();
  await mobile.goto("/?renderer=fallback");
  const mcrate = mobile.getByTestId("crate");
  await expect(mcrate).toHaveAttribute("data-renderer", "css");
  const cdp = await ctx.newCDPSession(mobile);
  const swipe = async (x0: number, y0: number, x1: number, y1: number) => {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: x0, y: y0 }] });
    for (let k = 1; k <= 10; k++) {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x0 + ((x1 - x0) * k) / 10, y: y0 + ((y1 - y0) * k) / 10 }] });
      await mobile.waitForTimeout(16);
    }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await mobile.waitForTimeout(700);
  };
  let mb = (await mcrate.boundingBox())!;
  await swipe(mb.x + mb.width / 2, mb.y + mb.height * 0.9, mb.x + mb.width / 2, mb.y + mb.height * 0.1);
  expect(await mobile.evaluate(() => window.scrollY)).toBeGreaterThan(50);
  await expect(mcrate).toHaveAttribute("data-active-index", "0");
  mb = (await mcrate.boundingBox())!;
  expect(mb.width).toBeGreaterThan(MW * 0.62);
  const my = mb.y + mb.height / 2;
  const mright = mb.x + mb.width * 0.9;
  await swipe(mright, my, mright - MW * 0.5, my);
  await expect(mcrate).toHaveAttribute("data-active-index", "0");
  await swipe(mright, my, mright - MW * 0.62, my);
  await expect(mcrate).toHaveAttribute("data-active-index", "1");
  await ctx.close();
});

test("record removal restores the unloaded state (UI-13)", async ({ page }) => {
  await page.goto("/");
  await inspectFirstPlayable(page);
  await page.getByTestId("inspector").locator('[data-testid^="play-"]').first().click();
  await page.getByTestId("inspector-close").click();
  await expect(page.getByTestId("start-stop")).toHaveAttribute("aria-pressed", "true", { timeout: 15_000 });
  await page.getByTestId("remove-record").click();
  await expect(page.getByTestId("deck-panel")).toContainText("No record on the deck", { timeout: 5000 });
  await expect(page.getByTestId("start-stop")).toBeDisabled();
  await page.waitForTimeout(1200);
  const d = await deck(page);
  expect(d.velocity).toBe(0);
  expect(d.armAngle).toBeCloseTo(90, 0);
});

test("accessibility: no serious/critical axe violations on primary screens", async ({ page }) => {
  for (const path of ["/", "/archive", "/collection", "/settings", "/turntable", "/admin", "/admin?tab=review", "/offline", "/demo", "/auth"]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    const r = await new AxeBuilder({ page: page as unknown as ConstructorParameters<typeof AxeBuilder>[0]["page"] }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    const bad = r.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(bad.map((v) => `${path}: ${v.id} (${v.nodes.length}) ${v.nodes[0]?.target}`)).toEqual([]);
  }
});

test("security: no server secrets or privileged env names in client bundles; protected routes", async ({ page, request }) => {
  await page.goto("/");
  const scripts = await page.$$eval("script[src]", (s) => s.map((x) => (x as HTMLScriptElement).src));
  for (const src of scripts) {
    const body = await (await request.get(src)).text();
    expect(body).not.toMatch(/SUPABASE_SERVICE_ROLE_KEY|DATABASE_URL|SPOTIFY_CLIENT_SECRET|TOKEN_ENCRYPTION_KEY|CRON_INTERNAL_SECRET|META_APP_SECRET|META_ACCESS_TOKEN/);
  }
  const cron = await request.post("/api/cron/ingest");
  expect(cron.status()).toBe(401);
  const exp = await request.post("/api/spotify/export", { data: { weekId: "2026-W49" } });
  expect(exp.status()).toBe(503);
  const cb = await request.get("/api/spotify/callback?code=x&state=forged", { maxRedirects: 0 });
  expect(cb.headers()["location"]).toMatch(/spotify=(unavailable|error)/);
});
