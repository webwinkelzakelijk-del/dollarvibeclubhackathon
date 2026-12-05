/**
 * Pure helpers for Brand Import: HTML head parsing, logo candidates, colour picking and
 * industry classification. No network here (see net.ts / index.ts).
 */
export type Tag = Record<string, string>;

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", hellip: "…", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", middot: "·", bull: "•", copy: "©", reg: "®", trade: "™" };

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const cp = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(cp) && cp > 0 && cp < 0x110000 ? String.fromCodePoint(cp) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

const clean = (s: string) => decodeEntities(s).replace(/\s+/g, " ").trim();

function attrs(tag: string): Tag {
  const out: Tag = {};
  const re = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*(?:=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  const body = tag.replace(/^<\s*[a-zA-Z]+/, "").replace(/\/?>$/, "");
  let m: RegExpExecArray | null;
  while ((m = re.exec(body))) out[m[1].toLowerCase()] = clean(m[2] ?? m[3] ?? m[4] ?? "");
  return out;
}

export type HeadInfo = {
  title?: string;
  metas: Tag[];
  links: Tag[];
  jsonLd: unknown[];
};

/** Parse the bits of <head> we need (works on truncated HTML too). */
export function parseHead(html: string): HeadInfo {
  // Only scan the first part of the document; heads are near the top. Strip comments/scripts first.
  // Some sites (e.g. YouTube) put megabytes of inline script before their meta tags,
  // so scan the whole (already 2 MB-capped) document.
  const doc = html.replace(/<!--[\s\S]*?-->/g, "");
  const jsonLd: unknown[] = [];
  for (const m of doc.matchAll(/<script[^>]+type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      jsonLd.push(JSON.parse(m[1].trim()));
    } catch {
      /* ignore */
    }
    if (jsonLd.length > 6) break;
  }
  const noScripts = doc.replace(/<script[\s\S]*?<\/script>/gi, "").replace(/<style[\s\S]*?<\/style>/gi, "");
  const title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(noScripts)?.[1];
  const metas = [...noScripts.matchAll(/<meta\b[^>]*>/gi)].slice(0, 300).map((m) => attrs(m[0]));
  const links = [...noScripts.matchAll(/<link\b[^>]*>/gi)].slice(0, 300).map((m) => attrs(m[0]));
  return { title: title ? clean(title) : undefined, metas, links, jsonLd };
}

export function meta(h: HeadInfo, ...keys: string[]): string | undefined {
  for (const k of keys) {
    const hit = h.metas.find((m) => (m.property ?? m.name ?? m.itemprop ?? "").toLowerCase() === k && m.content);
    if (hit?.content) return hit.content;
  }
  return undefined;
}

/* --------------------------------- name ------------------------------------ */

const TITLE_SPLIT = /\s+[|·•–—:-]\s+|\s+-\s+/;

export function pickName(h: HeadInfo, host: string): string {
  const site = meta(h, "og:site_name", "application-name", "apple-mobile-web-app-title");
  if (site && site.length <= 60) return site;
  const ld = (h.jsonLd as { "@type"?: string; name?: string }[]).flat().find((x) => x && typeof x === "object" && /Organization|WebSite|LocalBusiness|Brand/i.test(String(x["@type"])) && x.name);
  if (ld?.name && ld.name.length <= 60) return clean(ld.name);
  const t = h.title ?? meta(h, "og:title", "twitter:title");
  if (t) {
    const parts = t.split(TITLE_SPLIT).map((p) => p.trim()).filter(Boolean);
    const hostWord = host.replace(/^www\./, "").split(".")[0].toLowerCase();
    const byHost = parts.find((p) => p.toLowerCase().replace(/[^a-z0-9]/g, "").includes(hostWord.replace(/[^a-z0-9]/g, "")));
    const best = byHost ?? (parts.length > 1 ? parts.reduce((a, b) => (b.length < a.length ? b : a)) : parts[0]);
    if (best && best.length <= 60) return best;
  }
  const word = host.replace(/^www\./, "").split(".")[0];
  return word.charAt(0).toUpperCase() + word.slice(1);
}

export function pickTagline(h: HeadInfo): string | undefined {
  const d = meta(h, "og:description", "description", "twitter:description");
  if (!d) return undefined;
  return shorten(d, 120);
}

export function shorten(s: string, max: number): string {
  const t = s.replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const firstSentence = /^(.{20,}?[.!?])\s/.exec(t)?.[1];
  if (firstSentence && firstSentence.length <= max) return firstSentence;
  const cut = t.slice(0, max - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), max * 0.6)).replace(/[,;:\s]+$/, "")}…`;
}

/* --------------------------------- logos ----------------------------------- */

export type LogoCandidate = { url: string; source: string; size: number; svg?: boolean; score: number };

function sizeOf(s?: string): number {
  if (!s) return 0;
  if (/any/i.test(s)) return 512;
  const nums = [...s.matchAll(/(\d+)x(\d+)/gi)].map((m) => Math.min(Number(m[1]), Number(m[2])));
  return nums.length ? Math.max(...nums) : 0;
}

/** Ordered logo candidates from <link> icons and og:image. */
export function logoCandidates(h: HeadInfo, base: URL): LogoCandidate[] {
  const out: LogoCandidate[] = [];
  const abs = (href: string) => {
    // Inline icons are decoded locally (no network); keep them if small enough.
    if (/^data:image\/(svg\+xml|png|webp|x-icon|vnd\.microsoft\.icon|jpeg|gif)[;,]/i.test(href)) return href.length <= 600_000 ? href : null;
    try {
      const u = new URL(href, base);
      return u.protocol === "http:" || u.protocol === "https:" ? u.toString() : null;
    } catch {
      return null;
    }
  };
  for (const l of h.links) {
    const rel = (l.rel ?? "").toLowerCase();
    if (!l.href) continue;
    const url = abs(l.href);
    if (!url) continue;
    const size = sizeOf(l.sizes);
    const svg = /svg/i.test(l.type ?? "") || /\.svg(\?|$)/i.test(l.href);
    if (rel.includes("apple-touch-icon")) out.push({ url, source: "apple-touch-icon", size: size || 180, score: 90 + Math.min(size, 512) / 50 });
    else if (rel.split(/\s+/).includes("icon") || rel === "shortcut icon") out.push({ url, source: svg ? "svg icon" : "icon", size: svg ? 512 : size || 32, svg, score: svg ? 95 : 40 + Math.min(size || 32, 512) / 5 });
    else if (rel === "mask-icon") out.push({ url, source: "mask-icon", size: 512, svg: true, score: 30 });
  }
  const og = meta(h, "og:image", "og:image:url", "twitter:image");
  if (og) {
    const url = abs(og);
    if (url) out.push({ url, source: "og:image", size: 600, score: 20 });
  }
  return out.sort((a, b) => b.score - a.score);
}

/* -------------------------------- colours ---------------------------------- */

export const HEX = /^#[0-9a-f]{6}$/i;

export function normHex(c?: string | null): string | null {
  if (!c) return null;
  let s = c.trim().toLowerCase();
  const rgb = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/.exec(s);
  if (rgb) return toHex([+rgb[1], +rgb[2], +rgb[3]]);
  if (/^#[0-9a-f]{3}$/.test(s)) s = `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`;
  if (/^#[0-9a-f]{8}$/.test(s)) s = s.slice(0, 7);
  return HEX.test(s) ? s.toUpperCase() : null;
}

export const toHex = ([r, g, b]: number[]) => `#${[r, g, b].map((x) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, "0")).join("")}`.toUpperCase();
const rgbOf = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** HSL saturation*lightness-window: how "brand-like" a colour is (0 grey .. 1 vivid). */
export function chroma(hex: string): number {
  const [r, g, b] = rgbOf(hex).map((v) => v / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  return max - min;
}
export function lightness(hex: string): number {
  const [r, g, b] = rgbOf(hex).map((v) => v / 255);
  return (Math.max(r, g, b) + Math.min(r, g, b)) / 2;
}
export function distance(a: string, b: string): number {
  const x = rgbOf(a);
  const y = rgbOf(b);
  return Math.sqrt((x[0] - y[0]) ** 2 + (x[1] - y[1]) ** 2 + (x[2] - y[2]) ** 2);
}

/** Dominant "brand" colours from RGBA pixels: quantise, skip transparent/near-white/near-grey. */
export function dominantColors(rgba: Uint8Array | Buffer, max = 3): { hex: string; share: number; vivid: boolean }[] {
  const buckets = new Map<number, { n: number; r: number; g: number; b: number }>();
  let counted = 0;
  for (let i = 0; i < rgba.length; i += 4) {
    const a = rgba[i + 3];
    if (a < 160) continue;
    const r = rgba[i];
    const g = rgba[i + 1];
    const b = rgba[i + 2];
    const mx = Math.max(r, g, b);
    const mn = Math.min(r, g, b);
    if (mn > 235) continue; // near-white background
    counted++;
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const e = buckets.get(key) ?? { n: 0, r: 0, g: 0, b: 0 };
    e.n++;
    e.r += r;
    e.g += g;
    e.b += b;
    buckets.set(key, e);
    void mx;
  }
  if (!counted) return [];
  const list = [...buckets.values()]
    .map((e) => ({ hex: toHex([e.r / e.n, e.g / e.n, e.b / e.n]), n: e.n }))
    .sort((a, b) => b.n - a.n);
  const out: { hex: string; share: number; vivid: boolean }[] = [];
  for (const c of list) {
    if (out.some((o) => distance(o.hex, c.hex) < 60)) continue;
    out.push({ hex: c.hex, share: c.n / counted, vivid: chroma(c.hex) > 0.22 && lightness(c.hex) > 0.12 && lightness(c.hex) < 0.9 });
    if (out.length >= 8) break;
  }
  // Prefer vivid colours that cover a meaningful share; keep neutrals as fallbacks.
  return out.sort((a, b) => Number(b.vivid && b.share > 0.04) - Number(a.vivid && a.share > 0.04) || b.share - a.share).slice(0, max);
}

/** Choose primary + accent from all signals. */
export function chooseColors(sig: { themeColor?: string | null; manifestTheme?: string | null; manifestBg?: string | null; logo?: { hex: string; share: number; vivid: boolean }[]; ogImage?: { hex: string; share: number; vivid: boolean }[] }): { primary: string | null; accent: string | null; sources: { primary?: string; accent?: string } } {
  const cands: { hex: string; src: string; vivid: boolean; weight: number }[] = [];
  const push = (hex: string | null | undefined, src: string, weight: number) => {
    const h = normHex(hex);
    if (h) cands.push({ hex: h, src, vivid: chroma(h) > 0.22 && lightness(h) > 0.12 && lightness(h) < 0.9, weight });
  };
  push(sig.themeColor, "theme-color", 3);
  push(sig.manifestTheme, "manifest theme_color", 2.5);
  sig.logo?.forEach((c, i) => push(c.hex, "logo", 2.8 - i * 0.6 + c.share));
  sig.ogImage?.forEach((c, i) => push(c.hex, "og:image", 1.2 - i * 0.3));
  push(sig.manifestBg, "manifest background_color", 0.5);
  if (!cands.length) return { primary: null, accent: null, sources: {} };
  const vivid = cands.filter((c) => c.vivid).sort((a, b) => b.weight - a.weight);
  // A dark/black theme-color is a legitimate brand (e.g. Vercel); use it only if nothing vivid exists.
  const usable = cands.filter((c) => lightness(c.hex) < 0.92);
  const primary = vivid[0] ?? (usable.length ? usable : cands).sort((a, b) => b.weight - a.weight)[0];
  const accentPool = cands.filter((c) => distance(c.hex, primary.hex) > 90).sort((a, b) => Number(b.vivid) - Number(a.vivid) || b.weight - a.weight);
  const accent = accentPool[0] ?? null;
  return { primary: primary.hex, accent: accent?.hex ?? null, sources: { primary: primary.src, accent: accent?.src } };
}

/* ----------------------------- classification ------------------------------ */

export type BuildingStyle = "glass-tower" | "office" | "brick-loft" | "storefront" | "studio" | "landmark";
export type Rooftop = "flat" | "garden" | "terrace" | "antenna" | "billboard" | "dome";
export type KitId = "office" | "shop" | "cafe" | "studio" | "clinic" | "showroom" | "workshop";

type Rule = { category: string; kit: KitId; style: BuildingStyle; rooftop: Rooftop; floors: number; words: RegExp };

const RULES: Rule[] = [
  { category: "Creator & media", kit: "studio", style: "studio", rooftop: "antenna", floors: 2, words: /\b(youtube|youtuber|channel|subscribe|videos?|podcast|creator|streamer|streaming|twitch|vlog|film|music|photograph\w*)\b/g },
  { category: "Food & drink", kit: "cafe", style: "storefront", rooftop: "terrace", floors: 2, words: /\b(coffee|caf[eé]|espresso|restaurant|bakery|bistro|kitchen|recipes?|food|drinks?|bar|brew\w*|pizza|wine|tea)\b/g },
  { category: "Retail", kit: "shop", style: "storefront", rooftop: "garden", floors: 2, words: /\b(shop|store|boutique|fashion|apparel|florist|flowers?|jewel\w*|gifts?|e-?commerce|buy|cart|collection)\b/g },
  { category: "Health & fitness", kit: "clinic", style: "office", rooftop: "garden", floors: 2, words: /\b(health|healthy|dental|dentist|clinic|therapy|therapist|wellness|fitness|workouts?|exercises?|gym|nutrition|meals?|calories|medical|doctor|physio|yoga|mental|sleep|hydration)\b/g },
  { category: "Developer tools", kit: "workshop", style: "glass-tower", rooftop: "antenna", floors: 3, words: /\b(deploy\w*|developers?|api|sdk|code|coding|saas|software|open[- ]source|devops|hosting|cloud|github|cli|ai|agents?|llm|automation|no-?code|web ?apps?)\b/g },
  { category: "Productivity", kit: "workshop", style: "glass-tower", rooftop: "flat", floors: 3, words: /\b(productivity|pomodoro|focus|timer|tasks?|todo|habits?|calendar|notes)\b/g },
  { category: "Finance & legal", kit: "office", style: "glass-tower", rooftop: "flat", floors: 4, words: /\b(finance|financial|bank\w*|invest\w*|trading|crypto|fintech|insurance|accounting|tax|legal|law|lawyer|attorney|loans?|credit|collateral|wealth)\b/g },
  { category: "Agency & services", kit: "office", style: "office", rooftop: "flat", floors: 3, words: /\b(agency|consult\w*|marketing|design studio|web design\w*|designers?|freelanc\w*|portfolio|branding|services|real estate|architects?|recruit\w*|receptionist|small business\w*)\b/g },
  { category: "Education & culture", kit: "office", style: "landmark", rooftop: "dome", floors: 2, words: /\b(learn\w*|education|course|school|history|myth\w*|stories|museum|library|culture|teach\w*|students?)\b/g },
  { category: "Community", kit: "showroom", style: "landmark", rooftop: "billboard", floors: 2, words: /\b(community|club|members|membership|tribe|network|meetups?|events?|hackathon|builders)\b/g },
  { category: "Maker & hardware", kit: "workshop", style: "brick-loft", rooftop: "flat", floors: 2, words: /\b(maker|hardware|3d print\w*|electronics|craft\w*|handmade|workshop)\b/g },
];

export function classify(text: string): Omit<Rule, "words"> & { score: number } {
  const t = text.toLowerCase();
  let best: (Omit<Rule, "words"> & { score: number }) | null = null;
  for (const r of RULES) {
    const score = (t.match(r.words) ?? []).length;
    if (score > (best?.score ?? 0)) best = { category: r.category, kit: r.kit, style: r.style, rooftop: r.rooftop, floors: r.floors, score };
  }
  return best ?? { category: "Business", kit: "office", style: "office", rooftop: "flat", floors: 2, score: 0 };
}

/* ----------------------------------- ICO ----------------------------------- */

/** Pull the largest embedded PNG out of an .ico file (modern favicons embed PNGs). */
export function pngFromIco(buf: Buffer): Buffer | null {
  if (buf.length < 6 || buf.readUInt16LE(0) !== 0 || buf.readUInt16LE(2) !== 1) return null;
  const n = Math.min(buf.readUInt16LE(4), 32);
  let best: { size: number; off: number; len: number } | null = null;
  for (let i = 0; i < n; i++) {
    const e = 6 + i * 16;
    if (e + 16 > buf.length) break;
    const w = buf[e] || 256;
    const len = buf.readUInt32LE(e + 8);
    const off = buf.readUInt32LE(e + 12);
    if (off + len > buf.length || len < 8) continue;
    const isPng = buf.readUInt32BE(off) === 0x89504e47;
    if (isPng && (!best || w > best.size)) best = { size: w, off, len };
  }
  return best ? buf.subarray(best.off, best.off + best.len) : null;
}
