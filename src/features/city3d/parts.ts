import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/**
 * Lane K — tiny procedural-mesh toolkit. Every part gets the attributes the shared city material
 * reads (color, aEmit, aPBR), then a whole building/ground merges into ONE BufferGeometry.
 */
export type PBR = [roughness: number, metalness: number];
export type Emit = [r: number, g: number, b: number, kind: number];
export const NO_EMIT: Emit = [0, 0, 0, 0];

export const KIND = { none: 0, window: 1, led: 2, edge: 3 } as const;

const tmpColor = new THREE.Color();

export class Parts {
  private list: THREE.BufferGeometry[] = [];

  add(geo: THREE.BufferGeometry, color: THREE.ColorRepresentation, pbr: PBR, emit: Emit = NO_EMIT): this {
    const g = geo.index ? geo : geo; // built-ins are indexed; keep as is
    const n = g.getAttribute("position").count;
    tmpColor.set(color);
    const col = new Float32Array(n * 3);
    const em = new Float32Array(n * 4);
    const pb = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      col[i * 3] = tmpColor.r;
      col[i * 3 + 1] = tmpColor.g;
      col[i * 3 + 2] = tmpColor.b;
      em[i * 4] = emit[0];
      em[i * 4 + 1] = emit[1];
      em[i * 4 + 2] = emit[2];
      em[i * 4 + 3] = emit[3];
      pb[i * 2] = pbr[0];
      pb[i * 2 + 1] = pbr[1];
    }
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    g.setAttribute("aEmit", new THREE.BufferAttribute(em, 4));
    g.setAttribute("aPBR", new THREE.BufferAttribute(pb, 2));
    if (g.getAttribute("uv")) g.deleteAttribute("uv");
    if (!g.index) g.setIndex([...Array(n).keys()]);
    this.list.push(g);
    return this;
  }

  /** Axis-aligned box from min corner to max corner (world units). */
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, color: THREE.ColorRepresentation, pbr: PBR, emit?: Emit): this {
    const g = new THREE.BoxGeometry(Math.max(1e-4, x1 - x0), Math.max(1e-4, y1 - y0), Math.max(1e-4, z1 - z0));
    g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    return this.add(g, color, pbr, emit);
  }

  /** Thin quad on a vertical face: face "+x" (normal +X) or "+z" (normal +Z). u along the face, y up. */
  quad(face: "+x" | "+z" | "-x" | "-z", plane: number, u0: number, u1: number, y0: number, y1: number, color: THREE.ColorRepresentation, pbr: PBR, emit?: Emit): this {
    const g = new THREE.PlaneGeometry(u1 - u0, y1 - y0);
    const uc = (u0 + u1) / 2;
    const yc = (y0 + y1) / 2;
    if (face === "+z") g.translate(uc, yc, plane);
    else if (face === "-z") {
      g.rotateY(Math.PI);
      g.translate(uc, yc, plane);
    } else if (face === "+x") {
      g.rotateY(Math.PI / 2);
      g.translate(plane, yc, uc);
    } else {
      g.rotateY(-Math.PI / 2);
      g.translate(plane, yc, uc);
    }
    return this.add(g, color, pbr, emit);
  }

  geo(g: THREE.BufferGeometry, m: THREE.Matrix4 | null, color: THREE.ColorRepresentation, pbr: PBR, emit?: Emit): this {
    if (m) g.applyMatrix4(m);
    return this.add(g, color, pbr, emit);
  }

  get empty() {
    return this.list.length === 0;
  }

  build(): THREE.BufferGeometry {
    const merged = mergeGeometries(this.list, false)!;
    for (const g of this.list) g.dispose();
    this.list = [];
    merged.computeBoundingBox();
    merged.computeBoundingSphere();
    return merged;
  }
}

export const T = (x: number, y: number, z: number) => new THREE.Matrix4().makeTranslation(x, y, z);

export function emitOf(color: THREE.ColorRepresentation, kind: number, gain = 1): Emit {
  tmpColor.set(color);
  return [tmpColor.r * gain, tmpColor.g * gain, tmpColor.b * gain, kind];
}

export function mixHex(a: string, b: string, t: number): string {
  return "#" + new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString();
}
