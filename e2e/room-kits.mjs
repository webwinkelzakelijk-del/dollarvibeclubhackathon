// C-3: screenshots inside rooms via share links: node e2e/room-kits.mjs <outDir> <slug...>  (W/H env = viewport)
import { chromium } from "@playwright/test";
const [, , outDir, ...slugs] = process.argv;
const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] });
const W = +(process.env.W ?? 1440), H = +(process.env.H ?? 900);
const page = await browser.newPage({ viewport: { width: W, height: H } });
const logs = [];
page.on("console", (m) => (m.type() === "error") && logs.push(m.text().slice(0, 300)));
for (const s of slugs) {
  await page.goto((process.env.BASE_URL ?? "http://localhost:3303") + "/p/" + s + (process.env.Q ?? ""), { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".hw-root.is-ready", { timeout: 90000 });
  await page.waitForTimeout(2200);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(+(process.env.WAIT ?? 900));
  await page.screenshot({ path: `${outDir}/${s}.png` });
}
console.log(logs.slice(0, 8).join("\n") || "no errors");
await browser.close();
