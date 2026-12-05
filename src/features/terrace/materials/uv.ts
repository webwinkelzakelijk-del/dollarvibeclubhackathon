import * as THREE from "three";

/**
 * T-7 — world-unit UV helpers so the mall materials tile at real-world size on any mesh.
 *
 * boxUV: per vertex, project the position on the plane of its dominant normal axis:
 *   Y faces (floors, ceilings) -> (x, z)     X faces -> (z, y)     Z faces -> (x, y)
 * UVs come out in world units (1 unit = 5 m); the materials' texture repeat turns that into
 * metres. Works on BoxGeometry, ExtrudeGeometry and merged geometries with flat (split) normals,
 * which is what Parts/BufferGeometryUtils merges produce. Mutates and returns the geometry.
 */
export type BoxUVOptions = {
  /** transform positions/normals first (e.g. mesh.matrixWorld for a local-space geometry) */
  matrix?: THREE.Matrix4;
  /** swap U/V on horizontal faces (e.g. treads of a staircase running along X, planks across) */
  rotateFloor?: boolean;
  /** UV offset in world units (shift joints so a tile edge lands on an edge of the mesh) */
  offset?: [number, number];
  /** extra scale on the result (1 = world units) */
  scale?: number;
};

export function boxUV<G extends THREE.BufferGeometry>(geometry: G, opts: BoxUVOptions = {}): G {
  const pos = geometry.getAttribute("position") as THREE.BufferAttribute;
  if (!geometry.getAttribute("normal")) geometry.computeVertexNormals();
  const nrm = geometry.getAttribute("normal") as THREE.BufferAttribute;
  const n = pos.count;
  const uv = new Float32Array(n * 2);
  const p = new THREE.Vector3();
  const q = new THREE.Vector3();
  const nm = opts.matrix ? new THREE.Matrix3().getNormalMatrix(opts.matrix) : null;
  const s = opts.scale ?? 1;
  const [ou, ov] = opts.offset ?? [0, 0];
  for (let i = 0; i < n; i++) {
    p.fromBufferAttribute(pos, i);
    q.fromBufferAttribute(nrm, i);
    if (opts.matrix) {
      p.applyMatrix4(opts.matrix);
      q.applyMatrix3(nm!).normalize();
    }
    const ax = Math.abs(q.x),
      ay = Math.abs(q.y),
      az = Math.abs(q.z);
    let u: number, v: number;
    if (ay >= ax && ay >= az) {
      [u, v] = opts.rotateFloor ? [p.z, p.x] : [p.x, p.z];
    } else if (ax >= az) {
      u = q.x > 0 ? -p.z : p.z;
      v = p.y;
    } else {
      u = q.z > 0 ? p.x : -p.x;
      v = p.y;
    }
    uv[i * 2] = (u + ou) * s;
    uv[i * 2 + 1] = (v + ov) * s;
  }
  geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  return geometry;
}

/** planar world-unit UVs along one axis for every vertex (decals, ribbon-like strips) */
export function planarUV<G extends THREE.BufferGeometry>(geometry: G, axis: "x" | "y" | "z", opts: Omit<BoxUVOptions, "rotateFloor"> = {}): G {
  const pos = geometry.getAttribute("position") as THREE.BufferAttribute;
  const uv = new Float32Array(pos.count * 2);
  const p = new THREE.Vector3();
  const s = opts.scale ?? 1;
  const [ou, ov] = opts.offset ?? [0, 0];
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    if (opts.matrix) p.applyMatrix4(opts.matrix);
    const [u, v] = axis === "y" ? [p.x, p.z] : axis === "x" ? [p.z, p.y] : [p.x, p.y];
    uv[i * 2] = (u + ou) * s;
    uv[i * 2 + 1] = (v + ov) * s;
  }
  geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  return geometry;
}

/** world-unit box UVs for a mesh in place (bakes its current world transform into the projection) */
export function meshBoxUV(mesh: THREE.Mesh, opts: Omit<BoxUVOptions, "matrix"> = {}): THREE.Mesh {
  mesh.updateWorldMatrix(true, false);
  boxUV(mesh.geometry, { ...opts, matrix: mesh.matrixWorld });
  return mesh;
}
