// T-7 — bundle art/textures/test-scene.ts with esbuild, serve it next to public/city3d/textures and take
// screenshots with a headless Chromium (playwright-core; set PW_CORE to its path and CHROME to a binary).
//   node art/textures/test-scene.mjs [outDir]
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as esbuild from "esbuild";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..", "..");
const OUT = path.resolve(process.argv[2] ?? path.join(ROOT, "art", "renders"));
fs.mkdirSync(OUT, { recursive: true });

const bundle = await esbuild.build({ entryPoints: [path.join(HERE, "test-scene.ts")], bundle: true, format: "esm", write: false, tsconfig: path.join(ROOT, "tsconfig.json"), minify: false });
const js = bundle.outputFiles[0].contents;
const html = `<!doctype html><meta charset="utf-8"><style>html,body{margin:0;height:100%;overflow:hidden;background:#000}</style><script type="module" src="/scene.js"></script>`;
const PUB = path.join(ROOT, "public");
const server = http.createServer((req, res) => {
  const u = new URL(req.url, "http://x");
  if (u.pathname === "/") return res.writeHead(200, { "content-type": "text/html" }).end(html);
  if (u.pathname === "/scene.js") return res.writeHead(200, { "content-type": "text/javascript" }).end(js);
  const f = path.join(PUB, decodeURIComponent(u.pathname));
  if (!f.startsWith(PUB) || !fs.existsSync(f)) return res.writeHead(404).end();
  res.writeHead(200, { "content-type": f.endsWith(".webp") ? "image/webp" : "application/octet-stream" }).end(fs.readFileSync(f));
});
await new Promise((r) => server.listen(0, r));
const port = server.address().port;

const { chromium } = await import(pathToFileURL(process.env.PW_CORE ?? "playwright-core").href);
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
page.on("console", (m) => m.type() === "error" && console.log("console:", m.text()));
page.on("pageerror", (e) => console.log("pageerror:", e.message));
const shots = [
  ["corner", "high", 1],
  ["close", "high", 1],
  ["corner", "high", 0],
  ["corner", "low", 1],
];
for (const [view, q, day] of shots) {
  await page.goto(`http://localhost:${port}/?view=${view}&q=${q}&day=${day}`);
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 60000 });
  await page.waitForTimeout(300);
  const file = path.join(OUT, `materials-${view}-${q}-${day ? "day" : "night"}.png`);
  await page.screenshot({ path: file });
  console.log(file);
}
await browser.close();
server.close();
