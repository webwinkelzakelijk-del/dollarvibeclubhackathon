// T-6: rotation + click checks on /dev/terrace-ads
import { chromium } from "@playwright/test";
const browser = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true, args: ["--use-angle=d3d11", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
page.on("pageerror", (e) => console.log("[pageerror]", e.message));
await page.goto("http://localhost:3143/dev/terrace-ads?q=high&cx=260&cy=-230&zoom=1.7", { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => window.__adsReady === true, null, { timeout: 120000 });
const cards = () => page.evaluate(() => ["fascia-A-1", "fascia-B-1", "fascia-A-2", "stage-wall", "totem-0", "atrium-A"].map((id) => { const c = window.__ads.cardOf(id); return id + "=" + (c?.type === "sponsor" ? c.slug : c?.type); }).join(" "));
console.log("t0", await cards());
await page.waitForTimeout(8600);
console.log("t8", await cards());
// click the fascia banner in the middle of the close-up (DollarVibeClub strip at ~ (870, 330))
const hit = await page.evaluate(() => window.__adsClickAt(870, 330));
console.log("pick", JSON.stringify(hit));
await page.mouse.click(870, 330);
await page.waitForTimeout(1500);
console.log("hud", await page.textContent("#ads-hud"));
await page.screenshot({ path: process.argv[2] + "/after-click.png" });
await browser.close();
