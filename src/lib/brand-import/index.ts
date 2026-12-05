import "server-only";
import { Resvg } from "@resvg/resvg-js";
import sharp from "sharp";
import { chooseColors, classify, dominantColors, logoCandidates, meta, normHex, parseHead, pickName, pickTagline, pngFromIco, shorten, type BuildingStyle, type HeadInfo, type KitId, type LogoCandidate, type Rooftop } from "./extract";
import { svgHasExternalRefs } from "@/lib/svg-sanitize";
import { FetchBlocked, normalizeInputUrl, safeFetch } from "./net";

/**
 * BRAND IMPORT — "type your website, get your building".
 * Fetches a public homepage (SSRF-hardened, see net.ts) and proposes a brand kit:
 * name, tagline, colours, logo (square PNG data URI <= 150 KB), building spec and room kit.
 * Nothing is saved here; callers show the proposal and the owner confirms.
 */

export type BrandImportResult = {
  input: string;
  url: string;
  profile: { name: string; tagline?: string; category: string; website: string; cta: { label: string; url: string } };
  brand: { primary: string; accent: string; logo?: string };
  building: { style: BuildingStyle; floors: number; facade: string; accent: string; signText: string; rooftop: Rooftop; logoOnFacade: boolean };
  kit: KitId;
  suggestions: { story?: string };
  sources: { name: string; tagline?: string; primary?: string; accent?: string; logo?: string; category: string };
  warnings: string[];
  confidence: "high" | "medium" | "low";
};

const HTML_TYPES = ["text/html", "application/xhtml+xml"];
const JSON_TYPES = ["application/json", "application/manifest+json", "text/plain", "application/x-web-app-manifest+json"];
const IMAGE_TYPES = ["image/"];
const LOGO_MAX_BYTES = 150 * 1024;
const BUDGET_MS = 14_000;

/** Profile pages on these hosts carry the PLATFORM's icon/colours; the owner's avatar is og:image. */
const PLATFORMS: { re: RegExp; category: string; kit: KitId; style: BuildingStyle; rooftop: Rooftop }[] = [
  { re: /(^|\.)youtube\.com$|(^|\.)youtu\.be$/, category: "Creator & media", kit: "studio", style: "studio", rooftop: "antenna" },
  { re: /(^|\.)twitch\.tv$|(^|\.)tiktok\.com$|(^|\.)instagram\.com$/, category: "Creator & media", kit: "studio", style: "studio", rooftop: "antenna" },
  { re: /(^|\.)github\.com$|(^|\.)gitlab\.com$/, category: "Developer tools", kit: "workshop", style: "glass-tower", rooftop: "antenna" },
  { re: /(^|\.)(x|twitter|linkedin|facebook|threads)\.(com|net)$|(^|\.)substack\.com$|(^|\.)medium\.com$/, category: "Creator & media", kit: "studio", style: "studio", rooftop: "antenna" },
];

/* --------------------------------- images ---------------------------------- */

type Px = { png: Buffer; rgba: Buffer; srcSize: number };

async function toSquarePng(buf: Buffer, contentType: string, url: string): Promise<Px | null> {
  let input: Buffer | null = buf;
  const isSvg = contentType.includes("svg") || /^\s*(<\?xml[^>]*>\s*)?<svg[\s>]/i.test(buf.subarray(0, 300).toString("utf8"));
  if (isSvg) {
    if (buf.length > 400_000) return null;
    const svg = buf.toString("utf8");
    if (/<\s*script|<\s*foreignObject/i.test(svg)) return null;
    // SECURITY (lane S): resvg does not fetch URLs but DOES read <image href="/abs/path"> from the
    // local disk (a hostile site could point it at /dev/zero). Only #refs / data:image rasters pass.
    if (svgHasExternalRefs(svg)) return null;
    try {
      // resvg renders the vector at 256 px.
      input = Buffer.from(new Resvg(svg, { fitTo: { mode: "width", value: 256 }, font: { loadSystemFonts: false } }).render().asPng());
    } catch {
      return null;
    }
  } else if (contentType.includes("icon") || /\.ico(\?|$)/i.test(url)) {
    input = pngFromIco(buf) ?? null;
    if (!input) return null;
  }
  try {
    const img = sharp(input, { limitInputPixels: 25_000_000, animated: false, failOn: "error" });
    const m = await img.metadata();
    const srcSize = Math.min(m.width ?? 0, m.height ?? 0);
    if (!m.width || !m.height || srcSize < 16) return null;
    let png: Buffer | null = null;
    for (const size of [256, 192, 128]) {
      png = await sharp(input, { limitInputPixels: 25_000_000, animated: false })
        .resize(size, size, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 }, withoutEnlargement: false })
        .png({ compressionLevel: 9, palette: size < 256, effort: 8 })
        .toBuffer();
      if (png.length <= LOGO_MAX_BYTES) break;
    }
    if (!png || png.length > LOGO_MAX_BYTES) return null;
    const rgba = await sharp(png).resize(64, 64, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } }).ensureAlpha().raw().toBuffer();
    return { png, rgba, srcSize: isSvg ? 512 : srcSize };
  } catch {
    return null;
  }
}

async function imageColors(url: string): Promise<ReturnType<typeof dominantColors>> {
  try {
    const r = await safeFetch(new URL(url), { accept: IMAGE_TYPES, acceptHeader: "image/avif,image/webp,image/png,image/*;q=0.8" });
    if (r.contentType.includes("svg")) return [];
    const rgba = await sharp(r.body, { limitInputPixels: 40_000_000, animated: false }).resize(64, 64, { fit: "cover" }).ensureAlpha().raw().toBuffer();
    return dominantColors(rgba);
  } catch {
    return [];
  }
}

/** Inline data: icon -> bytes (no network). */
function decodeDataUri(uri: string): { body: Buffer; contentType: string } | null {
  const m = /^data:(image\/[a-z0-9.+-]+)(;base64)?,([\s\S]*)$/i.exec(uri);
  if (!m) return null;
  try {
    const body = m[2] ? Buffer.from(m[3], "base64") : Buffer.from(decodeURIComponent(m[3]), "utf8");
    return body.length > 0 && body.length <= 450_000 ? { body, contentType: m[1].toLowerCase() } : null;
  } catch {
    return null;
  }
}

/* ---------------------------------- main ----------------------------------- */

export async function importBrand(input: string): Promise<BrandImportResult> {
  const started = Date.now();
  const left = () => BUDGET_MS - (Date.now() - started);
  const warnings: string[] = [];
  const start = normalizeInputUrl(input);
  const host = start.hostname.replace(/^www\./, "");
  const platform = PLATFORMS.find((p) => p.re.test(host));

  let finalUrl = start;
  let head: HeadInfo = { metas: [], links: [], jsonLd: [] };
  try {
    const page = await safeFetch(start, { accept: HTML_TYPES, allowTruncate: true, acceptHeader: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5" });
    finalUrl = new URL(page.url);
    head = parseHead(page.body.toString("utf8"));
    if (page.truncated && head.metas.length < 3) warnings.push("The homepage is larger than 2 MB; only the first 2 MB were read.");
  } catch (e) {
    if (e instanceof FetchBlocked && (e.code === "bad_url" || e.code === "blocked_address" || e.code === "dns_failed")) throw e;
    warnings.push(`Couldn't read the homepage (${(e as Error).message}). Filled in what we could; please check every field.`);
  }
  const finalHost = finalUrl.hostname.replace(/^www\./, "");
  if (/^consent\./.test(finalHost) || /before you continue/i.test(head.title ?? "")) {
    warnings.push("The site showed a cookie-consent page to our importer, so some details may be missing.");
    head = { metas: [], links: [], jsonLd: [] };
  }

  /* name + tagline */
  let name = pickName(head, host);
  if (platform && /^(youtube|github|x|twitter|instagram|tiktok|linkedin)$/i.test(name)) {
    const handle = /\/@?([A-Za-z0-9_.-]{2,40})/.exec(start.pathname)?.[1];
    if (handle) name = handle;
  }
  if (platform) {
    const ogTitle = meta(head, "og:title", "twitter:title");
    if (ogTitle && ogTitle.length <= 60 && !/^(youtube|github)$/i.test(ogTitle)) name = ogTitle.replace(/\s*[|\-–—]\s*(YouTube|LinkedIn|GitHub|X|Twitter|Instagram|TikTok|Facebook|Medium|Substack|Twitch)$/i, "");
  }
  name = shorten(name, 60);
  const tagline = pickTagline(head);
  const description = meta(head, "description", "og:description", "twitter:description");

  /* manifest */
  type Manifest = { theme_color?: string; background_color?: string; name?: string; short_name?: string; icons?: { src: string; sizes?: string; type?: string; purpose?: string }[] };
  const manifestHref = head.links.find((l) => (l.rel ?? "").toLowerCase() === "manifest")?.href;
  const manifestP = (async (): Promise<Manifest | null> => {
    if (!manifestHref || platform || left() < 2000) return null;
    try {
      const r = await safeFetch(new URL(manifestHref, finalUrl), { accept: JSON_TYPES, maxBytes: 300_000, acceptHeader: "application/manifest+json,application/json" });
      const j = JSON.parse(r.body.toString("utf8"));
      return j && typeof j === "object" ? (j as Manifest) : null;
    } catch {
      return null;
    }
  })();

  /* og:image colours (in parallel) */
  const ogImage = meta(head, "og:image", "og:image:url", "twitter:image");
  const ogColorsP = ogImage && left() > 2000 ? imageColors(new URL(ogImage, finalUrl).toString()) : Promise.resolve([]);

  const m = await manifestP;

  /* logo */
  const cands: LogoCandidate[] = [];
  if (platform) {
    if (ogImage) cands.push({ url: new URL(ogImage, finalUrl).toString(), source: "profile image (og:image)", size: 512, score: 100 });
  } else {
    for (const ic of m?.icons ?? []) {
      if (!ic?.src || /monochrome/i.test(ic.purpose ?? "")) continue;
      try {
        const size = /any/i.test(ic.sizes ?? "") ? 512 : Math.max(0, ...[...(ic.sizes ?? "").matchAll(/(\d+)x(\d+)/g)].map((x) => Number(x[1])));
        cands.push({ url: new URL(ic.src, finalUrl).toString(), source: "web app manifest icon", size, svg: /svg/.test(ic.type ?? ic.src), score: 80 + Math.min(size, 512) / 20 });
      } catch {
        /* ignore */
      }
    }
    cands.push(...logoCandidates(head, finalUrl));
    cands.push({ url: new URL("/favicon.ico", finalUrl).toString(), source: "favicon.ico", size: 32, score: 1 });
  }
  const seen = new Set<string>();
  const ordered = cands.sort((a, b) => b.score - a.score).filter((c) => (seen.has(c.url) ? false : (seen.add(c.url), true)));
  let logo: Px | null = null;
  let logoSource: string | undefined;
  let fallback: { px: Px; source: string } | null = null;
  for (const c of ordered.slice(0, 5)) {
    if (left() < 1500) break;
    if (c.source === "og:image" && (logo || fallback)) continue;
    try {
      const r = c.url.startsWith("data:") ? decodeDataUri(c.url) : await safeFetch(new URL(c.url), { accept: IMAGE_TYPES, acceptHeader: "image/avif,image/webp,image/svg+xml,image/png,image/*;q=0.8" });
      if (!r) continue;
      const px = await toSquarePng(r.body, r.contentType, c.url.startsWith("data:") ? "" : c.url);
      if (!px) continue;
      if (px.srcSize >= 96 || c.source.includes("profile")) {
        logo = px;
        logoSource = c.source;
        break;
      }
      if (!fallback || px.srcSize > fallback.px.srcSize) fallback = { px, source: `${c.source} (small, ${px.srcSize}px)` };
    } catch {
      /* try the next candidate */
    }
  }
  if (!logo && fallback) {
    logo = fallback.px;
    logoSource = fallback.source;
    warnings.push("Only a small icon was found; upload a sharper logo if you have one.");
  }
  if (!logo) warnings.push("No usable logo found; upload one (SVG or PNG).");

  /* colours */
  const themeColor = platform ? null : (head.metas.find((x) => (x.name ?? "").toLowerCase() === "theme-color" && !/dark/i.test(x.media ?? ""))?.content ?? meta(head, "msapplication-tilecolor"));
  const ogColors = await ogColorsP;
  const colors = chooseColors({
    themeColor,
    manifestTheme: platform ? null : m?.theme_color,
    manifestBg: platform ? null : m?.background_color,
    logo: logo ? dominantColors(logo.rgba) : [],
    ogImage: ogColors,
  });

  /* classification */
  const keywords = meta(head, "keywords") ?? "";
  const ldText = JSON.stringify(head.jsonLd).slice(0, 4000);
  // Split CamelCase brand names ("DollarVibeClub" -> "Dollar Vibe Club") so keywords inside them count.
  const camel = (s?: string) => (s ?? "").replace(/([a-z])([A-Z])/g, "$1 $2");
  const cls = classify([camel(name), camel(host.split(".")[0]), head.title, description, keywords, meta(head, "og:type"), ldText].filter(Boolean).join(" "));
  const pick = platform ? { ...cls, category: platform.category, kit: platform.kit, style: platform.style, rooftop: platform.rooftop } : cls;
  const fallbackColors: Record<KitId, [string, string]> = {
    office: ["#1F4E3D", "#C8A25A"],
    shop: ["#D9667A", "#FCE4EA"],
    cafe: ["#C2622D", "#F6E3C8"],
    studio: ["#E0302F", "#FFFFFF"],
    clinic: ["#2BA79A", "#E3F6F3"],
    showroom: ["#1C1F24", "#B6F33A"],
    workshop: ["#2F6BFF", "#DCE6FF"],
  };
  const primary = colors.primary ?? fallbackColors[pick.kit][0];
  const accent = colors.accent ?? (normHex(m?.background_color) && normHex(m?.background_color) !== primary ? normHex(m?.background_color)! : fallbackColors[pick.kit][1]);
  if (!colors.primary) warnings.push("No brand colour found on the site; picked a calm default. Set your real colours.");

  // Platform redirects add consent/tracking params; the owner's page is the URL they typed.
  const website = platform ? `${finalUrl.origin}${start.pathname}` : `${finalUrl.origin}${finalUrl.pathname}`;
  const logoUri = logo ? `data:image/png;base64,${logo.png.toString("base64")}` : undefined;
  const confidence: BrandImportResult["confidence"] = head.metas.length === 0 ? "low" : colors.primary && logo && tagline ? "high" : "medium";

  return {
    input,
    url: website,
    profile: {
      name,
      tagline,
      category: pick.category,
      website,
      cta: { label: platform?.kit === "studio" ? "Watch the channel" : "Visit website", url: website },
    },
    brand: { primary, accent, ...(logoUri ? { logo: logoUri } : {}) },
    building: { style: pick.style, floors: pick.floors, facade: primary, accent, signText: name.slice(0, 24), rooftop: pick.rooftop, logoOnFacade: !!logoUri },
    kit: pick.kit,
    suggestions: { story: description && description.length > 40 ? shorten(description, 1200) : undefined },
    sources: { name: "page metadata", tagline: tagline ? "meta description" : undefined, primary: colors.sources.primary, accent: colors.sources.accent, logo: logoSource, category: platform ? "platform profile" : cls.score ? "keywords" : "default" },
    warnings,
    confidence,
  };
}
