/**
 * STOREFRONT ARCHETYPES — which kind of building a brand gets, and its seeded variation (pure, no three.js).
 *
 * Chosen from the brand's category (keywords), then its building kit (profile.building.style / rooftop / facade /
 * accent / floors), then a per-slug seed, so two brands in the same category still look different (wall material,
 * colours, window pattern, setback, awning, neon, balconies, roof features all vary).
 * Flagship (premium / sponsored) brands are wider + taller and get a gold crown.
 */

export const ARCH = {
  TECH_HQ: 0,
  CREATOR: 1,
  CAFE: 2,
  GALLERY: 3,
  ARCADE: 4,
  LOFT: 5,
  FINTECH: 6,
  BOUTIQUE: 7,
  BOOKSTORE: 8,
  GYM: 9,
  TELECOM: 10,
  WORKSHOP: 11,
} as const;
export type Arch = (typeof ARCH)[keyof typeof ARCH];
export const ARCH_NAMES = ["tech HQ", "creator studio", "cafe", "gallery", "arcade", "agency loft", "fintech tower", "boutique", "bookstore", "gym", "telecom", "workshop"] as const;

/** wall material (shader p1): brick, concrete, glass curtain, metal panels, stucco / paint, timber */
export const WALL = { BRICK: 0, CONCRETE: 1, GLASS: 2, METAL: 3, STUCCO: 4, WOOD: 5 } as const;
/** upper-floor window pattern (shader p2) */
export const WIN = { PUNCHED: 0, RIBBON: 1, CURTAIN: 2, ARCHED: 3, FACTORY: 4, BLANK: 5, FINS: 6 } as const;
/** roof feature kinds */
export const ROOF = { FLAT: 0, GARDEN: 1, TERRACE: 2, ANTENNA: 3, BILLBOARD: 4, DOME: 5, WATER_TOWER: 6, DISHES: 7, SOLAR: 8, SAWTOOTH: 9, SPIRE: 10 } as const;
/** small extra signs (extras atlas slot) */
export const EXTRA = { NONE: -1, ON_AIR: 0, OPEN: 1, CAFE: 2, GALLERY: 3, ARCADE: 4, BOOKS: 5, GYM: 6, FIVE_G: 7, STUDIO: 8, TRADING: 9, WORKSHOP: 10, PLAY: 11 } as const;
export const EXTRA_TEXT = ["ON AIR", "OPEN", "CAFE", "GALLERY", "ARCADE", "BOOKS", "GYM", "5G", "STUDIO", "LIVE", "WORKSHOP", "PLAY"];

export type StoreSpec = {
  arch: Arch;
  seed: number;
  gold: boolean;
  wall: number;
  win: number;
  /** facade (wall) colour, trim, brand primary, accent (awning / neon second colour) as #rrggbb */
  wallHex: string;
  trimHex: string;
  brandHex: string;
  accentHex: string;
  /** 0 none, 1 one setback, 2 two setbacks (towers) */
  setback: number;
  /** 0 none, 1 striped awning, 2 scalloped awning, 3 flat canopy, 4 glass canopy, 5 marquee */
  awning: number;
  /** pilasters across the shopfront: 0, 2, 3 */
  pilasters: number;
  /** portico columns in front (gallery / civic) */
  columns: boolean;
  /** 0 none, 1 strip under the fascia, 2 vertical corner strips, 3 storey bands, 4 frame around the shopfront, 5 crown */
  neon: number;
  /** balcony columns on the upper front: 0..2 */
  balconies: number;
  /** vertical fins on the upper front */
  fins: boolean;
  /** 0 glass single, 1 glass double, 2 roll-up shutter, 3 timber door */
  door: number;
  /** display window mullions per window, arched tops */
  mullions: number;
  arched: boolean;
  /** street furniture in front: 0 none, 1 cafe tables, 2 planters, 3 bench + bike rack */
  sidewalk: number;
  /** main roof feature (centre) + signature feature (side) */
  roof: number;
  sig: number;
  extra: number;
  /** a lit LED screen on the upper front (creator / arcade) */
  screen: boolean;
  /** extra body height in cells (base floors from the kit + flagship) */
  hBonus: number;
};

export type SpecRoom = {
  slug: string;
  profile: {
    category: string;
    brand?: { primary: string; accent?: string } | null;
    building?: { style?: string; floors?: number; facade?: string; accent?: string; rooftop?: string } | null;
  };
};

const HEX = /^#[0-9a-f]{6}$/i;
const okHex = (h: string | undefined | null): h is string => !!h && HEX.test(h);

function hashOf(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
/** small deterministic PRNG (mulberry32) */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const KEYWORDS: [RegExp, Arch][] = [
  [/youtube|creator|podcast|media|stream|video|music|record|film|^studio$/, ARCH.CREATOR],
  [/food|drink|cafe|coffee|bakery|restaurant|bar\b|tea/, ARCH.CAFE],
  [/game|arcade|esport|play/, ARCH.ARCADE],
  [/fintech|financ|bank|crypto|invest|pay|insur/, ARCH.FINTECH],
  [/teleph|telecom|phone|voice|mobile|network/, ARCH.TELECOM],
  [/fitness|wellness|gym|yoga|health|physio|sport|spa/, ARCH.GYM],
  [/educat|book|library|school|learn|course|history/, ARCH.BOOKSTORE],
  [/design|gallery|art\b|photo|creative/, ARCH.GALLERY],
  [/agency|marketing|consult|studio|law|services/, ARCH.LOFT],
  [/community|club|tribe|civic|nonprofit/, ARCH.GALLERY],
  [/\bai\b|ai tools|developer|dev tools|saas|software|tech|cloud|data|productivity|tools/, ARCH.TECH_HQ],
  [/shop|retail|fashion|beauty|boutique|store|optic|candle|furniture|bike|market/, ARCH.BOUTIQUE],
];

const STYLE_ARCH: Record<string, Arch[]> = {
  "glass-tower": [ARCH.TECH_HQ, ARCH.FINTECH],
  office: [ARCH.LOFT, ARCH.TECH_HQ, ARCH.TELECOM],
  "brick-loft": [ARCH.LOFT, ARCH.WORKSHOP],
  storefront: [ARCH.BOUTIQUE, ARCH.CAFE],
  studio: [ARCH.CREATOR, ARCH.ARCADE],
  landmark: [ARCH.GALLERY, ARCH.BOOKSTORE],
};

/** the archetype for a brand: category keywords win; the kit's building style refines retail / design brands */
export function archetypeOf(room: SpecRoom): Arch {
  const cat = (room.profile.category || "").toLowerCase();
  const style = room.profile.building?.style ?? "";
  let a: Arch | null = null;
  for (const [re, arch] of KEYWORDS)
    if (re.test(cat)) {
      a = arch;
      break;
    }
  // the kit's building style refines broad categories, so a street of shops is not six boutiques
  if (a === ARCH.BOUTIQUE) {
    if (style === "brick-loft") a = ARCH.WORKSHOP;
    else if (style === "office") a = ARCH.GALLERY;
  } else if (a === ARCH.GALLERY && /design/.test(cat)) {
    if (style === "brick-loft") a = ARCH.LOFT;
    else if (style === "office") a = ARCH.TECH_HQ;
  } else if (a === ARCH.LOFT && style === "glass-tower") a = ARCH.TECH_HQ;
  else if (a === ARCH.LOFT && style === "office") a = hashOf(room.slug) % 2 ? ARCH.LOFT : ARCH.GALLERY;
  else if (a === ARCH.CREATOR && style === "brick-loft") a = ARCH.LOFT;
  else if (a === ARCH.GYM && style === "landmark") a = ARCH.GALLERY;
  else if (a === ARCH.TECH_HQ && style === "brick-loft") a = ARCH.LOFT;
  else if (a === ARCH.TECH_HQ && style === "storefront") a = ARCH.BOUTIQUE;
  else if (a === ARCH.ARCADE && style === "brick-loft") a = ARCH.WORKSHOP;
  if (a === null) {
    const opts = STYLE_ARCH[style];
    a = opts ? opts[hashOf(room.slug) % opts.length] : ([ARCH.BOUTIQUE, ARCH.LOFT, ARCH.TECH_HQ, ARCH.CAFE][hashOf(room.slug) % 4] as Arch);
  }
  return a;
}

const pick = <T,>(r: () => number, xs: readonly T[]): T => xs[Math.floor(r() * xs.length) % xs.length];

/* wall colour families (day albedo; the night look darkens them toward the Canvas) */
const BRICKS = ["#9C5A43", "#8A4B3A", "#A8664C", "#7E4A3C", "#B07050"];
const CONCRETES = ["#B9B4AA", "#A9A69E", "#C8C2B5", "#9EA3A6"];
const STUCCOS = ["#E9E1D0", "#DED3BF", "#F1ECE1", "#D9CDB8", "#E6DCCB"];
const METALS = ["#7D8891", "#5F6B75", "#8C939A", "#4E5A66"];
const GLASSES = ["#6F8796", "#5C7787", "#7C93A0"];
const WOODS = ["#8A6239", "#7A5232", "#9A6E44"];
const wallFamily = (wall: number) => [BRICKS, CONCRETES, GLASSES, METALS, STUCCOS, WOODS][wall] ?? CONCRETES;

/** mix two #rrggbb colours (t of b) */
function mixHex(a: string, b: string, t: number): string {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ch = (s: number) => Math.round(((pa >> s) & 255) * (1 - t) + ((pb >> s) & 255) * t);
  return "#" + ((1 << 24) | (ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).slice(1);
}

/** the full spec for a brand (deterministic for slug + profile) */
export function storeSpec(room: SpecRoom, gold: boolean): StoreSpec {
  const arch = archetypeOf(room);
  const seed = hashOf(room.slug + "|store");
  const r = rng(seed);
  const brandHex = okHex(room.profile.brand?.primary) ? room.profile.brand!.primary : "#72C6BD";
  const accentRaw = room.profile.building?.accent ?? room.profile.brand?.accent;
  const accentHex = okHex(accentRaw) ? accentRaw : "#F4F1E9";
  const kit = room.profile.building ?? {};
  const baseFloors = Math.max(1, Math.min(6, kit.floors ?? 2));
  const s: StoreSpec = {
    arch, seed: (seed % 10007) / 10007, gold, wall: WALL.CONCRETE, win: WIN.PUNCHED, wallHex: "#B9B4AA", trimHex: "#F4F1E9", brandHex, accentHex,
    setback: 0, awning: 0, pilasters: 2, columns: false, neon: 1, balconies: 0, fins: false, door: 1, mullions: 1, arched: false,
    sidewalk: 0, roof: ROOF.FLAT, sig: ROOF.FLAT, extra: EXTRA.NONE, screen: false, hBonus: 0,
  };
  switch (arch) {
    case ARCH.TECH_HQ:
      s.wall = WALL.GLASS; s.win = pick(r, [WIN.CURTAIN, WIN.CURTAIN, WIN.FINS]); s.setback = r() < 0.6 ? 1 : 0; s.awning = 4; s.pilasters = 0;
      s.neon = pick(r, [5, 1, 2]); s.door = 1; s.mullions = 2; s.roof = pick(r, [ROOF.ANTENNA, ROOF.SOLAR, ROOF.TERRACE]); s.sig = ROOF.ANTENNA; s.extra = r() < 0.4 ? EXTRA.OPEN : EXTRA.NONE;
      break;
    case ARCH.CREATOR:
      s.wall = pick(r, [WALL.METAL, WALL.CONCRETE]); s.win = pick(r, [WIN.RIBBON, WIN.PUNCHED]); s.awning = 3; s.pilasters = 2; s.neon = 2; s.door = 1;
      s.mullions = 0; s.roof = ROOF.DISHES; s.sig = pick(r, [ROOF.ANTENNA, ROOF.BILLBOARD]); s.extra = pick(r, [EXTRA.ON_AIR, EXTRA.ON_AIR, EXTRA.STUDIO]); s.screen = true;
      break;
    case ARCH.CAFE:
      s.wall = pick(r, [WALL.BRICK, WALL.STUCCO, WALL.BRICK]); s.win = WIN.PUNCHED; s.awning = pick(r, [1, 1, 2]); s.pilasters = 2; s.neon = r() < 0.5 ? 1 : 0;
      s.door = pick(r, [0, 3]); s.mullions = pick(r, [2, 3]); s.sidewalk = 1; s.balconies = r() < 0.5 ? 1 : 0; s.roof = pick(r, [ROOF.TERRACE, ROOF.GARDEN]); s.sig = ROOF.FLAT; s.extra = pick(r, [EXTRA.CAFE, EXTRA.OPEN]);
      break;
    case ARCH.GALLERY:
      s.wall = WALL.STUCCO; s.win = WIN.ARCHED; s.awning = 0; s.pilasters = 3; s.columns = r() < 0.75; s.neon = 0; s.door = 1; s.mullions = 1; s.arched = true;
      s.sidewalk = 2; s.roof = pick(r, [ROOF.DOME, ROOF.FLAT, ROOF.GARDEN]); s.sig = ROOF.FLAT; s.extra = r() < 0.5 ? EXTRA.GALLERY : EXTRA.NONE;
      if (r() < 0.45) {
        // "white cube" variant: blank plaster box, one long window band, a flat steel canopy + neon line
        s.win = WIN.BLANK; s.columns = false; s.awning = 3; s.neon = 1; s.mullions = 0; s.arched = false; s.pilasters = 0; s.setback = r() < 0.5 ? 1 : 0;
      }
      break;
    case ARCH.ARCADE:
      s.wall = pick(r, [WALL.CONCRETE, WALL.METAL, WALL.BRICK]); s.win = WIN.BLANK; s.awning = 5; s.pilasters = 0; s.neon = 4; s.door = 1; s.mullions = 0;
      s.roof = ROOF.BILLBOARD; s.sig = ROOF.ANTENNA; s.extra = pick(r, [EXTRA.ARCADE, EXTRA.PLAY]); s.screen = true;
      break;
    case ARCH.LOFT:
      s.wall = WALL.BRICK; s.win = WIN.FACTORY; s.awning = r() < 0.4 ? 3 : 0; s.pilasters = 3; s.neon = r() < 0.4 ? 1 : 0; s.door = pick(r, [1, 3]); s.mullions = 3;
      s.balconies = pick(r, [1, 2]); s.roof = ROOF.WATER_TOWER; s.sig = pick(r, [ROOF.TERRACE, ROOF.GARDEN, ROOF.FLAT]); s.sidewalk = 3;
      break;
    case ARCH.FINTECH:
      s.wall = pick(r, [WALL.GLASS, WALL.CONCRETE]); s.win = s.wall === WALL.GLASS ? WIN.CURTAIN : WIN.FINS; s.fins = true; s.setback = 2; s.awning = 3; s.pilasters = 2; s.neon = 5;
      s.door = 1; s.mullions = 1; s.roof = ROOF.SPIRE; s.sig = ROOF.ANTENNA; s.hBonus += 0.25; s.extra = r() < 0.5 ? EXTRA.TRADING : EXTRA.NONE;
      break;
    case ARCH.BOUTIQUE:
      s.wall = pick(r, [WALL.STUCCO, WALL.STUCCO, WALL.BRICK]); s.win = WIN.PUNCHED; s.awning = pick(r, [2, 1]); s.pilasters = 2; s.neon = r() < 0.5 ? 1 : 0;
      s.door = 0; s.mullions = pick(r, [0, 1]); s.balconies = pick(r, [1, 2]); s.sidewalk = 2; s.roof = pick(r, [ROOF.GARDEN, ROOF.FLAT, ROOF.TERRACE]); s.sig = ROOF.FLAT; s.extra = r() < 0.4 ? EXTRA.OPEN : EXTRA.NONE;
      break;
    case ARCH.BOOKSTORE:
      s.wall = pick(r, [WALL.BRICK, WALL.STUCCO]); s.win = pick(r, [WIN.PUNCHED, WIN.ARCHED]); s.awning = r() < 0.5 ? 1 : 0; s.pilasters = 3; s.neon = 0; s.door = 3;
      s.mullions = 3; s.arched = r() < 0.4; s.sidewalk = 3; s.roof = pick(r, [ROOF.DOME, ROOF.GARDEN]); s.sig = ROOF.FLAT; s.extra = EXTRA.BOOKS;
      break;
    case ARCH.GYM:
      s.wall = pick(r, [WALL.CONCRETE, WALL.METAL]); s.win = WIN.RIBBON; s.awning = 3; s.pilasters = 0; s.neon = 3; s.door = 1; s.mullions = 1;
      s.roof = pick(r, [ROOF.GARDEN, ROOF.TERRACE]); s.sig = ROOF.SOLAR; s.extra = r() < 0.6 ? EXTRA.GYM : EXTRA.OPEN; s.sidewalk = 2;
      break;
    case ARCH.TELECOM:
      s.wall = pick(r, [WALL.METAL, WALL.CONCRETE]); s.win = WIN.RIBBON; s.awning = 4; s.pilasters = 0; s.neon = 2; s.door = 1; s.mullions = 2;
      s.roof = ROOF.ANTENNA; s.sig = ROOF.DISHES; s.extra = EXTRA.FIVE_G; s.setback = 1;
      break;
    case ARCH.WORKSHOP:
      s.wall = pick(r, [WALL.BRICK, WALL.WOOD, WALL.METAL]); s.win = WIN.FACTORY; s.awning = 0; s.pilasters = 2; s.neon = r() < 0.5 ? 1 : 0; s.door = 2; s.mullions = 2;
      s.roof = ROOF.SAWTOOTH; s.sig = ROOF.FLAT; s.extra = r() < 0.5 ? EXTRA.WORKSHOP : EXTRA.OPEN; s.sidewalk = 3;
      break;
  }
  // the brand's own kit wins where it speaks
  const rt = kit.rooftop;
  if (rt === "garden") s.roof = s.roof === ROOF.WATER_TOWER || s.roof === ROOF.SAWTOOTH || s.roof === ROOF.SPIRE ? s.roof : ROOF.GARDEN;
  else if (rt === "terrace" && s.roof !== ROOF.WATER_TOWER && s.roof !== ROOF.SAWTOOTH) s.roof = ROOF.TERRACE;
  else if (rt === "billboard" && s.roof !== ROOF.SAWTOOTH) s.roof = ROOF.BILLBOARD;
  else if (rt === "dome") s.roof = ROOF.DOME;
  else if (rt === "antenna" && s.roof === ROOF.FLAT) s.roof = ROOF.ANTENNA;
  if (s.sig === s.roof) s.sig = ROOF.FLAT;
  // colours: the facade from the kit, else the wall family (seeded); brick and stucco lean a little toward the brand
  const fam = wallFamily(s.wall);
  let wallHex = okHex(kit.facade) ? kit.facade : pick(r, fam);
  if (!okHex(kit.facade) && (s.wall === WALL.STUCCO || s.wall === WALL.CONCRETE)) wallHex = mixHex(wallHex, brandHex, s.arch === ARCH.BOUTIQUE ? 0.35 : 0.12);
  if (!okHex(kit.facade) && s.wall === WALL.METAL) wallHex = mixHex(wallHex, brandHex, 0.22);
  s.wallHex = wallHex;
  s.trimHex = s.wall === WALL.STUCCO ? mixHex("#F4F1E9", brandHex, 0.08) : s.wall === WALL.GLASS ? "#C9D3D8" : "#F4F1E9";
  s.accentHex = accentHex;
  s.hBonus += (baseFloors - 1) * 0.09 + (gold ? 0.22 : 0);
  return s;
}
