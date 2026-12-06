/**
 * R-2 — one-click PRESETS (Agency, Creator studio, SaaS HQ, Cafe, Gallery, Game studio), the hand-tuned SEED specs
 * for the brief's 10 brands, and effectiveSpec(): the spec a room actually renders (approved spec, else its seed,
 * else a preset picked from its category). Pure data (no three.js). Layouts are for the M size (16 x 12 cells);
 * the door is centred on the entrance wall (cells x 7-8, z 11), so presets keep x 6-9 at z 9-11 clear.
 */
import { BrandSpaceSpecSchema, type BrandSpaceSpec, type BrandSpaceSpecInput, type Item, type Media, type Tint, type Zone } from "./spec";

export type BrandCtx = {
  slug?: string;
  name: string;
  tagline?: string;
  category?: string;
  cta?: { label: string; url: string } | null;
  price?: string;
  website?: string;
  featured?: { title: string; description?: string; url?: string }[];
};

type ItemIn = Omit<Item, "id" | "variant" | "r" | "tint"> & Partial<Pick<Item, "variant" | "r" | "tint">>;
const it = (kind: Item["kind"], x: number, z: number, r = 0, variant = 0, tint: Tint = "neutral", media?: Media): ItemIn => ({ kind, x, z, r, variant, tint, media });

function withIds(items: ItemIn[], prefix = "i"): Item[] {
  return items.map((x, i) => ({ id: `${prefix}${i + 1}`, variant: 0, r: 0, tint: "neutral", ...x }) as Item);
}

/** only real video links become video media (a channel URL stays a link card) */
const Z = (id: string, kind: Zone["kind"], label: string, x: number, z: number, w: number, d: number): Zone => ({ id, kind, label, x, z, w, d });
/** default zones per template (presets that don't declare their own) */
const ZONES: Partial<Record<PresetId, Zone[]>> = {
  agency: [Z("z1", "lobby", "Reception", 0, 7, 5, 5), Z("z2", "meeting", "Boardroom", 5, 1, 6, 5), Z("z3", "lounge", "Client lounge", 0, 2, 4, 5), Z("z4", "work", "Work bay", 10, 2, 6, 5)],
  creator: [Z("z1", "stage", "Set", 4, 1, 8, 5), Z("z2", "lounge", "Guest lounge", 0, 3, 4, 8), Z("z3", "play", "Stream corner", 12, 3, 4, 4)],
  saas: [Z("z1", "stage", "Demo stage", 5, 0, 6, 4), Z("z2", "work", "Desk bay", 0, 3, 5, 5), Z("z3", "lounge", "Stand-up corner", 11, 3, 5, 4), Z("z4", "play", "Ping-pong", 11, 7, 5, 4)],
  cafe: [Z("z1", "bar", "Coffee bar", 4, 0, 8, 3), Z("z2", "lounge", "Tables", 0, 3, 16, 5), Z("z3", "lobby", "Entrance", 5, 8, 6, 4)],
  gallery: [Z("z1", "gallery", "Exhibition", 2, 2, 12, 7), Z("z2", "lobby", "Info", 11, 9, 5, 3)],
  game: [Z("z1", "play", "Arcade", 0, 1, 3, 6), Z("z2", "stage", "Showcase", 5, 0, 6, 5), Z("z3", "play", "Play corner", 1, 7, 14, 4)],
};

const yt = (u?: string) => !!u && /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/|live\/)|youtu\.be\/)[\w-]{11}/.test(u);

/** media helpers from the profile (facts only: CTA, price, featured work) */
function ctaMedia(b: BrandCtx): Media | undefined {
  if (!b.cta) return b.website ? { kind: "link", title: b.name, url: b.website } : undefined;
  if (yt(b.cta.url)) return { kind: "video", src: b.cta.url, title: b.cta.label };
  return b.price ? { kind: "product", title: b.cta.label, price: b.price.slice(0, 30), body: b.tagline?.slice(0, 200), url: b.cta.url } : { kind: "link", title: b.cta.label, body: b.tagline?.slice(0, 200), url: b.cta.url };
}
function featuredMedia(b: BrandCtx, i: number): Media | undefined {
  const f = b.featured?.[i];
  if (!f) return undefined;
  return { kind: "link", title: f.title.slice(0, 60), body: f.description?.slice(0, 200), url: f.url };
}
const taglineCard = (b: BrandCtx): Media | undefined => (b.tagline ? { kind: "link", title: b.name.slice(0, 60), body: b.tagline.slice(0, 200), url: b.website ?? b.cta?.url } : undefined);

export const PRESET_IDS = ["agency", "creator", "saas", "cafe", "gallery", "game", "shop", "fintech"] as const;
export type PresetId = (typeof PRESET_IDS)[number];

export type Preset = { id: PresetId; label: string; blurb: string; build: (b: BrandCtx) => BrandSpaceSpecInput };

export const PRESETS: Preset[] = [
  {
    id: "agency",
    label: "Agency",
    blurb: "Reception, a boardroom table, a client lounge and a work bay.",
    build: (b) => ({
      theme: "slate",
      walls: { style: "panels" },
      floor: { style: "wood" },
      lighting: { preset: "studio", strips: "cream" },
      signage: [
        { at: "lobby", kind: "text", style: "gold" },
        { at: "entrance", kind: "text", style: "cream" },
      ],
      items: withIds([
        it("rug", 6, 2, 0, 0, "brand"),
        it("meeting-table", 6, 2, 0, 1),
        it("pendant", 7, 3, 0, 0, "gold"),
        it("screen", 7, 0, 0, 0, "neutral", ctaMedia(b)),
        it("shelf", 2, 0, 0, 0, "brand"),
        it("kanban", 11, 0, 0, 1),
        it("reception", 1, 8, 0, 0, "brand"),
        it("sofa", 0, 3, 1, 0, "brand"),
        it("coffee-table", 2, 4, 1, 0),
        it("floor-lamp", 0, 7, 0, 0, "gold"),
        it("desk", 11, 3, 0, 0),
        it("desk", 13, 3, 0, 0),
        it("desk", 11, 5, 0, 2),
        it("desk", 13, 5, 0, 0),
        it("whiteboard", 15, 7, 3, 0, "neutral", featuredMedia(b, 0) ?? taglineCard(b)),
        it("poster", 0, 1, 1, 0, "neutral", featuredMedia(b, 1)),
        it("plant", 0, 0, 0, 1),
        it("plant", 15, 0, 0, 2),
        it("plant", 0, 11, 0, 0),
        it("plant", 15, 11, 0, 1),
        it("water-cooler", 15, 9, 3, 0),
        it("downloads", 15, 4, 3, 0, "brand"),
        it("partition", 11, 7, 0, 1),
      ]),
      ambience: { particles: "dust", density: 0.3, music: "room" },
    }),
  },
  {
    id: "creator",
    label: "Creator studio",
    blurb: "A filming set with a video wall, mic, camera rig and a lounge for guests.",
    build: (b) => ({
      theme: "graphite",
      walls: { style: "grid" },
      floor: { style: "carpet" },
      ceiling: { style: "grid" },
      lighting: { preset: "neon-night", strips: "brand" },
      signage: [
        { at: "lobby", kind: "text", style: "neon" },
        { at: "roof", kind: "text", style: "gold" },
      ],
      items: withIds([
        it("screen", 6, 0, 0, 1, "neutral", ctaMedia(b)),
        it("screen", 8, 0, 0, 1, "neutral", featuredMedia(b, 0) ?? taglineCard(b)),
        it("rug", 6, 2, 0, 1, "brand"),
        it("armchair", 6, 3, 0, 0, "brand"),
        it("armchair", 8, 3, 0, 1, "brand"),
        it("side-table", 7, 3, 0, 1),
        it("podium", 7, 4, 2, 1),
        it("camera-rig", 6, 6, 2, 0),
        it("camera-rig", 9, 6, 2, 1),
        it("spotlight", 4, 2, 1, 0),
        it("spotlight", 11, 2, 3, 0),
        it("neon", 1, 0, 0, 0, "brand"),
        it("neon", 13, 0, 0, 2, "gold"),
        it("gaming-setup", 13, 4, 3, 0, "brand"),
        it("speaker", 4, 0, 0, 0),
        it("speaker", 11, 0, 0, 0),
        it("sofa", 0, 4, 1, 0, "brand"),
        it("beanbag", 2, 8, 0, 0, "brand"),
        it("beanbag", 3, 9, 0, 1, "gold"),
        it("shelf", 0, 9, 1, 1),
        it("string-lights", 15, 7, 3, 0),
        it("light-column", 15, 0, 0, 0, "brand"),
        it("light-column", 0, 0, 0, 0, "brand"),
        it("plant", 15, 11, 0, 2),
      ]),
      ambience: { particles: "sparkles", density: 0.4, music: "city" },
    }),
  },
  {
    id: "saas",
    label: "SaaS HQ",
    blurb: "Product wall, server racks, a desk bay, a demo kiosk and a stand-up corner.",
    build: (b) => ({
      theme: "teal-lab",
      walls: { style: "grid" },
      floor: { style: "tiles" },
      ceiling: { style: "plain" },
      lighting: { preset: "studio", strips: "teal" },
      signage: [
        { at: "lobby", kind: "text", style: "neon" },
        { at: "entrance", kind: "text", style: "gold" },
      ],
      items: withIds([
        it("projector", 6, 0, 0, 1, "neutral", ctaMedia(b)),
        it("stage", 6, 1, 0, 0, "brand"),
        it("podium", 9, 1, 2, 0, "brand"),
        it("steps", 6, 4, 2, 0, "brand"),
        it("server-rack", 0, 0, 0, 1),
        it("server-rack", 1, 0, 0, 1),
        it("server-rack", 2, 0, 0, 0),
        it("desk", 1, 4, 0, 2),
        it("desk", 1, 6, 0, 2),
        it("desk", 3, 4, 0, 0),
        it("desk", 3, 6, 0, 0),
        it("kanban", 11, 0, 0, 1),
        it("whiteboard", 13, 0, 0, 0, "neutral", featuredMedia(b, 0) ?? taglineCard(b)),
        it("kiosk", 10, 8, 0, 0, "brand", featuredMedia(b, 1) ?? ctaMedia(b)),
        it("beanbag", 12, 5, 0, 0, "brand"),
        it("beanbag", 13, 6, 0, 1, "teal"),
        it("coffee-bar", 13, 11, 2, 0),
        it("partition", 11, 3, 0, 1),
        it("plant", 15, 3, 0, 1),
        it("plant", 0, 11, 0, 2),
        it("ping-pong", 12, 8, 1, 0, "brand"),
        it("light-column", 5, 9, 0, 1, "brand"),
        it("link-portal", 4, 9, 0, 0, "brand", b.website ? { kind: "link", title: "Visit the website", url: b.website } : undefined),
      ]),
      ambience: { particles: "dust", density: 0.35, music: "room" },
    }),
  },
  {
    id: "cafe",
    label: "Cafe",
    blurb: "A coffee bar, cafe tables, pendant lights and a menu board.",
    build: (b) => ({
      theme: "warm-wood",
      walls: { style: "wood", amount: 0 },
      floor: { style: "wood" },
      lighting: { preset: "warm-lounge", strips: "gold" },
      signage: [
        { at: "lobby", kind: "text", style: "gold" },
        { at: "entrance", kind: "text", style: "cream" },
      ],
      items: withIds([
        it("coffee-bar", 5, 0, 0, 0, "brand"),
        it("coffee-bar", 8, 0, 0, 1, "brand"),
        it("fridge", 11, 0, 0, 0),
        it("screen", 3, 0, 0, 0, "neutral", ctaMedia(b)),
        it("pendant", 6, 1, 0, 1, "gold"),
        it("pendant", 9, 1, 0, 1, "gold"),
        it("cafe-set", 1, 3, 0, 0, "brand"),
        it("cafe-set", 1, 6, 0, 1, "brand"),
        it("cafe-set", 12, 3, 0, 1, "brand"),
        it("cafe-set", 12, 6, 0, 0, "brand"),
        it("table", 6, 4, 0, 1),
        it("bench", 0, 9, 1, 1, "brand"),
        it("sofa", 13, 9, 3, 1, "brand"),
        it("rug", 9, 7, 0, 1, "gold"),
        it("poster", 0, 1, 1, 1, "neutral", featuredMedia(b, 0) ?? taglineCard(b)),
        it("string-lights", 0, 4, 1, 0),
        it("string-lights", 15, 4, 3, 0),
        it("plant", 15, 0, 0, 2),
        it("plant", 4, 11, 0, 0),
        it("plant", 11, 11, 0, 3),
        it("vase", 10, 4, 0, 0, "gold"),
      ]),
      ambience: { particles: "fireflies", density: 0.35, music: "home" },
    }),
  },
  {
    id: "gallery",
    label: "Gallery",
    blurb: "Framed work on clean walls, plinths with product cards and a bench.",
    build: (b) => ({
      theme: "cream-gallery",
      walls: { style: "plain" },
      floor: { style: "terrazzo" },
      lighting: { preset: "gallery", strips: "cream" },
      signage: [{ at: "lobby", kind: "text", style: "gold" }],
      items: withIds([
        it("frame", 3, 0, 0, 0, "neutral", featuredMedia(b, 0) ?? taglineCard(b)),
        it("frame", 11, 0, 0, 0, "neutral", featuredMedia(b, 1) ?? ctaMedia(b)),
        it("frame", 0, 3, 1, 1, "neutral", featuredMedia(b, 2)),
        it("frame", 15, 3, 3, 0, "neutral", featuredMedia(b, 3)),
        it("poster", 0, 8, 1, 0),
        it("poster", 15, 8, 3, 1),
        it("plinth", 4, 4, 0, 1, "gold", ctaMedia(b)),
        it("plinth", 11, 4, 0, 2, "brand"),
        it("plinth", 4, 7, 0, 0, "brand"),
        it("plinth", 11, 7, 0, 1, "gold"),
        it("sculpture", 7, 5, 0, 2, "brand"),
        it("sculpture", 8, 5, 0, 0, "gold"),
        it("bench", 7, 8, 0, 1),
        it("spotlight", 2, 2, 0, 0),
        it("spotlight", 13, 2, 0, 0),
        it("kiosk", 13, 10, 2, 1, "neutral", taglineCard(b)),
        it("plant", 0, 0, 0, 1),
        it("plant", 15, 0, 0, 1),
        it("vase", 1, 11, 0, 0, "gold"),
      ]),
      ambience: { particles: "none", density: 0.3, music: "home" },
    }),
  },
  {
    id: "game",
    label: "Game studio",
    blurb: "Arcade cabinets, a gaming setup, a trophy case and a play corner.",
    build: (b) => ({
      theme: "neon-arcade",
      walls: { style: "grid" },
      floor: { style: "carpet" },
      ceiling: { style: "grid" },
      lighting: { preset: "neon-night", strips: "teal" },
      signage: [
        { at: "lobby", kind: "text", style: "neon" },
        { at: "roof", kind: "text", style: "gold" },
      ],
      items: withIds([
        it("screen", 6, 0, 0, 1, "neutral", ctaMedia(b)),
        it("screen", 8, 0, 0, 1, "neutral", featuredMedia(b, 0) ?? taglineCard(b)),
        it("gaming-setup", 6, 2, 0, 1, "brand"),
        it("beanbag", 6, 4, 2, 0, "brand"),
        it("beanbag", 9, 4, 2, 1, "teal"),
        it("arcade", 0, 2, 1, 0, "brand"),
        it("arcade", 0, 3, 1, 0, "gold"),
        it("arcade", 0, 4, 1, 0, "teal"),
        it("arcade", 0, 5, 1, 0, "brand"),
        it("trophy-case", 13, 0, 0, 0),
        it("neon", 2, 0, 0, 0, "brand"),
        it("neon", 10, 0, 0, 2, "teal"),
        it("gaming-setup", 13, 3, 3, 0, "brand"),
        it("gaming-setup", 13, 6, 3, 0, "teal"),
        it("foosball", 2, 8, 0, 0, "brand"),
        it("ping-pong", 10, 8, 0, 0, "brand"),
        it("dj-booth", 3, 0, 0, 1),
        it("light-column", 0, 11, 0, 1, "brand"),
        it("light-column", 15, 11, 0, 1, "brand"),
        it("poster", 0, 8, 1, 1, "neutral", featuredMedia(b, 1)),
      ]),
      ambience: { particles: "sparkles", density: 0.5, music: "city" },
    }),
  },
  {
    id: "shop",
    label: "Shop",
    blurb: "A retail floor: product plinths, display cases, rails, a till counter and a downloads stand.",
    build: (b) => ({
      theme: "paper",
      walls: { style: "panels" },
      floor: { style: "terrazzo" },
      lighting: { preset: "gallery", strips: "brand" },
      signage: [
        { at: "lobby", kind: "text", style: "brand" },
        { at: "entrance", kind: "text", style: "gold" },
      ],
      items: withIds([
        it("screen", 7, 0, 0, 0, "neutral", ctaMedia(b)),
        it("shelf", 2, 0, 0, 1, "brand"),
        it("shelf", 11, 0, 0, 1, "brand"),
        it("rack", 0, 3, 1, 0, "brand"),
        it("rack", 0, 6, 1, 1, "brand"),
        it("display-case", 4, 3, 0, 0, "brand", featuredMedia(b, 0) ?? ctaMedia(b)),
        it("display-case", 6, 3, 0, 1, "gold"),
        it("plinth", 9, 3, 0, 1, "brand", featuredMedia(b, 1)),
        it("plinth", 11, 3, 0, 2, "gold"),
        it("plinth", 5, 6, 0, 0, "brand"),
        it("plinth", 10, 6, 0, 0, "brand"),
        it("rug", 6, 5, 0, 2, "brand"),
        it("reception", 12, 8, 3, 1, "brand"),
        it("brochure-stand", 5, 10, 0, 0, "brand", { kind: "download", title: `${b.name} catalogue`, body: "PDF", url: b.website ?? b.cta?.url }),
        it("photo-wall", 15, 2, 3, 0, "brand"),
        it("pendant", 5, 3, 0, 0, "gold"),
        it("pendant", 10, 3, 0, 0, "gold"),
        it("plant", 0, 0, 0, 1),
        it("plant", 15, 0, 0, 2),
        it("plant", 0, 11, 0, 0),
        it("bench", 1, 10, 0, 1, "brand"),
      ]),
      zones: [Z("z1", "shop", "Shop floor", 3, 2, 10, 6), Z("z2", "bar", "Till", 11, 8, 5, 4), Z("z3", "lobby", "Entrance", 5, 9, 6, 3)],
      ambience: { particles: "none", density: 0.3, music: "home" },
    }),
  },
  {
    id: "fintech",
    label: "Fintech",
    blurb: "A trading-floor wall, a boardroom, a vault-gold trophy wall and a downloads shelf for reports.",
    build: (b) => ({
      theme: "ink-gold",
      walls: { style: "panels" },
      floor: { style: "carpet" },
      ceiling: { style: "grid" },
      lighting: { preset: "studio", strips: "gold" },
      signage: [
        { at: "lobby", kind: "text", style: "gold" },
        { at: "roof", kind: "text", style: "cream" },
      ],
      items: withIds([
        it("screen", 5, 0, 0, 1, "neutral", ctaMedia(b)),
        it("screen", 7, 0, 0, 1, "neutral", featuredMedia(b, 0) ?? taglineCard(b)),
        it("screen", 9, 0, 0, 1, "neutral", featuredMedia(b, 1)),
        it("desk", 4, 2, 0, 2, "gold"),
        it("desk", 6, 2, 0, 2, "gold"),
        it("desk", 8, 2, 0, 2, "gold"),
        it("desk", 10, 2, 0, 2, "gold"),
        it("meeting-table", 1, 5, 0, 0),
        it("rug", 1, 5, 0, 0, "gold"),
        it("pendant", 2, 6, 0, 1, "gold"),
        it("trophy-case", 13, 0, 0, 0),
        it("downloads", 15, 4, 3, 0, "gold"),
        it("server-rack", 0, 0, 0, 1),
        it("server-rack", 1, 0, 0, 1),
        it("sofa", 12, 8, 3, 0, "brand"),
        it("coffee-table", 11, 8, 1, 0),
        it("kiosk", 10, 10, 2, 0, "gold", taglineCard(b)),
        it("plant", 0, 11, 0, 1),
        it("plant", 15, 11, 0, 2),
        it("column", 4, 8, 0, 0),
        it("column", 11, 5, 0, 0),
      ]),
      zones: [Z("z1", "work", "Trading floor", 3, 1, 10, 3), Z("z2", "meeting", "Boardroom", 0, 4, 5, 5), Z("z3", "lounge", "Client lounge", 10, 7, 6, 4), Z("z4", "downloads", "Reports", 13, 3, 3, 4)],
      ambience: { particles: "dust", density: 0.25, music: "room" },
    }),
  },
];

export function presetById(id: string): Preset | undefined {
  return PRESETS.find((p) => p.id === id);
}

export function presetFor(category: string | undefined, style?: string | null): PresetId {
  const c = (category ?? "").toLowerCase();
  if (/youtube|creator|video|media|podcast|stream|music/.test(c) || style === "studio") return "creator";
  if (/game|gaming|esport|arcade/.test(c)) return "game";
  if (/fintech|finance|bank|invest|crypto|insur|account|legal|law/.test(c)) return "fintech";
  if (/shop|store|retail|fashion|merch|commerce|beauty/.test(c)) return "shop";
  if (/coffee|cafe|food|restaurant|bakery|fitness|wellness/.test(c) || style === "storefront") return "cafe";
  if (/design|art|gallery|photo|education|museum|culture/.test(c)) return "gallery";
  if (/ai|dev|tech|software|cloud|saas|data|deploy|tool|telephony|productivity/.test(c) || style === "glass-tower") return "saas";
  return "agency";
}

/** a preset in the brand's context, validated + filled with defaults */
export function buildPreset(id: PresetId | string, b: BrandCtx, keep?: Partial<BrandSpaceSpec>): BrandSpaceSpec {
  const p = presetById(id) ?? PRESETS[0];
  const raw = p.build(b);
  return BrandSpaceSpecSchema.parse({
    zones: ZONES[p.id] ?? [],
    ...raw,
    template: p.id,
    name: keep?.name ?? b.name.slice(0, 40),
    welcome: keep?.welcome ?? (b.tagline ? b.tagline.slice(0, 160) : undefined),
    door: keep?.door ?? "open",
    accent: keep?.accent,
    size: keep?.size ?? "m",
  });
}

/* -------------------------------------------------- seeds for the brief's 10 brands -------------------------------------------------- */

type Seed = { preset: PresetId; tweak?: (s: BrandSpaceSpec) => void };
const SEEDS: Record<string, Seed> = {
  vestige: { preset: "gallery", tweak: (s) => ((s.theme = "paper"), (s.floor.style = "wood"), (s.lighting.strips = "gold")) },
  breezedeploy: { preset: "saas", tweak: (s) => ((s.lighting.strips = "brand"), (s.ambience.particles = "bubbles")) },
  vital: { preset: "cafe", tweak: (s) => ((s.theme = "concrete"), (s.walls.style = "concrete"), (s.floor.style = "terrazzo"), (s.lighting.preset = "daylight"), (s.lighting.strips = "brand")) },
  colateral: { preset: "saas", tweak: (s) => ((s.theme = "ink-gold"), (s.walls.style = "panels"), (s.floor.style = "terrazzo"), (s.lighting.strips = "gold"), (s.ambience.particles = "sparkles")) },
  novafront: { preset: "gallery", tweak: (s) => ((s.theme = "brand-wash"), (s.walls.style = "panels"), (s.lighting.preset = "studio"), (s.lighting.strips = "brand")) },
  "hey-quad": { preset: "agency", tweak: (s) => ((s.theme = "dusk"), (s.lighting.preset = "warm-lounge"), (s.lighting.strips = "brand")) },
  dollarvibeclub: {
    preset: "game",
    tweak: (s) => {
      s.theme = "ink-gold";
      s.lighting.strips = "gold";
      s.lighting.preset = "warm-lounge";
      s.floor.style = "terrazzo";
      s.ambience.particles = "confetti";
      s.signage = [
        { at: "lobby", kind: "logo", style: "gold" },
        { at: "roof", kind: "text", style: "gold" },
        { at: "entrance", kind: "text", style: "cream" },
      ];
      s.door = "open";
    },
  },
  // seed rooms stay OPEN: their owner accounts can't sign in to answer a doorbell
  tommyyipxyz: { preset: "creator", tweak: (s) => void (s.lighting.strips = "brand") },
  "b2g-pomodoro": { preset: "cafe", tweak: (s) => ((s.theme = "dusk"), (s.floor.style = "tiles"), (s.ambience.particles = "dust")) },
  yiplabs: { preset: "agency", tweak: (s) => ((s.theme = "midnight"), (s.walls.style = "panels"), (s.floor.style = "carpet"), (s.lighting.strips = "brand")) },
};
export const SEEDED_SLUGS = Object.keys(SEEDS);

/** Seed / fallback spec for a room (what it renders before its owner customises anything). */
export function defaultSpecFor(b: BrandCtx, buildingStyle?: string | null): BrandSpaceSpec {
  const seed = b.slug ? SEEDS[b.slug] : undefined;
  const spec = buildPreset(seed?.preset ?? presetFor(b.category, buildingStyle), b);
  if (seed?.tweak) seed.tweak(spec);
  return BrandSpaceSpecSchema.parse(spec);
}

type ProfileLike = {
  name: string;
  tagline?: string;
  category?: string;
  price?: string;
  website?: string;
  cta?: { label: string; url: string };
  featuredWork?: { title: string; description?: string; url?: string }[];
  building?: { style?: string } | null;
  space?: { room?: unknown } | null;
};

export function brandCtxOf(slug: string | undefined, p: ProfileLike): BrandCtx {
  return { slug, name: p.name, tagline: p.tagline, category: p.category, cta: p.cta ?? null, price: p.price, website: p.website, featured: p.featuredWork };
}

/** THE spec a room renders: its approved profile.space.room when valid, else its seed / category default. */
export function effectiveSpec(slug: string | undefined, p: ProfileLike): BrandSpaceSpec {
  const raw = p.space?.room;
  if (raw) {
    const r = BrandSpaceSpecSchema.safeParse(raw);
    if (r.success) return r.data;
  }
  return defaultSpecFor(brandCtxOf(slug, p), p.building?.style ?? null);
}
