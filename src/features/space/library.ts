/**
 * Lane N — the space asset library (client + server safe, no three.js).
 *
 * Two sources, one id namespace:
 *  1. CODE-MADE assets (this file): procedural three.js objects built by
 *     src/features/space/three/objects.ts — signage, stages, kiosks, pods, lights, art…
 *     Ids look like "event.stage". Always available, tinted with the brand colours.
 *  2. Lane E's Blender kit (public/city3d/manifest.json + kit.glb): every node of kind "prop"
 *     (e.g. "prop__tree", "prop__drone") and anything listed in an optional `library` array
 *     `{ id, node?, label?, category?, thumb? }` as Lane E grows the library in batches.
 *  Plus "custom": the brand's own validated .glb (Pro / Flagship).
 */
export type Anchor = "plot" | "roof" | "facade-left" | "facade-right";

export type AssetDef = {
  id: string;
  label: string;
  category: AssetCategory;
  /** Where it fits by default (the editor drops it here). */
  anchor: Anchor;
  /** Approx footprint/height in world units at scale 1 (1 unit = 1 plot cell). */
  size: [w: number, h: number, d: number];
  /** Accepts a tint colour (brand swatches). */
  tint?: boolean;
  /** Renders its label text (neon signs, banners). */
  text?: boolean;
  /** Default text when placed. */
  defaultText?: string;
  /** Short hint shown in the library. */
  hint?: string;
  /** Source of the mesh. */
  source?: "code" | "kit" | "custom";
  /** Kit node name (source "kit"). */
  node?: string;
  /** Optional thumbnail image URL (listed by the manifest). */
  thumb?: string;
};

export const CATEGORIES = ["Signage", "Event", "Retail", "Nature", "Furniture", "Tech", "Lighting", "Art", "Kit", "Custom"] as const;
export type AssetCategory = (typeof CATEGORIES)[number];

const A = (id: string, label: string, category: AssetCategory, anchor: Anchor, size: [number, number, number], extra: Partial<AssetDef> = {}): AssetDef => ({
  id,
  label,
  category,
  anchor,
  size,
  source: "code",
  ...extra,
});

export const CODE_ASSETS: AssetDef[] = [
  // Signage
  A("sign.neon", "Neon sign", "Signage", "facade-left", [0.3, 0.1, 0.02], { tint: true, text: true, defaultText: "OPEN", hint: "Glowing text in your colour" }),
  A("sign.onair", "ON AIR light", "Signage", "facade-left", [0.22, 0.08, 0.03], { tint: true, text: true, defaultText: "ON AIR", hint: "Studio light box" }),
  A("sign.blade", "Blade sign", "Signage", "facade-right", [0.05, 0.3, 0.12], { tint: true, text: true, defaultText: "SHOP", hint: "Vertical sign off the facade" }),
  A("sign.totem", "Totem pylon", "Signage", "plot", [0.08, 0.36, 0.05], { tint: true, text: true, defaultText: "WELCOME", hint: "Free-standing pylon" }),
  A("sign.flag", "Flag pole", "Signage", "plot", [0.08, 0.4, 0.02], { tint: true, hint: "Brand flag" }),
  A("sign.banner", "Facade banner", "Signage", "facade-right", [0.12, 0.34, 0.01], { tint: true, text: true, defaultText: "NEW", hint: "Hanging vertical banner" }),
  A("sign.holo", "Holo ring", "Signage", "roof", [0.22, 0.22, 0.22], { tint: true, hint: "Rotating hologram ring" }),
  // Event
  A("event.stage", "Launch stage", "Event", "plot", [0.34, 0.24, 0.16], { tint: true, hint: "Platform, truss and lights" }),
  A("event.podium", "Podium", "Event", "plot", [0.06, 0.08, 0.05], { tint: true }),
  A("event.spot", "Spotlight", "Event", "plot", [0.05, 0.1, 0.05], { tint: true, hint: "Sweeping light beam" }),
  A("event.speaker", "Speaker stack", "Event", "plot", [0.06, 0.12, 0.06] ),
  A("event.carpet", "Runway carpet", "Event", "plot", [0.1, 0.01, 0.34], { tint: true }),
  A("event.balloons", "Balloon arch", "Event", "plot", [0.3, 0.22, 0.04], { tint: true }),
  A("event.stanchions", "Rope line", "Event", "plot", [0.26, 0.06, 0.02], { tint: true }),
  // Retail
  A("retail.kiosk", "Pop-up kiosk", "Retail", "plot", [0.14, 0.16, 0.1], { tint: true, text: true, defaultText: "POP-UP" }),
  A("retail.pedestal", "Product pedestal", "Retail", "plot", [0.07, 0.12, 0.07], { tint: true, hint: "Display plinth with a floating product" }),
  A("retail.awning", "Awning", "Retail", "facade-left", [0.4, 0.06, 0.1], { tint: true }),
  A("retail.vending", "Vending unit", "Retail", "plot", [0.07, 0.13, 0.05], { tint: true }),
  A("retail.counter", "Counter", "Retail", "plot", [0.18, 0.06, 0.06], { tint: true }),
  A("retail.bag", "Shopping bag sculpture", "Retail", "plot", [0.1, 0.14, 0.05], { tint: true }),
  // Nature
  A("nature.planter", "Planter", "Nature", "plot", [0.08, 0.08, 0.08], { tint: true }),
  A("nature.tree", "Round tree", "Nature", "plot", [0.12, 0.22, 0.12]),
  A("nature.palm", "Palm", "Nature", "plot", [0.12, 0.26, 0.12]),
  A("nature.hedge", "Hedge", "Nature", "plot", [0.24, 0.06, 0.05]),
  A("nature.flowers", "Flower bed", "Nature", "plot", [0.16, 0.04, 0.08], { tint: true }),
  // Furniture
  A("furn.bench", "Bench", "Furniture", "plot", [0.12, 0.04, 0.04], { tint: true }),
  A("furn.cafe", "Café table", "Furniture", "plot", [0.12, 0.14, 0.12], { tint: true, hint: "Table, chairs and umbrella" }),
  A("furn.lounge", "Lounge chairs", "Furniture", "roof", [0.16, 0.04, 0.08], { tint: true }),
  A("furn.bikes", "Bike rack", "Furniture", "plot", [0.14, 0.04, 0.03]),
  // Tech
  A("tech.pod", "Flying pod", "Tech", "roof", [0.16, 0.08, 0.1], { tint: true, hint: "Hovers over a landing pad" }),
  A("tech.pad", "Landing pad", "Tech", "roof", [0.26, 0.02, 0.26], { tint: true }),
  A("tech.drone", "Drone", "Tech", "roof", [0.08, 0.03, 0.08], { tint: true }),
  A("tech.dish", "Satellite dish", "Tech", "roof", [0.1, 0.12, 0.1]),
  A("tech.antenna", "Antenna mast", "Tech", "roof", [0.04, 0.4, 0.04], { tint: true }),
  A("tech.solar", "Solar array", "Tech", "roof", [0.24, 0.04, 0.14]),
  A("tech.charger", "Charging post", "Tech", "plot", [0.04, 0.1, 0.04], { tint: true }),
  A("tech.robot", "Greeter robot", "Tech", "plot", [0.05, 0.1, 0.05], { tint: true }),
  // Lighting
  A("light.lamp", "Street lamp", "Lighting", "plot", [0.04, 0.26, 0.04], { tint: true }),
  A("light.bollard", "Light bollard", "Lighting", "plot", [0.03, 0.06, 0.03], { tint: true }),
  A("light.string", "String lights", "Lighting", "plot", [0.4, 0.16, 0.02], { tint: true }),
  A("light.beacon", "Beacon", "Lighting", "roof", [0.05, 0.12, 0.05], { tint: true }),
  A("light.pillar", "Light pillar", "Lighting", "plot", [0.05, 0.3, 0.05], { tint: true }),
  A("light.laser", "Laser fan", "Lighting", "roof", [0.3, 0.3, 0.05], { tint: true, hint: "Animated beams at night" }),
  // Art
  A("art.sculpture", "Knot sculpture", "Art", "plot", [0.1, 0.16, 0.1], { tint: true }),
  A("art.fountain", "Fountain", "Art", "plot", [0.16, 0.08, 0.16], { tint: true }),
  A("art.cube", "Logo cube", "Art", "plot", [0.1, 0.18, 0.1], { tint: true, text: true, defaultText: "★", hint: "Rotating cube with your mark" }),
  A("art.arch", "Gold arch", "Art", "plot", [0.2, 0.2, 0.04], { tint: true }),
  A("art.mural", "Mural panel", "Art", "facade-right", [0.3, 0.2, 0.01], { tint: true }),
];

export const CUSTOM_ASSET: AssetDef = { id: "custom", label: "Your 3D model", category: "Custom", anchor: "plot", size: [0.3, 0.3, 0.3], source: "custom", tint: false };

const CODE_BY_ID = new Map(CODE_ASSETS.map((a) => [a.id, a]));
export const codeAsset = (id: string) => CODE_BY_ID.get(id);

/* ------------------------------ Lane E's manifest ------------------------------ */

export type KitManifest = {
  file?: string;
  nodes?: Record<string, { kind?: string; tris?: number }>;
  library?: { id: string; node?: string; label?: string; category?: string; thumb?: string; anchor?: Anchor; size?: [number, number, number] }[];
};

const KIT_HIDE = new Set(["prop__maglev_head", "prop__maglev_car"]);
const KIT_SIZE: Record<string, [number, number, number]> = {
  prop__tree: [0.12, 0.2, 0.12],
  prop__tree_big: [0.18, 0.3, 0.18],
  prop__lamp: [0.04, 0.24, 0.04],
  prop__bench: [0.1, 0.04, 0.04],
  prop__car: [0.14, 0.06, 0.07],
  prop__drone: [0.08, 0.03, 0.08],
};

function prettyNode(node: string): string {
  const s = node.replace(/^prop__/, "").replace(/__/g, " ").replace(/_/g, " ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

const isCategory = (c: string | undefined): c is AssetCategory => !!c && (CATEGORIES as readonly string[]).includes(c);

/** Library entries contributed by Lane E's manifest (props + explicit `library`). */
export function kitAssets(manifest: KitManifest | null | undefined): AssetDef[] {
  if (!manifest) return [];
  const out = new Map<string, AssetDef>();
  for (const [node, info] of Object.entries(manifest.nodes ?? {})) {
    if (info?.kind !== "prop" || KIT_HIDE.has(node)) continue;
    const flying = /flyer|drone|hoverboat/.test(node);
    out.set(node, {
      id: node,
      node,
      label: prettyNode(node),
      category: "Kit",
      anchor: flying ? "roof" : "plot",
      size: KIT_SIZE[node] ?? [0.12, 0.08, 0.12],
      source: "kit",
      tint: false,
    });
  }
  for (const e of manifest.library ?? []) {
    if (!e || typeof e.id !== "string" || !/^[a-z0-9_.\-]{1,80}$/i.test(e.id)) continue;
    out.set(e.id, {
      id: e.id,
      node: e.node ?? e.id,
      label: e.label ?? prettyNode(e.id),
      category: isCategory(e.category) ? e.category : "Kit",
      anchor: e.anchor ?? "plot",
      size: e.size ?? KIT_SIZE[e.node ?? e.id] ?? [0.12, 0.12, 0.12],
      source: "kit",
      thumb: typeof e.thumb === "string" && /^\/[a-z0-9_./\-]+$/i.test(e.thumb) ? e.thumb : undefined,
      tint: false,
    });
  }
  return [...out.values()];
}

/** The whole library for a manifest (code-made first, then the kit, then "custom"). */
export function fullLibrary(manifest: KitManifest | null | undefined, opts: { custom?: boolean } = {}): AssetDef[] {
  return [...CODE_ASSETS, ...kitAssets(manifest), ...(opts.custom ? [CUSTOM_ASSET] : [])];
}
