"use client";
import type { WorldExtension } from "./types";

/**
 * Lane K - city mode: brand buildings on plots, streets, cars, waterfront
 * OWNER: Lane K. Provides RoomExterior (each brand's building) and StreetLayer. Components in src/features/city/**.
 */
export const extension: WorldExtension = {
  id: "city",
};
