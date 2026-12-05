/**
 * Lane N — test fixtures for the space media pipeline (used by scripts/space-e2e.mts).
 *
 *   npx tsx scripts/space-fixtures.mts
 *
 * Writes into scripts/fixtures/space/:
 *   good.glb           code-made trophy (lathe cup + stem, textured plinth), 2 materials, 1 embedded PNG, < 5k tris
 *   external-uri.glb   same model but the image references an external https URI (must be rejected)
 *   too-many-tris.glb  a flat grid with > 60,000 triangles (must be rejected)
 *   logo.png           600x400 PNG (gradient + shapes) for image screens
 *   fake.png           a text file named .png (must be rejected by content sniffing)
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Document, NodeIO, type Material } from "@gltf-transform/core";
import sharp from "sharp";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "scripts", "fixtures", "space");
mkdirSync(OUT, { recursive: true });

/* --------------------------------- geometry -------------------------------- */

type Geo = { pos: number[]; uv: number[]; idx: number[] };
const geo = (): Geo => ({ pos: [], uv: [], idx: [] });

/** Axis-aligned box centred on (cx, cy, cz); separate vertices per face (flat shading). */
function box(g: Geo, w: number, h: number, d: number, cx = 0, cy = 0, cz = 0) {
  const x = w / 2, y = h / 2, z = d / 2;
  const faces: [number, number, number][][] = [
    [[-x, -y, z], [x, -y, z], [x, y, z], [-x, y, z]], // +Z
    [[x, -y, -z], [-x, -y, -z], [-x, y, -z], [x, y, -z]], // -Z
    [[x, -y, z], [x, -y, -z], [x, y, -z], [x, y, z]], // +X
    [[-x, -y, -z], [-x, -y, z], [-x, y, z], [-x, y, -z]], // -X
    [[-x, y, z], [x, y, z], [x, y, -z], [-x, y, -z]], // +Y
    [[-x, -y, -z], [x, -y, -z], [x, -y, z], [-x, -y, z]], // -Y
  ];
  for (const f of faces) {
    const base = g.pos.length / 3;
    f.forEach(([px, py, pz], i) => {
      g.pos.push(px + cx, py + cy, pz + cz);
      g.uv.push(i === 0 || i === 3 ? 0 : 1, i < 2 ? 1 : 0);
    });
    g.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
}

/** Surface of revolution around Y from a (radius, height) profile. */
function lathe(g: Geo, profile: [number, number][], segments: number, cy = 0) {
  const base = g.pos.length / 3;
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    profile.forEach(([r, y], j) => {
      g.pos.push(Math.cos(a) * r, y + cy, Math.sin(a) * r);
      g.uv.push(i / segments, j / (profile.length - 1));
    });
  }
  const n = profile.length;
  for (let i = 0; i < segments; i++)
    for (let j = 0; j < n - 1; j++) {
      const a = base + i * n + j, b = base + (i + 1) * n + j;
      g.idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
}

/** Torus-ish handle: a ring of radius R (in the XY plane) with tube radius r, offset to (cx, cy). */
function handle(g: Geo, R: number, r: number, cx: number, cy: number, side: 1 | -1) {
  const seg = 16, tube = 8, base = g.pos.length / 3;
  for (let i = 0; i <= seg; i++) {
    const u = -Math.PI / 2 + (i / seg) * Math.PI; // half ring
    for (let j = 0; j <= tube; j++) {
      const v = (j / tube) * Math.PI * 2;
      const rr = R + r * Math.cos(v);
      g.pos.push(cx + side * Math.cos(u) * rr, cy + Math.sin(u) * rr, r * Math.sin(v));
      g.uv.push(i / seg, j / tube);
    }
  }
  for (let i = 0; i < seg; i++)
    for (let j = 0; j < tube; j++) {
      const a = base + i * (tube + 1) + j, b = base + (i + 1) * (tube + 1) + j;
      if (side === 1) g.idx.push(a, b, a + 1, b, b + 1, a + 1);
      else g.idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
}

function normals(g: Geo): number[] {
  const n = new Array(g.pos.length).fill(0);
  for (let t = 0; t < g.idx.length; t += 3) {
    const [a, b, c] = [g.idx[t], g.idx[t + 1], g.idx[t + 2]];
    const p = (i: number) => [g.pos[i * 3], g.pos[i * 3 + 1], g.pos[i * 3 + 2]];
    const [A, B, C] = [p(a), p(b), p(c)];
    const e1 = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], e2 = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
    const fn = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    for (const v of [a, b, c]) for (let k = 0; k < 3; k++) n[v * 3 + k] += fn[k];
  }
  for (let i = 0; i < n.length; i += 3) {
    const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1;
    n[i] /= l; n[i + 1] /= l; n[i + 2] /= l;
  }
  return n;
}

function addMesh(doc: Document, name: string, g: Geo, material: Material) {
  const buffer = doc.getRoot().listBuffers()[0];
  const prim = doc
    .createPrimitive()
    .setAttribute("POSITION", doc.createAccessor().setType("VEC3").setArray(new Float32Array(g.pos)).setBuffer(buffer))
    .setAttribute("NORMAL", doc.createAccessor().setType("VEC3").setArray(new Float32Array(normals(g))).setBuffer(buffer))
    .setAttribute("TEXCOORD_0", doc.createAccessor().setType("VEC2").setArray(new Float32Array(g.uv)).setBuffer(buffer))
    .setIndices(doc.createAccessor().setType("SCALAR").setArray(new Uint16Array(g.idx)).setBuffer(buffer))
    .setMaterial(material);
  return doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(prim));
}

/* ---------------------------------- models --------------------------------- */

async function plinthTexture(): Promise<Buffer> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1B2433"/><stop offset="1" stop-color="#0E141E"/></linearGradient></defs>
    <rect width="128" height="128" fill="url(#g)"/>
    <rect x="10" y="10" width="108" height="108" fill="none" stroke="#F2C06B" stroke-width="5"/>
    <rect x="22" y="52" width="84" height="24" rx="4" fill="#F2C06B"/>
    <circle cx="64" cy="30" r="8" fill="#72C6BD"/><circle cx="64" cy="98" r="8" fill="#72C6BD"/>
  </svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

async function trophy(): Promise<Document> {
  const doc = new Document();
  doc.createBuffer("main");
  const tex = doc.createTexture("plinth").setImage(new Uint8Array(await plinthTexture())).setMimeType("image/png");
  const gold = doc.createMaterial("gold").setBaseColorFactor([1.0, 0.76, 0.3, 1]).setMetallicFactor(1).setRoughnessFactor(0.28).setDoubleSided(true);
  const plinth = doc.createMaterial("plinth").setBaseColorFactor([1, 1, 1, 1]).setBaseColorTexture(tex).setMetallicFactor(0).setRoughnessFactor(0.6);

  const base = geo();
  box(base, 0.9, 0.22, 0.9, 0, 0.11, 0);
  box(base, 0.7, 0.14, 0.7, 0, 0.29, 0);

  const cup = geo();
  // stem + foot + cup (outer wall, rim, inner wall) as one lathe profile (radius, height)
  lathe(cup, [[0.0, 0.36], [0.26, 0.36], [0.26, 0.4], [0.12, 0.46], [0.07, 0.6], [0.06, 0.8], [0.1, 0.9], [0.22, 0.98], [0.32, 1.1], [0.38, 1.3], [0.4, 1.5], [0.42, 1.55], [0.37, 1.55], [0.35, 1.32], [0.28, 1.12], [0.0, 1.05]], 48);
  handle(cup, 0.17, 0.035, 0.38, 1.3, 1);
  handle(cup, 0.17, 0.035, -0.38, 1.3, -1);

  const scene = doc.createScene("trophy");
  scene.addChild(addMesh(doc, "plinth", base, plinth));
  scene.addChild(addMesh(doc, "cup", cup, gold));
  doc.getRoot().setDefaultScene(scene);
  return doc;
}

function grid(n: number): Document {
  const doc = new Document();
  doc.createBuffer("main");
  const g = geo();
  for (let i = 0; i <= n; i++)
    for (let j = 0; j <= n; j++) {
      g.pos.push(i / n - 0.5, Math.sin(i * 0.3) * Math.cos(j * 0.3) * 0.02, j / n - 0.5);
      g.uv.push(i / n, j / n);
    }
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      const a = i * (n + 1) + j, b = (i + 1) * (n + 1) + j;
      g.idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
  const mat = doc.createMaterial("grey").setBaseColorFactor([0.6, 0.6, 0.6, 1]);
  const scene = doc.createScene("grid");
  scene.addChild(addMesh(doc, "grid", g, mat));
  doc.getRoot().setDefaultScene(scene);
  return doc;
}

/** Rewrite a GLB's JSON chunk (keeps the BIN chunk as is). */
function patchGlbJson(glb: Uint8Array, fn: (json: { images?: { uri?: string; bufferView?: number; mimeType?: string }[] }) => void): Buffer {
  const buf = Buffer.from(glb);
  const jsonLen = buf.readUInt32LE(12);
  const json = JSON.parse(buf.toString("utf8", 20, 20 + jsonLen));
  fn(json);
  let text = Buffer.from(JSON.stringify(json), "utf8");
  const pad = (4 - (text.length % 4)) % 4;
  text = Buffer.concat([text, Buffer.alloc(pad, 0x20)]);
  const rest = buf.subarray(20 + jsonLen); // BIN chunk (header + data)
  const header = Buffer.alloc(12);
  header.write("glTF", 0, "ascii");
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(12 + 8 + text.length + rest.length, 8);
  const jh = Buffer.alloc(8);
  jh.writeUInt32LE(text.length, 0);
  jh.writeUInt32LE(0x4e4f534a, 4);
  return Buffer.concat([header, jh, text, rest]);
}

function countTris(doc: Document) {
  let t = 0;
  for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) t += (p.getIndices()?.getCount() ?? 0) / 3;
  return t;
}

/* ----------------------------------- main ---------------------------------- */

const io = new NodeIO();
const write = (name: string, data: Uint8Array | Buffer | string) => {
  writeFileSync(path.join(OUT, name), data);
  console.log(`  ${name.padEnd(18)} ${(typeof data === "string" ? Buffer.byteLength(data) : data.length).toLocaleString("en")} bytes`);
};

console.log(`Writing fixtures to ${path.relative(ROOT, OUT)}/`);

const t = await trophy();
const goodTris = countTris(t);
if (goodTris >= 5000) throw new Error(`good.glb has ${goodTris} tris (must be < 5000)`);
const good = await io.writeBinary(t);
write("good.glb", good);
console.log(`    ${goodTris} triangles, ${t.getRoot().listMaterials().length} materials, ${t.getRoot().listTextures().length} texture`);

write(
  "external-uri.glb",
  patchGlbJson(good, (json) => {
    for (const im of json.images ?? []) {
      delete im.bufferView;
      delete im.mimeType;
      im.uri = "https://example.com/textures/plinth.png";
    }
  }),
);

const g = grid(180);
write("too-many-tris.glb", await io.writeBinary(g));
console.log(`    ${countTris(g).toLocaleString("en")} triangles`);

const logoSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2B1E5C"/><stop offset="0.55" stop-color="#C0367A"/><stop offset="1" stop-color="#F2C06B"/></linearGradient>
    <radialGradient id="sun" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#FFF4D6"/><stop offset="1" stop-color="#F2C06B"/></radialGradient>
  </defs>
  <rect width="600" height="400" fill="url(#bg)"/>
  <circle cx="300" cy="180" r="96" fill="url(#sun)"/>
  <polygon points="300,60 340,150 260,150" fill="#2B1E5C" opacity="0.85"/>
  <rect x="150" y="280" width="300" height="56" rx="28" fill="#10151D" opacity="0.85"/>
  <rect x="180" y="300" width="240" height="16" rx="8" fill="#72C6BD"/>
  <g fill="none" stroke="#FFFFFF" stroke-width="6" opacity="0.6"><path d="M40 360 Q 150 300 260 360"/><path d="M340 360 Q 450 300 560 360"/></g>
</svg>`;
write("logo.png", await sharp(Buffer.from(logoSvg)).png().toBuffer());

write("fake.png", "This is not a PNG. It is a plain text file with a .png extension, used to check content sniffing.\n");
console.log("done");
