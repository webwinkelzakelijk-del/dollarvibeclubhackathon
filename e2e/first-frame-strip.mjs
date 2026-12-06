// C-6: first-frame filmstrip. Cache-cold, CPU-throttled (4x) load, every PAINTED frame recorded through the CDP
// screencast for the first 2 s; one frame per 100 ms bucket is written out (desktop 1440x900 + 390 px phone), plus a
// contact sheet. A DOM probe runs alongside: the map canvas (.hw-canvas) must stay hidden and no HUD may mount
// before the boot hands over.
//   BASE_URL=http://localhost:3306 OUT=e2e/artifacts/first-frame PATHQ="/" node e2e/first-frame-strip.mjs
import { chromium } from "@playwright/test";
import path from "node:path";
import fs from "node:fs";
const BASE = process.env.BASE_URL ?? "http://localhost:3306";
const OUT = process.env.OUT ?? "e2e/artifacts/first-frame";
const PATHQ = process.env.PATHQ ?? "/";
const SPAN = Number(process.env.SPAN ?? 2000);
const STEP = Number(process.env.STEP ?? 100);
const RATE = Number(process.env.CPU ?? 4);
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] });
const problems = [];
async function run(name, viewport, phone) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: phone ? 2 : 1, hasTouch: phone, isMobile: phone });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  await cdp.send("Network.clearBrowserCache");
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: RATE });
  page.on("pageerror", (e) => problems.push(`${name}: pageerror ${e.message}`));
  // a magenta placeholder page first: magenta frames = the previous page still on screen, white = a real white flash
  await page.goto("data:text/html,<body style='margin:0;background:%23ff00ff'></body>");
  const frames = [];
  cdp.on("Page.screencastFrame", (f) => {
    frames.push({ t: f.metadata.timestamp * 1000, data: f.data });
    cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {});
  });
  await cdp.send("Page.enable");
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 70, everyNthFrame: 1, maxWidth: viewport.width, maxHeight: viewport.height });
  const probes = [];
  let navStart = 0;
  const nav = page.goto(`${BASE}${PATHQ}`, { waitUntil: "commit" }).catch(() => {});
  navStart = Date.now();
  // DOM probe while the strip records
  const until = navStart + SPAN + 2500; // covers the server response + the 2 s strip
  while (Date.now() < until) {
    const s = await page
      .evaluate(() => {
        const c = document.querySelector(".hw-canvas");
        const cs = c ? getComputedStyle(c) : null;
        return {
          url: location.pathname,
          canvas: !!c,
          mapVisible: !!cs && cs.visibility !== "hidden" && Number(cs.opacity) > 0.01,
          hud: !!document.querySelector(".holo-hud"),
          boot: !!document.querySelector(".holo-boot"),
          curtain: !!document.querySelector(".hw-curtain"),
          home: !!document.querySelector(".vt-home"),
        };
      })
      .catch(() => null);
    if (s && s.url !== "about:blank") {
      probes.push({ at: Date.now() - navStart, ...s });
      if (s.mapVisible || s.hud) problems.push(`${name} @${Date.now() - navStart}ms: map/HUD visible before handover ${JSON.stringify(s)}`);
    }
    await page.waitForTimeout(40);
  }
  await nav;
  await cdp.send("Page.stopScreencast").catch(() => {});
  // first painted frame of the new document = t0 of the strip
  // strip t0 = the first painted frame of the new document (the first one that is not the magenta placeholder)
  const placeholder = frames[0]?.data;
  const firstNew = frames.findIndex((f) => f.data !== placeholder);
  const real = firstNew >= 0 ? frames.slice(firstNew) : [];
  const t0 = real.length ? real[0].t : navStart;
  console.log(`${name}: first document frame ${Math.round(t0 - navStart)} ms after navigation start`);
  const picked = [];
  for (let b = 0; b * STEP <= SPAN; b++) {
    const due = t0 + b * STEP;
    let best = null;
    for (const f of real) if (f.t <= due) best = f;
    if (!best) continue;
    const file = path.join(OUT, `${name}-${String(b * STEP).padStart(4, "0")}ms.jpg`);
    fs.writeFileSync(file, Buffer.from(best.data, "base64"));
    picked.push(file);
  }
  fs.writeFileSync(path.join(OUT, `${name}.json`), JSON.stringify({ frames: real.length, probes }, null, 1));
  console.log(`${name}: ${real.length} painted frames in ${SPAN} ms, ${picked.length} strip frames`);
  await ctx.close();
}
await run("desktop", { width: 1440, height: 900 }, false);
await run("phone", { width: 390, height: 844 }, true);
await browser.close();
console.log(problems.length ? problems.slice(0, 12).join("\n") : "OK: no frame shows the map before the boot");
