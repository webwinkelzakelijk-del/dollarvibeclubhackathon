/**
 * Home framing (shared by the engine and the CRT intro's match-cut): the brand ring around the Tribe Center
 * fills ~80 % of the width / ~66 % of the height (whichever is tighter). Measured, not estimated: a scratch camera with the real auto tilt is posed
 * and the distance binary-searched until the core's projected box (footprint + typical block height) fits.
 */
import * as THREE from "three";
import { CELL } from "./district";
import { HoloCamera, MIN_DIST, FOV, type CamState } from "./camera";
import { brandLayout, type LayoutRoom } from "../blocks/layout";

export const HOME_FOV = FOV;
const HOME_FILL_W = 0.8;
const HOME_FILL_H = 0.66;
const HOME_BLOCK_H = 24;
const HOME_MIN_DIST = Math.max(MIN_DIST, 260);

type R = LayoutRoom;

export function fitHome(rooms: readonly R[], W: number, H: number, ctl: HoloCamera, out: { x: number; z: number; dist: number }) {
  let x0 = -CELL;
  let x1 = CELL;
  let z0 = -CELL;
  let z1 = CELL;
  const lay = brandLayout(rooms, CELL);
  for (const r of rooms) {
    const p = lay.get(r.slug);
    const cx = p ? p.x : (r.x - 0.5) * CELL;
    const cz = p ? p.z : (r.y - 0.5) * CELL;
    x0 = Math.min(x0, cx - CELL / 2);
    x1 = Math.max(x1, cx + CELL / 2);
    z0 = Math.min(z0, cz - CELL / 2);
    z1 = Math.max(z1, cz + CELL / 2);
  }
  out.x = (x0 + x1) / 2;
  out.z = (z0 + z1) / 2;
  const cam = new THREE.PerspectiveCamera(FOV, W / Math.max(1, H), 1, 30000);
  const st: CamState = { x: out.x, z: out.z, dist: 0, heading: 0 };
  const v = new THREE.Vector3();
  const fillAt = (dist: number) => {
    st.dist = dist;
    ctl.apply(cam, st);
    let sx0 = Infinity, sx1 = -Infinity, sy0 = Infinity, sy1 = -Infinity;
    for (const x of [x0, x1])
      for (const z of [z0, z1])
        for (const y of [0, HOME_BLOCK_H]) {
          v.set(x, y, z).project(cam);
          sx0 = Math.min(sx0, v.x);
          sx1 = Math.max(sx1, v.x);
          sy0 = Math.min(sy0, v.y);
          sy1 = Math.max(sy1, v.y);
        }
    const pw = ((sx1 - sx0) / 2) * W;
    const ph = ((sy1 - sy0) / 2) * H;
    // C-2: the brand ring fills the screen per axis (wide screens use their width; portrait phones their width too)
    return Math.max(pw / (W * HOME_FILL_W), ph / (H * HOME_FILL_H));
  };
  let lo = HOME_MIN_DIST;
  let hi = 2400;
  for (let i = 0; i < 22; i++) {
    const mid = Math.sqrt(lo * hi);
    if (fillAt(mid) > 1) lo = mid;
    else hi = mid;
  }
  out.dist = hi;
  return out;
}

/**
 * World -> CSS px (origin top-left) at the exact home view the engine starts with, for a `width` x `height` canvas.
 * For the CRT intro's match-cut (draw the district in 2D so the cut lands on the 3D city).
 */
export function projectHome(rooms: readonly R[], width: number, height: number): (x: number, y: number, z: number) => { x: number; y: number } {
  const ctl = new HoloCamera();
  ctl.setSize(width, height);
  const home = fitHome(rooms, width, height, ctl, { x: 0, z: 0, dist: 0 });
  const cam = new THREE.PerspectiveCamera(FOV, width / Math.max(1, height), 1, 30000);
  ctl.apply(cam, { x: home.x, z: home.z, dist: home.dist, heading: 0 });
  const v = new THREE.Vector3();
  return (x, y, z) => {
    v.set(x, y, z).project(cam);
    return { x: (v.x * 0.5 + 0.5) * width, y: (-v.y * 0.5 + 0.5) * height };
  };
}
