// Judge step 7: share link -> profile -> close -> map -> click room -> click mainframe -> profile.
// Terrace mall (3D default): map -> click store (camera flies to its STORE VIEW) -> Enter (door) -> inside ->
// mainframe -> profile. The share link opens in the store view with the profile on top.
// Env: BASE_URL, ROOM_SLUG (required), ROOM_NAME (optional, for stricter assertions).
import { test, expect } from "@playwright/test";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SLUG = process.env.ROOM_SLUG;
const NAME = process.env.ROOM_NAME || "";
const ART = path.join(path.dirname(fileURLToPath(import.meta.url)), "artifacts");

/** Let fonts load and camera / panel transitions finish before a screenshot. */
async function settle(page) {
  await page.evaluate(() => (document.fonts ? document.fonts.ready.then(() => true) : true)).catch(() => {});
  await page.waitForTimeout(1400);
}

/** Leave a focused room / store view (if any) and return to the whole world map. */
async function backToMap(page) {
  for (let i = 0; i < 4; i++) {
    const back = page.getByRole("button", { name: /world map|back to map|store front|back to mall/i }).first();
    if (!(await back.isVisible().catch(() => false))) break;
    await back.click().catch(() => {});
    await page.waitForTimeout(900);
    if (await back.isVisible().catch(() => false)) await page.keyboard.press("Escape");
  }
  await settle(page);
}

const profileDialog = (page) => page.locator('[role="dialog"][aria-label*="profile" i]').first();

test("share link -> profile -> map -> room -> mainframe -> profile", async ({ page }, info) => {
  test.skip(!SLUG, "ROOM_SLUG not set");
  const shot = (n) => page.screenshot({ path: path.join(ART, `${info.project.name}-${n}.png`) });
  // engines: "2d", "3d", "mall"; "terrace" = the 3D engine with the terrace mall layout; "holo" = the holographic
  // map world (components/world/holo), selected with the vt_world cookie (as ?world=holo does); "classic" = the
  // classic world even when holo is the default
  // "holo2d" = the holographic world's 2D fallback (features/holo/flat): vt_world=holo + the 2D engine
  const meta = info.project.metadata?.engine ?? "2d";
  const holo = meta === "holo" || meta === "holo2d";
  const layout = meta === "terrace" ? "mall" : null;
  const engine = meta === "holo2d" ? "2d" : holo ? "3d" : layout ? "3d" : meta;
  const is3d = engine !== "2d";
  {
    const u = new URL(info.project.use.baseURL ?? process.env.BASE_URL ?? "http://localhost:3000");
    await page.context().addCookies([{ name: "vt_world", value: holo ? "holo" : "classic", domain: u.hostname, path: "/" }]);
  }
  // the engine choice is persisted the same way the ?engine= / ?layout= links do it
  await page.addInitScript(
    ([e, l]) => {
      try {
        localStorage.setItem("vt_engine", e);
        document.cookie = `vt_engine=${e}; path=/`;
        if (l) localStorage.setItem("vt_layout", l);
        else localStorage.removeItem("vt_layout");
      } catch {}
    },
    [engine, layout],
  );
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));

  // 1. open the share link: the public profile is open, no sign-in needed
  await page.goto(`/p/${encodeURIComponent(SLUG)}`, { waitUntil: "domcontentloaded" });
  const dialog = profileDialog(page);
  await expect(dialog, "profile dialog visible on /p/<slug>").toBeVisible();
  if (NAME) await expect(dialog).toContainText(NAME);
  await settle(page);
  await shot("1-share-link-profile");

  // 2. close it: the map is visible and the URL is back to /
  const close = page.getByRole("button", { name: /close profile/i }).first();
  // the share link flies the camera in while the panel opens; retry the close until it sticks
  for (let i = 0; i < 4 && (await dialog.isVisible()); i++) {
    await close.click().catch(() => {});
    if (await dialog.waitFor({ state: "hidden", timeout: 2500 }).then(() => true, () => false)) break;
    await page.keyboard.press("Escape");
  }
  await expect(dialog, "profile closes").toBeHidden();
  await expect.poll(() => new URL(page.url()).pathname, { message: "URL back to / after closing" }).toBe("/");
  await expect(page.locator(".vt-viewport, [aria-label*='World map' i]").first(), "world map visible").toBeVisible();
  // if the camera is still inside the room, step back out to the world map first
  await backToMap(page);
  await shot("2-map");

  // 3. click the room on the map, then its mainframe hotspot
  const hotspot = page.locator(NAME ? `button[aria-label="Meet the owner of ${NAME.replace(/"/g, '\\"')}"]` : "button.vt-hotspot").first();
  {
    // 2D: the room tile; 3D: the room's overlay box (same cell box, the building is drawn by WebGL under it)
    if (is3d) await page.waitForFunction((h) => document.querySelector(h ? ".hw-root.is-ready" : ".vt-world.engine-3d-ready"), holo, { timeout: 30_000 });
    const roomTile = page.locator(is3d ? `.vt-tile-overlay[data-slug="${SLUG}"]` : `.vt-room[data-slug="${SLUG}"]`).first();
    const tile = (await roomTile.count()) ? roomTile : page.locator(`[data-slug="${SLUG}"]`).first();
    await expect(tile, "room tile rendered").toBeAttached();
    const vp = page.viewportSize();
    // Points on the room's floor diamond (512x512 canvas coords). Rooms in front can cover parts
    // of the floor with their props (isometric overlap), so try several until our room opens.
    const points = [[256, 384], [256, 450], [150, 384], [362, 384], [256, 320], [200, 420], [312, 420], [256, 290], [120, 360], [392, 360]];
    // pan (drag the map) until the room's floor is near the middle of the screen, like a visitor would
    for (let i = 0; i < 6; i++) {
      const box = await tile.boundingBox();
      if (!box) break;
      const fx = box.x + box.width / 2;
      const fy = box.y + box.height * 0.75;
      let dx = vp.width / 2 - fx;
      let dy = vp.height / 2 - fy;
      if (Math.abs(dx) < vp.width * 0.2 && Math.abs(dy) < vp.height * 0.2) break;
      dx = Math.max(-vp.width * 0.4, Math.min(vp.width * 0.4, dx));
      dy = Math.max(-vp.height * 0.4, Math.min(vp.height * 0.4, dy));
      const sx = vp.width / 2 - dx / 2;
      const sy = vp.height / 2 - dy / 2;
      await page.mouse.move(sx, sy);
      await page.mouse.down();
      await page.mouse.move(sx + dx, sy + dy, { steps: 12 });
      await page.mouse.up();
      await page.waitForTimeout(500);
    }
    // 3D city: buildings in front (and their sign plates) can hide this room's floor, so a visitor clicks the part of
    // the building they can SEE. Scan the room's box for points where the canvas is on top (no HUD) and the map's own
    // pick (window.__vt3d.pick, the same pick a click uses) names this room; try those first. The click below must
    // still enter the room and show its mainframe, exactly as before.
    if (holo) {
      const box = await tile.boundingBox();
      const seen = box
        ? await page.evaluate(
            ({ b, slug, w, h }) => {
              const pick = window.__vt3d?.pick;
              if (!pick) return [];
              const out = [];
              for (let j = 1; j < 12; j++)
                for (let i = 1; i < 8; i++) {
                  const x = b.x + (i / 8) * b.width;
                  const y = b.y + (j / 12) * b.height;
                  if (x < 8 || y < 8 || x > w - 8 || y > h - 8) continue;
                  if (!document.elementFromPoint(x, y)?.matches?.("canvas")) continue;
                  if (pick(x, y) === slug) out.push([((x - b.x) / b.width) * 512, ((y - b.y) / b.height) * 512]);
                }
              // most central visible points first
              return out.sort((p, q) => Math.hypot(p[0] - 256, p[1] - 300) - Math.hypot(q[0] - 256, q[1] - 300)).slice(0, 4);
            },
            { b: box, slug: SLUG, w: vp.width, h: vp.height },
          )
        : [];
      points.unshift(...seen);
    }
    let entered = false;
    if (process.env.SPEC_DEBUG) console.log("[spec] points", JSON.stringify(points.map((p) => p.map(Math.round))), JSON.stringify(await tile.boundingBox()));
    for (const [cx, cy] of points) {
      const box = await tile.boundingBox();
      if (!box) throw new Error("room tile has no bounding box");
      const x = box.x + (cx / 512) * box.width;
      const y = box.y + (cy / 512) * box.height;
      if (x < 4 || y < 4 || x > vp.width - 4 || y > vp.height - 4) continue;
      if (holo && info.project.use.hasTouch) {
        // a phone taps (no hover, so no owner card in the way), exactly as a visitor's finger does
        await page.touchscreen.tap(x, y);
      } else if (holo) {
        // desktop: the pointer arrives first (hover shows the owner card); only click if the building is still what is
        // under the pointer, as a visitor would (otherwise try the next visible point)
        await page.mouse.move(x, y);
        await page.waitForTimeout(250);
        const free = await page.evaluate(({ x, y }) => !!document.elementFromPoint(x, y)?.matches?.("canvas"), { x, y });
        if (!free) continue;
        await page.mouse.click(x, y);
      } else await page.mouse.click(x, y);
      // a badge on the storefront (guestbook / launch) opens the profile: close it and try the next point
      if (await profileDialog(page).isVisible().catch(() => false)) {
        await page.keyboard.press("Escape");
        await profileDialog(page).waitFor({ state: "hidden", timeout: 2500 }).catch(() => {});
        await backToMap(page);
        continue;
      }
      // terrace mall: the click flies to the store view; the door (Enter) takes you inside
      const enter = page.locator("button.vt-store-enter").first();
      if (await enter.waitFor({ state: "visible", timeout: 2500 }).then(() => true, () => false)) {
        await page.waitForTimeout(700);
        await shot("3a-store-view");
        await enter.click();
      }
      entered = await hotspot.waitFor({ state: "visible", timeout: 3500 }).then(() => true, () => false);
      if (process.env.SPEC_DEBUG) {
        const st = await page.evaluate(
          ({ x, y }) => ({ pick: window.__vt3d?.pick?.(x, y), hot: document.querySelector("button.vt-hotspot")?.getAttribute("aria-label"), url: location.pathname, root: document.querySelector(".hw-root")?.className }),
          { x, y },
        );
        console.log("[spec]", JSON.stringify({ cx: Math.round(cx), cy: Math.round(cy), x: Math.round(x), y: Math.round(y), entered, ...st }));
      }
      if (entered) break;
      // wrong room or nothing: back to the map and try the next point
      await backToMap(page);
    }
    if (!entered) throw new Error(`could not enter room ${SLUG} by clicking its floor`);
  }
  await expect(hotspot, "mainframe hotspot visible after entering the room").toBeVisible();
  await settle(page);
  await shot("3-room");
  await hotspot.click();
  await expect(profileDialog(page), "profile visible again after clicking the mainframe").toBeVisible();
  if (NAME) await expect(profileDialog(page)).toContainText(NAME);
  await settle(page);
  await shot("4-mainframe-profile");

  if (errors.length) info.annotations.push({ type: "console-errors", description: errors.slice(0, 5).join(" | ") });
});
