"use client";
import dynamic from "next/dynamic";
import type { WorldExtension } from "./types";
import "@/features/city/ui/city.css";
import { RoomExterior } from "@/features/city/ui/RoomExterior";
import { CityStreetLayer } from "@/features/city/ui/StreetLayer";

/**
 * Lane K - city mode: every brand's BUILDING on its plot (RoomExterior), the street grid,
 * waterfront, maglev and ground traffic (StreetLayer), flying traffic (SkyLayer, lazy chunk).
 * Buildings are code-drawn SVG (src/features/city/building-svg.ts), memoised per spec/LOD.
 */
const SkyTraffic = dynamic(() => import("@/features/city/ui/SkyTraffic").then((m) => m.CitySkyTraffic), { ssr: false });

export const extension: WorldExtension = {
  id: "city",
  RoomExterior,
  StreetLayer: CityStreetLayer,
  SkyLayer: SkyTraffic,
};
