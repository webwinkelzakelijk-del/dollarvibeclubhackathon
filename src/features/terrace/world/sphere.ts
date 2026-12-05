import * as THREE from "three";
import { paintCard, type AdCard } from "@/features/terrace/ads/content";
import { NOISE_GLSL, type DomeInfo, type Quality, type WorldUniforms } from "./shared";

/**
 * Kevin: "the dome like the Sphere in Las Vegas". The OUTSIDE of the dome becomes an LED skin playing
 * shader-generated content wrapped 360°: one sphere mesh (64 x 24, upper hemisphere, front faces only),
 * one shader, the time uniform only. Playlist (16 s each, 1.2 s cross-fade): the Vibe Tribe eye (gold +
 * teal), "VIBE TRIBE · THE BUSINESS DISTRICT" banner, the earth, a sponsor takeover (T-6's card painted
 * once into a CanvasTexture and wrapped 3x), colour fields with particle waves, the moon.
 * Fine LED dot grid up close (smooth at distance; none on low). The arch opening of T-5's portal stays a
 * window into the mall. A soft colour-matched light pool spills on the island at night (one additive ring).
 * Visibility: setSkin(v) (1 = arrival / outside, 0 = inside overview, cross-fades with the Enter glide),
 * and the skin also fades in when the ortho camera zooms far out (a wide shot is an exterior view).
 */
export type Sphere = {
  group: THREE.Group;
  /** manual skin (the entrance reveal) */
  setSkin: (v: number) => void;
  /** per render: camera-driven fade (wide shots) */
  follow: (camera: THREE.Camera) => void;
  update: (t: number) => void;
  readonly visible: boolean;
  /** the item now on screen (tests / overlays) */
  item: () => string;
  /** pin one playlist item (demos / screenshots); null = playlist */
  force: (i: number | null) => void;
  setQuality: (q: Quality) => void;
  /** sponsor takeover under the ray -> slug */
  pick: (ray: THREE.Raycaster) => { slug: string | null } | null;
  dispose: () => void;
};

export const SPHERE_ITEMS = ["eye", "banner", "earth", "sponsor", "fields", "moon"] as const;
const ITEM_S = 16;
const FADE_S = 1.2;
/** average colour of each item: the light pool on the island */
const SPILL: [number, number, number][] = [
  [0.45, 0.62, 0.55],
  [0.45, 0.3, 0.6],
  [0.25, 0.45, 0.85],
  [0.9, 0.75, 0.4],
  [0.6, 0.35, 0.7],
  [0.55, 0.57, 0.62],
];

export function buildSphere(dome: DomeInfo, u: WorldUniforms, opts: { quality: Quality; cards: () => AdCard[]; requestRender: () => void }): Sphere {
  const group = new THREE.Group();
  group.name = "vt-world-sphere";
  let quality = opts.quality;
  const R = dome.R * 1.004;

  // banner text: painted once
  const bannerCv = document.createElement("canvas");
  bannerCv.width = 2048;
  bannerCv.height = 160;
  {
    const g = bannerCv.getContext("2d")!;
    g.clearRect(0, 0, 2048, 160);
    g.font = `900 104px "Geist", "Inter", "Segoe UI", system-ui, sans-serif`;
    g.textBaseline = "middle";
    const parts: [string, string][] = [
      ["VIBE TRIBE", "#F2C06B"],
      ["  ·  ", "#72C6BD"],
      ["THE BUSINESS DISTRICT", "#F4F1E9"],
      ["  ·  ", "#72C6BD"],
    ];
    let w = 0;
    for (const [s] of parts) w += g.measureText(s).width;
    const k = Math.min(1, 2000 / w);
    g.setTransform(k, 0, 0, 1, (2048 - w * k) / 2, 0);
    let x = 0;
    for (const [s, c] of parts) {
      g.fillStyle = c;
      g.fillText(s, x, 84);
      x += g.measureText(s).width;
    }
  }
  const bannerTex = new THREE.CanvasTexture(bannerCv);
  bannerTex.colorSpace = THREE.SRGBColorSpace;
  bannerTex.wrapS = THREE.RepeatWrapping;
  bannerTex.anisotropy = 4;

  // sponsor takeover: painted when the item comes up
  const adCv = document.createElement("canvas");
  adCv.width = 1024;
  adCv.height = 256;
  const adTex = new THREE.CanvasTexture(adCv);
  adTex.colorSpace = THREE.SRGBColorSpace;
  adTex.wrapS = THREE.RepeatWrapping;
  adTex.anisotropy = 4;
  let adCard: AdCard | null = null;
  let adRound = -1;

  const uni = {
    uTime: u.uTime,
    uNight: u.uNight,
    uSkin: { value: 0 },
    uA: { value: 0 },
    uB: { value: 1 },
    uMix: { value: 0 },
    uT: { value: 0 },
    uGrid: { value: quality === "low" ? 0 : 1 },
    uBanner: { value: bannerTex },
    uAd: { value: adTex },
    uBrand: { value: new THREE.Color("#F2C06B") },
    uC: { value: new THREE.Vector3(dome.cx, dome.baseY, dome.cz) },
    uS: { value: new THREE.Vector3(R, R * dome.scaleY, R) },
    uArch: { value: new THREE.Vector2(Math.PI / 4, 3.0) },
  };
  const geo = new THREE.SphereGeometry(1, 64, 24, 0, Math.PI * 2, 0, Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    uniforms: uni,
    vertexShader: /* glsl */ `
      uniform vec3 uC; uniform vec3 uS;
      varying vec3 vD; varying vec3 vW;
      void main() {
        vD = position;
        vec3 w = uC + position * uS;
        vW = w;
        gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform float uNight; uniform float uSkin; uniform float uA; uniform float uB; uniform float uMix; uniform float uT;
      uniform float uGrid; uniform sampler2D uBanner; uniform sampler2D uAd; uniform vec3 uBrand; uniform vec3 uC; uniform vec3 uS; uniform vec2 uArch;
      varying vec3 vD; varying vec3 vW;
      ${NOISE_GLSL}
      const float PI = 3.14159265;
      const vec3 GOLD = vec3(0.95, 0.75, 0.42);
      const vec3 TEAL = vec3(0.45, 0.78, 0.74);
      const vec3 INK = vec3(0.04, 0.06, 0.09);
      float lonOf(vec3 d) { return atan(d.z, d.x); }
      vec3 eye(vec3 d, float t) {
        // the eye looks toward the default camera and wanders a little
        float sw = sin(t * 0.11); float lo = PI / 4.0 + 0.82 * sw / (abs(sw) + 0.12) + 0.05 * sin(t * 0.9), la = 0.52 + sin(t * 0.23) * 0.06;
        vec3 e = vec3(cos(la) * cos(lo), sin(la), cos(la) * sin(lo));
        float a = acos(clamp(dot(d, e), -1.0, 1.0));
        vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), e));
        vec3 up = cross(e, side);
        vec2 p = vec2(dot(d, side), dot(d, up));
        float ang = atan(p.y, p.x);
        // blink every ~7 s
        float ph = fract(t / 7.0);
        float lid = max(0.03, 1.0 - smoothstep(0.95, 0.97, ph) * (1.0 - smoothstep(0.98, 1.0, ph)));
        float open = step(abs(p.y), 0.3 * lid * max(0.0, 1.0 - pow(p.x / 0.6, 2.0)));
        vec3 sclera = mix(vec3(0.62, 0.6, 0.57), vec3(0.2, 0.19, 0.2), smoothstep(0.2, 0.6, a));
        float fib = w_noise(vec2(ang * 9.0, a * 9.0)) * 0.6 + w_noise(vec2(ang * 31.0, a * 21.0)) * 0.4;
        vec3 iris = mix(TEAL * 0.5, GOLD * 0.62, smoothstep(0.08, 0.24, a));
        iris *= 0.6 + 0.7 * fib;
        iris = mix(iris, GOLD * 0.95, smoothstep(0.225, 0.245, a) * smoothstep(0.275, 0.255, a));
        vec3 c = mix(iris, sclera, smoothstep(0.26, 0.28, a));
        c = mix(INK, c, smoothstep(0.085, 0.105, a));
        c += vec3(1.0) * smoothstep(0.04, 0.015, length(p - vec2(-0.06, 0.06)));
        vec3 skin = mix(vec3(0.006, 0.01, 0.02), vec3(0.02, 0.015, 0.035), d.y);
        return mix(skin + TEAL * 0.035 * w_noise(d.xz * 8.0 + t * 0.2), c, open);
      }
      vec3 banner(vec3 d, float t) {
        float lon = lonOf(d), lat = asin(clamp(d.y, -1.0, 1.0));
        vec3 bg = mix(vec3(0.07, 0.03, 0.16), vec3(0.02, 0.1, 0.16), d.y);
        float n = w_fbm(vec2(lon * 2.0 - t * 0.1, lat * 3.0 + t * 0.05));
        bg += mix(vec3(0.35, 0.12, 0.5), TEAL * 0.5, n) * smoothstep(0.35, 0.8, n) * 0.6;
        // sparkle field
        vec2 sp = vec2(lon * 60.0, lat * 60.0 - t * 2.0);
        bg += GOLD * step(0.985, w_hash(floor(sp))) * smoothstep(0.5, 0.0, length(fract(sp) - 0.5)) * 1.2;
        // two text bands scrolling opposite ways
        float v1 = (lat - 0.12) / 0.2;
        float v2 = (lat - 0.62) / 0.13;
        vec4 tx = vec4(0.0);
        if (v1 > 0.0 && v1 < 1.0) tx = texture2D(uBanner, vec2(fract(-lon / (2.0 * PI) * 2.0 - t * 0.02), v1));
        if (v2 > 0.0 && v2 < 1.0) tx = texture2D(uBanner, vec2(fract(-lon / (2.0 * PI) * 3.0 + t * 0.015), v2)) * 0.9;
        return mix(bg, tx.rgb * 1.3, tx.a);
      }
      vec3 earth(vec3 d, float t) {
        float lon = lonOf(d) + t * 0.05;
        vec2 q = vec2(cos(lon), sin(lon));
        float lat = d.y;
        float n = 0.5 * (w_fbm(vec2(q.x * 2.2 + 3.0, lat * 2.6)) + w_fbm(vec2(q.y * 2.2 - 1.0, lat * 2.6 + 5.0)));
        float land = smoothstep(0.46, 0.49, n);
        vec3 ocean = mix(vec3(0.02, 0.12, 0.35), vec3(0.05, 0.3, 0.55), w_noise(q * 6.0 + lat));
        vec3 ground = mix(vec3(0.15, 0.35, 0.12), vec3(0.55, 0.45, 0.25), smoothstep(0.55, 0.7, n));
        ground = mix(ground, vec3(0.92), smoothstep(0.86, 0.93, lat));
        vec3 c = mix(ocean, ground, land);
        float cl = smoothstep(0.55, 0.8, 0.5 * (w_fbm(vec2(q.x * 3.0 - t * 0.02, lat * 4.0)) + w_fbm(vec2(q.y * 3.0 + 7.0, lat * 4.0 + t * 0.01))));
        c = mix(c, vec3(1.0), cl * 0.85);
        // night side with city lights
        float sun = dot(normalize(vec3(q.x, lat, q.y)), normalize(vec3(cos(t * 0.03), 0.3, sin(t * 0.03))));
        float lit = smoothstep(-0.2, 0.2, sun);
        vec3 nightC = vec3(1.0, 0.75, 0.4) * land * step(0.75, w_hash(floor(vec2(lon * 90.0, lat * 90.0)))) * 0.8;
        c = mix(c * 0.08 + nightC, c, lit);
        c += vec3(0.25, 0.5, 1.0) * pow(1.0 - abs(d.y - 0.5) * 2.0, 6.0) * 0.0;
        return c * 1.1 + vec3(0.1, 0.25, 0.5) * smoothstep(0.75, 1.0, 1.0 - d.y) * 0.0;
      }
      vec3 moon(vec3 d, float t) {
        float lon = lonOf(d) + t * 0.02;
        vec2 q = vec2(cos(lon), sin(lon));
        float n = 0.5 * (w_fbm(vec2(q.x * 3.0, d.y * 3.0)) + w_fbm(vec2(q.y * 3.0 + 4.0, d.y * 3.0 + 2.0)));
        vec3 c = vec3(0.55, 0.56, 0.6) * (0.6 + 0.6 * n);
        vec2 g = vec2(lon * 6.0, d.y * 9.0);
        vec2 cell = floor(g);
        vec2 o = vec2(w_hash(cell), w_hash(cell + 3.7)) * 0.6 + 0.2;
        float r = 0.12 + 0.25 * w_hash(cell + 9.1);
        float dd = length(fract(g) - o);
        c *= 1.0 - 0.35 * smoothstep(r, r * 0.7, dd) + 0.2 * smoothstep(r * 1.15, r, dd) * smoothstep(r * 0.85, r, dd);
        return c;
      }
      vec3 fields(vec3 d, float t) {
        float lon = lonOf(d);
        vec2 q = vec2(cos(lon), sin(lon)) * 1.5 + d.y;
        float n = w_fbm(q * 1.4 + vec2(t * 0.07, -t * 0.05) + w_fbm(q * 2.0 - t * 0.04));
        vec3 c = 0.5 + 0.5 * cos(6.2831 * (n * 1.2 + vec3(0.0, 0.33, 0.67) + t * 0.03));
        c = mix(c, GOLD, 0.15);
        // particle waves
        float w = sin(lon * 12.0 + d.y * 20.0 - t * 1.6) * 0.5 + 0.5;
        vec2 sp = vec2(lon * 80.0, d.y * 50.0);
        float dots = smoothstep(0.35, 0.1, length(fract(sp) - 0.5)) * smoothstep(0.75, 1.0, w);
        return c * 0.85 + vec3(1.0) * dots * 0.8;
      }
      vec3 sponsor(vec3 d, float t) {
        float lon = lonOf(d), lat = asin(clamp(d.y, -1.0, 1.0));
        vec3 bg = uBrand * (0.35 + 0.4 * d.y) + uBrand * 0.25 * w_noise(vec2(lon * 3.0 + t * 0.2, lat * 4.0));
        float v = (lat - 0.08) / 0.5;
        if (v > 0.0 && v < 1.0) {
          vec4 tx = texture2D(uAd, vec2(fract(-lon / (2.0 * PI) * 3.0 + t * 0.008), v));
          bg = mix(bg, tx.rgb, tx.a);
        }
        return bg;
      }
      vec3 item(float k, vec3 d, float t) {
        if (k < 0.5) return eye(d, t);
        if (k < 1.5) return banner(d, t);
        if (k < 2.5) return earth(d, t);
        if (k < 3.5) return sponsor(d, t);
        if (k < 4.5) return fields(d, t);
        return moon(d, t);
      }
      void main() {
        vec3 d = normalize(vD);
        // T-5's portal: the arch opening stays a window into the mall
        float lon = lonOf(d);
        float dl = abs(mod(lon - uArch.x + PI, 2.0 * PI) - PI);
        float h = sin(dl) * uS.x;
        float y = vW.y;
        if (dl < 1.2 && h < uArch.y && y < 10.6) discard;
        vec3 c = item(uA, d, uT);
        if (uMix > 0.001) c = mix(c, item(uB, d, uT), uMix);
        // LED pixels: dots up close, panel seams, smooth at distance
        if (uGrid > 0.5) {
          vec2 g = vec2(lon / (2.0 * PI) * 1100.0, asin(clamp(d.y, 0.0, 1.0)) / (PI * 0.5) * 260.0);
          float fw = max(fwidth(g.x), fwidth(g.y));
          float dot1 = smoothstep(0.5, 0.2, length(fract(g) - 0.5));
          float led = mix(0.25 + 1.05 * dot1, 0.85, smoothstep(0.25, 0.7, fw));
          vec2 pg = fract(g / 20.0);
          float seam = mix(1.0, 0.75, (step(pg.x, 0.03) + step(pg.y, 0.03)) * (1.0 - smoothstep(0.2, 0.5, fw * 4.0)));
          c *= led * seam;
        }
        c *= mix(1.25, 1.05, uNight);
        gl_FragColor = vec4(c, uSkin);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: true,
    side: THREE.FrontSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = "world-sphere-skin";
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  mesh.visible = false;
  // the arrival view blurs everything off layer 1 (T-6/T-1 depth of field): the skin stays sharp
  mesh.layers.enable(1);
  group.add(mesh);

  // night light pool on the island (one additive ring)
  const spill = new THREE.Color();
  const poolGeo = new THREE.RingGeometry(R + 0.2, R + 9, 96, 1).rotateX(-Math.PI / 2).translate(dome.cx, -0.245, dome.cz);
  const poolMat = new THREE.ShaderMaterial({
    uniforms: { uCol: { value: spill }, uK: { value: 0 }, uC: { value: new THREE.Vector2(dome.cx, dome.cz) }, uR: { value: new THREE.Vector2(R, R + 9) } },
    vertexShader: "varying vec2 vP; void main(){ vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: /* glsl */ `uniform vec3 uCol; uniform float uK; uniform vec2 uC; uniform vec2 uR; varying vec2 vP;
      void main(){ float r = (length(vP - uC) - uR.x) / (uR.y - uR.x); float a = pow(1.0 - clamp(r, 0.0, 1.0), 2.2) * uK; gl_FragColor = vec4(uCol * a, a); }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const pool = new THREE.Mesh(poolGeo, poolMat);
  pool.name = "world-sphere-spill";
  pool.renderOrder = 2;
  pool.visible = false;
  group.add(pool);

  let manual = 0;
  let wide = 0;
  let k = 0;
  let a = 0;
  let forced: number | null = null;
  const apply = () => {
    k = Math.max(manual, wide);
    uni.uSkin.value = k;
    mesh.visible = k > 0.01;
    poolMat.uniforms.uK.value = k * (0.12 + 0.4 * u.uNight.value);
    pool.visible = mesh.visible && u.uNight.value > 0.1;
  };

  function paintSponsor(round: number) {
    if (round === adRound) return;
    adRound = round;
    const cards = opts.cards().filter((c) => c.type === "sponsor");
    adCard = cards.length ? cards[round % cards.length] : { type: "advertise", key: "advertise" };
    paintCard(adCv, adCard, { led: false });
    adTex.needsUpdate = true;
    uni.uBrand.value.set(adCard.type === "sponsor" ? adCard.brand : "#10151D");
  }

  const clock = () => performance.now() / 1000;
  const update = (t: number) => {
    void t;
    const speed = quality === "low" ? 0.5 : 1;
    const now = clock();
    const n = SPHERE_ITEMS.length;
    const round = Math.floor(now / ITEM_S);
    const local = now - round * ITEM_S;
    a = forced ?? round % n;
    const b = forced ?? (round + 1) % n;
    uni.uA.value = a;
    uni.uB.value = b;
    uni.uMix.value = Math.max(0, (local - (ITEM_S - FADE_S)) / FADE_S);
    uni.uT.value = now * speed;
    // the sponsor card is painted ahead of its slot
    if (a === 3 || b === 3) paintSponsor(forced !== null ? 0 : Math.floor(now / (ITEM_S * n)));
    const sa = SPILL[a],
      sb = SPILL[b];
    const m = uni.uMix.value;
    if (a === 3) spill.copy(uni.uBrand.value);
    else spill.setRGB(sa[0] + (sb[0] - sa[0]) * m, sa[1] + (sb[1] - sa[1]) * m, sa[2] + (sb[2] - sa[2]) * m);
    apply();
  };
  update(0);

  const _ray = new THREE.Ray();
  const _inv = new THREE.Matrix4();
  const _hit = new THREE.Vector3();
  return {
    group,
    setSkin(v) {
      manual = Math.max(0, Math.min(1, v));
      apply();
      opts.requestRender();
    },
    follow(camera) {
      const o = camera as THREE.OrthographicCamera;
      if (o.isOrthographicCamera) {
        const halfH = (o.top - o.bottom) / 2 / o.zoom;
        wide = Math.min(1, Math.max(0, (halfH - dome.R * 1.25) / (dome.R * 0.6)));
      } else wide = 0;
      apply();
    },
    update,
    get visible() {
      return mesh.visible;
    },
    item: () => SPHERE_ITEMS[a],
    force(i) {
      forced = i === null ? null : ((i % SPHERE_ITEMS.length) + SPHERE_ITEMS.length) % SPHERE_ITEMS.length;
      update(0);
      opts.requestRender();
    },
    setQuality(q) {
      quality = q;
      uni.uGrid.value = q === "low" ? 0 : 1;
    },
    pick(ray) {
      if (!mesh.visible || k < 0.5) return null;
      // ray vs the scaled hemisphere: test in unit-sphere space
      _inv.makeScale(1 / R, 1 / (R * dome.scaleY), 1 / R).multiply(new THREE.Matrix4().makeTranslation(-dome.cx, -dome.baseY, -dome.cz));
      _ray.copy(ray.ray).applyMatrix4(_inv);
      const hit = _ray.intersectSphere(new THREE.Sphere(new THREE.Vector3(), 1), _hit);
      if (!hit || hit.y < 0) return null;
      if (a !== 3) return null;
      return { slug: adCard?.type === "sponsor" ? adCard.slug : null };
    },
    dispose() {
      group.removeFromParent();
      geo.dispose();
      mat.dispose();
      bannerTex.dispose();
      adTex.dispose();
      poolGeo.dispose();
      poolMat.dispose();
    },
  };
}
