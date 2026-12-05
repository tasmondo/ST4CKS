import type { Page } from "@playwright/test";

export type DeckProbe = { platterAngle: number; armAngle: number; lift: number; velocity: number; motorOn: boolean };

export const deck = (page: Page) => page.evaluate(() => window.__CR4TES_DECK__ as DeckProbe);

/** Seconds displayed by the deck position readout (m:ss). */
export async function shownPosition(page: Page): Promise<number> {
  const t = (await page.getByTestId("deck-position").textContent()) ?? "0:00";
  const [m, s] = t.split(":").map(Number);
  return (m ?? 0) * 60 + (s ?? 0);
}

/** Read the current rotation (deg) applied to the platter/vinyl layers. */
export const layerRotation = (page: Page, testId: string) =>
  page.evaluate((id) => {
    const el = document.querySelector(`[data-testid="${id}"]`)?.closest(".rot") ?? document.querySelector(`[data-testid="${id}"] .rot`) ?? document.querySelector(".rot");
    const m = /rotate\(([-\d.]+)deg\)/.exec((el as HTMLElement | null)?.style.transform ?? "");
    return m ? Number(m[1]) : NaN;
  }, testId);

/** Browse the open crate until the inspected record has a playable demonstration track. */
export async function inspectFirstPlayable(page: Page): Promise<number> {
  for (let i = 0; i < 40; i++) {
    await page.getByTestId("crate-inspect").click();
    const dialog = page.getByTestId("inspector");
    await dialog.waitFor({ state: "visible" });
    if ((await dialog.locator('[data-testid^="play-"]').count()) > 0) return Number(await page.getByTestId("crate").getAttribute("data-active-index"));
    await page.getByTestId("inspector-close").click();
    await page.getByTestId("crate-next").click();
  }
  throw new Error("No playable record found in crate");
}

/** Set a React-controlled range input. */
export async function setRange(page: Page, testId: string, value: number) {
  await page.getByTestId(testId).evaluate((el, v) => {
    const input = el as HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    setter.call(input, String(v));
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }, value);
}
