/** The mall camera = src/lib/mall.ts (MALL-1): yaw 45°, pitch 35°, orthographic. */
import { mallOrthoForDomCamera, mallWorldToStagePx } from "@/lib/mall";
import type { MallCamera } from "./types";

export const MALL_CAMERA: MallCamera = {
  worldToStagePx: mallWorldToStagePx,
  orthoForDomCamera: (camX, camY, zoom, w, h) => mallOrthoForDomCamera(camX, camY, zoom, w, h),
};
