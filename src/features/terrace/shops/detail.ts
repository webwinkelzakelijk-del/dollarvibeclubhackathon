import * as THREE from "three";

/**
 * T-2 — realistic surface detail from CC0 PBR scans (ambientCG, see art/storefronts/sources.json):
 * ONE 512 px WebP holds three greyscale detail maps (R wood floor, G concrete cladding, B brushed
 * metal). Materials sample it TRIPLANAR in world space (no UVs needed on procedural / kit geometry)
 * and modulate their own colour with it, so brand tints and palette stay intact.
 *  mode "city":  Lane K's city material (vertex aPBR): metal -> brushed metal, up-facing light floors
 *                -> wood, everything else -> concrete cladding.
 *  mode "solid": flattened kit props -> soft concrete / fabric-like grain.
 */
let tex: THREE.Texture | null = null;
function detailTexture(): THREE.Texture {
  if (!tex) {
    tex = new THREE.TextureLoader().load("/city3d/tex/storefront-detail.webp");
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.NoColorSpace; // data, not colour
    tex.anisotropy = 8;
  }
  return tex;
}

export function applyDetail(mat: THREE.Material, mode: "city" | "solid", opts: { scale?: number; strength?: number } = {}) {
  const prev = mat.onBeforeCompile.bind(mat);
  const prevKey = mat.customProgramCacheKey.bind(mat);
  const uniforms = { tDetail: { value: detailTexture() }, uDetailScale: { value: opts.scale ?? 2.6 }, uDetailStrength: { value: opts.strength ?? (mode === "city" ? 0.6 : 0.3) } };
  mat.onBeforeCompile = (sh, r) => {
    prev(sh, r);
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vTriN;\nvarying vec3 vTriP;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvTriN = normalize(mat3(modelMatrix) * normal);\nvTriP = (modelMatrix * vec4(position, 1.0)).xyz;");
    const pick =
      mode === "city"
        ? `float isMetal = step(0.5, vPBR.y);
           float isFloor = step(0.6, vTriN.y) * step(0.18, dot(diffuseColor.rgb, vec3(0.333)));
           float g = mix(mix(d.g, d.r, isFloor), d.b, isMetal);`
        : `float g = d.g;`;
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform sampler2D tDetail;\nuniform float uDetailScale;\nuniform float uDetailStrength;\nvarying vec3 vTriN;\nvarying vec3 vTriP;")
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        {
          vec3 bw = abs(normalize(vTriN)); bw /= (bw.x + bw.y + bw.z + 1e-4);
          vec3 p = vTriP * uDetailScale;
          vec3 d = texture2D(tDetail, p.zy).rgb * bw.x + texture2D(tDetail, p.xz).rgb * bw.y + texture2D(tDetail, p.xy).rgb * bw.z;
          ${pick}
          diffuseColor.rgb *= mix(1.0, g * 2.0, uDetailStrength);
        }`,
      );
  };
  mat.customProgramCacheKey = () => `${prevKey()}|detail-${mode}`;
  mat.needsUpdate = true;
}
