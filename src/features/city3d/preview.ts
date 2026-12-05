import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { orthoForDomCamera, worldToStagePx } from "@/lib/city3d";
import { resolveBuilding } from "@/features/city/building-svg";
import type { Brand, Building } from "@/lib/profile";
import { DecalAtlas } from "./atlas";
import { buildBuilding, buildDecals } from "./building";
import { createAtlasMaterial, createCityMaterial, type CityUniforms } from "./materials";
import { emitOf, KIND, Parts } from "./parts";

export type PreviewProfile = { name: string; category?: string; brand?: Partial<Brand>; building?: Partial<Building> };

/**
 * Lane K — one building on its plot, same procedural builder + material as the city.
 * Used by /dashboard/building. Renders on demand only (no loop).
 */
export function mountBuildingPreview(host: HTMLElement) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
  renderer.setSize(host.clientWidth, host.clientHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  host.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = envRT.texture;
  pmrem.dispose();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
  const u: CityUniforms = { uNight: { value: 1 }, uTime: { value: 0 }, uPulse: { value: 0 } };
  const mat = createCityMaterial(u);
  const atlas = new DecalAtlas();
  const decalMat = createAtlasMaterial(atlas.texture, u);
  const hemi = new THREE.HemisphereLight("#f2f5ff", "#3a3226", 1);
  const sun = new THREE.DirectionalLight("#fff4e2", 2.5);
  sun.position.set(-6, 12, -3);
  scene.add(hemi, sun);

  // plot: road ring + sidewalk with glowing curb
  const p = new Parts();
  p.box(-0.1, -0.08, -0.1, 1.1, 0, 1.1, "#3b434e", [0.9, 0]);
  p.box(0.09, 0, 0.09, 0.91, 0.025, 0.91, "#c9ced4", [0.85, 0]);
  const curb = emitOf("#72c6bd", KIND.edge, 0.6);
  p.box(0.09, 0.024, 0.904, 0.91, 0.03, 0.91, "#72c6bd", [0.4, 0.2], curb);
  p.box(0.904, 0.024, 0.09, 0.91, 0.03, 0.91, "#72c6bd", [0.4, 0.2], curb);
  const plot = new THREE.Mesh(p.build(), mat);
  scene.add(plot);

  const body = new THREE.Mesh(new THREE.BufferGeometry(), mat);
  const decals = new THREE.Mesh(new THREE.BufferGeometry(), decalMat);
  decals.renderOrder = 2;
  body.position.set(0.5, 0.025, 0.5);
  decals.position.copy(body.position);
  scene.add(body, decals);
  let height = 1;
  let daylight = 0;

  function frame() {
    const w = host.clientWidth;
    const h = host.clientHeight;
    renderer.setSize(w, h, false);
    // fit the plot + building: centre between ground and roof, zoom so the tallest part fits
    const c = worldToStagePx(0.5, height / 2, 0.5);
    const needPx = (height * 156.8 + 260) / 1; // building height + plot diamond in stage px at zoom 1
    const zoom = Math.min(w / 330, (h * 0.86) / needPx);
    const o = orthoForDomCamera(c.x, c.y, zoom, w, h);
    Object.assign(camera, { left: o.left, right: o.right, top: o.top, bottom: o.bottom, near: o.near, far: o.far });
    camera.position.set(o.position.x, o.position.y, o.position.z);
    camera.lookAt(o.target.x, o.target.y, o.target.z);
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
  }
  atlas.onChange = frame;

  const ro = new ResizeObserver(frame);
  ro.observe(host);

  return {
    update(profile: PreviewProfile, netVotes = 0) {
      const b = resolveBuilding({ name: profile.name, category: profile.category, brand: profile.brand as Brand | undefined, building: profile.building }, netVotes);
      const slots = atlas.layout([{ key: "p", signText: b.signText, led: b.facade, logo: b.logo }]);
      const built = buildBuilding(b, profile.name, null);
      body.geometry.dispose();
      body.geometry = built.body;
      decals.geometry.dispose();
      decals.geometry = buildDecals(b, slots.get("p")!);
      height = built.height;
      frame();
    },
    setDaylight(d: number) {
      daylight = d;
      u.uNight.value = 1 - d;
      hemi.intensity = 0.08 + 1.2 * d;
      sun.intensity = 0.08 + 2.6 * d;
      scene.environmentIntensity = 0.08 + 0.92 * d;
      frame();
    },
    get daylight() {
      return daylight;
    },
    dispose() {
      ro.disconnect();
      body.geometry.dispose();
      decals.geometry.dispose();
      plot.geometry.dispose();
      mat.dispose();
      decalMat.dispose();
      atlas.dispose();
      envRT.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
