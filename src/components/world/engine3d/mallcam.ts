/**
 * Generic mall camera (fallback until src/lib/mall.ts provides the tuned one): orthographic,
 * yaw 45° looking from +X+Z, pitch PITCH° down — steeper than the city's 2:1 (30°) so you see
 * deep into each open floor. Same signatures as src/lib/city3d.ts.
 */
import { PPU } from "@/lib/city3d";
import type { MallCamera } from "./types";

export function makeMallCamera(pitchDeg = 35): MallCamera {
  const p = (pitchDeg * Math.PI) / 180;
  const sp = Math.sin(p);
  const cp = Math.cos(p);
  const k = PPU / Math.SQRT2;
  return {
    worldToStagePx(x, y, z) {
      // screen right R = (1,0,-1)/√2, screen up U = (-sinp/√2, cosp, -sinp/√2); px = PPU * (P·R, -P·U)
      return { x: (x - z) * k, y: (x + z) * sp * k - y * cp * PPU };
    },
    orthoForDomCamera(camX, camY, zoom, w, h) {
      const a = camX / k; // x - z
      const b = camY / (sp * k); // x + z  (on the ground plane)
      const target = { x: (a + b) / 2, y: 0, z: (b - a) / 2 };
      const halfW = w / 2 / (PPU * zoom);
      const halfH = h / 2 / (PPU * zoom);
      const dist = 60;
      const dir = { x: cp / Math.SQRT2, y: sp, z: cp / Math.SQRT2 };
      return {
        left: -halfW,
        right: halfW,
        top: halfH,
        bottom: -halfH,
        position: { x: target.x + dir.x * dist, y: target.y + dir.y * dist, z: target.z + dir.z * dist },
        target,
        near: 0.1,
        far: 240,
      };
    },
  };
}

export const MALL_CAMERA = makeMallCamera(35);
