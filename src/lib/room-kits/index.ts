/**
 * ROOM KITS — any brand gets a premium, on-brand pavilion in seconds, no design skills needed.
 *
 *   const { svg, mainframe } = await renderKit("cafe", { primary: "#C2622D" }, { name: "Bean & Byte" });
 *
 * The SVG follows the 512x512 room template exactly (floor diamond, nothing below it,
 * transparent background), passes sanitizeSvg, and carries subtle CSS motion
 * (screen glow, light sweep across the sign, LED strip breathing).
 */
import { Resvg } from "@resvg/resvg-js";
import type { Mainframe } from "@/lib/profile";
import { svgHasExternalRefs } from "@/lib/svg-sanitize";
import { onColor } from "./iso";
import { KITS, type KitDef } from "./kits";
import { buildPavilion } from "./shell";

export type KitId = "office" | "shop" | "cafe" | "studio" | "clinic" | "showroom" | "workshop";
export const KIT_IDS = KITS.map((k) => k.id) as KitId[];

export type KitBrand = { primary?: string; accent?: string; logo?: string };
export type KitProfile = { name: string; category?: string };

export type KitMeta = Pick<KitDef, "id" | "name" | "description" | "industries" | "defaultBrand">;

export function listKits(): KitMeta[] {
  return KITS.map(({ id, name, description, industries, defaultBrand }) => ({ id, name, description, industries, defaultBrand }));
}

export function getKit(id: string): KitDef | undefined {
  return KITS.find((k) => k.id === id);
}

/** Best kit for a free-text category ("Coffee", "Law firm", "YouTube creator" ...). */
export function suggestKit(category?: string): KitId {
  const c = (category ?? "").toLowerCase();
  if (!c) return "office";
  for (const k of KITS) if (k.industries.some((i) => c.includes(i) || i.includes(c))) return k.id as KitId;
  if (/(food|tea|wine|beer|pizza|kitchen|bistro)/.test(c)) return "cafe";
  if (/(dev|code|tech|web|app|ai|data|cloud)/.test(c)) return "workshop";
  if (/(video|film|art|design|creative|content)/.test(c)) return "studio";
  if (/(shop|store|flower|cloth|jewel|craft)/.test(c)) return "shop";
  if (/(doctor|vet|med|yoga|fitness|gym|spa)/.test(c)) return "clinic";
  return "office";
}

const HEX = /^#[0-9a-fA-F]{6}$/;
const MAX_LOGO_BYTES = 200_000;

/**
 * Logos arrive as data URIs (SVG preferred). The stored room SVG may only embed raster
 * data URIs, so SVG logos are rasterised server-side to a small PNG.
 */
export function prepareLogo(logo?: string | null): string | undefined {
  if (!logo || logo.length > MAX_LOGO_BYTES * 1.4) return undefined;
  const m = /^data:image\/(svg\+xml|png|webp|jpe?g);base64,([A-Za-z0-9+/=\s]+)$/.exec(logo);
  if (!m) return undefined;
  if (m[1] !== "svg+xml") return logo.replace(/\s+/g, "");
  try {
    const svg = Buffer.from(m[2], "base64").toString("utf8");
    if (/<\s*script|<\s*foreignObject|\son[a-z]+\s*=|javascript:/i.test(svg)) return undefined;
    // SECURITY (lane S): resvg reads <image href="/local/path"> from disk; refuse external refs.
    if (svgHasExternalRefs(svg)) return undefined;
    const png = new Resvg(svg, { fitTo: { mode: "width", value: 96 }, font: { loadSystemFonts: false } }).render().asPng();
    return `data:image/png;base64,${Buffer.from(png).toString("base64")}`;
  } catch {
    return undefined;
  }
}

export function renderKit(kitId: string, brand: KitBrand | null | undefined, profile: KitProfile): { svg: string; mainframe: Mainframe; kit: KitId } {
  const kit = getKit(kitId);
  if (!kit) throw new Error(`Unknown kit "${kitId}". Available: ${KIT_IDS.join(", ")}`);
  const B = brand?.primary && HEX.test(brand.primary) ? brand.primary.toUpperCase() : kit.defaultBrand.primary;
  const A = brand?.accent && HEX.test(brand.accent) ? brand.accent.toUpperCase() : brand?.primary && HEX.test(brand.primary) ? onColor(B) === "#FFFFFF" ? "#F4F1E9" : "#10151D" : kit.defaultBrand.accent;
  const ctx = { B, A, onB: onColor(B), name: profile.name, category: profile.category, logoPng: prepareLogo(brand?.logo) };
  const { svg, mainframe } = buildPavilion(ctx, { floor: kit.floor, rightWall: kit.rightWall }, kit.draw(ctx));
  return { svg, mainframe, kit: kit.id as KitId };
}

/** Sample names used for kit thumbnails. */
export const KIT_SAMPLE_NAMES: Record<KitId, { name: string; category: string }> = {
  office: { name: "Northwind Legal", category: "Business law" },
  shop: { name: "Petal Lane", category: "Florist" },
  cafe: { name: "Bean & Byte", category: "Coffee bar" },
  studio: { name: "Tommy Makes", category: "YouTube creator" },
  clinic: { name: "Atlas Dental", category: "Dental care" },
  showroom: { name: "Kinetic", category: "Sportswear" },
  workshop: { name: "breezedeploy", category: "Developer tools" },
};
