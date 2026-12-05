import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { orthoForDomCamera } from "@/lib/city3d";
import type { LiveRoom } from "@/lib/rooms";
import { cellToTerrace, levelBackZ, levelFrontZ, levelSpan, levelY, PLAZA, terraceSlots, terraceTier, TERRACE, VOID_X0, VOID_X1, withSponsor } from "@/lib/terraces";
import { createStorefrontKit } from "./kit";
import { renderStorefront } from "./storefront";

/**
 * T-2 dev preview (/dev/terrace-shops): storefronts in their terrace slots on stand-in slabs (T-1 builds
 * the real terraces), with the 3D city's renderer + light rig, so units can be judged in context.
 */
const DEMO_RETAIL: [string, string, string][] = [
  ["Northwind Apparel", "#1F3A93", "#F2C06B"],
  ["Atelier Lumen", "#F6F6F3", "#141A24"],
  ["Bloom & Co", "#D94F70", "#FFFFFF"],
  ["Kinetic Sport", "#E23B4A", "#FFFFFF"],
  ["Studio Vela", "#141A24", "#72C6BD"],
  ["Harbor Goods", "#2F7D5A", "#F4F1E9"],
  ["Pixel Arcade", "#7C5CFF", "#F2C06B"],
  ["Copper Kettle", "#B66A2E", "#FFFFFF"],
];

/** opts.demoRetail: fill vacant slots with obviously fake demo retail shops (harness preview only). */
export function mountTerracePreview(host: HTMLElement, rooms0: LiveRoom[], opts: { demoRetail?: boolean } = {}) {
  let rooms = rooms0;
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  host.appendChild(renderer.domElement);
  renderer.domElement.style.display = "block";
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();
  const hemi = new THREE.HemisphereLight("#f2f5ff", "#3a3226", 1);
  const sun = new THREE.DirectionalLight("#fff4e2", 2.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12, near: 1, far: 60 });
  sun.shadow.bias = -0.0005;
  scene.add(hemi, sun, sun.target);

  const kit = createStorefrontKit();
  let dirty = true;
  kit.onChange = () => (dirty = true);

  // stand-in terraces: one slab per level across its span, the plaza void floor, a simple arch
  const shell = new THREE.Group();
  scene.add(shell);
  const slabMat = new THREE.MeshStandardMaterial({ color: "#eceeed", roughness: 0.8 });
  const edgeMat = new THREE.MeshStandardMaterial({ color: "#d4d8dc", roughness: 0.6 });
  const ledMat = new THREE.MeshBasicMaterial({ color: new THREE.Color("#72C6BD").multiplyScalar(1.4), toneMapped: false });
  let slots = terraceSlots(rooms);
  if (opts.demoRetail) {
    // turn vacant slots on the two front levels into demo retail shops (art borrowed from live rooms)
    const extra: LiveRoom[] = [];
    let k = 0;
    slots = slots.map((s) => {
      if (s.slug || s.slot.level > 1 || k >= DEMO_RETAIL.length * 2) return s;
      const [name, primary, accent] = DEMO_RETAIL[k % DEMO_RETAIL.length];
      const src = rooms0[k % rooms0.length];
      const slug = `demo-retail-${k++}`;
      extra.push({ ...src, id: slug, slug, netVotes: 0, profile: { ...src.profile, name: k > DEMO_RETAIL.length ? `${name} II` : name, category: "Retail", brand: { primary, accent }, space: undefined } });
      return { ...s, slug };
    });
    rooms = [...rooms0, ...extra];
  }
  const levels = Math.max(...slots.map((s) => s.slot.level)) + 1;
  for (let L = 0; L < levels; L++) {
    const span = levelSpan(L);
    const y = levelY(L);
    const z0 = levelBackZ(L);
    const z1 = levelFrontZ(L);
    const parts: [number, number][] = L < TERRACE.plazaLevels ? [[span.x0, VOID_X0], [VOID_X1, span.x1]] : [[span.x0, span.x1]];
    for (const [a, b] of parts) {
      const s = new THREE.Mesh(new THREE.BoxGeometry(b - a, Math.max(0.12, y + 0.001), z1 - z0), L ? edgeMat : slabMat);
      s.position.set((a + b) / 2, y - Math.max(0.12, y + 0.001) / 2, (z0 + z1) / 2);
      s.receiveShadow = s.castShadow = true;
      shell.add(s);
      const led = new THREE.Mesh(new THREE.BoxGeometry(b - a, 0.012, 0.01), ledMat);
      led.position.set((a + b) / 2, y - 0.02, z1 + 0.006);
      shell.add(led);
      const top = new THREE.Mesh(new THREE.BoxGeometry(b - a, 0.004, z1 - z0), slabMat);
      top.position.set((a + b) / 2, y + 0.002, (z0 + z1) / 2);
      top.receiveShadow = true;
      shell.add(top);
    }
  }
  const plaza = new THREE.Mesh(new THREE.BoxGeometry(PLAZA.x1 - PLAZA.x0, 0.04, PLAZA.z1 - PLAZA.z0), new THREE.MeshStandardMaterial({ color: "#f4f1e9", roughness: 0.5 }));
  plaza.position.set((PLAZA.x0 + PLAZA.x1) / 2, -0.02, (PLAZA.z0 + PLAZA.z1) / 2);
  plaza.receiveShadow = true;
  shell.add(plaza);
  const arch = new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.07, 12, 40, Math.PI), new THREE.MeshStandardMaterial({ color: "#F2C06B", roughness: 0.3, metalness: 0.7, emissive: "#F2C06B", emissiveIntensity: 0.2 }));
  arch.position.set((PLAZA.x0 + PLAZA.x1) / 2, 0, (PLAZA.z0 + PLAZA.z1) / 2);
  arch.castShadow = true;
  shell.add(arch);

  // storefronts
  const bySlug = new Map(rooms.map((r) => [r.slug, r]));
  const votes = new Map(rooms.map((r) => [r.slug, r.netVotes]));
  const sponsored = new Set(["breezedeploy", "tommyyipxyz"]);
  const outs = new Map<string, ReturnType<typeof renderStorefront>>();
  let daylight = 0;
  let quality: "low" | "medium" | "high" = "high";
  function build(key: string, slug: string | null, slotIn: ReturnType<typeof cellToTerrace>) {
    const prev = outs.get(key);
    if (prev) {
      scene.remove(prev.object as THREE.Object3D);
      prev.dispose();
    }
    const room = slug ? { ...bySlug.get(slug)!, netVotes: votes.get(slug) ?? 0 } : null;
    const slot = withSponsor(slotIn, !!slug && sponsored.has(slug));
    const out = renderStorefront(kit, { slot, room, tier: room ? terraceTier(room.netVotes) : 1, quality, daylight });
    scene.add(out.object as THREE.Object3D);
    outs.set(key, out);
    dirty = true;
  }
  const keyOf = (s: { slot: ReturnType<typeof cellToTerrace>; slug: string | null }) => s.slug ?? `free:${s.slot.level}:${s.slot.index}`;
  const all = () => slots.forEach((s) => build(keyOf(s), s.slug, s.slot));
  all();

  function setDaylight(d: number) {
    daylight = d;
    kit.uniforms.uNight.value = 1 - d;
    kit.setDaylight(d);
    hemi.intensity = 0.05 + 1.25 * d;
    sun.intensity = 0.05 + 2.8 * d;
    sun.color.set(d > 0.5 ? "#fff4e2" : "#9fb6ff");
    scene.environmentIntensity = 0.08 + 0.92 * d;
    scene.background = new THREE.Color(d > 0.5 ? "#c9d6e3" : "#0b1220");
    dirty = true;
  }
  setDaylight(0);

  const cam = { x: 0, y: 0, zoom: 0.8 };
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
  let W = 1;
  let H = 1;
  const resize = () => {
    W = host.clientWidth;
    H = host.clientHeight;
    renderer.setSize(W, H, false);
    renderer.domElement.style.width = W + "px";
    renderer.domElement.style.height = H + "px";
    dirty = true;
  };
  const ro = new ResizeObserver(resize);
  ro.observe(host);
  resize();
  let frames = 0;
  let fps = 0;
  let t0 = performance.now();
  let last = performance.now();
  let t = 0;
  renderer.setAnimationLoop(() => {
    if (document.hidden) return;
    const now = performance.now();
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    t += dt;
    kit.uniforms.uTime.value = t;
    let anim = false;
    for (const o of outs.values()) {
      o.update?.(dt, t);
      if ((o.object as THREE.Object3D).userData.animating) anim = true;
    }
    if (dirty || anim) {
      const o = orthoForDomCamera(cam.x, cam.y, cam.zoom, W, H);
      Object.assign(camera, { left: o.left, right: o.right, top: o.top, bottom: o.bottom, near: o.near, far: o.far });
      camera.position.set(o.position.x, o.position.y, o.position.z);
      camera.lookAt(o.target.x, o.target.y, o.target.z);
      camera.updateProjectionMatrix();
      sun.position.set(o.target.x - 6, 12, o.target.z - 3);
      sun.target.position.set(o.target.x, 0, o.target.z);
      renderer.render(scene, camera);
      dirty = false;
      frames++;
    }
    if (now - t0 > 1000) {
      fps = (frames * 1000) / (now - t0);
      frames = 0;
      t0 = now;
    }
  });
  let drag: { x: number; y: number } | null = null;
  const el = renderer.domElement;
  el.addEventListener("pointerdown", (e) => (drag = { x: e.clientX, y: e.clientY }));
  window.addEventListener("pointerup", () => (drag = null));
  el.addEventListener("pointermove", (e) => {
    if (!drag) return;
    cam.x -= (e.clientX - drag.x) / cam.zoom;
    cam.y -= (e.clientY - drag.y) / cam.zoom;
    drag = { x: e.clientX, y: e.clientY };
    dirty = true;
  });
  el.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      cam.zoom = Math.min(5, Math.max(0.25, cam.zoom * (e.deltaY < 0 ? 1.1 : 0.9)));
      dirty = true;
    },
    { passive: false },
  );
  return {
    get fps() {
      return fps;
    },
    renderer,
    setCamera(x: number, y: number, zoom: number) {
      Object.assign(cam, { x, y, zoom });
      dirty = true;
    },
    setDaylight,
    setQuality(q: "low" | "medium" | "high") {
      quality = q;
      all();
    },
    vote(slug: string, d: number) {
      votes.set(slug, Math.max(0, (votes.get(slug) ?? 0) + d));
      const s = slots.find((x) => x.slug === slug);
      if (s) build(keyOf(s), slug, s.slot);
    },
    toggleSponsor(slug: string) {
      if (sponsored.has(slug)) sponsored.delete(slug);
      else sponsored.add(slug);
      const s = slots.find((x) => x.slug === slug);
      if (s) build(keyOf(s), slug, s.slot);
    },
    /** debug: kit nodes + world bounds of a unit's props */
    debugUnit(slug: string) {
      const o = [...outs.values()].find((x) => (x.object as THREE.Object3D).userData.slug === slug)?.object as THREE.Object3D | undefined;
      if (!o) return null;
      const out: string[] = [];
      o.traverse((c) => {
        if (/interior__|storefront__/.test(c.name)) {
          const b = new THREE.Box3().setFromObject(c);
          out.push(`${c.name} y${b.min.y.toFixed(2)}..${b.max.y.toFixed(2)} x${b.min.x.toFixed(2)}..${b.max.x.toFixed(2)} z${b.min.z.toFixed(2)}..${b.max.z.toFixed(2)}`);
        }
      });
      const b = new THREE.Box3().setFromObject(o);
      out.push(`unit x${b.min.x.toFixed(2)}..${b.max.x.toFixed(2)} z${b.min.z.toFixed(2)}..${b.max.z.toFixed(2)}`);
      return out;
    },
    stats() {
      return { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, units: outs.size };
    },
    dispose() {
      renderer.setAnimationLoop(null);
      ro.disconnect();
      outs.forEach((o) => o.dispose());
      kit.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
