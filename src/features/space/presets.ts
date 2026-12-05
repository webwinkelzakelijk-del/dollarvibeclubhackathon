/**
 * Lane N — one-click space presets (client + server safe). Each fills placements, screens,
 * hotspots and atmosphere in the brand's colours: the 60-second path to a finished space.
 *
 * Plot conventions (see three/objects.ts): plot x/z 0..1 across the cell, building block in the
 * middle (0.12..0.88); the camera sees the +Z strip (front-left) and the +X strip (front-right).
 * Roof x/z 0..1 across the roof. Facade x 0..1 along the face, y = height in world units.
 * Placements are ordered by importance, so trimming to a plan's limit keeps the best ones.
 */
import type { Space } from "@/lib/profile";
import type { SpaceLimits } from "./limits";

type Placement = Space["placements"][number];
type Screen = Space["screens"][number];
type Hotspot = Space["hotspots"][number];

export type PresetBrand = {
  name: string;
  tagline?: string;
  primary: string;
  accent?: string;
  cta?: { label: string; url: string };
  website?: string;
};

export type PresetId = "launch" | "retail" | "studio" | "agency" | "cafe" | "tech";
export type Preset = { id: PresetId; label: string; blurb: string; industry: string; build: (b: PresetBrand) => Space };

let seq = 0;
const pid = (p: string) => `${p}${(++seq).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

function P(asset: string, anchor: Placement["anchor"], x: number, z: number, o: Partial<Placement> = {}): Placement {
  return { id: pid("o"), asset, anchor, x, z, y: 0, rotY: 0, scale: 1, ...o };
}
const S = (slot: Screen["slot"], kind: Screen["kind"], o: Partial<Screen> = {}): Screen => ({ id: pid("s"), slot, kind, ...o });
const H = (kind: Hotspot["kind"], x: number, y: number, label: string, o: Partial<Hotspot> = {}): Hotspot => ({ id: pid("h"), kind, x, y, label, ...o });

const short = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s);
const accentOf = (b: PresetBrand) => (b.accent && b.accent.toLowerCase() !== "#ffffff" && b.accent.toLowerCase() !== "#f4f1e9" ? b.accent : "#F2C06B");
const link = (b: PresetBrand) => b.cta?.url ?? b.website;
const isYouTubeVideo = (u?: string) => !!u && /(?:youtube\.com\/watch\?v=|youtu\.be\/)[\w-]{11}/.test(u);

export const PRESETS: Preset[] = [
  {
    id: "launch",
    label: "Launch event stage",
    industry: "Launches · product drops",
    blurb: "A lit stage on your frontage, spotlights, a balloon arch, a laser fan on the roof and a launch wall.",
    build: (b) => ({
      placements: [
        P("event.stage", "plot", 0.5, 0.95, { scale: 0.85, tint: b.primary }),
        P("sign.neon", "facade-left", 0.5, 0.5, { y: 0.3, tint: b.primary, label: "LAUNCH" }),
        P("event.balloons", "plot", 0.95, 0.5, { rotY: 90, scale: 0.9, tint: accentOf(b) }),
        P("event.spot", "plot", 0.18, 0.95, { tint: accentOf(b) }),
        P("event.spot", "plot", 0.82, 0.95, { tint: accentOf(b) }),
        P("light.laser", "roof", 0.5, 0.5, { tint: b.primary }),
        P("event.speaker", "plot", 0.95, 0.2, { rotY: 90 }),
        P("event.speaker", "plot", 0.95, 0.8, { rotY: 90 }),
        P("event.stanchions", "plot", 0.95, 0.95, { rotY: 45, scale: 0.6, tint: b.primary }),
        P("light.beacon", "roof", 0.12, 0.12, { tint: b.primary }),
        P("sign.flag", "plot", 0.05, 0.95, { tint: b.primary }),
        P("sign.flag", "plot", 0.95, 0.05, { tint: b.primary }),
        P("sign.holo", "roof", 0.8, 0.8, { scale: 0.7, tint: accentOf(b) }),
        P("event.carpet", "plot", 0.95, 0.5, { rotY: 0, scale: 0.8, tint: b.primary }),
      ],
      screens: [
        S("facade-led", "text", { title: short(`${b.name} — launch night`, 60), body: b.tagline ? short(b.tagline, 200) : "Join us on launch night.", link: link(b) }),
        S("rooftop-billboard", "product", { title: short(b.cta?.label ?? b.name, 60), body: b.tagline ? short(b.tagline, 200) : undefined, link: link(b) }),
      ],
      hotspots: [
        H("info", 190, 300, "Launch night", { body: `Welcome to ${b.name}. ${b.tagline ?? ""}`.trim() }),
        H("lead", 300, 320, "Get on the list", { body: "Leave your details and we'll be in touch." }),
        ...(link(b) ? [H("link", 250, 250, short(b.cta?.label ?? "Visit us", 40), { url: link(b) })] : []),
      ],
      ambient: { effect: "confetti", light: b.primary },
    }),
  },
  {
    id: "retail",
    label: "Retail showroom",
    industry: "Retail · products · DTC",
    blurb: "An awning, product pedestals on the frontage, a pop-up kiosk, planters and a product screen in the lobby.",
    build: (b) => ({
      placements: [
        P("retail.awning", "facade-left", 0.5, 0.5, { y: 0.2, tint: b.primary }),
        P("retail.pedestal", "plot", 0.3, 0.95, { tint: b.primary }),
        P("retail.pedestal", "plot", 0.7, 0.95, { tint: accentOf(b) }),
        P("retail.kiosk", "plot", 0.95, 0.5, { rotY: 90, tint: b.primary, label: "NEW IN" }),
        P("sign.blade", "facade-right", 0.15, 0.5, { y: 0.32, tint: b.primary, label: short(b.name.toUpperCase(), 12) }),
        P("nature.planter", "plot", 0.95, 0.95, { tint: accentOf(b) }),
        P("nature.planter", "plot", 0.06, 0.95, { tint: accentOf(b) }),
        P("retail.bag", "plot", 0.95, 0.15, { rotY: 90, tint: b.primary }),
        P("nature.flowers", "plot", 0.95, 0.78, { rotY: 90, tint: accentOf(b) }),
        P("furn.lounge", "roof", 0.5, 0.5, { tint: b.primary }),
        P("nature.tree", "roof", 0.2, 0.2),
        P("light.bollard", "plot", 0.5, 0.97, { tint: b.primary }),
      ],
      screens: [
        S("lobby", "product", { title: "Featured product", body: b.tagline ? short(b.tagline, 200) : undefined, link: link(b) }),
        S("plaza-front", "text", { title: short(b.name, 60), body: "Now open — step inside.", link: link(b) }),
      ],
      hotspots: [
        H("product", 200, 300, "Featured product", { body: "Edit the title, price and buy link.", url: link(b) }),
        H("product", 310, 300, "Bestseller", { body: "Edit the title, price and buy link.", url: link(b) }),
        H("info", 256, 230, "About us", { body: b.tagline ?? `Welcome to ${b.name}.` }),
      ],
      ambient: { effect: "sparkles", light: b.primary },
    }),
  },
  {
    id: "studio",
    label: "Creator studio",
    industry: "Creators · media · podcasts",
    blurb: "An ON AIR light, spotlights, a dish and antenna on the roof and your channel on the LED wall.",
    build: (b) => ({
      placements: [
        P("sign.onair", "facade-left", 0.5, 0.5, { y: 0.32, tint: "#E5322D", label: "ON AIR" }),
        P("tech.antenna", "roof", 0.25, 0.25, { tint: b.primary }),
        P("tech.dish", "roof", 0.7, 0.4),
        P("event.spot", "plot", 0.2, 0.95, { tint: b.primary }),
        P("event.spot", "plot", 0.95, 0.2, { rotY: 90, tint: b.primary }),
        P("light.pillar", "plot", 0.95, 0.95, { tint: b.primary }),
        P("sign.neon", "facade-right", 0.5, 0.5, { y: 0.55, tint: b.primary, label: "LIVE" }),
        P("furn.bench", "plot", 0.55, 0.95, { tint: accentOf(b) }),
        P("tech.robot", "plot", 0.95, 0.6, { rotY: 90, tint: b.primary }),
        P("light.bollard", "plot", 0.35, 0.97, { tint: b.primary }),
        P("light.bollard", "plot", 0.97, 0.4, { tint: b.primary }),
        P("light.beacon", "roof", 0.85, 0.85, { tint: "#E5322D" }),
      ],
      screens: [
        isYouTubeVideo(link(b))
          ? S("facade-led", "youtube", { src: link(b), title: short(b.cta?.label ?? "Watch", 60) })
          : S("facade-led", "text", { title: short(b.cta?.label ?? `Watch ${b.name}`, 60), body: b.tagline ? short(b.tagline, 200) : undefined, link: link(b) }),
        S("rooftop-billboard", "text", { title: short(b.name, 60), body: "New episodes every week", link: link(b) }),
      ],
      hotspots: [
        ...(link(b) ? [H(isYouTubeVideo(link(b)) ? "video" : "link", 230, 280, short(b.cta?.label ?? "Watch", 40), { url: link(b) })] : []),
        H("info", 320, 300, "Behind the scenes", { body: b.tagline ?? `This is the ${b.name} studio.` }),
        H("lead", 180, 330, "Collaborate", { body: "Pitch a collab or sponsorship." }),
      ],
      ambient: { effect: "aurora", light: b.primary },
    }),
  },
  {
    id: "agency",
    label: "Agency HQ",
    industry: "Agencies · consultancies · services",
    blurb: "A totem pylon, flags, clipped hedges, a sculpture and a rooftop lounge with solar.",
    build: (b) => ({
      placements: [
        P("sign.totem", "plot", 0.95, 0.95, { rotY: 45, tint: b.primary, label: short(b.name.toUpperCase(), 14) }),
        P("sign.flag", "plot", 0.3, 0.96, { tint: b.primary }),
        P("sign.flag", "plot", 0.96, 0.3, { tint: accentOf(b) }),
        P("nature.hedge", "plot", 0.6, 0.95),
        P("nature.hedge", "plot", 0.95, 0.62, { rotY: 90 }),
        P("art.sculpture", "plot", 0.06, 0.94, { tint: accentOf(b) }),
        P("sign.banner", "facade-right", 0.8, 0.5, { y: 0.3, tint: b.primary, label: "HQ" }),
        P("furn.lounge", "roof", 0.6, 0.6, { tint: b.primary }),
        P("tech.solar", "roof", 0.3, 0.25),
        P("light.bollard", "plot", 0.45, 0.97, { tint: b.primary }),
        P("light.bollard", "plot", 0.97, 0.45, { tint: b.primary }),
        P("furn.bench", "plot", 0.95, 0.12, { rotY: 90 }),
      ],
      screens: [
        S("facade-led", "text", { title: short(b.name, 60), body: b.tagline ? short(b.tagline, 200) : "Strategy, design and delivery.", link: link(b) }),
        S("plaza-front", "product", { title: short(b.cta?.label ?? "Work with us", 60), link: link(b) }),
      ],
      hotspots: [
        H("info", 220, 290, "What we do", { body: b.tagline ?? `${b.name} — say hello.` }),
        H("lead", 310, 310, "Start a project", { body: "Tell us what you're building." }),
        ...(link(b) ? [H("link", 256, 230, "Case studies", { url: link(b) })] : []),
      ],
      ambient: { effect: "none", light: b.primary },
    }),
  },
  {
    id: "cafe",
    label: "Café terrace",
    industry: "Food · drink · hospitality",
    blurb: "Café tables under umbrellas, string lights, flower beds, an awning and a menu screen.",
    build: (b) => ({
      placements: [
        P("furn.cafe", "plot", 0.3, 0.95, { tint: b.primary }),
        P("furn.cafe", "plot", 0.7, 0.95, { tint: accentOf(b) }),
        P("furn.cafe", "plot", 0.95, 0.4, { tint: b.primary }),
        P("light.string", "plot", 0.5, 0.97, { tint: "#FFC978" }),
        P("retail.awning", "facade-left", 0.5, 0.5, { y: 0.2, tint: b.primary }),
        P("sign.neon", "facade-right", 0.5, 0.5, { y: 0.3, tint: b.primary, label: "OPEN" }),
        P("nature.flowers", "plot", 0.95, 0.75, { rotY: 90, tint: accentOf(b) }),
        P("nature.palm", "plot", 0.95, 0.95),
        P("nature.planter", "plot", 0.95, 0.1, { tint: b.primary }),
        P("furn.lounge", "roof", 0.5, 0.6, { tint: b.primary }),
        P("nature.tree", "roof", 0.2, 0.25),
        P("light.string", "plot", 0.97, 0.5, { rotY: 90, tint: "#FFC978" }),
      ],
      screens: [S("plaza-front", "product", { title: "Today's special", body: b.tagline ? short(b.tagline, 200) : undefined, link: link(b) })],
      hotspots: [
        H("product", 220, 300, "House favourite", { body: "Edit the title, price and order link.", url: link(b) }),
        H("info", 310, 280, "Opening hours", { body: "Add your hours here." }),
        H("link", 256, 240, short(b.cta?.label ?? "Order", 40), { url: link(b) ?? undefined }),
      ].filter((h) => h.kind !== "link" || h.url),
      ambient: { effect: "sparkles", light: "#FFC978" },
    }),
  },
  {
    id: "tech",
    label: "Tech campus",
    industry: "SaaS · AI · developer tools",
    blurb: "A landing pad with a flying pod, drones, an antenna, light pillars, charging posts and a holo ring.",
    build: (b) => ({
      placements: [
        P("tech.pad", "roof", 0.5, 0.5, { tint: b.primary }),
        P("tech.pod", "roof", 0.5, 0.5, { y: 0.1, tint: b.primary }),
        P("sign.holo", "plot", 0.95, 0.95, { scale: 0.6, tint: b.primary }),
        P("light.pillar", "plot", 0.25, 0.96, { tint: b.primary }),
        P("light.pillar", "plot", 0.96, 0.25, { tint: b.primary }),
        P("tech.drone", "roof", 0.2, 0.8, { y: 0.15, tint: accentOf(b) }),
        P("tech.charger", "plot", 0.6, 0.96, { tint: b.primary }),
        P("tech.robot", "plot", 0.96, 0.6, { rotY: 90, tint: b.primary }),
        P("tech.antenna", "roof", 0.12, 0.12, { tint: b.primary }),
        P("art.arch", "plot", 0.96, 0.96, { rotY: 45, scale: 0.6, tint: accentOf(b) }),
        P("light.bollard", "plot", 0.45, 0.97, { tint: b.primary }),
        P("light.bollard", "plot", 0.97, 0.45, { tint: b.primary }),
      ],
      screens: [
        S("facade-led", "text", { title: short(b.name, 60), body: b.tagline ? short(b.tagline, 200) : undefined, link: link(b) }),
        S("rooftop-billboard", "product", { title: short(b.cta?.label ?? "Try it", 60), link: link(b) }),
      ],
      hotspots: [
        H("info", 210, 290, "The product", { body: b.tagline ?? `${b.name}.` }),
        ...(link(b) ? [H("link", 300, 300, short(b.cta?.label ?? "Try it", 40), { url: link(b) })] : []),
        H("lead", 256, 340, "Book a demo", { body: "We'll show you around." }),
      ],
      ambient: { effect: "aurora", light: b.primary },
    }),
  },
];

export const presetById = (id: string) => PRESETS.find((p) => p.id === id);

/** Trim a space to a plan's limits (keeps the first = most important items). */
export function fitToLimits(space: Space, limits: Pick<SpaceLimits, "placements" | "screens" | "hotspots" | "customModel">): Space {
  const placements = space.placements.filter((p) => limits.customModel || p.asset !== "custom").slice(0, limits.placements);
  return {
    ...space,
    placements,
    screens: space.screens.slice(0, limits.screens),
    hotspots: space.hotspots.slice(0, limits.hotspots),
    customModel: limits.customModel ? space.customModel : undefined,
  };
}

export const EMPTY_SPACE: Space = { placements: [], screens: [], hotspots: [], ambient: { effect: "none" } };
