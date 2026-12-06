// C-6: time to the boot's ENTER prompt on a first visit (cache-cold, fresh profile), and time to the home stage when
// the visitor presses a key early (skip). Optional network shaping: NET=fast4g (9 Mb/s, 60 ms RTT).
//   BASE_URL=http://localhost:3145 node e2e/boot-timing.mjs
import { chromium } from "@playwright/test";
const BASE = process.env.BASE_URL ?? "http://localhost:3145";
const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] });
async function once(label, { skip = false, phone = false } = {}) {
  const ctx = await browser.newContext(phone ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  if (process.env.NET === "fast4g") await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 60, downloadThroughput: (9e6 / 8) | 0, uploadThroughput: (1.5e6 / 8) | 0 });
  const t0 = Date.now();
  await page.goto(`${BASE}/`, { waitUntil: "commit" });
  if (skip) {
    await page.waitForSelector(".holo-boot-skip", { timeout: 60000 });
    await page.waitForTimeout(400);
    if (phone) await page.locator(".holo-boot-skip").click();
    else await page.keyboard.press("x");
    await page.waitForSelector(".vt-home", { timeout: 30000 });
    console.log(`${label}: home stage after skip at ${Date.now() - t0} ms`);
  } else {
    await page.waitForFunction(() => /Loaded/.test(document.querySelector(".holo-boot .holo-sr[aria-live]")?.textContent ?? ""), null, { timeout: 60000, polling: 50 });
    console.log(`${label}: ENTER prompt at ${Date.now() - t0} ms`);
  }
  await ctx.close();
}
await once("desktop full boot");
await once("phone full boot", { phone: true });
await once("desktop any-key skip", { skip: true });
await once("phone skip button", { skip: true, phone: true });
await browser.close();
