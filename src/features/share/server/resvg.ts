import "server-only";
import path from "node:path";
import { svgHasExternalRefs } from "@/lib/svg-sanitize";
import type { RoomArt } from "./data";

/**
 * resvg plumbing for every share image. Lean by design (prod = 0.5 vCPU / 512 MiB):
 *  - fonts are the bundled Geist TTFs (OFL) — containers have no system fonts;
 *  - renders run on the libuv pool (renderAsync) so SSE streams keep flowing;
 *  - room art is rasterized one room at a time at the exact size it is drawn, then composited
 *    as a PNG data URI (resvg does not pass fonts into nested <image> SVGs, and per-room
 *    rasterization keeps ids / CSS classes of different rooms from colliding);
 *  - embedded WebP (unsupported by resvg 2.6) is transcoded to PNG with sharp, lazily.
 */

const FONT_DIR = path.join(process.cwd(), "src", "features", "share", "fonts");
export const FONT_FILES = ["Geist-Regular.ttf", "Geist-SemiBold.ttf", "Geist-Bold.ttf", "GeistMono-Medium.ttf"].map((f) => path.join(FONT_DIR, f));

type ResvgModule = typeof import("@resvg/resvg-js");
let mod: Promise<ResvgModule> | null = null;
const resvg = () => (mod ??= import("@resvg/resvg-js"));

function options(fitWidth?: number) {
  return {
    font: {
      loadSystemFonts: false,
      fontFiles: FONT_FILES,
      defaultFontFamily: "Geist",
      sansSerifFamily: "Geist",
      serifFamily: "Geist",
      monospaceFamily: "Geist Mono",
      cursiveFamily: "Geist",
      fantasyFamily: "Geist",
    },
    fitTo: fitWidth ? ({ mode: "width", value: Math.max(1, Math.round(fitWidth)) } as const) : ({ mode: "original" } as const),
    shapeRendering: 2 as const,
    textRendering: 1 as const,
    imageRendering: 0 as const,
    logLevel: "off" as const,
  };
}

/* One resvg render at a time per instance: bounds peak memory on a 512 MiB container. */
let queue: Promise<unknown> = Promise.resolve();

/** Render an SVG string to PNG bytes (serialized). */
export async function svgToPng(svg: string, fitWidth?: number): Promise<Buffer> {
  const run = async () => {
    const { renderAsync } = await resvg();
    const img = await renderAsync(svg, options(fitWidth));
    return img.asPng();
  };
  const p = queue.then(run, run);
  queue = p.catch(() => {});
  return p;
}

/**
 * Shrink a rendered PNG ~4x with a palette (libimagequant via sharp, Apache-2.0): OG card 479 KB ->
 * ~110 KB, map snapshot 1.15 MB -> ~300 KB, visually identical at share sizes. Still a PNG (clipboard
 * + every unfurler). Falls back to the original bytes if sharp is unavailable.
 */
export async function optimizePng(png: Buffer, effort = 7): Promise<Buffer> {
  try {
    const sharp = await getSharp();
    const out = await sharp(png).png({ palette: true, quality: 90, effort, compressionLevel: 9, dither: 0.6 }).toBuffer();
    return out.length < png.length ? out : png;
  } catch {
    return png;
  }
}


type SharpFn = typeof import("sharp");
let sharpMod: Promise<SharpFn> | null = null;
/** sharp, configured for a 512 MiB box: no libvips op cache, one worker thread. */
function getSharp(): Promise<SharpFn> {
  sharpMod ??= import("sharp").then((m) => {
    const sharp = (m as unknown as { default: SharpFn }).default;
    sharp.cache(false);
    sharp.concurrency(1);
    return sharp;
  });
  return sharpMod;
}

/* ------------------------------ room art ------------------------------ */

const WEBP_RE = /data:image\/webp;base64,([A-Za-z0-9+/=\s]+)/g;

/**
 * Embedded WebP -> PNG (resvg 2.6 can't decode WebP). `maxDim` downsizes big layers first: a
 * 1024 px painted layer drawn into a 256 px tile only needs ~512 px, which is 4x less pixel memory.
 */
async function transcodeWebp(svg: string, maxDim?: number): Promise<string> {
  if (!svg.includes("data:image/webp")) return svg;
  const found = [...svg.matchAll(WEBP_RE)];
  let out = svg;
  let sharp: typeof import("sharp");
  try {
    // Apache-2.0; installed with Next as its optional image dependency.
    sharp = await getSharp();
  } catch {
    for (const m of found) out = out.replace(m[0], "data:,");
    return out;
  }
  for (const m of found) {
    try {
      let img = sharp(Buffer.from(m[1].replace(/\s+/g, ""), "base64"));
      if (maxDim) img = img.resize(maxDim, maxDim, { fit: "inside", withoutEnlargement: true });
      const png = await img.png({ compressionLevel: 2 }).toBuffer();
      out = out.replace(m[0], `data:image/png;base64,${png.toString("base64")}`);
    } catch {
      // Undecodable image: drop it rather than fail the whole card.
      out = out.replace(m[0], "data:,");
    }
  }
  return out;
}

/**
 * Room-art SVG -> PNG at `width` px with what bare resvg lacks: embedded WebP transcoded to PNG and
 * the bundled Geist fonts (prod containers have no system fonts). Drop-in for core thumbnails:
 * `const png = await rasterizeArtSvg(svg, width)`.
 */
export async function rasterizeArtSvg(svg: string, width: number): Promise<Buffer> {
  return svgToPng(await transcodeWebp(svg, Math.ceil(width * 2)), width);
}

/** Room art rasterized to PNG bytes at `px` wide (null on failure). */
export async function roomArtPng(art: RoomArt | undefined, px: number): Promise<Buffer | null> {
  if (!art) return null;
  if (art.kind === "png") return art.png;
  try {
    const w = Math.min(1024, Math.max(16, Math.ceil(px)));
    return await svgToPng(await transcodeWebp(art.svg, w * 2), w);
  } catch (e) {
    console.warn("[share] room art rasterize failed", e);
    return null;
  }
}

/** Room art as a PNG data URI at `px` pixels wide (the 512 canvas scaled). */
export async function roomArtDataUri(art: RoomArt | undefined, px: number): Promise<string | null> {
  if (!art) return null;
  if (art.kind === "png") return `data:image/png;base64,${art.png.toString("base64")}`;
  try {
    const svg = await transcodeWebp(art.svg, Math.ceil(Math.min(1024, px) * 2));
    const png = await svgToPng(svg, Math.min(1024, Math.max(16, Math.ceil(px))));
    return `data:image/png;base64,${png.toString("base64")}`;
  } catch (e) {
    console.warn("[share] room art rasterize failed", e);
    return null;
  }
}

/** Brand logo (data:image/svg+xml|png|webp;base64) as a PNG data URI resvg can composite. */
export async function logoDataUri(logo: string | null | undefined, px: number): Promise<string | null> {
  if (!logo) return null;
  const m = /^data:image\/(svg\+xml|png|webp);base64,([A-Za-z0-9+/=\s]+)$/.exec(logo);
  if (!m) return null;
  try {
    const buf = Buffer.from(m[2].replace(/\s+/g, ""), "base64");
    if (m[1] === "png") return logo;
    if (m[1] === "webp") {
      const sharp = await getSharp();
      const png = await sharp(buf).resize(Math.ceil(px), Math.ceil(px), { fit: "inside" }).png().toBuffer();
      return `data:image/png;base64,${png.toString("base64")}`;
    }
    // SECURITY (lane S): logos are member-supplied and never went through sanitizeSvg(); resvg
    // would read <image href="/abs/path"> from local disk. Refuse anything but #refs / data: rasters.
    if (svgHasExternalRefs(buf.toString("utf8"))) return null;
    const svg = await transcodeWebp(buf.toString("utf8"));
    const png = await svgToPng(svg, Math.ceil(px));
    return `data:image/png;base64,${png.toString("base64")}`;
  } catch (e) {
    console.warn("[share] logo rasterize failed", e);
    return null;
  }
}

/* ------------------------------ text helpers ------------------------------ */

export function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** Approximate Geist advance widths (em) — good enough for wrapping decisions. */
function charW(c: string, bold: boolean): number {
  let w: number;
  if (c === " ") w = 0.27;
  else if ("iljI.,:;'!|".includes(c)) w = 0.28;
  else if ("frt()[]-".includes(c)) w = 0.38;
  else if ("mwMW@".includes(c)) w = 0.82;
  else if (/[A-Z]/.test(c)) w = 0.64;
  else if (/[0-9]/.test(c)) w = 0.6;
  else w = 0.55;
  return bold ? w * 1.03 : w;
}

export function textWidth(s: string, size: number, bold = false): number {
  let t = 0;
  for (const c of s) t += charW(c, bold);
  return t * size;
}

/** Greedy word wrap. Last line gets an ellipsis if text overflows maxLines. */
export function wrap(text: string, size: number, maxWidth: number, maxLines: number, bold = false): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let cur = "";
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const next = cur ? `${cur} ${w}` : w;
    if (textWidth(next, size, bold) <= maxWidth || !cur) {
      cur = next;
    } else {
      lines.push(cur);
      cur = w;
      if (lines.length === maxLines) {
        cur = "";
        // overflow: add ellipsis to last line
        let last = lines[maxLines - 1];
        while (last.length > 1 && textWidth(`${last}…`, size, bold) > maxWidth) last = last.slice(0, -1).trimEnd();
        lines[maxLines - 1] = `${last}…`;
        return lines;
      }
    }
  }
  if (cur) lines.push(cur);
  // A single long word may still overflow: hard-trim it.
  return lines.map((l) => {
    if (textWidth(l, size, bold) <= maxWidth) return l;
    let s = l;
    while (s.length > 1 && textWidth(`${s}…`, size, bold) > maxWidth) s = s.slice(0, -1);
    return `${s}…`;
  });
}

/** Pick the largest size (from `sizes`) where text fits in maxLines. */
export function fitText(text: string, sizes: number[], maxWidth: number, maxLines: number, bold = false): { size: number; lines: string[] } {
  const longest = Math.max(...text.trim().split(/\s+/).map((w) => textWidth(w, 1, bold)));
  for (const size of sizes) {
    if (longest * size > maxWidth) continue;
    const lines = wrap(text, size, maxWidth, 99, bold);
    if (lines.length <= maxLines) return { size, lines };
  }
  const size = sizes[sizes.length - 1];
  return { size, lines: wrap(text, size, maxWidth, maxLines, bold) };
}

/** Logs timing + process memory after a render, with the RSS growth since `rss0` (taken before it). */
export function memLog(label: string, t0: number, rss0?: number): void {
  const m = process.memoryUsage();
  const mb = (n: number) => (n / 1048576).toFixed(1);
  const delta = rss0 != null ? ` (+${mb(m.rss - rss0)}MiB during render)` : "";
  console.log(
    `[share] ${label} ${Date.now() - t0}ms rss=${mb(m.rss)}MiB${delta} heapUsed=${mb(m.heapUsed)}MiB external=${mb(m.external)}MiB arrayBuffers=${mb(m.arrayBuffers)}MiB`,
  );
}
