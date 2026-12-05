/** Visitor looks: shared by client (picker, render) and server (presence validation). Pure data. */

/** Neutral clothing tones — the brands are the colour, people stay calm silhouettes. */
export const TONES = [
  "#2A2F38", // charcoal
  "#3E4652", // graphite
  "#55606F", // slate
  "#22304A", // navy
  "#8A8174", // stone
  "#9C7A55", // camel
  "#5A2E38", // wine
  "#D4CCBC", // ivory
] as const;
export const TONE_LABELS = ["Charcoal", "Graphite", "Slate", "Navy", "Stone", "Camel", "Wine", "Ivory"] as const;

export const STYLES = ["coat", "suit", "dress", "casual"] as const;
export type Style = (typeof STYLES)[number];
export const STYLE_LABELS: Record<Style, string> = { coat: "Long coat", suit: "Suit", dress: "Dress", casual: "Casual" };

export type Look = { tone: number; style: Style };

export function isLook(v: unknown): v is Look {
  if (!v || typeof v !== "object") return false;
  const o = v as Record<string, unknown>;
  return typeof o.tone === "number" && Number.isInteger(o.tone) && o.tone >= 0 && o.tone < TONES.length && STYLES.includes(o.style as Style);
}

export const REACTIONS = ["wave", "applause", "heart"] as const;
export type ReactionId = (typeof REACTIONS)[number];
export const REACTION_LABELS: Record<ReactionId, string> = { wave: "Wave", applause: "Applause", heart: "Appreciate" };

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

export const GOLD = "#F2C06B";
const HEX = /^#[0-9a-fA-F]{6}$/;

/** A room's brand colour (brand kit), falling back to gold. */
export function brandColor(room: { profile: { brand?: { primary?: string } } }): string {
  const c = room.profile.brand?.primary;
  return c && HEX.test(c) ? c : GOLD;
}

/** `#RRGGBB` + alpha -> rgba(). */
export function alpha(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
