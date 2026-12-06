// R-3 (live brand space) — two-browser proof:
//   doorbell: guest rings -> owner pop-up (on another page) -> LET IN -> guest steps inside -> chat both ways
//   -> both in the space -> call: camera + screen share (fake media) shown on the meeting screen -> LOCK keeps a
//   third visitor out (UI + API 423) -> kick. Screens in docs/live/.
// Opt-in and meant for a LOCAL dev server (it changes the room's access + co-owners):
//   BASE_URL=http://localhost:3403 LIVE_ROOM=vestige npx --prefix e2e playwright test -c e2e/playwright.config.mjs live --project desktop-1440x900
// Uses the seeded admin to add LIVE_HOST (default judge1) as co-owner of LIVE_ROOM; the host answers the bell.
import { test, expect } from "@playwright/test";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

const ROOM = process.env.LIVE_ROOM || "";
const HOST = process.env.LIVE_HOST || "judge1";
const PASSWORD = process.env.SEED_PASSWORD || "vibetribe-demo";
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "docs", "live");
fs.mkdirSync(OUT, { recursive: true });

test.describe.configure({ mode: "serial" });
test.skip(!ROOM, "LIVE_ROOM not set (R-3 two-browser proof is opt-in)");

const MEDIA_ARGS = ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--autoplay-policy=no-user-gesture-required"];

/** getDisplayMedia -> an animated canvas (a fake "shared screen"), so screen share runs headless. */
const FAKE_SCREEN = () => {
  const md = navigator.mediaDevices;
  if (!md) return;
  md.getDisplayMedia = async () => {
    const c = document.createElement("canvas");
    c.width = 1280;
    c.height = 720;
    const g = c.getContext("2d");
    let t = 0;
    const draw = () => {
      t++;
      g.fillStyle = "#10151D";
      g.fillRect(0, 0, 1280, 720);
      g.fillStyle = "#F2C06B";
      g.font = "bold 84px monospace";
      g.fillText("SHARED SCREEN", 140, 300);
      g.fillStyle = "#72C6BD";
      g.fillRect(140, 380, ((t * 9) % 1000) + 10, 40);
      g.strokeStyle = "#F4F1E9";
      g.lineWidth = 6;
      g.strokeRect(40, 40, 1200, 640);
    };
    draw();
    setInterval(draw, 66);
    return c.captureStream(15);
  };
};

async function ctx(browser, baseURL, login) {
  const c = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 }, permissions: ["microphone", "camera"] });
  await c.addInitScript(FAKE_SCREEN);
  if (login) {
    const r = await c.request.post("/api/auth/login", { data: { username: login, password: PASSWORD } });
    expect(r.ok(), `login ${login}`).toBeTruthy();
  }
  return c;
}
const shot = (page, name) => page.screenshot({ path: path.join(OUT, `${name}.png`) });

test("doorbell -> admit -> chat -> call + screen share -> lock -> kick", async ({ playwright, baseURL }) => {
  test.setTimeout(240_000);
  const browser = await playwright.chromium.launch({ channel: process.env.PW_CHANNEL === "chromium" ? undefined : "chrome", args: MEDIA_ARGS, headless: !process.env.HEADED });

  // setup: HOST co-owns ROOM, the room rings to enter
  const admin = await ctx(browser, baseURL, "admin");
  const co = await admin.request.post("/api/live/coowners", { data: { room: ROOM, username: HOST } });
  expect(co.ok(), "add co-owner").toBeTruthy();
  const acc = await admin.request.post("/api/live/manage", { data: { room: ROOM, action: "access", access: "ring" } });
  expect(acc.ok(), "set ring").toBeTruthy();
  await admin.close();

  // the host is somewhere else on the site (dashboard)
  const hostCtx = await ctx(browser, baseURL, HOST);
  const host = await hostCtx.newPage();
  await host.goto("/dashboard", { waitUntil: "domcontentloaded" });
  await host.waitForTimeout(3500); // inbox starts at idle time

  // the guest arrives at the door
  const guestCtx = await ctx(browser, baseURL, null);
  const guest = await guestCtx.newPage();
  await guest.goto(`/live/${ROOM}`, { waitUntil: "domcontentloaded" });
  const door = guest.getByTestId("live-door");
  await expect(door).toBeVisible({ timeout: 60_000 });
  await expect(door).toHaveAttribute("data-access", "ring");
  await guest.getByTestId("live-guest-name").fill("Gina Guest");
  await shot(guest, "1-door-ring");
  await guest.getByTestId("live-ring").click();
  await expect(guest.getByTestId("live-waiting")).toBeVisible();
  await guest.waitForTimeout(400);
  await shot(guest, "2-door-waiting");

  // the host gets the pop-up anywhere on the site
  const pop = host.getByTestId("live-ring-popup");
  await expect(pop).toBeVisible({ timeout: 20_000 });
  await expect(pop).toContainText("Gina Guest");
  await host.waitForTimeout(500);
  await shot(host, "3-owner-popup");
  await host.getByTestId("live-let-in").click();

  // the guest is admitted and steps inside
  await expect(guest.getByTestId("live-admitted")).toBeVisible({ timeout: 15_000 });
  await expect(guest.getByTestId("live-space")).toBeVisible({ timeout: 20_000 });

  // the host steps inside too
  await host.goto(`/live/${ROOM}?enter=1`, { waitUntil: "domcontentloaded" });
  await expect(host.getByTestId("live-space")).toBeVisible({ timeout: 60_000 });
  await expect(host.getByTestId("live-count")).toHaveText("2", { timeout: 15_000 });
  await expect(guest.getByTestId("live-count")).toHaveText("2", { timeout: 15_000 });

  // chat both ways (+ typing indicator)
  await guest.getByTestId("live-chat-input").pressSequentially("hello from the door", { delay: 30 });
  await expect(host.getByTestId("live-typing")).toContainText("Gina Guest", { timeout: 8000 });
  await guest.getByTestId("live-chat-send").click();
  await expect(host.getByTestId("live-msgs")).toContainText("hello from the door", { timeout: 10_000 });
  await host.getByTestId("live-chat-input").fill("welcome in! <script>alert(1)</script>");
  await host.getByTestId("live-chat-send").click();
  await expect(guest.getByTestId("live-msgs")).toContainText("welcome in! <script>alert(1)</script>", { timeout: 10_000 });
  await guest.getByTestId("live-react").first().click();

  // move the guest a bit (poses ~5 Hz)
  await guest.keyboard.down("d");
  await guest.waitForTimeout(700);
  await guest.keyboard.up("d");

  // both see each other on the floor (eased poses / spawn points)
  for (const [p, other] of [[host, "Gina Guest"], [guest, HOST]]) {
    await expect
      .poll(() => p.evaluate((n) => { const L = window.__vtLive; const sp = L.getLive().space; const o = sp.roster.find((x) => x.name.toLowerCase() === n.toLowerCase()); return !!o && L.remotes.has(o.pid); }, other), { timeout: 10_000 })
      .toBe(true);
  }

  // call: consent, then camera + screen share (fake media), seen by the other side
  for (const p of [host, guest]) {
    await p.getByTestId("live-join-media").click();
    await expect(p.getByTestId("live-consent")).toBeVisible();
    await p.getByTestId("live-consent-ok").click();
    await expect(p.getByTestId("live-mic")).toBeVisible({ timeout: 10_000 });
  }
  await host.getByTestId("live-cam").click();
  await guest.getByTestId("live-cam").click();
  await host.getByTestId("live-mic").click();
  await host.getByTestId("live-screen").click();
  const screen = guest.getByTestId("live-meeting-screen");
  await expect(screen).toBeVisible({ timeout: 30_000 });
  await expect
    .poll(async () => screen.locator("video").evaluate((v) => v.videoWidth), { timeout: 30_000 })
    .toBeGreaterThan(0);
  await expect(guest.getByTestId("live-cam-tile").first()).toBeVisible({ timeout: 20_000 });
  await guest.waitForTimeout(1500);
  await shot(guest, "4-meeting-screen-share");
  await shot(host, "5-host-in-call");

  // LOCK: a third visitor can't get in (UI + API)
  await host.getByTestId("live-host-btn").click();
  await host.getByTestId("live-host-locked").click();
  await expect(guest.locator(".lv-top .lv-access-locked")).toBeVisible({ timeout: 10_000 });
  const thirdCtx = await ctx(browser, baseURL, null);
  const third = await thirdCtx.newPage();
  await third.goto(`/live/${ROOM}`, { waitUntil: "domcontentloaded" });
  await expect(third.getByTestId("live-locked")).toBeVisible({ timeout: 60_000 });
  await expect(third.getByTestId("live-ring")).toHaveCount(0);
  await expect(third.getByTestId("live-step-inside")).toHaveCount(0);
  const j = await thirdCtx.request.post("/api/live/join", { data: { room: ROOM, clientId: "lockedout-visitor-1", name: "Mallory" } });
  expect(j.status()).toBe(423);
  const rg = await thirdCtx.request.post("/api/live/ring", { data: { room: ROOM, clientId: "lockedout-visitor-1", name: "Mallory" } });
  expect(rg.status()).toBe(423);
  await shot(third, "6-locked-door");

  // KICK: the host removes the guest
  await host.getByTestId("live-people-btn").click();
  await host.locator('[data-testid="live-person"][data-name="Gina Guest"]').getByTestId("live-kick").click();
  await expect(guest.getByTestId("live-space-ended")).toBeVisible({ timeout: 15_000 });
  await expect(host.getByTestId("live-count")).toHaveText("1", { timeout: 15_000 });
  await shot(guest, "7-kicked");

  // reset
  await host.request.post("/api/live/manage", { data: { room: ROOM, action: "access", access: "open" } });
  await browser.close();
});
