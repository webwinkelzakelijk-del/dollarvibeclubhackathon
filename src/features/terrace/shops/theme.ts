/**
 * T-2 — unit type per business (category / building style) + signature props for the ten demo
 * brands. Facts only: names, categories and colours from the seed profiles.
 */
export type UnitKind = "shop" | "office" | "studio" | "lab" | "gym" | "cafe" | "library" | "lounge";

export function kindFor(category = "", style?: string | null): UnitKind {
  const c = category.toLowerCase();
  if (/fitness|gym|sport|health|yoga|wellness/.test(c)) return "gym";
  if (/caf|coffee|food|restaurant|bakery|bar\b|productiv|focus/.test(c)) return "cafe";
  if (/education|library|museum|history|book|story|culture/.test(c)) return "library";
  if (/community|club|social|event|lounge/.test(c)) return "lounge";
  if (/youtube|creator|media|podcast|video|music|stream|film/.test(c)) return "studio";
  if (/developer|dev tool|devops|\bai\b|software|saas|code|vibe|hosting|cloud|tech|lab/.test(c)) return "lab";
  if (/agency|design|web|law|legal|finance|account|consult|telephon|freelanc|marketing|office|service/.test(c)) return "office";
  if (/retail|shop|store|fashion|beauty|ecommerce|product/.test(c)) return "shop";
  return ({ storefront: "shop", studio: "studio", "glass-tower": "lab", office: "office", landmark: "lounge", "brick-loft": "studio" } as Record<string, UnitKind>)[style ?? ""] ?? "shop";
}

/** Signature props (ids from props.ts) + floor tone for the demo brands. */
const SEED: Record<string, { kind: UnitKind; props: string[]; floor?: string }> = {
  breezedeploy: { kind: "lab", props: ["deskScreens", "rack", "deskScreens", "rack"] },
  tommyyipxyz: { kind: "studio", props: ["camera", "softbox", "deskScreens", "onair"], floor: "#2a2f3a" },
  vital: { kind: "gym", props: ["treadmill", "treadmill", "weights", "treadmill"], floor: "#5a1f24" },
  colateral: { kind: "studio", props: ["canvas", "deskScreens"], floor: "#3a3633" },
  novafront: { kind: "studio", props: ["easel", "plant"], floor: "#eeeaf8" },
  "hey-quad": { kind: "office", props: ["reception", "meetingTable", "plant"] },
  dollarvibeclub: { kind: "lounge", props: ["sofa", "dj"], floor: "#2c2440" },
  "b2g-pomodoro": { kind: "cafe", props: ["counter", "cafeTable", "cafeTable", "plant"], floor: "#cfae86" },
  yiplabs: { kind: "office", props: ["deskScreens", "meetingTable", "plant"] },
  vestige: { kind: "library", props: ["shelf", "displayTable", "shelf", "globe"], floor: "#8a6a4c" },
};

const KIND: Record<UnitKind, { props: string[]; floor: string }> = {
  shop: { props: ["clothesRack", "displayTable", "clothesRack", "counter"], floor: "#e9e4da" },
  office: { props: ["deskScreens", "meetingTable", "plant"], floor: "#d9dee4" },
  studio: { props: ["camera", "softbox"], floor: "#2f343e" },
  lab: { props: ["rack", "deskScreens"], floor: "#262f3a" },
  gym: { props: ["treadmill", "weights"], floor: "#3a3f48" },
  cafe: { props: ["cafeTable", "counter"], floor: "#cfae86" },
  library: { props: ["shelf", "globe"], floor: "#8a6a4c" },
  lounge: { props: ["sofa", "plant"], floor: "#2c2440" },
};

export function themeFor(slug: string, category?: string, style?: string | null) {
  const s = SEED[slug];
  const kind = s?.kind ?? kindFor(category, style);
  return { kind, props: s?.props ?? KIND[kind].props, floor: s?.floor ?? KIND[kind].floor };
}
