/**
 * R-2 — the item LIBRARY (metadata only, no three.js): ids, labels, categories, footprints, variants and flags.
 * The procedural builders live in ./items (one per kind). Footprint = grid cells [w, d] at rotation 0.
 * wall: hugs the back edge of its footprint (put it against a wall; the editor snaps it there).
 * media: the item has a media slot (image / video / link / product card).
 */

export const CATEGORIES = ["seating", "tables", "storage", "decor", "lighting", "tech", "hospitality", "work", "fun", "structure"] as const;
export type Category = (typeof CATEGORIES)[number];

export type CatalogItem = {
  kind: string;
  label: string;
  category: Category;
  fp: [number, number];
  variants: string[];
  wall?: boolean;
  media?: boolean;
  tags?: string;
};

const I = (kind: string, label: string, category: Category, fp: [number, number], variants: string[], extra: Partial<CatalogItem> = {}): CatalogItem => ({
  kind,
  label,
  category,
  fp,
  variants,
  ...extra,
});

export const CATALOG = [
  // seating
  I("chair", "Chair", "seating", [1, 1], ["Office", "Wood", "Shell"]),
  I("stool", "Bar stool", "seating", [1, 1], ["Round", "Square"]),
  I("armchair", "Armchair", "seating", [1, 1], ["Club", "Wingback"]),
  I("sofa", "Sofa", "seating", [3, 1], ["Three-seat", "Two-seat", "Corner"], { tags: "couch lounge" }),
  I("bench", "Bench", "seating", [2, 1], ["Slat", "Padded"]),
  I("beanbag", "Beanbag", "seating", [1, 1], ["Round", "Lounger"]),
  I("pouf", "Pouf", "seating", [1, 1], ["Drum", "Cube"]),
  // tables
  I("desk", "Desk", "tables", [2, 1], ["Workstation", "Standing", "Double"], { tags: "office work computer" }),
  I("table", "Table", "tables", [2, 2], ["Square", "Round", "Long"]),
  I("coffee-table", "Coffee table", "tables", [2, 1], ["Low", "Round"]),
  I("meeting-table", "Meeting table", "tables", [3, 2], ["Boardroom", "Oval"], { tags: "conference" }),
  I("reception", "Reception desk", "tables", [3, 1], ["Straight", "Curved"], { tags: "front desk counter" }),
  I("side-table", "Side table", "tables", [1, 1], ["Round", "Block"]),
  // storage
  I("shelf", "Shelf", "storage", [2, 1], ["Bookcase", "Cubes", "Ladder"], { wall: true, tags: "books" }),
  I("cabinet", "Cabinet", "storage", [2, 1], ["Low", "Tall"], { wall: true }),
  I("trophy-case", "Trophy case", "storage", [2, 1], ["Glass", "Open"], { wall: true, tags: "awards" }),
  I("display-case", "Display case", "storage", [1, 1], ["Vitrine", "Counter"], { media: true, tags: "product showcase" }),
  I("rack", "Clothes rack", "storage", [2, 1], ["Rail", "Tiered"], { tags: "fashion merch" }),
  I("locker", "Lockers", "storage", [2, 1], ["Two", "Three"], { wall: true }),
  I("downloads", "Downloads shelf", "storage", [2, 1], ["Shelf", "Rack"], { wall: true, media: true, tags: "files pdf brochure download" }),
  // decor
  I("plant", "Plant", "decor", [1, 1], ["Pot", "Tall", "Palm", "Cactus"], { tags: "green" }),
  I("planter", "Planter box", "decor", [2, 1], ["Hedge", "Flowers"]),
  I("rug", "Rug", "decor", [3, 2], ["Rect", "Round", "Runner"]),
  I("poster", "Poster", "decor", [1, 1], ["Portrait", "Landscape"], { wall: true, media: true, tags: "art print image" }),
  I("frame", "Art frame", "decor", [2, 1], ["Wide", "Triptych"], { wall: true, media: true, tags: "painting image" }),
  I("plinth", "Plinth", "decor", [1, 1], ["Low", "Tall", "Round"], { media: true, tags: "pedestal product" }),
  I("sculpture", "Sculpture", "decor", [1, 1], ["Orb", "Stack", "Ring"], { tags: "art" }),
  I("vase", "Vase", "decor", [1, 1], ["Tall", "Bowl"]),
  I("neon", "Neon sign", "decor", [2, 1], ["Bolt", "Heart", "Wave"], { wall: true, tags: "glow" }),
  // lighting
  I("floor-lamp", "Floor lamp", "lighting", [1, 1], ["Arc", "Column", "Tripod"]),
  I("pendant", "Pendant lights", "lighting", [1, 1], ["Dome", "Cluster"], { tags: "ceiling hanging" }),
  I("light-column", "Light column", "lighting", [1, 1], ["Square", "Round"]),
  I("spotlight", "Spotlight", "lighting", [1, 1], ["Stand", "Truss"]),
  I("string-lights", "String lights", "lighting", [3, 1], ["Bulbs", "Flags"], { wall: true }),
  // tech
  I("screen", "Wall screen", "tech", [2, 1], ["Wide", "Video wall"], { wall: true, media: true, tags: "tv video display" }),
  I("tv-stand", "Screen on stand", "tech", [2, 1], ["Stand", "Totem"], { media: true, tags: "display video" }),
  I("monitor", "Monitor desk", "tech", [2, 1], ["Single", "Dual"], { media: true, tags: "computer" }),
  I("projector", "Projection screen", "tech", [3, 1], ["Pull-down", "Framed"], { wall: true, media: true, tags: "presentation" }),
  I("server-rack", "Server rack", "tech", [1, 1], ["Single", "Double"], { tags: "data cloud" }),
  I("kiosk", "Info kiosk", "tech", [1, 1], ["Totem", "Tablet"], { media: true, tags: "touch" }),
  I("link-portal", "Link portal", "tech", [1, 1], ["Arch", "Frame"], { media: true, tags: "link url website door" }),
  I("brochure-stand", "Brochure stand", "decor", [1, 1], ["Stand"], { media: true, tags: "download flyer pdf" }),
  I("podium", "Podium", "tech", [1, 1], ["Lectern", "Mic stand"], { tags: "speaker talk stage" }),
  I("camera-rig", "Camera rig", "tech", [1, 1], ["Tripod", "Ring light"], { tags: "video creator stream" }),
  I("speaker", "Speaker", "tech", [1, 1], ["Tower", "Monitor pair"], { tags: "audio music" }),
  I("dj-booth", "DJ booth", "tech", [2, 1], ["Deck", "Console"], { tags: "music party" }),
  // hospitality
  I("coffee-bar", "Coffee bar", "hospitality", [3, 1], ["Espresso", "Bar"], { tags: "cafe counter barista" }),
  I("fridge", "Drinks fridge", "hospitality", [1, 1], ["Glass door", "Cooler"]),
  I("water-cooler", "Water cooler", "hospitality", [1, 1], ["Cooler", "Tap"]),
  I("cafe-set", "Cafe set", "hospitality", [2, 2], ["Two chairs", "Four chairs"]),
  // work
  I("whiteboard", "Whiteboard", "work", [2, 1], ["Wall", "Rolling"], { media: true, tags: "board ideas" }),
  I("kanban", "Kanban board", "work", [2, 1], ["Sticky notes", "Columns"], { wall: true, tags: "board tasks" }),
  I("printer", "Printer", "work", [1, 1], ["Office", "3D printer"], { tags: "maker" }),
  // fun
  I("arcade", "Arcade cabinet", "fun", [1, 1], ["Upright", "Cocktail"], { tags: "game retro" }),
  I("ping-pong", "Ping-pong table", "fun", [3, 2], ["Table"], { tags: "game" }),
  I("foosball", "Foosball", "fun", [2, 1], ["Table"], { tags: "game" }),
  I("gaming-setup", "Gaming setup", "fun", [2, 1], ["Desk", "Couch + TV"], { tags: "game stream pc" }),
  I("photo-wall", "Photo wall", "fun", [3, 1], ["Logo wall", "Backdrop"], { wall: true, tags: "selfie step and repeat" }),
  // structure
  I("partition", "Partition", "structure", [2, 1], ["Solid", "Glass", "Slats"], { tags: "divider wall" }),
  I("column", "Column", "structure", [1, 1], ["Square", "Round"], { tags: "pillar" }),
  I("stage", "Stage", "structure", [3, 2], ["Low", "Riser"], { tags: "platform" }),
  I("steps", "Seating steps", "structure", [3, 2], ["Bleacher"], { tags: "auditorium" }),
] as const satisfies readonly CatalogItem[];

export type ItemKind = (typeof CATALOG)[number]["kind"];
export const ITEM_KINDS = CATALOG.map((c) => c.kind) as unknown as [ItemKind, ...ItemKind[]];

const BY_KIND = new Map<string, CatalogItem>(CATALOG.map((c) => [c.kind, c as CatalogItem]));
export function catalogItem(kind: string): CatalogItem | undefined {
  return BY_KIND.get(kind);
}

/** footprint [w, d] in cells after r quarter turns */
export function footprint(kind: string, r: number): [number, number] {
  const fp = catalogItem(kind)?.fp ?? [1, 1];
  return r % 2 === 1 ? [fp[1], fp[0]] : [fp[0], fp[1]];
}

/** case-insensitive search across label, kind, category, tags and variant names */
export function searchCatalog(q: string, category?: Category | null): CatalogItem[] {
  const s = q.trim().toLowerCase();
  return (CATALOG as readonly CatalogItem[]).filter(
    (c) =>
      (!category || c.category === category) &&
      (!s || `${c.label} ${c.kind} ${c.category} ${c.tags ?? ""} ${c.variants.join(" ")}`.toLowerCase().includes(s)),
  );
}
