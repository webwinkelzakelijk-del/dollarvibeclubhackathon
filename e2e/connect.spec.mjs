// Lane M (connect) — two-browser proof: friend request -> accept -> DM both ways (typing, Seen) -> group chat
// -> teammate invite -> Team tab, plus desktop + 390px phone screenshots.
// Env: BASE_URL, CONNECT_A (room owner, default tommy), CONNECT_B (default judge4), CONNECT_ROOM (A's live room slug).
//   BASE_URL=http://localhost:3113 CONNECT_ROOM=<A's live room slug> npx --prefix e2e playwright test -c e2e/playwright.config.mjs connect --project desktop-1440x900
import { test, expect } from "@playwright/test";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

const A = process.env.CONNECT_A || "tommy";
const B = process.env.CONNECT_B || "judge4";
// Opt-in and meant for a LOCAL build: it needs a live room owned by CONNECT_A and writes real connections,
// messages, a group and a team invite, so it is skipped unless CONNECT_ROOM is set (never run it against the
// public site; see docs/connect.md).
const ROOM = process.env.CONNECT_ROOM || "";
const PASSWORD = process.env.SEED_PASSWORD || "vibetribe-demo";
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "docs", "screenshots", "connect");
fs.mkdirSync(OUT, { recursive: true });

async function signIn(ctx, username) {
  const r = await ctx.request.post("/api/auth/login", { data: { username, password: PASSWORD } });
  expect(r.ok(), `login ${username}`).toBeTruthy();
}
const settle = (page, ms = 700) => page.waitForTimeout(ms);
const shot = (page, name) => page.screenshot({ path: path.join(OUT, `${name}.png`) });
const hud = (page) => page.locator(".vtm-hud");
const inboxBtn = (page) => hud(page).getByRole("button", { name: /^Inbox/ });
const peopleBtn = (page) => hud(page).getByRole("button", { name: /People here now/ });
const panel = (page, name) => page.locator(`.vtm-panel[aria-label="${name}"]`);

async function openWorld(page) {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await expect(inboxBtn(page)).toBeVisible({ timeout: 60_000 });
  await settle(page, 1200);
}

test.describe.configure({ mode: "serial" });
test.skip(!ROOM, "CONNECT_ROOM not set (lane M two-browser proof is opt-in)");

test("connect: request, DMs, group, team — two members", async ({ browser, baseURL }) => {
  test.setTimeout(300_000);
  const errors = [];
  const ctxA = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 } });
  const ctxB = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 } });
  await signIn(ctxA, A);
  await signIn(ctxB, B);
  // clean slate between A and B (idempotent re-runs)
  await ctxA.request.post("/api/connect/friends", { data: { action: "remove", username: B } });
  await ctxB.request.post("/api/connect/friends", { data: { action: "remove", username: A } });
  await ctxA.request.post("/api/connect/team", { data: { action: "remove", username: B } });
  await ctxA.request.post("/api/connect/block", { data: { username: B, blocked: false } });
  await ctxA.request.post("/api/connect/settings", { data: { hideOnline: false } });
  await ctxB.request.post("/api/connect/settings", { data: { hideOnline: false } });

  const pa = await ctxA.newPage();
  const pb = await ctxB.newPage();
  for (const p of [pa, pb]) p.on("pageerror", (e) => errors.push(e.message));

  // both on the map (B first so A sees B in "People here now")
  await openWorld(pb);
  await openWorld(pa);

  // 1. A: People here now -> Connect with B
  await peopleBtn(pa).click();
  const people = panel(pa, "People here now");
  await expect(people).toBeVisible();
  const rowB = people.locator(".vtm-row", { hasText: new RegExp(B, "i") });
  await expect(rowB).toBeVisible({ timeout: 20_000 });
  await settle(pa);
  await shot(pa, "01-people-here-now-desktop");
  await rowB.getByRole("button", { name: /^Connect with/ }).click();
  await expect(rowB.getByText("Requested")).toBeVisible();

  // 2. B: toast + badge -> inbox -> Requests -> Accept
  await expect(pb.locator(".vt-toast", { hasText: "connection request" })).toBeVisible({ timeout: 15_000 });
  await expect(inboxBtn(pb).locator(".vtm-badge")).toBeVisible();
  await shot(pb, "02-request-toast-badge-desktop");
  await inboxBtn(pb).click();
  const boxB = panel(pb, "Inbox");
  await boxB.getByRole("tab", { name: /Requests/ }).click();
  const req = boxB.locator(".vtm-row", { hasText: new RegExp(`@${A}`, "i") }).first();
  await expect(req).toBeVisible();
  await settle(pb);
  await shot(pb, "03-inbox-requests-desktop");
  await req.getByRole("button", { name: "Accept" }).click();
  await expect(boxB.getByText("Your connections · 1").or(boxB.getByText(/Your connections ·/))).toBeVisible();

  // 3. A -> B direct message (from the people list)
  await expect(rowB.getByText("Connection")).toBeVisible({ timeout: 25_000 });
  await rowB.getByRole("button", { name: /^Message/ }).click();
  const boxA = panel(pa, "Inbox");
  await expect(boxA).toBeVisible();
  await boxA.getByRole("textbox").fill("Hi! Loved meeting you on the plaza — want to team up on the launch?");
  await boxA.getByRole("button", { name: "Send" }).click();
  await expect(boxA.locator(".vtm-msg.is-me .vtm-bubble").last()).toContainText("team up");

  // B sees it live (badge), opens the conversation, types (A sees typing…), replies
  await boxB.getByRole("button", { name: "Close inbox" }).click();
  await expect(inboxBtn(pb).locator(".vtm-badge")).toBeVisible({ timeout: 15_000 });
  await inboxBtn(pb).click();
  await boxB.getByRole("tab", { name: /Messages/ }).click();
  await boxB.locator(".vtm-row", { hasText: "team up" }).click();
  await expect(boxB.locator(".vtm-msg .vtm-bubble").last()).toContainText("team up");
  await boxB.getByRole("textbox").pressSequentially("Absolutely — ", { delay: 40 });
  await expect(boxA.getByText("typing…")).toBeVisible({ timeout: 10_000 });
  await expect(boxA.locator(".vtm-typing")).toBeVisible();
  await shot(pa, "04-dm-typing-and-seen-desktop");
  await boxB.getByRole("textbox").pressSequentially("let's do it. I'll bring the 3D renders.", { delay: 5 });
  await boxB.getByRole("textbox").press("Enter");
  await expect(boxA.locator(".vtm-msg:not(.is-me) .vtm-bubble").last()).toContainText("3D renders", { timeout: 15_000 });
  await expect(boxB.locator(".vtm-seen")).toBeVisible({ timeout: 15_000 });
  await settle(pb);
  await shot(pb, "05-dm-thread-desktop");
  await shot(pa, "05b-dm-thread-sender-desktop");

  // 4. Group chat: A creates "Our launch squad" (invites B), B joins, both chat
  await boxA.getByRole("button", { name: "Back to inbox" }).click();
  await boxA.getByRole("tab", { name: /Groups/ }).click();
  await boxA.getByRole("button", { name: "New group" }).click();
  await boxA.getByLabel("Name").fill("Our launch squad");
  await boxA.getByLabel(/What.s it for/).fill("AI builders Belgium — launching Northwind together");
  await boxA.locator(".vtm-check", { hasText: new RegExp(B, "i") }).locator("input").check();
  await boxA.getByRole("button", { name: "Create group" }).click();
  await expect(boxA.locator(".vtm-head h2", { hasText: "Our launch squad" })).toBeVisible();
  // pin A's room
  await boxA.getByRole("button", { name: "Group info" }).click();
  await boxA.getByRole("button", { name: "Pin a room" }).click();
  await boxA.getByLabel("Pick a room to pin").selectOption(ROOM);
  await expect(boxA.locator(".vtm-pinbar .vtm-chip").first()).toBeVisible();
  await boxA.getByRole("button", { name: "Group info" }).click();
  await boxA.getByRole("textbox").fill("Welcome to the squad! Pinned our room up top.");
  await boxA.getByRole("textbox").press("Enter");

  await boxB.getByRole("button", { name: "Back to inbox" }).click();
  await boxB.getByRole("tab", { name: /Groups/ }).click();
  const inv = boxB.locator(".vtm-invite-card", { hasText: "Our launch squad" });
  await expect(inv).toBeVisible({ timeout: 15_000 });
  await inv.getByRole("button", { name: "Join" }).click();
  await expect(boxB.locator(".vtm-head h2", { hasText: "Our launch squad" })).toBeVisible();
  await boxB.getByRole("textbox").fill("In! Let's ship it 🚀");
  await boxB.getByRole("textbox").press("Enter");
  await expect(boxA.locator(".vtm-msg:not(.is-me) .vtm-bubble").last()).toContainText("ship it", { timeout: 15_000 });
  await settle(pa);
  await shot(pa, "06-group-chat-desktop");

  // 5. Teammate invite: A on their room profile -> Team tab -> invite B
  await boxA.getByRole("button", { name: "Back to groups" }).click();
  await boxA.getByRole("button", { name: "Close inbox" }).click();
  await pa.goto(`/p/${ROOM}?tab=team`, { waitUntil: "domcontentloaded" });
  const team = pa.locator(".vtm-team");
  await expect(team).toBeVisible({ timeout: 60_000 });
  await team.getByLabel("Username").fill(B);
  await team.getByLabel("Role").fill("3D designer");
  await team.getByRole("button", { name: "Invite" }).click();
  await expect(team.getByText(/Invite sent/)).toBeVisible();
  await settle(pa);
  await shot(pa, "07-team-invite-owner-desktop");

  await boxB.getByRole("button", { name: "Back to groups" }).click().catch(() => {});
  await expect(inboxBtn(pb).locator(".vtm-badge")).toBeVisible({ timeout: 15_000 });
  await boxB.getByRole("tab", { name: /Requests/ }).click();
  const tinv = boxB.locator(".vtm-row", { hasText: "3D designer" });
  await expect(tinv).toBeVisible({ timeout: 15_000 });
  await shot(pb, "08-team-invite-inbox-desktop");
  await tinv.getByRole("button", { name: "Join team" }).click();
  await boxB.getByRole("tab", { name: /Team/ }).click();
  await expect(boxB.locator(".vtm-row", { hasText: "3D designer" })).toBeVisible();
  await shot(pb, "09-inbox-team-desktop");

  // public profile shows B on the team
  await pa.reload({ waitUntil: "domcontentloaded" });
  await expect(pa.locator(".vtm-team-card", { hasText: "3D designer" })).toBeVisible({ timeout: 30_000 });
  await settle(pa, 1000);
  await shot(pa, "10-profile-team-tab-desktop");

  // 6. B: profile "More" menu shows Message the owner / Connected
  await pb.goto(`/p/${ROOM}`, { waitUntil: "domcontentloaded" });
  await pb.getByRole("button", { name: /^More/ }).click();
  await expect(pb.getByRole("button", { name: /Message the owner/ })).toBeVisible({ timeout: 30_000 });
  await expect(pb.getByRole("button", { name: /Connected/ })).toBeVisible();
  await settle(pb);
  await shot(pb, "11-profile-actions-desktop");

  // 7. full page inbox
  await pb.goto("/me/inbox", { waitUntil: "domcontentloaded" });
  await expect(pb.locator(".vtm-page h1")).toHaveText("Inbox");
  await expect(pb.locator(".vtm-row:not(.is-skel)").first()).toBeVisible({ timeout: 30_000 });
  await settle(pb);
  await shot(pb, "12-me-inbox-page-desktop");

  expect(errors, `page errors: ${errors.join(" | ")}`).toEqual([]);
  await ctxA.close();
  await ctxB.close();
});

test("connect: phone 390px", async ({ browser, baseURL }) => {
  test.setTimeout(180_000);
  const ctx = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  await signIn(ctx, B);
  const p = await ctx.newPage();
  await p.goto("/", { waitUntil: "domcontentloaded" });
  // phones start with the tools rail collapsed
  const rail = p.locator(".vt-rail-toggle");
  await expect(rail).toBeVisible({ timeout: 60_000 });
  if ((await rail.getAttribute("aria-expanded")) === "false") await rail.click();
  await expect(inboxBtn(p)).toBeVisible({ timeout: 30_000 });
  await settle(p, 1200);
  await shot(p, "20-hud-phone");
  await inboxBtn(p).click();
  const box = panel(p, "Inbox");
  await expect(box).toBeVisible();
  await expect(box.locator(".vtm-row:not(.is-skel)").first()).toBeVisible({ timeout: 20_000 });
  await settle(p);
  await shot(p, "21-inbox-panel-phone");
  await box.locator(".vtm-row", { hasText: "3D renders" }).first().click();
  await expect(box.locator(".vtm-msg").first()).toBeVisible();
  await settle(p);
  await shot(p, "22-dm-thread-phone");
  await box.getByRole("button", { name: "Back to inbox" }).click();
  await box.getByRole("tab", { name: /Groups/ }).click();
  await box.locator(".vtm-row", { hasText: "Our launch squad" }).first().click();
  await expect(box.locator(".vtm-msg").first()).toBeVisible();
  await settle(p);
  await shot(p, "23-group-chat-phone");
  await box.getByRole("button", { name: "Back to groups" }).click();
  await box.getByRole("button", { name: "Close inbox" }).click();
  await peopleBtn(p).click();
  await expect(panel(p, "People here now")).toBeVisible();
  await settle(p, 1200);
  await shot(p, "24-people-phone");
  await p.goto("/me/inbox", { waitUntil: "domcontentloaded" });
  await expect(p.locator(".vtm-row:not(.is-skel)").first()).toBeVisible({ timeout: 30_000 });
  await settle(p);
  await shot(p, "25-me-inbox-page-phone");
  await p.goto(`/p/${ROOM}?tab=team`, { waitUntil: "domcontentloaded" });
  await expect(p.locator(".vtm-team-card").first()).toBeVisible({ timeout: 60_000 });
  await p.locator(".vtm-team").scrollIntoViewIfNeeded();
  await settle(p, 1000);
  await shot(p, "26-profile-team-tab-phone");
  await ctx.close();
});
