import "server-only";
import { and, count, eq } from "drizzle-orm";
import { getDb } from "@/db";
import type { User } from "@/db/schema";
import { spaceMedia } from "@/db/schema-space";
import { HttpError } from "@/lib/auth";
import { newId, sha256 } from "@/lib/crypto";
import { getPlanState, rateLimit } from "@/lib/business/server";
import { limitsFor, MEDIA_LIMITS } from "../limits";
import { LimitError } from "./space";

/**
 * Lane N — brand media for spaces, stored in Postgres (no disk / object storage in production).
 *  - images: PNG / JPEG / WebP ≤ 1.5 MB, content-sniffed, decoded + re-encoded to WebP (≤ 1600 px)
 *    by sharp — whatever came in, only freshly encoded pixels go out.
 *  - models: .glb ≤ 3 MB (Pro / Flagship), parsed with glTF-Transform: no external or data URIs,
 *    only allow-listed extensions, ≤ 60k triangles, ≤ 2048 px textures, extras stripped;
 *    re-compressed with meshopt + WebP textures.
 * Served immutable from /api/space/media/<id>.
 */

const MAX_MEDIA_PER_USER = 120;

type Sniffed = "image/png" | "image/jpeg" | "image/webp" | "model/gltf-binary" | null;

export function sniff(buf: Buffer): Sniffed {
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.length >= 12 && buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") return "image/webp";
  if (buf.length >= 12 && buf.toString("ascii", 0, 4) === "glTF") return "model/gltf-binary";
  return null;
}

async function quota(user: User) {
  const db = await getDb();
  const [{ n }] = await db.select({ n: count() }).from(spaceMedia).where(eq(spaceMedia.ownerId, user.id));
  if (Number(n) >= MAX_MEDIA_PER_USER) throw new HttpError(413, `Media library full (${MAX_MEDIA_PER_USER} files).`);
}

async function store(user: User, kind: "image" | "model", mime: string, bytes: Buffer, meta: Record<string, unknown>) {
  const db = await getDb();
  const hash = sha256(bytes.toString("base64"));
  // identical upload by the same owner -> reuse
  const [dup] = await db
    .select({ id: spaceMedia.id, meta: spaceMedia.meta })
    .from(spaceMedia)
    .where(and(eq(spaceMedia.ownerId, user.id), eq(spaceMedia.sha256, hash)))
    .limit(1);
  if (dup) return { id: dup.id, kind, mime, size: bytes.length, url: `/api/space/media/${dup.id}`, meta: dup.meta };
  const id = newId("sm");
  await db.insert(spaceMedia).values({ id, ownerId: user.id, kind, mime, bytes, size: bytes.length, sha256: hash, meta });
  return { id, kind, mime, size: bytes.length, url: `/api/space/media/${id}`, meta };
}

/* --------------------------------- images --------------------------------- */

export async function uploadImage(user: User, buf: Buffer) {
  rateLimit(`space:media:${user.id}`, 30, 10 * 60_000);
  if (buf.length > MEDIA_LIMITS.imageBytes) throw new HttpError(413, "Images must be 1.5 MB or smaller.");
  const type = sniff(buf);
  if (type !== "image/png" && type !== "image/jpeg" && type !== "image/webp") throw new HttpError(415, "Only PNG, JPEG or WebP images are accepted.");
  await quota(user);
  const sharp = (await import("sharp")).default;
  let out: { data: Buffer; info: { width: number; height: number } };
  try {
    out = await sharp(buf, { limitInputPixels: 36_000_000, animated: false, failOn: "error" })
      .rotate()
      .resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 82, effort: 4 })
      .toBuffer({ resolveWithObject: true });
  } catch {
    throw new HttpError(415, "That image could not be decoded.");
  }
  return store(user, "image", "image/webp", out.data, { w: out.info.width, h: out.info.height, from: type });
}

/* --------------------------------- models --------------------------------- */

const ALLOWED_EXT = new Set([
  "KHR_materials_emissive_strength",
  "KHR_materials_clearcoat",
  "KHR_materials_ior",
  "KHR_materials_iridescence",
  "KHR_materials_sheen",
  "KHR_materials_specular",
  "KHR_materials_transmission",
  "KHR_materials_unlit",
  "KHR_materials_volume",
  "KHR_materials_anisotropy",
  "KHR_texture_transform",
  "KHR_mesh_quantization",
  "EXT_meshopt_compression",
  "EXT_texture_webp",
  "KHR_lights_punctual",
]);

type GltfJson = {
  asset?: { version?: string };
  buffers?: { uri?: string; byteLength: number }[];
  images?: { uri?: string; mimeType?: string; bufferView?: number }[];
  extensionsUsed?: string[];
  extensionsRequired?: string[];
};

/** Structural pre-check on the raw GLB container + JSON chunk (before any decoding). */
function precheckGlb(buf: Buffer): GltfJson {
  if (buf.length < 20 || buf.toString("ascii", 0, 4) !== "glTF") throw new HttpError(415, "Not a binary glTF (.glb) file.");
  const version = buf.readUInt32LE(4);
  const total = buf.readUInt32LE(8);
  if (version !== 2) throw new HttpError(415, "Only glTF 2.0 is supported.");
  if (total !== buf.length) throw new HttpError(400, "Corrupt .glb (length mismatch).");
  const jsonLen = buf.readUInt32LE(12);
  if (buf.readUInt32LE(16) !== 0x4e4f534a || 20 + jsonLen > buf.length) throw new HttpError(400, "Corrupt .glb (no JSON chunk).");
  const text = buf.toString("utf8", 20, 20 + jsonLen);
  if (/<\s*script|javascript:/i.test(text)) throw new HttpError(400, "Model rejected: it contains script-like content.");
  let json: GltfJson;
  try {
    json = JSON.parse(text) as GltfJson;
  } catch {
    throw new HttpError(400, "Corrupt .glb (invalid JSON).");
  }
  for (const b of json.buffers ?? []) if (b.uri !== undefined) throw new HttpError(400, "Model rejected: buffers must be embedded in the .glb (no external or data: URIs).");
  for (const im of json.images ?? []) {
    if (im.uri !== undefined) throw new HttpError(400, "Model rejected: textures must be embedded in the .glb (no external or data: URIs).");
    if (im.mimeType && !["image/png", "image/jpeg", "image/webp"].includes(im.mimeType)) throw new HttpError(400, `Model rejected: texture type ${im.mimeType} is not supported (PNG, JPEG or WebP).`);
  }
  const used = new Set([...(json.extensionsUsed ?? []), ...(json.extensionsRequired ?? [])]);
  for (const e of used) if (!ALLOWED_EXT.has(e)) throw new HttpError(400, `Model rejected: extension ${e} is not allowed${e === "KHR_draco_mesh_compression" ? " (export without Draco; we compress with meshopt)" : ""}.`);
  return json;
}

let ioPromise: Promise<{ io: import("@gltf-transform/core").NodeIO; enc: unknown }> | null = null;
async function gltfIO() {
  ioPromise ??= (async () => {
    const [{ NodeIO }, { ALL_EXTENSIONS }, mo] = await Promise.all([import("@gltf-transform/core"), import("@gltf-transform/extensions"), import("meshoptimizer")]);
    await Promise.all([mo.MeshoptDecoder.ready, mo.MeshoptEncoder.ready]);
    const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": mo.MeshoptDecoder, "meshopt.encoder": mo.MeshoptEncoder });
    return { io, enc: mo.MeshoptEncoder };
  })();
  return ioPromise;
}

const TRI = 4, STRIP = 5, FAN = 6;

export async function uploadModel(user: User, buf: Buffer) {
  rateLimit(`space:model:${user.id}`, 10, 10 * 60_000);
  const plan = limitsFor((await getPlanState(user.id)).plan);
  if (!plan.customModel) throw new LimitError("Custom 3D models are part of Pro and Flagship.", "customModel", plan.plan);
  if (buf.length > MEDIA_LIMITS.modelBytes) throw new HttpError(413, "Models must be 3 MB or smaller.");
  precheckGlb(buf);
  await quota(user);

  const { io } = await gltfIO();
  let doc: import("@gltf-transform/core").Document;
  try {
    doc = await io.readBinary(new Uint8Array(buf));
  } catch (e) {
    throw new HttpError(400, `Model could not be parsed: ${(e as Error).message?.slice(0, 160) ?? "invalid glTF"}`);
  }
  const root = doc.getRoot();

  // triangles
  let tris = 0;
  for (const mesh of root.listMeshes())
    for (const prim of mesh.listPrimitives()) {
      const n = prim.getIndices()?.getCount() ?? prim.getAttribute("POSITION")?.getCount() ?? 0;
      const mode = prim.getMode();
      if (mode === TRI) tris += Math.floor(n / 3);
      else if (mode === STRIP || mode === FAN) tris += Math.max(0, n - 2);
    }
  if (tris > MEDIA_LIMITS.modelTris) throw new HttpError(400, `Model has ${tris.toLocaleString("en")} triangles — the limit is ${MEDIA_LIMITS.modelTris.toLocaleString("en")}. Decimate it and try again.`);
  if (tris === 0) throw new HttpError(400, "Model has no triangle meshes.");

  // textures
  let maxTex = 0;
  for (const t of root.listTextures()) {
    const mime = t.getMimeType();
    if (!["image/png", "image/jpeg", "image/webp"].includes(mime)) throw new HttpError(400, `Texture type ${mime || "unknown"} is not supported.`);
    const size = t.getSize();
    if (!size) throw new HttpError(400, "A texture could not be read.");
    maxTex = Math.max(maxTex, size[0], size[1]);
  }
  if (maxTex > MEDIA_LIMITS.modelTexturePx) throw new HttpError(400, `Textures must be ${MEDIA_LIMITS.modelTexturePx} px or smaller (found ${maxTex} px).`);

  // strip extras / unknown payloads everywhere, cameras are not needed
  for (const list of [root.listNodes(), root.listMeshes(), root.listMaterials(), root.listTextures(), root.listScenes(), root.listAccessors(), root.listAnimations(), root.listSkins(), root.listBuffers()])
    for (const p of list as { setExtras: (e: Record<string, unknown>) => void }[]) p.setExtras({});
  root.setExtras({});
  for (const c of root.listCameras()) c.dispose();

  // bounds (for auto-fit in the scene)
  const scene = root.getDefaultScene() ?? root.listScenes()[0];
  if (!scene) throw new HttpError(400, "Model has no scene.");
  const bb = sceneBounds(scene);
  const size = [bb.max[0] - bb.min[0], bb.max[1] - bb.min[1], bb.max[2] - bb.min[2]].map((v) => Math.round(v * 1000) / 1000);
  if (!size.every((v) => Number.isFinite(v)) || Math.max(...size) <= 0) throw new HttpError(400, "Model has no visible geometry.");

  // re-compress: textures -> WebP (<= 1024 px) with our sharp, geometry -> EXT_meshopt_compression.
  // (Deliberately not @gltf-transform/functions: it loads a second sharp build that clashes with ours.)
  // Node names and hierarchy are untouched (no flatten / join).
  try {
    const { EXTMeshoptCompression, EXTTextureWebP } = await import("@gltf-transform/extensions");
    const sharp = (await import("sharp")).default;
    const textures = root.listTextures();
    for (const t of textures) {
      const img = t.getImage();
      if (!img) continue;
      const webp = await sharp(Buffer.from(img), { limitInputPixels: 2048 * 2048 * 2, failOn: "error" })
        .resize({ width: 1024, height: 1024, fit: "inside", withoutEnlargement: true })
        .webp({ quality: 82, effort: 4 })
        .toBuffer();
      t.setImage(new Uint8Array(webp)).setMimeType("image/webp");
      if (t.getURI()) t.setURI(t.getURI().replace(/\.(png|jpe?g)$/i, ".webp"));
    }
    if (textures.length) doc.createExtension(EXTTextureWebP).setRequired(true);
    doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  } catch (e) {
    throw new HttpError(400, `Model could not be optimised: ${(e as Error).message?.slice(0, 160)}`);
  }
  const out = Buffer.from(await io.writeBinary(doc));
  if (out.length > MEDIA_LIMITS.modelBytes) throw new HttpError(413, "Model is still larger than 3 MB after compression.");
  return store(user, "model", "model/gltf-binary", out, {
    tris,
    textures: root.listTextures().length,
    maxTexture: maxTex,
    size,
    min: bb.min.map((v) => Math.round(v * 1000) / 1000),
    max: bb.max.map((v) => Math.round(v * 1000) / 1000),
    originalBytes: buf.length,
  });
}

/** World-space AABB of a scene from POSITION accessor bounds (no pixel / functions dependency). */
function sceneBounds(scene: import("@gltf-transform/core").Scene): { min: number[]; max: number[] } {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  scene.traverse((node) => {
    const mesh = node.getMesh();
    if (!mesh) return;
    const m = node.getWorldMatrix();
    for (const prim of mesh.listPrimitives()) {
      const pos = prim.getAttribute("POSITION");
      if (!pos) continue;
      const lo = pos.getMinNormalized([]);
      const hi = pos.getMaxNormalized([]);
      for (let i = 0; i < 8; i++) {
        const x = i & 1 ? hi[0] : lo[0];
        const y = i & 2 ? hi[1] : lo[1];
        const z = i & 4 ? hi[2] : lo[2];
        const p = [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];
        for (let k = 0; k < 3; k++) {
          min[k] = Math.min(min[k], p[k]);
          max[k] = Math.max(max[k], p[k]);
        }
      }
    }
  });
  return { min, max };
}

export async function uploadMedia(user: User, buf: Buffer) {
  const t = sniff(buf);
  if (t === "model/gltf-binary") return uploadModel(user, buf);
  return uploadImage(user, buf);
}

export async function readMedia(id: string) {
  if (!/^sm_[a-z0-9]{16}$/.test(id)) return null;
  const db = await getDb();
  const [row] = await db.select({ mime: spaceMedia.mime, bytes: spaceMedia.bytes, sha256: spaceMedia.sha256 }).from(spaceMedia).where(eq(spaceMedia.id, id)).limit(1);
  return row ?? null;
}

export async function listMedia(user: User) {
  const db = await getDb();
  const rows = await db
    .select({ id: spaceMedia.id, kind: spaceMedia.kind, size: spaceMedia.size, meta: spaceMedia.meta, createdAt: spaceMedia.createdAt })
    .from(spaceMedia)
    .where(eq(spaceMedia.ownerId, user.id));
  return rows
    .sort((a, b) => +b.createdAt - +a.createdAt)
    .map((r) => ({ id: r.id, kind: r.kind, size: r.size, meta: r.meta, url: `/api/space/media/${r.id}`, createdAt: r.createdAt.toISOString() }));
}
