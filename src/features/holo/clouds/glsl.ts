/**
 * C-8 — the cloud field shared by the cloud layer and the ground shader (soft moving cloud shadows).
 * No three.js runtime import: the map's createSharedUniforms() adds these uniforms (all shaders that spread `shared`
 * receive them); the clouds module fills in the texture + parameters when it mounts. Until then uCloud.z (shadow
 * strength) is 0 and the ground term is skipped.
 *
 * Needs HOLO_COMMON before it (uTime).
 */

/** the light comes from the upper left (same as the terrain relief): L = normalize(-0.55, 0.7, -0.45) */
export const CLOUD_LIGHT = [-0.55, 0.7, -0.45] as const;

export const CLOUD_FIELD_GLSL = /* glsl */ `
uniform sampler2D uCloudTex;
uniform vec4 uCloud;
uniform vec4 uCloudWind;
uniform vec4 uCloudBox;

/** raw coverage at a world xz: two drifting fields blended, minus the core clearing and the slab edge */
float holoCloudCov(vec2 xz) {
  vec2 uv = xz * uCloud.x;
  float a = texture2D(uCloudTex, uv + uTime * uCloudWind.xy * uCloud.x).r;
  float b = texture2D(uCloudTex, uv * 1.37 + vec2(0.37, 0.71) + uTime * uCloudWind.zw * uCloud.x).g;
  float c = 0.5 + (a * 0.6 + b * 0.4 - 0.5) * 1.8; // blending two fields halves the contrast: restore it
  c -= uCloudBox.w * (1.0 - smoothstep(260.0, 1150.0, length(xz)));
  // rounded-square edge (same superellipse as the map's holoEdge): the layer thins out before the district rim
  vec2 q = abs(xz) / max(uCloudBox.z, 1.0);
  q *= q;
  float e = sqrt(sqrt(dot(q, q)));
  c -= smoothstep(0.62, 1.0, e) * 0.75;
  return c;
}

/** 0..1 how much a ground point is in cloud shadow (soft); 0 when the clouds are off */
float holoCloudShadow(vec2 xz) {
  if (uCloud.z <= 0.001) return 0.0;
  // the shadow of a cloud at the mid altitude lands down-light of it: look back up toward the light
  vec2 p = xz + vec2(-0.786, -0.643) * uCloud.w;
  return smoothstep(uCloud.y - 0.02, uCloud.y + 0.2, holoCloudCov(p)) * uCloud.z;
}
`;
