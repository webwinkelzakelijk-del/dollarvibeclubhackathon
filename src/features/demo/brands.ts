/**
 * FICTIONAL DEMO BRANDS (C-9). Client-safe data only (no server imports): the UI reads DEMO_BRAND_SLUGS
 * to label these rooms "DEMO", the server seeds them (./brands-seed.ts).
 *
 * Rules (Kevin, 6 Dec): the brief's ten brands stay exactly as they are and closest to the plaza; these
 * are ORIGINAL names (each checked against a web search for real companies), short taglines, a category,
 * a plan mix, and room art from the existing room-kit pipeline (code-made SVG, no AI images).
 * No metrics, no reviews, no testimonials, no people photos; the owner is "Demo owner".
 */
export type DemoKit = "office" | "shop" | "cafe" | "studio" | "clinic" | "showroom" | "workshop";
export type DemoStyle = "glass-tower" | "office" | "brick-loft" | "storefront" | "studio" | "landmark";
export type DemoRooftop = "flat" | "garden" | "terrace" | "antenna" | "billboard" | "dome";

export type DemoBrand = {
  slug: string;
  name: string;
  tagline: string;
  category: string;
  kit: DemoKit;
  primary: string;
  accent: string;
  style: DemoStyle;
  floors: number;
  rooftop: DemoRooftop;
  plan: "starter" | "pro" | "flagship";
  /** one line about what the business would do; the seed adds the DEMO disclaimer */
  about: string;
};

const b = (
  slug: string,
  name: string,
  category: string,
  tagline: string,
  kit: DemoKit,
  [primary, accent]: [string, string],
  [style, floors, rooftop]: [DemoStyle, number, DemoRooftop],
  plan: DemoBrand["plan"],
  about: string,
): DemoBrand => ({ slug, name, tagline, category, kit, primary, accent, style, floors, rooftop, plan, about });

/** Order = placement order: each one takes the open edge nearest Tribe Center (brief p.4 growth rule). */
export const DEMO_BRANDS: DemoBrand[] = [
  b("ledgerlark", "Ledgerlark", "Fintech", "Bookkeeping that closes your month in an afternoon.", "office", ["#1F4E3D", "#C8A25A"], ["glass-tower", 5, "antenna"], "flagship", "A bookkeeping tool for small studios that sorts receipts and drafts the monthly close."),
  b("quillfern-studio", "Quillfern Studio", "Agency", "Names, logos and voice for brand-new companies.", "office", ["#5B3E8C", "#EADFF7"], ["office", 3, "terrace"], "pro", "A small branding agency that names, draws and writes for new companies."),
  b("mossbyte", "Mossbyte", "Web design", "Fast websites for local businesses, built with agents.", "workshop", ["#2E7D4F", "#D8F0E0"], ["brick-loft", 3, "garden"], "starter", "A web studio that builds quick, accessible sites for local shops."),
  b("orbitcrumb-bakery", "Orbitcrumb Bakery", "Food & drink", "Sourdough and space-themed pastries, baked at dawn.", "cafe", ["#C2622D", "#F6E3C8"], ["storefront", 2, "flat"], "starter", "A neighbourhood bakery with sourdough loaves and planet-shaped pastries."),
  b("lantern-loop", "Lantern Loop", "Studio", "A rentable podcast booth with an engineer on call.", "studio", ["#B8343A", "#FFE9DA"], ["studio", 2, "antenna"], "pro", "A podcast studio you can book by the hour, mics and editing included."),
  b("gridbloom", "Gridbloom", "Agency", "Launch campaigns for software teams.", "office", ["#0E5E7E", "#D6EEF6"], ["glass-tower", 4, "billboard"], "flagship", "A growth agency that plans and runs launch campaigns for software teams."),
  b("tallowtide-candles", "Tallowtide Candles", "Shop", "Hand-poured candles that smell like the seaside.", "shop", ["#D98C5F", "#FBEBDD"], ["storefront", 2, "garden"], "starter", "A candle shop pouring small batches with sea-salt and driftwood scents."),
  b("pixelgrove-games", "Pixelgrove Games", "Games", "Cosy puzzle games for rainy evenings.", "studio", ["#3C6E47", "#E3F2D9"], ["brick-loft", 3, "billboard"], "pro", "An indie games studio making short, cosy puzzle games."),
  b("driftmint", "Driftmint", "Fintech", "A budgeting app that rounds up your spare change.", "workshop", ["#1D8A7A", "#DDF5F0"], ["glass-tower", 3, "antenna"], "pro", "A budgeting app that sets aside spare change for small goals."),
  b("velvetrune-records", "Velvetrune Records", "Studio", "Vinyl pressings for bedroom producers.", "studio", ["#6B2D5C", "#F3DDEB"], ["studio", 3, "dome"], "starter", "A tiny record label pressing vinyl for bedroom producers."),
  b("calmbay-physio", "Calmbay Physio", "Wellness", "Physiotherapy and posture checks for desk workers.", "clinic", ["#2BA79A", "#E3F6F3"], ["office", 2, "garden"], "starter", "A physio practice focused on desk-worker backs and wrists."),
  b("glintmoor-labs", "Glintmoor Labs", "AI tools", "Agents that tidy your company's documents.", "workshop", ["#3A4FB8", "#E0E5FA"], ["glass-tower", 5, "antenna"], "flagship", "An AI lab building agents that sort and summarise company documents."),
  b("corkspire", "Corkspire", "Food & drink", "Natural wines by the glass and Thursday tastings.", "cafe", ["#7A2335", "#F4DCE1"], ["storefront", 2, "terrace"], "starter", "A wine bar with natural wines by the glass and weekly tastings."),
  b("threadnook", "Threadnook", "Shop", "Alterations and made-to-measure shirts.", "shop", ["#44546A", "#E4E9F0"], ["storefront", 2, "flat"], "starter", "A tailoring shop for alterations and made-to-measure shirts."),
  b("saltglass-optics", "Saltglass Optics", "Shop", "Recycled-acetate frames, fitted in store.", "showroom", ["#1C1F24", "#9FD8D1"], ["office", 3, "flat"], "pro", "An eyewear showroom with frames made from recycled acetate."),
  b("ferrolume-bikes", "Ferrolume Bikes", "Shop", "City e-bikes you can test ride around the plaza.", "showroom", ["#C44B2B", "#FBE3DA"], ["brick-loft", 2, "billboard"], "pro", "An e-bike showroom with test rides and a repair bench."),
  b("hushpaper", "Hushpaper", "SaaS", "A quiet notes app for meeting-heavy teams.", "workshop", ["#4F5D75", "#E6E9EF"], ["office", 3, "flat"], "starter", "A notes app that turns meeting scribbles into tidy action lists."),
  b("cindercat-arcade", "Cindercat Arcade", "Games", "Retro cabinets and a monthly high-score night.", "studio", ["#D6402E", "#FFE3D6"], ["studio", 2, "billboard"], "starter", "A retro arcade with restored cabinets and a monthly high-score night."),
  b("tidewren-yoga", "Tidewren Yoga", "Wellness", "Morning flows and breathwork before work.", "clinic", ["#5E8C7B", "#E5F1EC"], ["landmark", 2, "garden"], "starter", "A yoga studio with short morning flows and breathwork classes."),
  b("nimbleoak-furniture", "Nimbleoak Furniture", "Shop", "Flat-pack oak desks that assemble without tools.", "showroom", ["#8A6239", "#F1E5D5"], ["brick-loft", 3, "terrace"], "pro", "A furniture maker selling flat-pack oak desks and shelves."),
  b("brassmoth-coffee", "Brassmoth Coffee", "Food & drink", "Single-origin espresso and late-night opening hours.", "cafe", ["#5A3A22", "#F2E2CF"], ["storefront", 2, "terrace"], "starter", "A coffee bar open late, roasting single-origin beans in small lots."),
  b("lumeweave", "Lumeweave", "Studio", "Freelance motion graphics for product launches.", "studio", ["#7B4BC4", "#EEE3FB"], ["studio", 2, "flat"], "starter", "A freelance motion designer animating product launch videos."),
  b("sproutvault", "Sproutvault", "Shop", "Rare houseplants and a repotting bar.", "shop", ["#4E8A3A", "#E4F3DC"], ["storefront", 2, "garden"], "starter", "A plant shop with rare houseplants and a walk-in repotting bar."),
  b("quietcrane", "Quietcrane", "Agency", "Website translation for small exporters.", "office", ["#2F5D8A", "#DDE8F4"], ["office", 3, "flat"], "starter", "A translation service that localises websites for small exporters."),
];

/** Slugs of the fictional demo brands (the brief's ten are NOT in here). */
export const DEMO_BRAND_SLUGS: ReadonlySet<string> = new Set(DEMO_BRANDS.map((d) => d.slug));

export const DEMO_OWNER_NAME = "Demo owner";
