/**
 * C-8 — the cloud layer: ONE fullscreen triangle that raymarches a horizontal slab of cloud (base..top altitude).
 *   - everything in the city is below the slab, so no depth texture is needed: the clouds are always in front of
 *     what they cover, and a ray that misses the slab is discarded at once (below the layer: every ray goes down)
 *   - density = coverage (two drifting noise fields, see glsl.ts) shaped into domes (tall where coverage is high),
 *     edges eroded by a detail field (tiers 3+)
 *   - near-camera fade: the clouds dissolve around the eye, so flying through the layer is a misty pass, not a wall
 *   - light: tops lit (Shadows), bellies dark (Canvas) with a faint teal underglow from the city, Outline rims on the
 *     sides that face the upper-left light; premultiplied alpha, capped well below the bloom blow-out range
 * Own code (classic slab raymarch + coverage/height-gradient cloud shaping); no third-party shader source.
 */
import { CLOUD_FIELD_GLSL } from "./glsl";

export const CLOUD_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  // view-space ray through this clip-space corner (symmetric perspective), rotated to world space
  vec3 v = vec3(position.x / projectionMatrix[0][0], position.y / projectionMatrix[1][1], -1.0);
  vDir = transpose(mat3(viewMatrix)) * v;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

export function cloudFrag(holoCommon: string) {
  return /* glsl */ `
${holoCommon}
${CLOUD_FIELD_GLSL}
uniform vec3 uDark;
uniform vec3 uMid;
uniform vec3 uRim;
uniform vec3 uUnder;
/** x: extinction per m, y: near-fade distance (m), z: opacity, w: mist veil around the eye 0..1 */
uniform vec4 uCloudLook;
varying vec3 vDir;

float cloudDensity(vec3 p, out float hn, out float top) {
  float c = holoCloudCov(p.xz);
  hn = (p.y - uCloudBox.x) / (uCloudBox.y - uCloudBox.x);
  // dome height grows with the coverage above the threshold
  top = clamp((c - uCloud.y) * 2.4, 0.0, 1.0);
  float d = smoothstep(0.0, 0.18, hn) * smoothstep(0.0, 0.32, top - hn);
#if CLOUD_DETAIL
  float det = texture2D(uCloudTex, p.xz * uCloud.x * 8.7 + uTime * uCloudWind.zw * uCloud.x * 1.7).b;
  d = clamp(d - (1.0 - d) * det * 0.9, 0.0, 1.0);
#endif
  return d;
}

void main() {
  vec3 ro = cameraPosition;
  vec3 rd = normalize(vDir);
  if (abs(rd.y) < 1e-4) discard;
  float ta = (uCloudBox.x - ro.y) / rd.y;
  float tb = (uCloudBox.y - ro.y) / rd.y;
  float t0 = max(min(ta, tb), 0.0);
  float t1 = min(max(ta, tb), t0 + 2600.0);
  if (uCloudLook.w > 0.001) {
    // the mist veil lives around the eye, also just above / below the layer
    t1 = max(t1 > t0 ? t1 : 0.0, 700.0);
    t0 = 0.0;
  }
  if (t1 <= t0) discard;

  float dt = (t1 - t0) / float(CLOUD_STEPS);
  // interleaved gradient noise: a static per-pixel start offset (no banding)
  float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float t = t0 + dt * jit;
  float T = 1.0;
  vec3 acc = vec3(0.0);
  float side = -1.0;
  vec2 L = normalize(vec2(-0.55, -0.45));
  for (int i = 0; i < CLOUD_STEPS; i++) {
    vec3 p = ro + rd * t;
    float hn, top;
    float d = cloudDensity(p, hn, top);
    // dissolve near the eye (soft fly-through) ...
    d *= smoothstep(uCloudLook.y * 0.15, uCloudLook.y, t);
    // ... and, while the eye is inside the layer, a thin veil of mist around it (the misty pass)
    if (uCloudLook.w > 0.001) {
      float w = texture2D(uCloudTex, p.xz * uCloud.x * 6.0 + vec2(p.y * 0.0011, 0.0) + uTime * uCloudWind.xy * uCloud.x * 2.0).b;
      d = max(d, uCloudLook.w * (0.12 + 0.75 * w * w) * (1.0 - smoothstep(80.0, 750.0, t)));
    }
    if (d > 0.002) {
      if (side < 0.0) {
        // once per pixel, at the first hit: does the coverage fall off toward the light? -> lit side
        float g = holoCloudCov(p.xz + L * 70.0) - holoCloudCov(p.xz);
        side = clamp(0.5 - g * 6.0, 0.0, 1.0);
      }
      float h = clamp(hn / max(top, 0.05), 0.0, 1.0);
      float surf = 1.0 - smoothstep(0.0, 0.3, top - hn); // close to the dome surface
      vec3 c = mix(uDark, uMid, 0.25 + 0.75 * h * (0.55 + 0.45 * side));
      c += uRim * surf * side * (1.0 - d) * 0.9;
      // city light from below on the bellies, stronger over the centre
      c += uUnder * (1.0 - h) * (1.0 - smoothstep(400.0, 2200.0, length(p.xz)));
      float a = 1.0 - exp(-d * uCloudLook.x * dt);
      acc += T * a * c;
      T *= 1.0 - a;
      if (T < 0.03) break;
    }
    t += dt;
  }
  float alpha = 1.0 - T;
  if (alpha < 0.004) discard;
  // fade into the void with the map's vignette (around the focus)
  float r = length(ro.xz + rd.xz * t0 - uFocus.xz) / max(uViewR * 1.35, 1.0);
  float vig = 1.0 - smoothstep(0.45, 1.25, r);
  float k = uCloudLook.z * mix(0.35, 1.0, vig);
  gl_FragColor = vec4(min(acc, vec3(0.6)) * k, alpha * k);
  #include <colorspace_fragment>
}
`;
}
