/**
 * R-2 — merges primitive parts (items + shell trim) into three buffers: toon (pos/normal/colour), glow (pos/colour)
 * and edge lines (pos). Unit primitives + their crease edges are built once and reused. Build-time only: nothing
 * here runs per frame.
 */
import * as THREE from "three";
import { GLOW_ROLES, type Part, type Role } from "./items/parts";
import type { Rgb } from "./themes";

type Unit = { pos: Float32Array; nor: Float32Array; edges: Float32Array | null };
let UNITS: Record<Part["s"], Unit> | null = null;
let UNITS_LO: Record<Part["s"], Unit> | null = null;

function unitOf(g: THREE.BufferGeometry, edges: boolean): Unit {
  const ng = g.index ? g.toNonIndexed() : g;
  ng.computeVertexNormals();
  const u: Unit = {
    pos: (ng.getAttribute("position").array as Float32Array).slice(),
    nor: (ng.getAttribute("normal").array as Float32Array).slice(),
    edges: edges ? ((new THREE.EdgesGeometry(g, 28).getAttribute("position").array as Float32Array).slice() as Float32Array) : null,
  };
  return u;
}

function units(lo: boolean): Record<Part["s"], Unit> {
  if (lo && UNITS_LO) return UNITS_LO;
  if (!lo && UNITS) return UNITS;
  const seg = lo ? 8 : 14;
  const box = new THREE.BoxGeometry(1, 1, 1);
  const cyl = new THREE.CylinderGeometry(0.5, 0.5, 1, seg, 1);
  const cone = new THREE.ConeGeometry(0.5, 1, seg, 1);
  const sph = new THREE.SphereGeometry(0.5, lo ? 8 : 12, lo ? 6 : 8);
  // box normals must stay flat: BoxGeometry is indexed per face, toNonIndexed keeps its normals
  const out = {
    box: { pos: (box.toNonIndexed().getAttribute("position").array as Float32Array).slice(), nor: (box.toNonIndexed().getAttribute("normal").array as Float32Array).slice(), edges: (new THREE.EdgesGeometry(box).getAttribute("position").array as Float32Array).slice() },
    cyl: unitOf(cyl, true),
    cone: unitOf(cone, true),
    sph: unitOf(sph, false),
  };
  // cylinder caps: recompute flat normals for the caps (computeVertexNormals on non-indexed = flat faces)
  if (lo) UNITS_LO = out;
  else UNITS = out;
  return out;
}

export type Palette = (role: Role) => Rgb;

export class MeshAcc {
  pos: number[] = [];
  nor: number[] = [];
  col: number[] = [];
  gpos: number[] = [];
  gcol: number[] = [];
  epos: number[] = [];
  /** cutaway inward normals (x, z) per vertex, parallel to pos / gpos / epos */
  cut: number[] = [];
  gcut: number[] = [];
  ecut: number[] = [];
  private m = new THREE.Matrix4();
  private nm = new THREE.Matrix3();
  private v = new THREE.Vector3();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private sv = new THREE.Vector3();
  private tv = new THREE.Vector3();
  private lo: boolean;
  /** min edge size for crease lines (tiny parts stay clean) */
  edgeMin = 0.1;
  constructor(lo = false) {
    this.lo = lo;
  }

  /** add parts transformed by `world` (the item's matrix); returns the world AABB of what was added */
  add(parts: Part[], world: THREE.Matrix4, pal: Palette, box?: THREE.Box3, edges = true, cut: [number, number] = [0, 0]): void {
    const U = units(this.lo);
    for (const p of parts) {
      const u = U[p.s];
      this.e.set(p.rx ?? 0, p.ry ?? 0, p.rz ?? 0, "YXZ");
      this.q.setFromEuler(this.e);
      this.sv.set(Math.max(1e-4, p.d[0]), Math.max(1e-4, p.d[1]), Math.max(1e-4, p.d[2]));
      this.tv.set(p.p[0], p.p[1], p.p[2]);
      this.m.compose(this.tv, this.q, this.sv).premultiply(world);
      const c = pal(p.c);
      const glow = GLOW_ROLES.has(p.c);
      const P = glow ? this.gpos : this.pos;
      const Cc = glow ? this.gcol : this.col;
      const N = glow ? this.gcut : this.cut;
      const [cx, cz] = p.n ?? cut;
      const a = u.pos;
      if (!glow) this.nm.getNormalMatrix(this.m);
      for (let i = 0; i < a.length; i += 3) {
        this.v.set(a[i], a[i + 1], a[i + 2]).applyMatrix4(this.m);
        P.push(this.v.x, this.v.y, this.v.z);
        Cc.push(c[0], c[1], c[2]);
        N.push(cx, cz);
        if (box) box.expandByPoint(this.v);
        if (!glow) {
          this.v.set(u.nor[i], u.nor[i + 1], u.nor[i + 2]).applyMatrix3(this.nm).normalize();
          this.nor.push(this.v.x, this.v.y, this.v.z);
        }
      }
      if (edges && !glow && u.edges && p.e !== false && Math.max(p.d[0], p.d[1], p.d[2]) >= this.edgeMin) {
        const ed = u.edges;
        for (let i = 0; i < ed.length; i += 3) {
          this.v.set(ed[i], ed[i + 1], ed[i + 2]).applyMatrix4(this.m);
          this.epos.push(this.v.x, this.v.y, this.v.z);
          this.ecut.push(cx, cz);
        }
      }
    }
  }

  toonGeometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute("aCut", new THREE.Float32BufferAttribute(this.cut, 2));
    g.computeBoundingSphere();
    return g;
  }
  glowGeometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.gpos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.gcol, 3));
    g.setAttribute("aCut", new THREE.Float32BufferAttribute(this.gcut, 2));
    g.computeBoundingSphere();
    return g;
  }
  edgeGeometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.epos, 3));
    g.setAttribute("aCut", new THREE.Float32BufferAttribute(this.ecut, 2));
    g.computeBoundingSphere();
    return g;
  }
}
