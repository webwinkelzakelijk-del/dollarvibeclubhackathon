// C-7: audio smoke test. Boot -> ENTER (sound turns on) -> how-to ENTER -> city -> room -> back, and checks that the
// AudioContext runs, the CC0 samples decode and play, and the ambient beds crossfade home -> city -> room -> city.
//   BASE_URL=http://localhost:3307 node e2e/audio-check.mjs
import { chromium } from "@playwright/test";
const BASE = process.env.BASE_URL ?? "http://localhost:3307";
const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist", "--autoplay-policy=user-gesture-required"] });
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => m.type() === "error" && errors.push(m.text().slice(0, 300)));
const audioReq = [];
page.on("response", (r) => r.url().includes("/audio/") && audioReq.push(`${r.status()} ${new URL(r.url()).pathname}`));
await page.addInitScript(() => {
  const log = (window.__audioLog = []);
  const AC = window.AudioContext;
  window.AudioContext = class extends AC {
    constructor(o) {
      super(o);
      window.__ctx = this;
      log.push("ctx:new");
    }
  };
  const start = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (...a) {
    const d = this.buffer?.duration ?? 0;
    if (d < 0.99 || d > 1.01) log.push(`buf:${d.toFixed(2)}${this.loop ? ":loop" : ""}`); // skip the 1 s synth noise buffer
    return start.apply(this, a);
  };
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function () {
    (window.__els ??= new Set()).add(this);
    const p = play.call(this);
    p.then(() => log.push(`play:${(this.currentSrc || "").split("/").pop()}`)).catch((e) => log.push(`playfail:${e.name}`));
    return p;
  };
  const pause = HTMLMediaElement.prototype.pause;
  HTMLMediaElement.prototype.pause = function () {
    log.push(`pause:${(this.currentSrc || "").split("/").pop()}`);
    return pause.call(this);
  };
});
const state = (label) =>
  page.evaluate((label) => {
    const els = [...(window.__els ?? [])];
    return { label, ctx: window.__ctx?.state ?? "none", playing: els.filter((e) => !e.paused).map((e) => e.currentSrc.split("/").pop()), log: window.__audioLog.splice(0) };
  }, label);

await page.goto(`${BASE}/?world=holo&boot=1`, { waitUntil: "domcontentloaded" });
await page.waitForSelector(".holo-boot", { timeout: 90000 });
await page.waitForFunction(() => document.querySelector(".holo-boot .holo-sr")?.textContent?.includes("Loaded"), null, { timeout: 120000 });
console.log(await state("before ENTER (must be silent: no ctx)"));
await page.keyboard.press("Enter");
await page.waitForTimeout(2500);
console.log(await state("after boot ENTER"));
const howto = page.locator(".holo-howto button, [class*=howto] button").last();
if (await howto.count()) {
  await howto.click();
  await page.waitForTimeout(3500);
}
console.log(await state("city"));
await page.mouse.move(700, 450);
for (let i = 0; i < 30; i++) {
  await page.mouse.move(600 + i * 10, 420 + (i % 5) * 8);
  await page.waitForTimeout(60);
}
console.log(await state("cursor roaming (blips)"));
const slug = await page.evaluate(() => document.querySelector(".hw-tile-overlay")?.getAttribute("data-slug"));
const box = await page.locator(`.hw-tile-overlay[data-slug="${slug}"]`).boundingBox();
if (box) await page.mouse.click(box.x + box.width / 2, box.y + box.height * 0.7);
await page.waitForTimeout(4500);
console.log(await state(`room ${slug} (is-room=${await page.locator(".hw-root.is-room").count()})`));
await page.keyboard.press("Escape");
await page.waitForTimeout(4500);
console.log(await state("back to city"));
await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
console.log("audio requests:", audioReq.join(", "));
console.log("errors:", errors.length ? errors : "none");
await browser.close();
