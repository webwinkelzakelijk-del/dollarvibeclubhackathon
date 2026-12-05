// Arrival flow (terrace mall, engine=3d): a first visit to / lands OUTSIDE the dome's entrance;
// "Enter the mall" opens the doors and glides inside; returning visitors and /p/<slug> links go straight in.
// Env: BASE_URL, ROOM_SLUG (optional, for the share-link check). Runs on the 3D projects only (ENGINES=3d).
import { test, expect } from "@playwright/test";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ART = path.join(path.dirname(fileURLToPath(import.meta.url)), "artifacts");
const SLUG = process.env.ROOM_SLUG;

test.beforeEach(async ({ page }, info) => {
  test.skip((info.project.metadata?.engine ?? "2d") === "2d", "the entrance exists in the 3D mall only");
  await page.addInitScript(() => {
    try {
      localStorage.setItem("vt_engine", "3d");
      document.cookie = "vt_engine=3d; path=/";
      localStorage.removeItem("vt_layout");
    } catch {}
  });
});

test("first visit lands outside -> Enter the mall -> inside; the next visit starts inside", async ({ page }, info) => {
  const shot = (n) => page.screenshot({ path: path.join(ART, `${info.project.name}-arrival-${n}.png`) });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const enter = page.getByRole("button", { name: /enter the mall/i });
  await expect(enter, "first visit: the Enter the mall button").toBeVisible({ timeout: 90_000 });
  // the HUD stays minimal outside: no tools rail
  await expect(page.locator(".vt-world.is-arrival")).toHaveCount(1);
  await expect(page.getByRole("button", { name: /exit to entrance/i })).toHaveCount(0);
  await page.waitForTimeout(1500);
  await shot("1-outside");

  await enter.click();
  await expect(enter, "the button leaves once the visitor is inside").toBeHidden({ timeout: 10_000 });
  await expect(page.locator(".vt-world.is-arrival"), "arrival HUD gone").toHaveCount(0, { timeout: 10_000 });
  const exit = page.getByRole("button", { name: /exit to entrance/i });
  await expect(exit, "tools rail: Exit to entrance").toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("vt_arrived"))).toBe("1");
  await page.waitForTimeout(800);
  await shot("2-inside");

  // back out through the gate, and in again
  await exit.click();
  await expect(enter, "Exit to entrance lands outside again").toBeVisible({ timeout: 10_000 });
  await enter.click();
  await expect(exit).toBeVisible({ timeout: 10_000 });

  // returning visitor: straight inside
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => document.querySelector(".vt-world.engine-3d-ready"), null, { timeout: 60_000 });
  await expect(page.getByRole("button", { name: /exit to entrance/i }), "returning visitor starts inside").toBeVisible({ timeout: 60_000 });
  await expect(enter).toHaveCount(0);
});

test("a /p/<slug> share link skips the arrival", async ({ page }) => {
  test.skip(!SLUG, "ROOM_SLUG not set");
  await page.goto(`/p/${encodeURIComponent(SLUG)}`, { waitUntil: "domcontentloaded" });
  await expect(page.locator('[role="dialog"][aria-label*="profile" i]').first(), "profile open").toBeVisible();
  await page.waitForFunction(() => document.querySelector(".vt-world.engine-3d-ready"), null, { timeout: 60_000 });
  // give the entrance time to load: it must not pull the visitor outside
  await expect(page.getByRole("button", { name: /exit to entrance/i }).or(page.getByRole("button", { name: /close profile/i })).first()).toBeVisible({ timeout: 60_000 });
  await page.waitForTimeout(4000);
  await expect(page.getByRole("button", { name: /enter the mall/i })).toHaveCount(0);
  await expect(page.locator(".vt-world.is-arrival")).toHaveCount(0);
});
