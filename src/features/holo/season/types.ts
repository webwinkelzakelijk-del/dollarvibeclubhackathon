/**
 * F-2 SEASONS — shared (server + client) definitions. No three.js, no DOM.
 * The active season is ONE site setting (`site_settings.season`); "none" = the normal site, no seasonal trace.
 */
export const SEASONS = ["none", "christmas"] as const;
export type Season = (typeof SEASONS)[number];

export const SEASON_EVENT = "site.season";

export const SEASON_LABEL: Record<Season, string> = {
  none: "Off (normal site)",
  christmas: "Christmas",
};

export function isSeason(v: unknown): v is Season {
  return typeof v === "string" && (SEASONS as readonly string[]).includes(v);
}

/** the <html> class for a season ("" when none): the ONE switch every seasonal CSS rule hangs off */
export function seasonClass(s: Season): string {
  return s === "none" ? "" : `season-${s}`;
}
