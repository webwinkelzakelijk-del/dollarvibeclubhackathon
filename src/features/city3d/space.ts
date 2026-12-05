import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { KIT } from "@/lib/city3d";
import type { Space } from "@/lib/profile";
import type { Kit } from "./kit";
import type { Quality } from "./life";

/**
 * Lane K — the EXTERIOR side of a brand's space (profile.space, edited by Lane N):
 *   placements  -> assets from Lane E's kit / library packs (by id) or the brand's custom glb
 *   screens     -> emissive panels (image, text, YouTube thumbnail + play glyph, product card)
 *   ambient     -> accent light colour (used for the night light pool) + cheap GPU point effects
 * Clicking a screen dispatches window CustomEvent "vt:screen-click" { slug, screenId }.
 */
export type SpaceRoom = { slug: string; gx: number; gz: number; top: number; space: Space; customUrl?: string };

const H = KIT.blockSize / 2;
const LOW_CAP = 6; // placements per building on the low tier

/* ------------------------------------------------------------ asset resolution */
type Manifest = { assets?: Record<string, { file: string; node?: string; category?: string; animated?: boolean }>; library?: unknown; libraries?: unknown };
let manifestP: Promise<Manifest | null> | null = null;
function manifest(): Promise<Manifest | null> {
  manifestP ??= fetch("/city3d/manifest.json", { cache: "force-cache" })
    .then((r) => (r.ok ? (r.json() as Promise<Manifest>) : null))
    .catch(() => null);
  return manifestP;
}
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const packs = new Map<string, Promise<THREE.Object3D | null>>();
function pack(url: string) {
  let p = packs.get(url);
  if (!p) {
    p = loader
      .loadAsync(url)
      .then((g) => {
        g.scene.updateMatrixWorld(true);
        return g.scene as THREE.Object3D;
      })
      .catch(() => null);
    packs.set(url, p);
  }
  return p;
}

/** Template object for an asset id (shared geometry/materials; callers clone). */
async function resolveAsset(kit: Kit | null, id: string, customUrl?: string): Promise<{ obj: THREE.Object3D; animated: boolean } | null> {
  if (id === "custom") {
    if (!customUrl) return null;
    const s = await pack(customUrl);
    return s ? { obj: s, animated: false } : null;
  }
  const direct = kit?.part(id);
  if (direct) return { obj: direct, animated: false };
  // library asset: load its pack lazily by category (manifest.library.assets[id])
  const lib = kit?.asset(id);
  if (kit && lib) {
    await kit.ensure([lib.category]);
    const node = kit.part(id);
    if (node) return { obj: node, animated: /^flyer__|^car__|^maglev__/.test(id) };
  }
  const m = await manifest();
  const entry = m?.assets?.[id];
  if (!entry) return null;
  const s = await pack("/city3d/" + entry.file);
  const node = s ? (entry.node ? s.getObjectByName(entry.node) : s) : null;
  return node ? { obj: node, animated: !!entry.animated } : null;
}

const tintCache = new Map<string, THREE.Material>();
function tinted(mat: THREE.Material, hex: string): THREE.Material {
  const key = mat.uuid + hex;
  let t = tintCache.get(key);
  if (!t) {
    t = mat.clone();
    const std = t as THREE.MeshStandardMaterial;
    const brandish = /^(Brand_|LED_)/.test(mat.name);
    if (std.color) {
      if (brandish) std.color.set(hex);
      else std.color.lerp(new THREE.Color(hex), 0.55);
    }
    if (mat.name === KIT.materials.brandLed && std.emissive) std.emissive.set(hex);
    tintCache.set(key, t);
  }
  return t;
}

/* ------------------------------------------------------------ screens */
function youtubeId(url = ""): string | null {
  return /(?:youtu\.be\/|v=|embed\/|shorts\/)([\w-]{11})/.exec(url)?.[1] ?? null;
}

function cardTexture(kind: string, title = "", body = "", price = "", accent = "#72C6BD"): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 288;
  const g = c.getContext("2d")!;
  const grd = g.createLinearGradient(0, 0, 512, 288);
  grd.addColorStop(0, "#0d1420");
  grd.addColorStop(1, "#162338");
  g.fillStyle = grd;
  g.fillRect(0, 0, 512, 288);
  g.strokeStyle = accent;
  g.lineWidth = 6;
  g.strokeRect(3, 3, 506, 282);
  const font = "Geist, Inter, ui-sans-serif, system-ui, sans-serif";
  g.fillStyle = "#ffffff";
  g.textBaseline = "top";
  if (kind === "youtube") {
    g.fillStyle = "#e5322d";
    g.beginPath();
    g.roundRect(196, 94, 120, 84, 22);
    g.fill();
    g.fillStyle = "#fff";
    g.beginPath();
    g.moveTo(240, 114);
    g.lineTo(282, 136);
    g.lineTo(240, 158);
    g.fill();
  }
  let size = kind === "text" ? 54 : 38;
  g.font = `800 ${size}px ${font}`;
  while (g.measureText(title).width > 460 && size > 18) g.font = `800 ${(size -= 2)}px ${font}`;
  g.fillStyle = "#ffffff";
  g.fillText(title, 26, kind === "youtube" ? 206 : 30);
  if (body && kind !== "youtube") {
    g.font = `500 24px ${font}`;
    g.fillStyle = "rgba(244,241,233,0.82)";
    wrap(g, body, 26, 30 + size + 18, 460, 30, kind === "text" ? 5 : 3);
  }
  if (price) {
    g.font = `800 34px ${font}`;
    g.fillStyle = accent;
    g.fillText(price, 26, 226);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
function wrap(g: CanvasRenderingContext2D, text: string, x: number, y: number, w: number, lh: number, max: number) {
  const words = text.split(/\s+/);
  let line = "";
  let n = 0;
  for (const wd of words) {
    const t = line ? line + " " + wd : wd;
    if (g.measureText(t).width > w && line) {
      g.fillText(line, x, y + n * lh);
      if (++n >= max) return;
      line = wd;
    } else line = t;
  }
  if (line) g.fillText(line, x, y + n * lh);
}

const texLoader = new THREE.TextureLoader();
function screenTexture(s: Space["screens"][number], accent: string, onLoad: () => void): THREE.Texture {
  if (s.kind === "image" && s.src) {
    const t = texLoader.load(`/api/space/media/${encodeURIComponent(s.src)}`, onLoad);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }
  if (s.kind === "youtube") {
    const id = youtubeId(s.src);
    const fallback = cardTexture("youtube", s.title ?? "Watch", "", "", accent);
    if (id) {
      texLoader.setCrossOrigin("anonymous");
      texLoader.load(
        `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
        (img) => {
          // draw the thumbnail under the play glyph
          const c = fallback.image as HTMLCanvasElement;
          const g = c.getContext("2d")!;
          g.drawImage(img.image as CanvasImageSource, 0, 0, 512, 288);
          g.fillStyle = "rgba(0,0,0,0.25)";
          g.fillRect(0, 0, 512, 288);
          g.fillStyle = "#e5322d";
          g.beginPath();
          g.roundRect(196, 102, 120, 84, 22);
          g.fill();
          g.fillStyle = "#fff";
          g.beginPath();
          g.moveTo(240, 122);
          g.lineTo(282, 144);
          g.lineTo(240, 166);
          g.fill();
          fallback.needsUpdate = true;
          img.dispose();
          onLoad();
        },
        undefined,
        () => {},
      );
    }
    return fallback;
  }
  return cardTexture(s.kind, s.title ?? "", s.body ?? "", s.kind === "product" ? (s.price ?? "") : "", accent);
}

/* ------------------------------------------------------------ effects (GPU points) */
function effectPoints(kind: string, cx: number, cz: number, top: number, color: string, u: { uTime: { value: number } }): THREE.Points | null {
  if (kind === "none") return null;
  const n = kind === "aurora" ? 90 : 70;
  const pos = new Float32Array(n * 3);
  const seed = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = kind === "aurora" ? 0.3 + Math.random() * 0.2 : 0.25 + Math.random() * 0.35;
    pos.set([cx + Math.cos(a) * r, Math.random() * (top + 0.4), cz + Math.sin(a) * r], i * 3);
    seed[i] = Math.random();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));
  const mode = { sparkles: 0, confetti: 1, aurora: 2, snow: 3 }[kind as "sparkles"] ?? 0;
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: mode === 1 ? THREE.NormalBlending : THREE.AdditiveBlending,
    uniforms: { uTime: u.uTime, uColor: { value: new THREE.Color(color) }, uTop: { value: top + 0.5 }, uMode: { value: mode } },
    vertexShader: `
      attribute float aSeed; uniform float uTime; uniform float uTop; uniform float uMode; varying float vA; varying float vSeed;
      void main() {
        vec3 p = position;
        float t = uTime * (0.15 + aSeed * 0.2);
        if (uMode > 2.5) p.y = uTop - mod(t + aSeed * uTop, uTop);                    // snow falls
        else if (uMode > 0.5 && uMode < 1.5) p.y = uTop - mod(t * 2.0 + aSeed * uTop, uTop); // confetti
        else if (uMode > 1.5) p.y = uTop * 0.75 + sin(t * 3.0 + p.x * 4.0) * 0.08;          // aurora ribbon
        else p.y += sin(t * 6.0 + aSeed * 30.0) * 0.03;                                       // sparkles bob
        vA = uMode < 0.5 ? 0.5 + 0.5 * sin(uTime * 4.0 + aSeed * 40.0) : 0.85;
        vSeed = aSeed;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = (uMode > 1.5 && uMode < 2.5 ? 22.0 : 7.0) * (projectionMatrix[1][1] * 0.9);
      }`,
    fragmentShader: `
      uniform vec3 uColor; uniform float uMode; varying float vA; varying float vSeed;
      void main() {
        vec2 d = gl_PointCoord - 0.5; float r = length(d);
        if (r > 0.5) discard;
        vec3 c = uColor;
        if (uMode > 0.5 && uMode < 1.5) c = vec3(fract(vSeed * 7.0), fract(vSeed * 13.0), fract(vSeed * 3.0)) * 0.6 + 0.4;
        if (uMode > 2.5) c = vec3(1.0);
        gl_FragColor = vec4(c, (1.0 - r * 2.0) * vA);
      }`,
  });
  const pts = new THREE.Points(g, mat);
  pts.frustumCulled = false;
  return pts;
}

/* ------------------------------------------------------------ build */
export type SpaceLayer = {
  group: THREE.Group;
  screens: THREE.Mesh[];
  animated: boolean;
  dispose: () => void;
};

export async function buildSpaces(kit: Kit | null, rooms: SpaceRoom[], quality: Quality, u: { uTime: { value: number }; uNight: { value: number } }, requestRender: () => void): Promise<SpaceLayer> {
  const group = new THREE.Group();
  group.name = "spaces";
  const screens: THREE.Mesh[] = [];
  const owned: { dispose: () => void }[] = [];
  let animated = false;

  for (const r of rooms) {
    const sp = r.space;
    const cx = r.gx + 0.5;
    const cz = r.gz + 0.5;
    // ---- placements
    const list = quality === "low" ? sp.placements.slice(0, LOW_CAP) : sp.placements;
    for (const p of list) {
      const a = await resolveAsset(kit, p.asset, r.customUrl);
      if (!a || (quality === "low" && a.animated)) continue;
      const o = a.obj.clone(true);
      o.position.set(0, 0, 0);
      if (p.asset === "custom") o.scale.setScalar((sp.customModel?.scale ?? 1) * p.scale);
      else o.scale.setScalar(p.scale);
      o.rotation.y = (p.rotY * Math.PI) / 180;
      if (p.anchor === "roof") o.position.set(r.gx + p.x, r.top + p.y, r.gz + p.z);
      else if (p.anchor === "facade-left") {
        o.position.set(cx - H + p.x * 2 * H, p.y, cz + H + 0.01);
      } else if (p.anchor === "facade-right") {
        o.position.set(cx + H + 0.01, p.y, cz + H - p.x * 2 * H);
        o.rotation.y += Math.PI / 2;
      } else o.position.set(r.gx + p.x, 0.025 + p.y, r.gz + p.z);
      o.traverse((c) => {
        const m = c as THREE.Mesh;
        if (!m.isMesh) return;
        m.castShadow = true;
        m.userData.kitShared = true;
        m.userData.slug = r.slug;
        if (p.tint) m.material = Array.isArray(m.material) ? m.material.map((x) => tinted(x, p.tint!)) : tinted(m.material, p.tint);
      });
      o.userData.link = p.link;
      group.add(o);
    }
    // ---- screens
    const accent = sp.ambient?.light ?? "#72C6BD";
    for (const s of sp.screens) {
      const tex = screenTexture(s, accent, requestRender);
      const mat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, side: THREE.DoubleSide });
      owned.push(tex, mat);
      const w = s.slot === "rooftop-billboard" ? 0.62 : s.slot === "lobby" ? 0.42 : s.slot === "plaza-front" ? 0.36 : 0.5;
      const geo = new THREE.PlaneGeometry(w, w * 0.5625);
      owned.push(geo);
      const m = new THREE.Mesh(geo, mat);
      m.renderOrder = 3;
      if (s.slot === "facade-led") {
        m.rotation.y = Math.PI / 2;
        m.position.set(cx + H + 0.012, Math.max(0.5, r.top - 0.3), cz);
      } else if (s.slot === "lobby") {
        m.position.set(cx + 0.08, 0.17, cz + H + 0.012);
      } else if (s.slot === "plaza-front") {
        m.rotation.y = Math.PI / 4;
        m.position.set(r.gx + 0.93, 0.25, r.gz + 0.93);
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.1, 0.02), new THREE.MeshStandardMaterial({ color: "#c9cfd6" }));
        post.position.set(r.gx + 0.93, 0.075, r.gz + 0.93);
        owned.push(post.geometry, post.material as THREE.Material);
        group.add(post);
      } else {
        m.rotation.y = Math.PI / 4;
        m.position.set(cx, r.top + 0.32, cz);
      }
      m.userData = { slug: r.slug, screenId: s.id, link: s.link };
      screens.push(m);
      group.add(m);
    }
    // ---- ambient effect (medium/high only)
    const effect = sp.ambient?.effect ?? "none";
    if (quality !== "low" && effect !== "none") {
      const pts = effectPoints(effect, cx, cz, r.top, accent, u);
      if (pts) {
        owned.push(pts.geometry, pts.material as THREE.Material);
        group.add(pts);
        animated = true;
      }
    }
  }

  return {
    group,
    screens,
    animated,
    dispose: () => owned.forEach((o) => o.dispose()),
  };
}

export function screenClick(slug: string, screenId: string) {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("vt:screen-click", { detail: { slug, screenId } }));
}
