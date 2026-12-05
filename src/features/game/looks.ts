/** Avatar looks: shared by client (picker, render) and server (presence validation). Pure data. */
export const AVATAR_COLORS = [
  "#F2C06B", // sign gold
  "#72C6BD", // screen teal
  "#E58A7B", // coral
  "#A98BE0", // lilac
  "#7FB77E", // moss
  "#E9A3C9", // rose
  "#6FA8DC", // sky
  "#F08A4B", // tangerine
] as const;

export const HATS = ["none", "beanie", "cap", "crown", "party", "headphones", "antenna", "tophat"] as const;
export type Hat = (typeof HATS)[number];

export const HAT_LABELS: Record<Hat, string> = {
  none: "No hat",
  beanie: "Beanie",
  cap: "Cap",
  crown: "Crown",
  party: "Party hat",
  headphones: "Headphones",
  antenna: "Antenna",
  tophat: "Top hat",
};

export type Look = { color: number; hat: Hat };

export function isLook(v: unknown): v is Look {
  if (!v || typeof v !== "object") return false;
  const o = v as Record<string, unknown>;
  return typeof o.color === "number" && o.color >= 0 && o.color < AVATAR_COLORS.length && Number.isInteger(o.color) && HATS.includes(o.hat as Hat);
}

export const EMOTES = ["wave", "heart", "fire", "clap", "party"] as const;
export type EmoteId = (typeof EMOTES)[number];
export const EMOTE_LABELS: Record<EmoteId, string> = { wave: "Wave", heart: "Love", fire: "Fire", clap: "Clap", party: "Party" };

/** Small deterministic hash (FNV-1a). */
export function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function guestName(clientId: string): string {
  return `Guest ${String(1000 + (hash(clientId) % 9000))}`;
}

/** Stable per-room accent colour (stamps, NPC look). */
export function roomColor(slug: string): string {
  return AVATAR_COLORS[hash(slug) % AVATAR_COLORS.length];
}
