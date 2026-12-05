"use client";
import type { WorldExtension } from "./types";

/**
 * Lane K - city. The 3D city scene lives in src/features/city3d (mounted by the host's engine=3d
 * shell via mountCity()); the 2D map keeps the host's own rendering. Nothing is added to the
 * 2D world bundle from here.
 */
export const extension: WorldExtension = {
  id: "city",
};
