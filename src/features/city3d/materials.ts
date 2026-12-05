import * as THREE from "three";

/**
 * Lane K — the ONE shared material for buildings, ground and props.
 * Per-vertex attributes (baked by the procedural builders):
 *   color  (vec3) base albedo (brand tint already applied)
 *   aEmit  (vec4) rgb = emissive colour, a = kind: 0 none, 1 window (night only), 2 LED (always, pulses), 3 glow edge (night-weighted)
 *   aPBR   (vec2) x = roughness, y = metalness
 * Uniforms: uNight (0 day .. 1 night), uTime, uPulse (0 on low tier).
 * One material => every building/ground mesh shares a program; draw calls = meshes, not parts.
 */
export type CityUniforms = { uNight: { value: number }; uTime: { value: number }; uPulse: { value: number } };

export function createCityMaterial(u: CityUniforms): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uNight = u.uNight;
    shader.uniforms.uTime = u.uTime;
    shader.uniforms.uPulse = u.uPulse;
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
attribute vec4 aEmit;
attribute vec2 aPBR;
varying vec4 vEmit;
varying vec2 vPBR;
varying vec3 vWorldPos;`,
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
vEmit = aEmit;
vPBR = aPBR;
vWorldPos = (modelMatrix * vec4(position, 1.0)).xyz;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
uniform float uNight;
uniform float uTime;
uniform float uPulse;
varying vec4 vEmit;
varying vec2 vPBR;
varying vec3 vWorldPos;`,
      )
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = vPBR.x;")
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor = vPBR.y;")
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
float kind = vEmit.a;
float k = 0.0;
// Kevin: "too glowy" -> one global night curve: lit surfaces stay near their own colour (accents, not light
// sources); only the strongest small LED gains (>= ~1.3) reach the bloom threshold
if (kind > 0.5 && kind < 1.5) k = uNight * 0.7;                                   // lit windows / downlight lips
else if (kind > 1.5 && kind < 2.5) k = (0.4 + 0.42 * uNight) * (1.0 + uPulse * 0.1 * sin(uTime * 1.6 + vWorldPos.x * 1.3 + vWorldPos.z * 0.7)); // LED strips
else if (kind > 2.5) k = 0.12 + 0.48 * uNight;                                    // glowing edges / cornices
totalEmissiveRadiance += vEmit.rgb * k;`,
      );
  };
  m.customProgramCacheKey = () => "vt-city-v2";
  return m;
}

/** Unlit textured material for signs/logos (atlas), glows at night via a uniform tint. */
export function createAtlasMaterial(tex: THREE.Texture, u: CityUniforms): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uNight = u.uNight;
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform float uNight;")
      .replace("#include <dithering_fragment>", "#include <dithering_fragment>\ngl_FragColor.rgb *= 0.88 + 0.04 * uNight; // signs = lit lightboxes: brand colour stays saturated, no white clipping");
  };
  m.customProgramCacheKey = () => "vt-atlas-v1";
  return m;
}
