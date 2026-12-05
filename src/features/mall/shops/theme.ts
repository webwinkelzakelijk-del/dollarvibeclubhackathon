/**
 * MALL-2 — what kind of unit a room becomes, and its look. Category / building style decide the
 * unit type; the ten demo brands get a hand-tuned signature (props + sign extras) on top.
 */
export type UnitKind = "shop" | "office" | "studio" | "lab" | "gym" | "cafe" | "library" | "lounge";

export type ShopTheme = {
  kind: UnitKind;
  /** Floor tint mixed with the brand accent. */
  floor: string;
  /** Interior wall trim / outer wall colour. */
  wall: string;
  /** Short signature shown on small boards (e.g. "ON AIR"). */
  tag?: { text: string; color: string };
  /** Props placed in the open front zone of the unit (ids understood by props.ts). */
  props: string[];
};

const KIND_LOOK: Record<UnitKind, Omit<ShopTheme, "kind">> = {
  shop: { floor: "#d9d2c3", wall: "#2b3442", props: ["display", "plant"] },
  office: { floor: "#b9c2cc", wall: "#263040", props: ["reception", "plant"] },
  studio: { floor: "#2a2f3a", wall: "#1c2230", props: ["camera", "softbox"] },
  lab: { floor: "#1f2a36", wall: "#18202b", props: ["rack", "rack2"] },
  gym: { floor: "#3a3f48", wall: "#22282f", props: ["treadmill", "weights"] },
  cafe: { floor: "#c9a77f", wall: "#3a2c24", props: ["cafetable", "aframe"] },
  library: { floor: "#8a6a4c", wall: "#2e241c", props: ["shelf", "lectern"] },
  lounge: { floor: "#2c2440", wall: "#1d1830", props: ["sofa", "neonvibe"] },
};

/** Category / building style -> unit kind. */
export function kindFor(category = "", style?: string | null): UnitKind {
  const c = category.toLowerCase();
  if (/fitness|gym|sport|health|yoga|wellness/.test(c)) return "gym";
  if (/caf|coffee|food|restaurant|bakery|bar|productiv|focus/.test(c)) return "cafe";
  if (/education|library|museum|history|book|story|culture/.test(c)) return "library";
  if (/community|club|social|event|lounge/.test(c)) return "lounge";
  if (/youtube|creator|media|podcast|video|music|stream|film/.test(c)) return "studio";
  if (/developer|dev tool|devops|\bai\b|software|saas|code|vibe|hosting|cloud|tech|lab/.test(c)) return "lab";
  if (/agency|design|web|law|legal|finance|account|consult|telephon|freelanc|marketing|office|service/.test(c)) return "office";
  if (/retail|shop|store|fashion|beauty|ecommerce|product/.test(c)) return "shop";
  switch (style) {
    case "storefront":
      return "shop";
    case "studio":
      return "studio";
    case "glass-tower":
      return "lab";
    case "office":
      return "office";
    case "landmark":
      return "lounge";
    case "brick-loft":
      return "studio";
  }
  return "shop";
}

/** Signature looks for the ten demo brands (facts only: their names, categories and colours). */
const SEED: Record<string, Partial<ShopTheme>> = {
  breezedeploy: { kind: "lab", props: ["rack", "deploy", "rack2"], tag: { text: "DEPLOY", color: "#38A3F1" } },
  tommyyipxyz: { kind: "studio", props: ["camera", "softbox", "ringlight"], tag: { text: "ON AIR", color: "#E5322D" } },
  vital: { kind: "gym", props: ["treadmill", "weights", "bench"] },
  colateral: { kind: "studio", floor: "#2b2a2e", wall: "#3b2f2a", props: ["canvas", "softbox"], tag: { text: "B1 STUDIO", color: "#72C6BD" } },
  novafront: { kind: "studio", floor: "#e9e5f7", wall: "#2b2546", props: ["easel", "plant"], tag: { text: "DESIGN", color: "#7C5CFF" } },
  "hey-quad": { kind: "office", props: ["reception", "phone"], tag: { text: "RECEPTION", color: "#F97316" } },
  dollarvibeclub: { kind: "lounge", props: ["sofa", "neonvibe", "dj"], tag: { text: "VIBE CLUB", color: "#F2C06B" } },
  "b2g-pomodoro": { kind: "cafe", props: ["cafetable", "aframe", "plant"], tag: { text: "FOCUS 25:00", color: "#E8604C" } },
  yiplabs: { kind: "office", props: ["desk", "plant"], tag: { text: "WEB AGENCY", color: "#2563EB" } },
  vestige: { kind: "library", props: ["shelf", "lectern", "globe"], tag: { text: "MUSEUM", color: "#8C6A43" } },
};

export function themeFor(slug: string, category?: string, style?: string | null): ShopTheme {
  const seed = SEED[slug];
  const kind = seed?.kind ?? kindFor(category, style);
  const base = KIND_LOOK[kind];
  return { kind, ...base, ...seed, props: seed?.props ?? base.props } as ShopTheme;
}
