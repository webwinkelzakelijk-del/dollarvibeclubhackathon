// C-6: boot -> HOME -> ENTER THE DISTRICT -> how-to over the city. Desktop 1440x900 + 390 px phone.
//   BASE_URL=http://localhost:3306 OUT=e2e/artifacts/home node e2e/home-shots.mjs
import { chromium } from "@playwright/test";
import path from "node:path";
import fs from "node:fs";
const BASE = process.env.BASE_URL ?? "http://localhost:3306";
const OUT = process.env.OUT ?? "e2e/artifacts/home";
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] });
const errors = [];
async function run(name, viewport, phone) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: phone ? 2 : 1, hasTouch: phone, isMobile: phone });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`${name}: ${e.message}`));
  page.on("console", (m) => m.type() === "error" && errors.push(`${name}: ${m.text()}`));
  const shot = (n) => page.screenshot({ path: path.join(OUT, `${name}-${n}.png`) });
  await page.goto(`${BASE}/?boot=1`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".holo-boot", { timeout: 90000 });
  const live = page.locator(".holo-boot .holo-sr[aria-live]");
  for (let i = 0; i < 600; i++) {
    const t = (await live.textContent().catch(() => "")) ?? "";
    if (/Loaded/.test(t)) break;
    await page.waitForTimeout(100);
  }
  await page.waitForTimeout(300);
  if (phone) await page.mouse.click(viewport.width / 2, viewport.height / 2);
  else await page.keyboard.press("Enter");
  await page.waitForSelector(".vt-home", { timeout: 10000 });
  await page.waitForTimeout(150);
  await shot("1-home-zoom-through");
  await page.waitForTimeout(700);
  await shot("2-home-entrance");
  await page.waitForTimeout(1800);
  if (!phone) await page.mouse.move(viewport.width * 0.85, viewport.height * 0.25, { steps: 8 });
  await page.waitForTimeout(600);
  await shot("3-home");
  // fps on the home stage (rAF count over 2 s)
  const fps = await page.evaluate(
    () =>
      new Promise((res) => {
        let n = 0;
        const t0 = performance.now();
        const f = () => {
          n++;
          if (performance.now() - t0 < 2000) requestAnimationFrame(f);
          else res(Math.round((n * 1000) / (performance.now() - t0)));
        };
        requestAnimationFrame(f);
      }),
  );
  console.log(`${name}: home rAF ${fps} fps`);
  const held = await page.evaluate(() => document.querySelector(".hw-root")?.classList.contains("is-map-held"));
  console.log(`${name}: map held under home: ${held}`);
  await page.getByRole("button", { name: /latest launches/i }).click();
  await page.waitForTimeout(600);
  await shot("4-launches");
  await page.getByRole("button", { name: /close latest launches/i }).click();
  await page.waitForTimeout(300);
  await page.getByRole("button", { name: /enter the district/i }).click();
  await page.waitForTimeout(300);
  await shot("5-dive");
  await page.waitForTimeout(450);
  await shot("6-kinetic");
  await page.waitForTimeout(1400);
  await shot("7-howto-over-city");
  await ctx.close();
}
await run("desktop", { width: 1440, height: 900 }, false);
await run("phone", { width: 390, height: 844 }, true);
await browser.close();
console.log(errors.length ? errors.join("\n") : "no console errors");
