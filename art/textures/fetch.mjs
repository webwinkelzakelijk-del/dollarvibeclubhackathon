// T-7 — download the CC0 PBR texture sets used by the mall material library into art/vendor/textures/
// (gitignored). Every set comes from ambientCG (https://ambientcg.com, CC0 1.0). The licence is checked
// on the asset's own API record (field `license` / page statement) before the zip is used, and the
// evidence is written to art/textures/sources.json.   node art/textures/fetch.mjs [assetId...]
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SETS = JSON.parse(fs.readFileSync(path.join(HERE, "sets.json"), "utf8"));
const VENDOR = path.join(HERE, "..", "vendor", "textures");
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) texture-fetch";

async function json(url) {
  const r = await fetch(url, { headers: { "User-Agent": UA } });
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r.json();
}

async function ambientcg(id) {
  const api = `https://ambientcg.com/api/v2/full_json?id=${id}&include=downloadData`;
  const rec = (await json(api)).foundAssets?.[0];
  if (!rec) throw new Error(`${id}: not found`);
  // ambientCG publishes every asset under CC0; the page carries the statement too
  const page = `https://ambientcg.com/view?id=${id}`;
  const html = await (await fetch(page, { headers: { "User-Agent": UA } })).text();
  if (!/CC0/i.test(html)) throw new Error(`${id}: CC0 statement not found on ${page}`);
  const dl = rec.downloadFolders.default.downloadFiletypeCategories.zip.downloads.find((d) => d.attribute === "1K-JPG");
  const dir = path.join(VENDOR, id);
  fs.mkdirSync(dir, { recursive: true });
  const zip = path.join(VENDOR, `${id}_1K-JPG.zip`);
  if (!fs.existsSync(zip)) {
    const r = await fetch(dl.downloadLink, { headers: { "User-Agent": UA }, redirect: "follow" });
    if (!r.ok) throw new Error(`${id}: download ${r.status}`);
    fs.writeFileSync(zip, Buffer.from(await r.arrayBuffer()));
  }
  execFileSync(process.platform === "win32" ? "C:/Windows/System32/tar.exe" : "tar", ["-xf", zip, "-C", dir]);
  return { id, source: "ambientCG", author: "Lennart Demes (ambientCG)", license: "CC0 1.0 Universal", page, file: dl.fileName ?? path.basename(zip), checked: new Date().toISOString().slice(0, 10) };
}

const want = process.argv.slice(2);
const ids = [...new Set(Object.values(SETS).filter((s) => s.src).map((s) => s.src))].filter((id) => !want.length || want.includes(id));
const out = path.join(HERE, "sources.json");
const prev = fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, "utf8")) : {};
for (const id of ids) {
  process.stdout.write(`${id} ... `);
  prev[id] = await ambientcg(id);
  console.log("ok");
}
fs.writeFileSync(out, JSON.stringify(prev, null, 2) + "\n");
