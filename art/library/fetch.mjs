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

// ------------------------------------------------------------------ Quaternius ---
// quaternius.com: every pack page states "CC0" and links a Google Drive folder that holds
// the pack's own License.txt (CC0). We download the FBX (or glTF) folder + License.txt.
export const QUATERNIUS = ["cars", "downtowncitymegakit", "backgroundposedhumans"];

async function driveList(folderId) {
  const html = await (await get(`https://drive.google.com/embeddedfolderview?id=${folderId}`)).text();
  const out = [];
  const re = /<a href="([^"]+)"[^>]*>[\s\S]*?<div class="flip-entry-title">([^<]+)/g;
  let m;
  while ((m = re.exec(html))) {
    const url = m[1], title = m[2].trim();
    const folder = url.match(/folders\/([\w-]+)/), file = url.match(/file\/d\/([\w-]+)/);
    out.push({ title, folder: folder?.[1], file: file?.[1] });
  }
  return out;
}

async function driveDownload(id, dest) {
  const res = await get(`https://drive.usercontent.google.com/download?id=${id}&export=download&confirm=t`);
  if (!res.ok) throw new Error(`drive ${id}: ${res.status}`);
  fs.writeFileSync(dest, Buffer.from(await res.arrayBuffer()));
}

async function quaternius(pack) {
  const page = `https://quaternius.com/packs/${pack}.html`;
  const html = await (await get(page)).text();
  if (!/CC0/.test(html)) throw new Error(`${pack}: no CC0 statement on ${page}`);
  const folderId = (html.match(/drive\.google\.com\/drive\/folders\/([\w-]+)/) || [])[1];
  if (!folderId) throw new Error(`${pack}: no Drive folder link`);
  const dir = path.join(VENDOR, "quaternius", pack);
  fs.mkdirSync(dir, { recursive: true });
  const top = await driveList(folderId);
  const lic = top.find((e) => /license/i.test(e.title) && e.file);
  if (!lic) throw new Error(`${pack}: no License.txt in the Drive folder`);
  await driveDownload(lic.file, path.join(dir, "License.txt"));
  const licText = fs.readFileSync(path.join(dir, "License.txt"), "utf8");
  if (!/CC0|Creative Commons Zero|publicdomain\/zero|public domain/i.test(licText)) throw new Error(`${pack}: License.txt is not CC0`);
  const fmt = top.find((e) => /^(glTF|GLTF|FBX)$/i.test(e.title) && e.folder) || top.find((e) => /fbx|gltf/i.test(e.title) && e.folder);
  if (!fmt) throw new Error(`${pack}: no FBX/glTF folder`);
  let n = 0;
  async function walk(id, sub) {
    for (const e of await driveList(id)) {
      if (e.folder) { await walk(e.folder, path.join(sub, e.title)); continue; }
      if (!e.file || !/\.(fbx|gltf|glb|bin|png)$/i.test(e.title)) continue;
      const d = path.join(dir, fmt.title, sub);
      fs.mkdirSync(d, { recursive: true });
      if (!fs.existsSync(path.join(d, e.title))) await driveDownload(e.file, path.join(d, e.title));
      n++;
    }
  }
  await walk(fmt.folder, "");
  const title = (html.match(/<title>([^<|]+)/) || [])[1]?.trim() ?? pack;
  return {
    id: `quaternius/${pack}`, title: `Quaternius — ${title}`, author: "Quaternius (quaternius.com)", url: page,
    license: "CC0 1.0 Universal (public domain dedication)", licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
    evidence: [`${page} — "CC0"`, `quaternius/${pack}/License.txt (from the pack's Drive folder) — ${licText.split(/\r?\n/).find((l) => /CC0|Creative Commons|public domain/i.test(l))?.trim()}`],
    retrieved: new Date().toISOString().slice(0, 10), files: n,
  };
}

// ------------------------------------------------------------------ Poly Haven ---
// polyhaven.com/license: "CC0 means absolute freedom" — every asset is CC0. API: api.polyhaven.com.
export const POLYHAVEN = ["street_lamp_01", "street_lamp_02", "modular_street_seating", "planter_box_01", "planter_box_02", "planter_box_03",
  "bronze_whale_statue", "bronze_ray_statue", "bronze_shark_statue", "wooden_picnic_table", "outdoor_table_chair_set_01", "potted_plant_02"];

async function polyhaven(id) {
  const lic = await (await get("https://polyhaven.com/license")).text();
  if (!/CC0/.test(lic)) throw new Error("polyhaven: licence page does not state CC0");
  const info = await (await get(`https://api.polyhaven.com/info/${id}`)).json();
  const files = await (await get(`https://api.polyhaven.com/files/${id}`)).json();
  const g = files.gltf?.["1k"]?.gltf;
  if (!g) throw new Error(`${id}: no 1k glTF`);
  const dir = path.join(VENDOR, "polyhaven", id);
  fs.mkdirSync(dir, { recursive: true });
  const dl = async (url, rel) => { const p = path.join(dir, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); if (!fs.existsSync(p)) fs.writeFileSync(p, Buffer.from(await (await get(url)).arrayBuffer())); };
  await dl(g.url, `${id}.gltf`);
  for (const [rel, f] of Object.entries(g.include ?? {})) await dl(f.url, rel);
  return {
    id: `polyhaven/${id}`, title: `Poly Haven — ${info.name}`, author: Object.keys(info.authors ?? {}).join(", ") || "Poly Haven",
    url: `https://polyhaven.com/a/${id}`, license: "CC0 1.0 Universal (public domain dedication)", licenseUrl: "https://polyhaven.com/license",
    evidence: ["https://polyhaven.com/license — \"CC0 means absolute freedom\"", `https://api.polyhaven.com/info/${id}`],
    retrieved: new Date().toISOString().slice(0, 10),
  };
}

const extra = [];
for (const p of QUATERNIUS) if (!only.length || only.includes(p) || only.includes("quaternius")) extra.push(["q", p]);
for (const p of POLYHAVEN) if (!only.length || only.includes(p) || only.includes("polyhaven")) extra.push(["ph", p]);
for (const [kind, p] of extra) {
  try {
    const s = kind === "q" ? await quaternius(p) : await polyhaven(p);
    sources.sources = sources.sources.filter((x) => x.id !== s.id).concat(s);
    console.log(`ok   ${s.id.padEnd(36)} ${s.evidence[1]} ${s.files ? `(${s.files} files)` : ""}`);
  } catch (e) {
    console.log(`FAIL ${p}: ${e.message}`);
  }
}
fs.writeFileSync(sourcesFile, JSON.stringify(sources, null, 2) + "\n");
