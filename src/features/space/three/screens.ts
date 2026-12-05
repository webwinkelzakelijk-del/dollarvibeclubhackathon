import * as THREE from "three";
import type { Space } from "@/lib/profile";
import { glow, std } from "./objects";

/**
 * Lane N — brand screens on the building: canvas textures (text / product / YouTube thumbnail /
 * uploaded image) and the screen geometry per slot. Cell-local coordinates like the placements.
 */
export type Screen = Space["screens"][number];
export type Dims = { H: number; top: number; floors: number; cx: number; cz: number };

const W = 640;

function ytId(url?: string) {
  const m = url?.match(/(?:v=|youtu\.be\/|embed\/|shorts\/)([\w-]{11})/);
  return m?.[1] ?? null;
}

function wrap(x: CanvasRenderingContext2D, text: string, maxW: number, maxLines: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    const t = line ? line + " " + w : w;
    if (x.measureText(t).width > maxW && line) {
      lines.push(line);
      line = w;
      if (lines.length === maxLines) break;
    } else line = t;
  }
  if (lines.length < maxLines && line) lines.push(line);
  if (lines.length === maxLines && words.join(" ").length > lines.join(" ").length) lines[maxLines - 1] = lines[maxLines - 1].replace(/\s*\S*$/, "…");
  return lines;
}

const FONT = "'Geist', 'Segoe UI', system-ui, sans-serif";

/** Draws a screen into a canvas texture; async media (image / thumbnail) updates it when loaded. */
export function screenTexture(s: Screen, brand: string, aspect: number, onUpdate?: () => void): THREE.CanvasTexture {
  const h = Math.round(W / aspect);
  const c = document.createElement("canvas");
  c.width = W;
  c.height = h;
  const x = c.getContext("2d")!;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;

  const bg = () => {
    const g = x.createLinearGradient(0, 0, W, h);
    g.addColorStop(0, "#0c1119");
    g.addColorStop(1, "#141c27");
    x.fillStyle = g;
    x.fillRect(0, 0, W, h);
    const r = x.createRadialGradient(W * 0.15, h * 0.1, 10, W * 0.15, h * 0.1, W * 0.8);
    r.addColorStop(0, brand + "88");
    r.addColorStop(1, brand + "00");
    x.fillStyle = r;
    x.fillRect(0, 0, W, h);
  };
  const scan = () => {
    x.globalAlpha = 0.07;
    x.fillStyle = "#000";
    for (let y = 0; y < h; y += 4) x.fillRect(0, y, W, 2);
    x.globalAlpha = 1;
  };
  const drawImg = (img: CanvasImageSource, iw: number, ih: number) => {
    const k = Math.max(W / iw, h / ih);
    x.drawImage(img, (W - iw * k) / 2, (h - ih * k) / 2, iw * k, ih * k);
  };
  const pad = W * 0.06;

  const drawText = () => {
    bg();
    x.fillStyle = brand;
    x.fillRect(pad, pad, 46, 6);
    x.fillStyle = "#ffffff";
    x.font = `700 ${Math.round(h * 0.2)}px ${FONT}`;
    x.textBaseline = "top";
    const tl = wrap(x, s.title ?? "", W - pad * 2, 2);
    tl.forEach((l, i) => x.fillText(l, pad, pad + 22 + i * h * 0.22));
    x.fillStyle = "rgba(244,241,233,0.78)";
    x.font = `400 ${Math.round(h * 0.085)}px ${FONT}`;
    const bl = wrap(x, s.body ?? "", W - pad * 2, 3);
    const y0 = pad + 30 + tl.length * h * 0.22;
    bl.forEach((l, i) => x.fillText(l, pad, y0 + i * h * 0.11));
    scan();
  };
  const drawProduct = () => {
    bg();
    x.fillStyle = brand;
    x.font = `700 ${Math.round(h * 0.07)}px ${FONT}`;
    x.textBaseline = "top";
    x.fillText("FEATURED", pad, pad);
    x.fillStyle = "#ffffff";
    x.font = `700 ${Math.round(h * 0.17)}px ${FONT}`;
    wrap(x, s.title ?? "Product", W * 0.6, 2).forEach((l, i) => x.fillText(l, pad, pad + h * 0.12 + i * h * 0.19));
    if (s.price) {
      x.fillStyle = brand;
      x.font = `800 ${Math.round(h * 0.2)}px ${FONT}`;
      x.textAlign = "right";
      x.fillText(s.price, W - pad, pad + h * 0.1);
      x.textAlign = "left";
    }
    x.fillStyle = "rgba(244,241,233,0.75)";
    x.font = `400 ${Math.round(h * 0.075)}px ${FONT}`;
    wrap(x, s.body ?? "", W - pad * 2, 2).forEach((l, i) => x.fillText(l, pad, h * 0.6 + i * h * 0.1));
    // button
    const bw = W * 0.28;
    const bh = h * 0.16;
    x.fillStyle = brand;
    x.beginPath();
    x.roundRect(W - pad - bw, h - pad - bh, bw, bh, bh / 2);
    x.fill();
    x.fillStyle = "#0c1119";
    x.font = `700 ${Math.round(bh * 0.45)}px ${FONT}`;
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.fillText("Buy →", W - pad - bw / 2, h - pad - bh / 2);
    x.textAlign = "left";
    scan();
  };
  const playBadge = () => {
    const r = h * 0.14;
    x.fillStyle = "rgba(0,0,0,0.55)";
    x.beginPath();
    x.arc(W / 2, h / 2, r, 0, Math.PI * 2);
    x.fill();
    x.fillStyle = "#ffffff";
    x.beginPath();
    x.moveTo(W / 2 - r * 0.35, h / 2 - r * 0.5);
    x.lineTo(W / 2 + r * 0.55, h / 2);
    x.lineTo(W / 2 - r * 0.35, h / 2 + r * 0.5);
    x.fill();
    if (s.title) {
      const g = x.createLinearGradient(0, h * 0.7, 0, h);
      g.addColorStop(0, "rgba(0,0,0,0)");
      g.addColorStop(1, "rgba(0,0,0,0.8)");
      x.fillStyle = g;
      x.fillRect(0, h * 0.6, W, h * 0.4);
      x.fillStyle = "#fff";
      x.font = `700 ${Math.round(h * 0.09)}px ${FONT}`;
      x.textBaseline = "bottom";
      x.fillText(s.title, pad, h - pad * 0.6);
    }
  };
  const load = (src: string, after?: () => void) => {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => {
      drawImg(img, img.naturalWidth, img.naturalHeight);
      after?.();
      tex.needsUpdate = true;
      onUpdate?.();
    };
    img.src = src;
  };

  if (s.kind === "text") drawText();
  else if (s.kind === "product") drawProduct();
  else if (s.kind === "youtube") {
    bg();
    playBadge();
    const id = ytId(s.src);
    if (id) load(`/api/space/yt/${id}`, playBadge);
  } else if (s.kind === "image") {
    bg();
    if (s.src && /^sm_[a-z0-9]{16}$/.test(s.src)) load(`/api/space/media/${s.src}`);
  }
  tex.needsUpdate = true;
  return tex;
}

export const SLOT_ASPECT: Record<Screen["slot"], number> = {
  "facade-led": 1.4,
  "rooftop-billboard": 2.1,
  lobby: 2.1,
  "plaza-front": 0.75,
};

/** Screen mesh for one slot (frame + face), positioned in cell-local coordinates. */
export function buildScreen(s: Screen, dims: Dims, brand: string, onUpdate?: () => void): THREE.Group {
  const g = new THREE.Group();
  g.name = `screen:${s.id}`;
  g.userData.screenId = s.id;
  const { H, top, cx, cz } = dims;
  const tex = screenTexture(s, brand, SLOT_ASPECT[s.slot], onUpdate);
  const face = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, color: new THREE.Color(1.15, 1.15, 1.15) });
  const frame = std("#0f141b", 0.35, 0.6);
  const edge = glow(brand, 1.6);
  const addPanel = (w: number, h: number) => {
    const p = new THREE.Group();
    const back = new THREE.Mesh(new THREE.BoxGeometry(w + 0.012, h + 0.012, 0.008), frame);
    back.position.z = -0.004;
    back.castShadow = true;
    const f = new THREE.Mesh(new THREE.PlaneGeometry(w, h), face);
    f.position.z = 0.0005;
    const e1 = new THREE.Mesh(new THREE.BoxGeometry(w + 0.014, 0.003, 0.009), edge);
    e1.position.set(0, -h / 2 - 0.006, -0.004);
    const e2 = e1.clone();
    e2.position.y = h / 2 + 0.006;
    p.add(back, f, e1, e2);
    return p;
  };

  if (s.slot === "facade-led") {
    // big LED wall on the +X (front-right) facade, over the upper floors
    const h = Math.max(0.14, Math.min(0.42, top - 0.26));
    const w = Math.min(2 * H * 0.86, h * SLOT_ASPECT["facade-led"]);
    const p = addPanel(w, w / SLOT_ASPECT["facade-led"]);
    p.position.set(cx + H + 0.012, Math.max(0.24, top - 0.03 - w / SLOT_ASPECT["facade-led"] / 2), cz);
    p.rotation.y = Math.PI / 2;
    g.add(p);
  } else if (s.slot === "rooftop-billboard") {
    const w = 0.44;
    const h = w / SLOT_ASPECT["rooftop-billboard"];
    const p = addPanel(w, h);
    p.position.set(0, 0.07 + h / 2, 0);
    const legs = std("#9aa5b1", 0.3, 0.8);
    for (const x of [-w / 3, w / 3]) {
      const l = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.075, 0.008), legs);
      l.position.set(x, 0.0375, -0.01);
      g.add(l);
    }
    g.add(p);
    g.position.set(cx - 0.05, top, cz - 0.05);
    g.rotation.y = Math.PI / 4;
  } else if (s.slot === "lobby") {
    const w = 0.3;
    const p = addPanel(w, w / SLOT_ASPECT.lobby);
    p.position.set(cx - 0.12, 0.11, cz + H + 0.01);
    g.add(p);
  } else {
    // plaza-front totem at the front corner of the plot
    const w = 0.12;
    const h = w / SLOT_ASPECT["plaza-front"];
    const p = addPanel(w, h);
    p.position.set(0, 0.05 + h / 2, 0);
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.05, 0.02), frame);
    post.position.y = 0.025;
    g.add(p, post);
    g.position.set(cx + 0.47, 0, cz + 0.47);
    g.rotation.y = Math.PI / 4;
  }
  g.position.y += 0.025; // sidewalk level, like placements (editor-scene G)
  g.traverse((o) => {
    o.userData.screenId = s.id;
  });
  return g;
}
