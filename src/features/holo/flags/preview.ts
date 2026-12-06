/**
 * FLAGS — live 3D preview for the dashboard Flag panel: ONE flag with the same cloth simulation, shaders, hem,
 * trim and atlas face as the city, on a roof corner stub, in wind. Renders only while on screen (IntersectionObserver)
 * and stops when the tab is hidden; reduced motion = a still frame.
 */
import * as THREE from "three";
import { CLOTH_FRAG, CLOTH_VERT, POLE_FRAG, POLE_VERT } from "./shaders";
import { Cloth, NP } from "./cloth";
import { HEM_U, drawFace } from "./atlas";

/** the dashboard preview is big on screen: its single face is drawn at 2x the city atlas cell */
const FACE_W = 640;
const FACE_H = 400;
import { clothGeometry, poleGeometry } from "./index";
import type { ResolvedFlag } from "./palette";

export type FlagPreview = {
  set: (flag: ResolvedFlag, logo: HTMLImageElement | null, logoLum: number | null) => void;
  setDay: (day: boolean) => void;
  dispose: () => void;
};

export function createFlagPreview(canvas: HTMLCanvasElement, o: { reducedMotion?: boolean } = {}): FlagPreview {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.setClearColor(0x10151d, 1);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 200);
  const H = 6, L = H * 1.6, poleH = 16;
  // a 3/4 view from the front-right, a little below the flag (the flag flies to the right, slightly away)
  camera.position.set(4.5, 12.5, 26);
  camera.lookAt(4.6, 11.5, -1.5);

  const face = document.createElement("canvas");
  face.width = FACE_W;
  face.height = FACE_H;
  const tex = new THREE.CanvasTexture(face);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;

  const simData = new Float32Array(NP * 4 * 2);
  const simTex = new THREE.DataTexture(simData, NP, 2, THREE.RGBAFormat, THREE.FloatType);
  simTex.minFilter = simTex.magFilter = THREE.NearestFilter;
  const posBuf = new Float32Array(NP * 4), nrmBuf = new Float32Array(NP * 4);
  const cloth = new Cloth(L, H, 0.37);
  const W = new THREE.Vector2(0.88, -0.48).normalize();
  cloth.setWind(W.x, W.y, 1);
  cloth.reset();
  cloth.advance(1.5);

  const day = { value: new THREE.Vector4(0, 0, 1, 1) };
  const sun = { value: new THREE.Vector3(-0.55, 0.7, 0.45).normalize() };
  const shared = {
    uVis: { value: 1 },
    uReveal: { value: 1 },
    uNearHide: { value: new THREE.Vector2(-2, -1) },
    uCream: { value: new THREE.Color("#F4F1E9") },
    uGold: { value: new THREE.Color("#F2C06B") },
    uDay: day,
    uGain: { value: 0.95 },
  };
  const clothMat = new THREE.ShaderMaterial({
    vertexShader: CLOTH_VERT,
    fragmentShader: CLOTH_FRAG,
    side: THREE.DoubleSide,
    transparent: true,
    uniforms: {
      ...shared,
      uSim: { value: simTex },
      uSimSize: { value: new THREE.Vector2(NP, 2) },
      uWind: { value: new THREE.Vector4(W.x, W.y, 1, 0) },
      uFlagTime: { value: 0 },
      uMap: { value: tex },
      uRows: { value: 1 },
      uCols: { value: 1 },
      uHemU: { value: HEM_U },
      uSun: sun,
      uFlat: { value: 0 },
    },
  });
  const poleMat = new THREE.ShaderMaterial({ vertexShader: POLE_VERT, fragmentShader: POLE_FRAG, transparent: true, uniforms: { ...shared, uViewportH: { value: 400 } } });
  const cg = clothGeometry();
  const top = poleH - 0.32;
  cg.setAttribute("aPole", new THREE.InstancedBufferAttribute(new Float32Array([0, top, 0, 0]), 4));
  cg.setAttribute("aFlag", new THREE.InstancedBufferAttribute(new Float32Array([0, H, 1, 0.37]), 4));
  cg.instanceCount = 1;
  const pg = poleGeometry();
  pg.setAttribute("aBase", new THREE.InstancedBufferAttribute(new Float32Array([0, 0, 0, poleH]), 4));
  pg.setAttribute("aPoleV", new THREE.InstancedBufferAttribute(new Float32Array([1, 0.16, 0, 0]), 4));
  pg.instanceCount = 1;
  const clothMesh = new THREE.Mesh(cg, clothMat);
  const poleMesh = new THREE.Mesh(pg, poleMat);
  clothMesh.frustumCulled = poleMesh.frustumCulled = false;
  // roof corner stub: Canvas body, cream edges (the city's building language)
  const roof = new THREE.Mesh(new THREE.BoxGeometry(14, 2, 14), new THREE.MeshBasicMaterial({ color: 0x1a2029 }));
  roof.position.set(-6, -1, -6);
  const edges = new THREE.LineSegments(new THREE.EdgesGeometry(roof.geometry), new THREE.LineBasicMaterial({ color: 0xf4f1e9, transparent: true, opacity: 0.55 }));
  edges.position.copy(roof.position);
  scene.add(roof, edges, poleMesh, clothMesh);

  let raf = 0, last = 0, onScreen = true, disposed = false;
  const resize = () => {
    const w = canvas.clientWidth || 400, h = canvas.clientHeight || 300;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    poleMat.uniforms.uViewportH.value = h;
  };
  const frame = (t: number) => {
    raf = 0;
    if (disposed) return;
    const dt = last ? Math.min(0.1, (t - last) / 1000) : 1 / 60;
    last = t;
    if (!o.reducedMotion) {
      clothMat.uniforms.uFlagTime.value += dt;
      const a = cloth.advance(dt);
      cloth.sample(a, posBuf, nrmBuf, 0);
      simData.set(posBuf, 0);
      simData.set(nrmBuf, NP * 4);
      simTex.needsUpdate = true;
    }
    renderer.render(scene, camera);
    if (!o.reducedMotion && onScreen && !document.hidden) raf = requestAnimationFrame(frame);
  };
  const kick = () => {
    if (!raf && !disposed) {
      last = 0;
      raf = requestAnimationFrame(frame);
    }
  };
  const io = new IntersectionObserver((e) => {
    onScreen = e.some((x) => x.isIntersecting);
    if (onScreen) kick();
  });
  io.observe(canvas);
  const ro = new ResizeObserver(() => {
    resize();
    kick();
  });
  ro.observe(canvas);
  const vis = () => !document.hidden && kick();
  document.addEventListener("visibilitychange", vis);
  resize();
  // still frame for reduced motion: sample the settled cloth once
  cloth.sample(1, posBuf, nrmBuf, 0);
  simData.set(posBuf, 0);
  simData.set(nrmBuf, NP * 4);
  simTex.needsUpdate = true;
  kick();

  return {
    set(flag, logo, lum) {
      const g = face.getContext("2d");
      if (!g) return;
      g.clearRect(0, 0, FACE_W, FACE_H);
      drawFace(g, 0, 0, FACE_W, FACE_H, { flag, logo, logoLum: lum });
      tex.needsUpdate = true;
      kick();
    },
    setDay(d) {
      day.value.set(d ? 1 : 0, 0, d ? 0 : 1, 1);
      renderer.setClearColor(d ? 0x2a3440 : 0x10151d, 1);
      kick();
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      io.disconnect();
      ro.disconnect();
      document.removeEventListener("visibilitychange", vis);
      cg.dispose();
      pg.dispose();
      clothMat.dispose();
      poleMat.dispose();
      tex.dispose();
      simTex.dispose();
      roof.geometry.dispose();
      edges.geometry.dispose();
      renderer.dispose();
    },
  };
}
