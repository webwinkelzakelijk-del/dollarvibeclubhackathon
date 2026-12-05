"use client";
import { createContext, useContext } from "react";
import type { WorldApi } from "./types";

/** Provided by the world host (Lane C). Plugins call useWorld(). */
export const WorldContext = createContext<WorldApi | null>(null);

export function useWorld(): WorldApi {
  const ctx = useContext(WorldContext);
  if (!ctx) throw new Error("useWorld() must be used inside the world host (<WorldContext.Provider>)");
  return ctx;
}
