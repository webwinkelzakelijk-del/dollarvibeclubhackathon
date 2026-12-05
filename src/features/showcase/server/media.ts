import "server-only";
import { HttpError } from "@/lib/auth";
import { sha256 } from "@/lib/crypto";
import { LIMITS } from "../types";

/**
 * Uploads stored in Postgres (no disk / object storage in production).
 *  - Covers: any PNG/JPEG/WebP/GIF/AVIF up to 4 MB in; we RE-ENCODE with sharp to WebP
 *    (<= 1200x750, metadata stripped, first frame only) and keep it only if it is <= 300 KB.
 *  - Audio: WebM/Opus (MediaRecorder), Ogg, MP4/M4A, MP3 or WAV, <= 1 MB and <= 60 s,
 *    verified by magic bytes (the declared type is never trusted).
 */

function sniffImage(b: Buffer): string | null {
  if (b.length < 12) return null;
  if (b[0] === 0x89 && b.toString("latin1", 1, 4) === "PNG") return "png";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpeg";
  if (b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP") return "webp";
  if (b.toString("latin1", 0, 3) === "GIF") return "gif";
  if (b.toString("latin1", 4, 8) === "ftyp" && /avif|avis|heic/.test(b.toString("latin1", 8, 12))) return "avif";
  return null;
}

export async function processCover(input: Buffer): Promise<{ data: Buffer; hash: string; width: number; height: number }> {
  if (input.length > LIMITS.coverUploadBytes) throw new HttpError(413, "Cover image is too large (max 4 MB before compression)");
  const kind = sniffImage(input);
  if (!kind) throw new HttpError(415, "Use a PNG, JPEG, WebP or GIF image for the cover");
  const sharp = (await import("sharp")).default;
  let meta;
  try {
    meta = await sharp(input, { limitInputPixels: 40_000_000, animated: false, failOn: "error" }).metadata();
  } catch {
    throw new HttpError(415, "That image couldn't be read");
  }
  if (!meta.width || !meta.height || meta.width < 120 || meta.height < 60) throw new HttpError(400, "Cover image is too small (min 120x60)");
  for (const [w, q] of [
    [1200, 80],
    [1200, 68],
    [960, 66],
    [800, 60],
    [640, 55],
  ] as const) {
    const out = await sharp(input, { limitInputPixels: 40_000_000, animated: false })
      .rotate()
      .resize({ width: w, height: Math.round((w * 5) / 8), fit: "inside", withoutEnlargement: true })
      .webp({ quality: q, effort: 4 })
      .toBuffer({ resolveWithObject: true });
    if (out.data.length <= LIMITS.coverBytes) return { data: out.data, hash: sha256(out.data.toString("base64")).slice(0, 16), width: out.info.width, height: out.info.height };
  }
  throw new HttpError(413, "Couldn't compress the cover below 300 KB — try a simpler image");
}

/** Data URI or raw base64 -> Buffer. */
export function decodeBase64Upload(s: string, max: number): Buffer {
  const m = /^data:[a-z0-9.+/-]+(?:;[a-z0-9=.+-]+)*;base64,([\s\S]*)$/i.exec(s.trim());
  const b64 = (m ? m[1] : s).replace(/\s+/g, "");
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(b64)) throw new HttpError(400, "Not valid base64");
  if ((b64.length * 3) / 4 > max + 4) throw new HttpError(413, `File too large (max ${Math.round(max / 1024)} KB)`);
  return Buffer.from(b64, "base64");
}

export function sniffAudio(b: Buffer): string | null {
  if (b.length < 12) return null;
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return "audio/webm";
  if (b.toString("latin1", 0, 4) === "OggS") return "audio/ogg";
  if (b.toString("latin1", 4, 8) === "ftyp") return "audio/mp4";
  if (b.toString("latin1", 0, 3) === "ID3" || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0)) return "audio/mpeg";
  if (b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WAVE") return "audio/wav";
  return null;
}

export function validateAudio(data: Buffer, durationMs: number, peaks: unknown): { mime: string; durationMs: number; peaks: number[] } {
  if (data.length > LIMITS.audioBytes) throw new HttpError(413, "Audio is larger than 1 MB — keep it under 60 seconds");
  if (data.length < 512) throw new HttpError(400, "That recording is empty");
  const mime = sniffAudio(data);
  if (!mime) throw new HttpError(415, "Use a WebM/Opus, Ogg, M4A, MP3 or WAV file");
  if (!Number.isFinite(durationMs) || durationMs <= 0) throw new HttpError(400, "Missing audio duration");
  if (durationMs > LIMITS.audioSeconds * 1000 + 1500) throw new HttpError(400, "Keep your introduction to 60 seconds or less");
  const arr = Array.isArray(peaks) ? peaks : [];
  const clean = arr
    .slice(0, LIMITS.peaks)
    .map((n) => (typeof n === "number" && Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0))
    .map((n) => Math.round(n * 1000) / 1000);
  return { mime, durationMs: Math.round(durationMs), peaks: clean.length >= 8 ? clean : Array.from({ length: 48 }, (_, i) => 0.35 + 0.25 * Math.abs(Math.sin(i * 0.7))) };
}
