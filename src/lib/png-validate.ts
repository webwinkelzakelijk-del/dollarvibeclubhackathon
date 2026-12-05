/**
 * Transparent PNG validation for the PNG upload route (gate 4) and the REST API (Lane A).
 *
 *   const info = validateTransparentPng(buf); // throws PngRejected with a friendly message
 *
 * Rules (from the room template, src/lib/room-template.ts):
 *  - a real PNG (signature + IHDR), max 4 MB
 *  - exactly 512 x 512 (1024 x 1024 also accepted and stored as-is — the renderer draws at 512)
 *  - has an alpha channel: colour type 6 (RGBA) / 4 (grey+alpha), or a tRNS chunk
 *  - the 4 corners are fully transparent
 *  - at least 15% of pixels are fully transparent
 */
import { PNG } from "pngjs";

export const PNG_MAX_BYTES = 4 * 1024 * 1024;
export const PNG_ALLOWED_SIZES = [512, 1024] as const;
export const PNG_MIN_TRANSPARENT = 0.15;

export type PngRejectCode =
  | "empty"
  | "too_large"
  | "not_png"
  | "corrupt"
  | "wrong_size"
  | "no_alpha"
  | "corners_not_transparent"
  | "not_enough_transparency";

export class PngRejected extends Error {
  constructor(
    public code: PngRejectCode,
    message: string,
  ) {
    super(message);
  }
}

export type PngInfo = {
  width: number;
  height: number;
  bitDepth: number;
  colorType: number;
  hasTrns: boolean;
  /** Fraction (0..1) of pixels with alpha === 0. */
  transparentRatio: number;
  bytes: number;
};

const SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function sniff(buf: Buffer): string | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "a JPEG";
  if (buf.subarray(0, 4).toString("latin1") === "GIF8") return "a GIF";
  if (buf.subarray(0, 4).toString("latin1") === "RIFF" && buf.subarray(8, 12).toString("latin1") === "WEBP") return "a WebP";
  if (buf.subarray(0, 2).toString("latin1") === "BM") return "a BMP";
  if (buf.subarray(0, 4).toString("latin1") === "%PDF") return "a PDF";
  const head = buf.subarray(0, 256).toString("utf8").trimStart().toLowerCase();
  if (head.startsWith("<svg") || head.startsWith("<?xml")) return "an SVG";
  if (buf.subarray(4, 12).toString("latin1").includes("ftyp")) return "a HEIC/AVIF photo";
  return null;
}

function hasChunk(buf: Buffer, type: string): boolean {
  let off = 8;
  while (off + 8 <= buf.length) {
    const len = buf.readUInt32BE(off);
    const t = buf.subarray(off + 4, off + 8).toString("latin1");
    if (t === type) return true;
    if (t === "IDAT" || t === "IEND") return false; // tRNS must come before IDAT
    off += 12 + len;
  }
  return false;
}

const pct = (n: number) => `${Math.round(n * 100)}%`;

export function validateTransparentPng(input: Buffer | Uint8Array | ArrayBuffer): PngInfo {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(input as ArrayBuffer);
  if (!buf.length) throw new PngRejected("empty", "The file is empty. Export your room as a 512 x 512 transparent PNG and try again.");
  if (buf.length > PNG_MAX_BYTES) {
    throw new PngRejected("too_large", `The file is ${(buf.length / 1024 / 1024).toFixed(1)} MB — the limit is 4 MB. Export at 512 x 512 (or 1024 x 1024) and let your editor compress the PNG.`);
  }
  if (buf.length < 33 || !buf.subarray(0, 8).equals(SIG)) {
    const kind = sniff(buf);
    if (kind === "a JPEG") throw new PngRejected("not_png", "This is a JPEG. JPEGs cannot be transparent — export the room as a PNG with a transparent background.");
    if (kind === "an SVG") throw new PngRejected("not_png", "This is an SVG. Upload SVG art through your agent (MCP or API), or export it to a 512 x 512 transparent PNG for this upload.");
    throw new PngRejected("not_png", `${kind ? `This is ${kind}, not a PNG` : "This file is not a PNG"}. Export the room as a 512 x 512 PNG with a transparent background.`);
  }
  if (buf.subarray(12, 16).toString("latin1") !== "IHDR") throw new PngRejected("corrupt", "This PNG is damaged (missing IHDR header). Re-export it and try again.");

  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  const bitDepth = buf[24];
  const colorType = buf[25];
  if (width !== height || !PNG_ALLOWED_SIZES.includes(width as 512 | 1024)) {
    throw new PngRejected(
      "wrong_size",
      `The image is ${width} x ${height} px. Rooms must be exactly 512 x 512 px (1024 x 1024 also works) so they line up with their neighbours — use the template's original size, no cropping or padding.`,
    );
  }
  const hasTrns = hasChunk(buf, "tRNS");
  const hasAlphaChannel = colorType === 6 || colorType === 4;
  if (!hasAlphaChannel && !hasTrns) {
    throw new PngRejected(
      "no_alpha",
      "This PNG has no transparency (no alpha channel). Hide the background layer and export as PNG with “transparency” / RGBA enabled.",
    );
  }

  let png: PNG;
  try {
    png = PNG.sync.read(buf);
  } catch (e) {
    throw new PngRejected("corrupt", `This PNG could not be decoded (${(e as Error).message}). Re-export it and try again.`);
  }
  const { data } = png; // always RGBA, 8-bit after decode
  const alphaAt = (x: number, y: number) => data[(y * width + x) * 4 + 3];
  const corners = [
    ["top-left", 0, 0],
    ["top-right", width - 1, 0],
    ["bottom-left", 0, height - 1],
    ["bottom-right", width - 1, height - 1],
  ] as const;
  const opaqueCorners = corners.filter(([, x, y]) => alphaAt(x, y) !== 0).map(([n]) => n);
  if (opaqueCorners.length) {
    throw new PngRejected(
      "corners_not_transparent",
      `The ${opaqueCorners.join(", ")} corner${opaqueCorners.length > 1 ? "s are" : " is"} not transparent. The background must be fully transparent — only the floor diamond and the props on it should be painted.`,
    );
  }
  let clear = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i] === 0) clear++;
  const transparentRatio = clear / (width * height);
  if (transparentRatio < PNG_MIN_TRANSPARENT) {
    throw new PngRejected(
      "not_enough_transparency",
      `Only ${pct(transparentRatio)} of the image is transparent (needs at least ${pct(PNG_MIN_TRANSPARENT)}). The area outside the floor diamond — especially below its left and right corners — must stay empty.`,
    );
  }
  return { width, height, bitDepth, colorType, hasTrns, transparentRatio, bytes: buf.length };
}
