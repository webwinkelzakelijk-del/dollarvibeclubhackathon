import * as THREE from "three";
import type { LiveRoom } from "@/lib/rooms";
import { cellToSlot, floorY, MALL, mallOrthoForDomCamera, mallSlots, tierOf, type UnitOutput } from "@/lib/mall";
import { createDefaultKit } from "./kit";
import { renderUnit } from "./unit";

/**
 * MALL-2 dev preview (/dev/mall-shops): the shop units in their real mall slots, rendered through a
 * MINIMAL stand-in for MALL-1's HI-BIT 640 pipeline — low-res target (640 px wide), depth outlines,
 * brief-palette quantisation with Bayer dithering, NEAREST integer upscale. Only for checking units.
 */
const BRIEF = ["#10151D", "#1a2230", "#26303f", "#384454", "#566675", "#7d8b99", "#a9b3bc", "#d6d8d4", "#F4F1E9", "#7a5a2e", "#b8893f", "#F2C06B", "#ffe0a3", "#2f6e69", "#4fa39b", "#72C6BD", "#b7ece6", "#c0392b", "#e8604c", "#f97316", "#22c55e", "#2563eb", "#38a3f1", "#7c5cff", "#e5322d", "#ff6fa8", "#8c6a43", "#f5f3ff"];

const POST_FRAG = `
uniform sampler2D tColor; uniform sampler2D tDepth; uniform vec2 uRes; uniform vec3 uPal[64]; uniform int uN; uniform float uNear; uniform float uFar;
varying vec2 vUv;
float lin(float d){ return d; }
float bayer(vec2 p){ int x=int(mod(p.x,4.)); int y=int(mod(p.y,4.)); int i=x+y*4;
  float m[16]; m[0]=0.;m[1]=8.;m[2]=2.;m[3]=10.;m[4]=12.;m[5]=4.;m[6]=14.;m[7]=6.;m[8]=3.;m[9]=11.;m[10]=1.;m[11]=9.;m[12]=15.;m[13]=7.;m[14]=13.;m[15]=5.;
  for(int k=0;k<16;k++){ if(k==i) return m[k]/16.-0.5; } return 0.; }
void main(){
  vec2 px = 1.0/uRes;
  vec4 c = texture2D(tColor, vUv);
  float d = texture2D(tDepth, vUv).x;
  float dl = texture2D(tDepth, vUv-vec2(px.x,0.)).x, dr = texture2D(tDepth, vUv+vec2(px.x,0.)).x;
  float du = texture2D(tDepth, vUv+vec2(0.,px.y)).x, dd = texture2D(tDepth, vUv-vec2(0.,px.y)).x;
  float edge = max(max(abs(d-dl),abs(d-dr)),max(abs(d-du),abs(d-dd)));
  vec3 col = c.rgb;
  col += bayer(gl_FragCoord.xy) * 0.06;
  // nearest palette entry (perceptual-ish weights)
  float best = 1e9; vec3 pick = col;
  for(int i=0;i<64;i++){ if(i>=uN) break; vec3 q=uPal[i]; vec3 e=(col-q)*vec3(0.30,0.59,0.11); float s=dot(e,e)+0.15*dot(col-q,col-q); if(s<best){best=s;pick=q;} }
  if(edge > 0.00012 && d < 0.9999) pick = mix(pick, vec3(0.063,0.082,0.114), 0.85);
  gl_FragColor = vec4(pick, 1.0);
  #include <colorspace_fragment>
}`;

export function mountShopsPreview(host: HTMLElement, rooms: LiveRoom[]) {
  const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.domElement.style.imageRendering = "pixelated";
  renderer.domElement.style.width = "100%";
  renderer.domElement.style.height = "100%";
  host.appendChild(renderer.domElement);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#10151D");
  const hemi = new THREE.HemisphereLight("#cfe0ff", "#3a3226", 1.1);
  const key = new THREE.DirectionalLight("#fff1dc", 2.4);
  key.position.set(-6, 10, 3);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 40 });
  key.shadow.bias = -0.0008;
  const fill = new THREE.DirectionalLight("#9fc3ff", 0.6);
  fill.position.set(6, 4, -2);
  scene.add(hemi, key, key.target, fill);

  const kit = createDefaultKit(THREE);
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 240);

  // simple mall shell for context: floor slabs per storey, the atrium plaza, gallery walkways
  const shell = new THREE.Group();
  scene.add(shell);
  const slabMat = new THREE.MeshStandardMaterial({ color: "#26303f", roughness: 0.9, flatShading: true });
  const walkMat = new THREE.MeshStandardMaterial({ color: "#566675", roughness: 0.9, flatShading: true });
  const plazaMat = new THREE.MeshStandardMaterial({ color: "#d6d8d4", roughness: 0.7, flatShading: true });
  const railMat = new THREE.MeshStandardMaterial({ color: "#72C6BD", transparent: true, opacity: 0.5 });
  const goldMat = new THREE.MeshStandardMaterial({ color: "#F2C06B", roughness: 0.35, metalness: 0.6, flatShading: true });
  const slots = mallSlots(rooms);
  for (const { slot } of slots) {
    const y = floorY(slot.floor);
    const s = new THREE.Mesh(new THREE.BoxGeometry(1, MALL.slab, 1), slot.floor ? walkMat : slabMat);
    s.position.set(slot.cell[0] + 0.5, y - MALL.slab / 2, slot.cell[1] + 0.5);
    s.receiveShadow = true;
    shell.add(s);
    if (slot.floor > 0) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.06, y, 0.06), slabMat);
      col.position.set(slot.cell[0] + 0.97, y / 2, slot.cell[1] + 0.97);
      shell.add(col);
      const rail = new THREE.Mesh(new THREE.BoxGeometry(1, 0.06, 0.01), railMat);
      rail.position.set(slot.cell[0] + 0.5, y + 0.03, slot.cell[1] + 1);
      shell.add(rail);
    }
  }
  const plaza = new THREE.Mesh(new THREE.BoxGeometry(2, 0.04, 2), plazaMat);
  plaza.position.set(1, -0.02, 1);
  plaza.receiveShadow = true;
  shell.add(plaza);
  const arch = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.05, 6, 20, Math.PI), goldMat);
  arch.position.set(1, 0, 1);
  arch.rotation.y = Math.PI / 4;
  arch.castShadow = true;
  shell.add(arch);

  // units
  const outs = new Map<string, UnitOutput>();
  let daylight = 0;
  const bySlug = new Map(rooms.map((r) => [r.slug, r]));
  const votes = new Map(rooms.map((r) => [r.slug, r.netVotes]));
  function build(slug: string | null, cell: [number, number]) {
    const key = slug ?? `free:${cell.join(",")}`;
    const prev = outs.get(key);
    if (prev) {
      scene.remove(prev.object as THREE.Object3D);
      prev.dispose();
    }
    const room = slug ? bySlug.get(slug)! : null;
    // demo premium flags until MALL-1's MallSlot carries them: Lane G's demo sponsors + empty ring-1 spots
    const base = cellToSlot(cell[0], cell[1]);
    const premium = slug && ["breezedeploy", "tommyyipxyz"].includes(slug) ? "sponsored" : !slug && base.ring === 1 ? "prime" : null;
    const slot = Object.assign(base, { premium });
    const out = renderUnit(kit, { slot, room: room ? { ...room, netVotes: votes.get(slug!) ?? 0 } : null, tier: tierOf(slug ? (votes.get(slug) ?? 0) : 0), quality: "high", daylight });
    const o = out.object as THREE.Object3D;
    o.traverse((m) => {
      if ((m as THREE.Mesh).isMesh) m.castShadow = m.receiveShadow = true;
    });
    scene.add(o);
    outs.set(key, out);
  }
  const rebuildAll = () => slots.forEach(({ slot, slug }) => build(slug, slot.cell));
  rebuildAll();

  // low-res target + post
  let rt: THREE.WebGLRenderTarget | null = null;
  const postScene = new THREE.Scene();
  const postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const pal = BRIEF.map((c) => new THREE.Color(c));
  for (const r of rooms) {
    if (r.profile.brand?.primary) pal.push(new THREE.Color(r.profile.brand.primary));
  }
  while (pal.length < 64) pal.push(new THREE.Color("#10151D"));
  const postMat = new THREE.ShaderMaterial({
    uniforms: { tColor: { value: null }, tDepth: { value: null }, uRes: { value: new THREE.Vector2() }, uPal: { value: pal.slice(0, 64) }, uN: { value: Math.min(64, BRIEF.length + rooms.length) }, uNear: { value: 0.1 }, uFar: { value: 240 } },
    vertexShader: "varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }",
    fragmentShader: POST_FRAG,
  });
  postScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), postMat));

  const cam = { x: 0, y: -60, zoom: 1 };
  let W = 1;
  let H = 1;
  function resize() {
    W = host.clientWidth;
    H = host.clientHeight;
    renderer.setSize(W, H, false);
    const tw = Math.min(640, W);
    const th = Math.round((tw * H) / W);
    rt?.dispose();
    rt = new THREE.WebGLRenderTarget(tw, th, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthTexture: new THREE.DepthTexture(tw, th) });
    postMat.uniforms.uRes.value.set(tw, th);
    dirty = true;
  }
  let dirty = true;
  function render() {
    if (!rt) return;
    const o = mallOrthoForDomCamera(cam.x, cam.y, cam.zoom, W, H, 0);
    Object.assign(camera, { left: o.left, right: o.right, top: o.top, bottom: o.bottom, near: o.near, far: o.far });
    camera.position.set(o.position.x, o.position.y, o.position.z);
    camera.lookAt(o.target.x, o.target.y, o.target.z);
    camera.updateProjectionMatrix();
    key.target.position.set(o.target.x, 0, o.target.z);
    key.position.set(o.target.x - 6, 10, o.target.z + 3);
    renderer.setRenderTarget(rt);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    postMat.uniforms.tColor.value = rt.texture;
    postMat.uniforms.tDepth.value = rt.depthTexture;
    renderer.render(postScene, postCam);
  }
  const ro = new ResizeObserver(resize);
  ro.observe(host);
  resize();

  let last = performance.now();
  let t = 0;
  let frames = 0;
  let fpsAt = performance.now();
  let fps = 0;
  renderer.setAnimationLoop(() => {
    if (document.hidden) return;
    const now = performance.now();
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    t += dt;
    let anim = false;
    for (const o of outs.values()) {
      o.update?.(dt, t);
      if ((o.object as THREE.Object3D).userData.animating || (o.object as THREE.Object3D).userData.dirty) anim = true;
      (o.object as THREE.Object3D).userData.dirty = false;
    }
    if (anim || dirty || Math.floor(t * 6) !== Math.floor((t - dt) * 6)) {
      render();
      dirty = false;
      frames++;
    }
    if (now - fpsAt > 1000) {
      fps = (frames * 1000) / (now - fpsAt);
      frames = 0;
      fpsAt = now;
    }
  });

  // pan / zoom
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
      cam.zoom = Math.min(4, Math.max(0.4, cam.zoom * (e.deltaY < 0 ? 1.1 : 0.9)));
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
    setDaylight(d: number) {
      daylight = d;
      hemi.intensity = 0.25 + 0.9 * d;
      key.intensity = 0.4 + 2.2 * d;
      scene.background = new THREE.Color(d > 0.5 ? "#566675" : "#10151D");
      rebuildAll();
      dirty = true;
    },
    vote(slug: string, delta: number) {
      votes.set(slug, Math.max(0, (votes.get(slug) ?? 0) + delta));
      const r = bySlug.get(slug);
      if (r) build(slug, [r.x, r.y]);
      dirty = true;
    },
    construct(slug: string) {
      import("./unit").then((m) => m.triggerConstruction(slug));
      dirty = true;
    },
    dispose() {
      renderer.setAnimationLoop(null);
      ro.disconnect();
      outs.forEach((o) => o.dispose());
      kit.dispose();
      rt?.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
