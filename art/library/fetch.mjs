// Download the third-party CC0 asset packs used by the city library into art/vendor/
// (gitignored) and verify each licence twice: on the official page AND in the pack's
// own License.txt. Records art/library/sources.json.   node art/library/fetch.mjs [slug...]
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const VENDOR = path.join(HERE, "..", "vendor");
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36";

// Kenney (kenney.nl): every pack page states "CC0 licensed"; each zip ships License.txt (CC0 1.0).
export const KENNEY = [
  "city-kit-commercial", "city-kit-suburban", "city-kit-industrial", "city-kit-roads",
  "car-kit", "nature-kit", "watercraft-kit", "mini-characters", "space-kit",
];

async function get(url, cookie, referer) {
  const res = await fetch(url, { headers: { "User-Agent": UA, ...(cookie ? { Cookie: cookie } : {}), ...(referer ? { Referer: referer } : {}) }, redirect: "follow" });
  return res;
}

async function kenney(slug) {
  const page = `https://kenney.nl/assets/${slug}`;
  const res = await get(page);
  const html = await res.text();
  if (!res.ok || !/CC0 licensed/.test(html)) throw new Error(`${slug}: licence statement not found on ${page}`);
  const cookie = (res.headers.getSetCookie?.() ?? []).map((c) => c.split(";")[0]).join("; ");
  const id = Buffer.from(`assets/${slug}`).toString("hex");
  const link = await (await get(`https://kenney.nl/download-link/${id}`, cookie, page)).json();
  if (!link.url) throw new Error(`${slug}: no download url`);
  const zipRes = await get(link.url, cookie, page);
  if (!zipRes.ok) throw new Error(`${slug}: download ${zipRes.status}`);
  const dir = path.join(VENDOR, "kenney", slug);
  fs.mkdirSync(dir, { recursive: true });
  const zip = path.join(VENDOR, "kenney", `${slug}.zip`);
  fs.writeFileSync(zip, Buffer.from(await zipRes.arrayBuffer()));
  execFileSync(process.platform === "win32" ? "C:/Windows/System32/tar.exe" : "tar", ["-xf", zip, "-C", dir]);
  const lic = findFile(dir, /^license\.txt$/i);
  const licText = lic ? fs.readFileSync(lic, "utf8") : "";
  const cc0 = /CC0|Creative Commons Zero|publicdomain\/zero/i.test(licText);
  if (!cc0) throw new Error(`${slug}: License.txt does not state CC0`);
  const title = (html.match(/<title>([^<&]+)/) || [])[1]?.trim() ?? slug;
  return {
    id: `kenney/${slug}`, title, author: "Kenney (kenney.nl)", url: page, license: "CC0 1.0 Universal (public domain dedication)",
    licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/", evidence: [`${page} — "CC0 licensed"`, `${path.relative(VENDOR, lic)} — ${licText.split(/\r?\n/).find((l) => /CC0|Creative Commons/i.test(l))?.trim()}`],
    retrieved: new Date().toISOString().slice(0, 10), bytes: fs.statSync(zip).size,
  };
}

function findFile(dir, re) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { const f = findFile(p, re); if (f) return f; }
    else if (re.test(e.name)) return p;
  }
  return null;
}

const only = process.argv.slice(2);
const sourcesFile = path.join(HERE, "sources.json");
const sources = fs.existsSync(sourcesFile) ? JSON.parse(fs.readFileSync(sourcesFile, "utf8")) : { note: "Third-party sources of the 3D city library. Only CC0 / public-domain assets are shipped.", sources: [] };
for (const slug of KENNEY) {
  if (only.length && !only.includes(slug)) continue;
  try {
    const s = await kenney(slug);
    sources.sources = sources.sources.filter((x) => x.id !== s.id).concat(s);
    console.log(`ok   ${s.id.padEnd(30)} ${(s.bytes / 1e6).toFixed(1)} MB  ${s.evidence[1]}`);
  } catch (e) {
    console.log(`FAIL ${slug}: ${e.message}`);
  }
}
fs.writeFileSync(sourcesFile, JSON.stringify(sources, null, 2) + "\n");
