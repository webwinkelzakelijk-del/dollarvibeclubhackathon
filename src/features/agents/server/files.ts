import "server-only";
import { and, count, desc, eq, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { User } from "@/db/schema";
import { ownerFiles, type OwnerFile, type OwnerFileKind } from "@/db/schema-agents";
import { HttpError } from "@/lib/auth";
import { newId, sha256 } from "@/lib/crypto";
import { getPlanState, rateLimit } from "@/lib/business/server";
import { FILE_LIMITS, filePlanLimits, type FileDTO } from "../shared";

/**
 * F-4 DOWNLOADABLE FILES (brochures, menus, press kits, price lists).
 *
 * Security model (nothing uploaded is ever executed, rendered or decompressed by us):
 *  - allowlist by SNIFFED content (magic bytes), never by the client's extension or Content-Type;
 *    the stored filename gets the extension of the sniffed type.
 *  - PDF: must start with %PDF-, rejected if it carries /JavaScript, /JS, /Launch, /EmbeddedFile or /RichMedia.
 *  - ZIP + Office (docx/xlsx/pptx): central directory parsed WITHOUT inflating: entry count, total
 *    uncompressed size and per-entry ratio capped (zip-bomb), no encrypted / ZIP64 / nested archives,
 *    no path traversal, no executables or scripts inside, no macros (vbaProject.bin).
 *  - text/CSV/Markdown: valid UTF-8, no NUL bytes.
 *  - sizes + counts per plan; per-owner upload rate limit.
 *  - served only from /api/downloads/<id> with Content-Disposition: attachment, X-Content-Type-Options:
 *    nosniff, a sandboxing CSP, and the sniffed Content-Type. Public only once an APPROVED room version
 *    lists the file; owner + admins always.
 * Stored in Postgres (bytea) like the PNG gate's art (no disk / object storage in production).
 */

export class FileRejected extends HttpError {
  constructor(message: string) {
    super(400, message);
  }
}

type Sniff = { kind: OwnerFileKind; mime: string; ext: string };

const EXEC_EXT = /\.(exe|dll|com|bat|cmd|msi|msp|scr|pif|cpl|jar|js|jse|mjs|vbs|vbe|wsf|wsh|hta|ps1|psm1|sh|bash|zsh|command|app|apk|ipa|deb|rpm|dmg|pkg|iso|img|lnk|reg|inf|scf|url|so|dylib|bin|run|elf|py|pl|rb|php|html?|svg|xhtml)$/i;
const ARCHIVE_EXT = /\.(zip|rar|7z|tar|gz|tgz|bz2|xz|cab|arj|lz|lzh|zst)$/i;

const ZIP_MAX_ENTRIES = 2000;
const ZIP_MAX_UNCOMPRESSED = 300 * 1024 * 1024;
const ZIP_MAX_RATIO = 100;

function startsWith(buf: Buffer, bytes: number[], at = 0) {
  if (buf.length < at + bytes.length) return false;
  for (let i = 0; i < bytes.length; i++) if (buf[at + i] !== bytes[i]) return false;
  return true;
}

type ZipEntry = { name: string; compressed: number; uncompressed: number; encrypted: boolean };

/** Parse the ZIP central directory (no decompression). Throws FileRejected on anything odd. */
export function zipEntries(buf: Buffer): ZipEntry[] {
  // End Of Central Directory: last 22..(22+65535) bytes
  const min = Math.max(0, buf.length - 22 - 0xffff);
  let eocd = -1;
  for (let i = buf.length - 22; i >= min; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new FileRejected("The archive is damaged (no ZIP directory found).");
  const total = buf.readUInt16LE(eocd + 10);
  const cdSize = buf.readUInt32LE(eocd + 12);
  const cdOff = buf.readUInt32LE(eocd + 16);
  if (total === 0xffff || cdOff === 0xffffffff || cdSize === 0xffffffff) throw new FileRejected("ZIP64 archives are not accepted. Re-zip the files as a normal .zip.");
  if (total > ZIP_MAX_ENTRIES) throw new FileRejected(`The archive has ${total} entries; ${ZIP_MAX_ENTRIES} is the maximum.`);
  if (cdOff + cdSize > buf.length) throw new FileRejected("The archive is damaged (directory out of range).");
  const out: ZipEntry[] = [];
  let p = cdOff;
  for (let n = 0; n < total; n++) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== 0x02014b50) throw new FileRejected("The archive is damaged (bad directory entry).");
    const flags = buf.readUInt16LE(p + 8);
    const compressed = buf.readUInt32LE(p + 20);
    const uncompressed = buf.readUInt32LE(p + 24);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const name = buf.toString("utf8", p + 46, p + 46 + nameLen);
    out.push({ name, compressed, uncompressed, encrypted: (flags & 1) === 1 });
    p += 46 + nameLen + extraLen + commentLen;
  }
  let sum = 0;
  for (const e of out) {
    if (e.encrypted) throw new FileRejected(`"${e.name}" is password-protected; encrypted archives cannot be checked and are not accepted.`);
    if (e.compressed === 0xffffffff || e.uncompressed === 0xffffffff) throw new FileRejected("ZIP64 archives are not accepted.");
    if (/(^|[\\/])\.\.([\\/]|$)/.test(e.name) || /^([\\/]|[a-zA-Z]:)/.test(e.name)) throw new FileRejected(`Unsafe path in the archive: "${e.name}".`);
    sum += e.uncompressed;
    if (e.uncompressed > 1024 * 1024 && e.uncompressed / Math.max(1, e.compressed) > ZIP_MAX_RATIO) throw new FileRejected(`"${e.name}" expands more than ${ZIP_MAX_RATIO}x (zip-bomb protection).`);
  }
  if (sum > ZIP_MAX_UNCOMPRESSED) throw new FileRejected(`The archive expands to ${(sum / 1048576).toFixed(0)} MB; ${ZIP_MAX_UNCOMPRESSED / 1048576} MB is the maximum.`);
  return out;
}

function sniffZipFamily(buf: Buffer): Sniff {
  const entries = zipEntries(buf);
  const names = entries.map((e) => e.name);
  const has = (re: RegExp) => names.some((n) => re.test(n));
  if (has(/vbaProject\.bin$/i) || has(/\.(docm|xlsm|pptm|dotm|xltm)$/i)) throw new FileRejected("Documents with macros are not accepted. Save as .docx / .xlsx / .pptx without macros (or as PDF).");
  if (has(/(^|\/)(Basic|Scripts)\//) || has(/activeX\//i) || has(/embeddings\/.*\.(bin|exe|dll)$/i)) throw new FileRejected("Documents with macros, ActiveX controls or embedded programs are not accepted. Export as PDF or save without them.");
  if (has(/^\[Content_Types\]\.xml$/)) {
    if (has(/^word\//)) return { kind: "doc", mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", ext: "docx" };
    if (has(/^xl\//)) return { kind: "sheet", mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", ext: "xlsx" };
    if (has(/^ppt\//)) return { kind: "slides", mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation", ext: "pptx" };
  }
  const mt = entries.find((e) => e.name === "mimetype");
  if (mt) {
    const m = buf.toString("ascii", 30 + 8, 30 + 8 + 60);
    if (/opendocument\.text/.test(m)) return { kind: "doc", mime: "application/vnd.oasis.opendocument.text", ext: "odt" };
    if (/opendocument\.spreadsheet/.test(m)) return { kind: "sheet", mime: "application/vnd.oasis.opendocument.spreadsheet", ext: "ods" };
    if (/opendocument\.presentation/.test(m)) return { kind: "slides", mime: "application/vnd.oasis.opendocument.presentation", ext: "odp" };
  }
  for (const n of names) {
    const base = n.split(/[\\/]/).pop() ?? n;
    if (EXEC_EXT.test(base)) throw new FileRejected(`The archive contains "${n}". Programs, scripts and web pages are not accepted inside downloads.`);
    if (ARCHIVE_EXT.test(base)) throw new FileRejected(`The archive contains another archive ("${n}"). Nested archives are not accepted.`);
  }
  return { kind: "zip", mime: "application/zip", ext: "zip" };
}

function isUtf8Text(buf: Buffer): boolean {
  if (buf.includes(0)) return false;
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(buf);
    return true;
  } catch {
    return false;
  }
}

/** Identify the file from its bytes; throws FileRejected for anything outside the allowlist. */
export function sniffFile(buf: Buffer, filename: string): Sniff {
  if (buf.length < 4) throw new FileRejected("The file is empty.");
  if (startsWith(buf, [0x25, 0x50, 0x44, 0x46, 0x2d])) {
    const body = buf.toString("latin1");
    if (/\/(JavaScript|JS|Launch|EmbeddedFile|RichMedia|XFA)\b/.test(body)) throw new FileRejected("This PDF contains scripts, embedded files or launch actions. Export it again as a plain PDF (e.g. 'Print to PDF').");
    return { kind: "pdf", mime: "application/pdf", ext: "pdf" };
  }
  if (startsWith(buf, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return { kind: "image", mime: "image/png", ext: "png" };
  if (startsWith(buf, [0xff, 0xd8, 0xff])) return { kind: "image", mime: "image/jpeg", ext: "jpg" };
  if (buf.length >= 12 && buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") return { kind: "image", mime: "image/webp", ext: "webp" };
  if (buf.toString("ascii", 0, 6) === "GIF87a" || buf.toString("ascii", 0, 6) === "GIF89a") return { kind: "image", mime: "image/gif", ext: "gif" };
  if (startsWith(buf, [0x50, 0x4b, 0x03, 0x04]) || startsWith(buf, [0x50, 0x4b, 0x05, 0x06])) return sniffZipFamily(buf);
  if (startsWith(buf, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) throw new FileRejected("Old Office formats (.doc/.xls/.ppt) can carry macros and are not accepted. Save as .docx/.xlsx/.pptx or PDF.");
  if (startsWith(buf, [0x4d, 0x5a])) throw new FileRejected("Programs are not accepted.");
  const lower = filename.toLowerCase();
  if (/\.(txt|csv|md|markdown)$/.test(lower) && isUtf8Text(buf)) {
    const head = buf.toString("utf8", 0, 2048).toLowerCase();
    if (/<script|<html|<svg|<!doctype/.test(head)) throw new FileRejected("Web pages / SVG are not accepted as text files.");
    if (lower.endsWith(".csv")) return { kind: "text", mime: "text/csv; charset=utf-8", ext: "csv" };
    if (/\.(md|markdown)$/.test(lower)) return { kind: "text", mime: "text/markdown; charset=utf-8", ext: "md" };
    return { kind: "text", mime: "text/plain; charset=utf-8", ext: "txt" };
  }
  throw new FileRejected("Allowed downloads: PDF, PNG/JPEG/WebP/GIF images, ZIP, Word/Excel/PowerPoint (.docx/.xlsx/.pptx, no macros), OpenDocument, and .txt/.csv/.md text.");
}

/** Safe download filename: letters, digits, dash, underscore, dot; the sniffed extension. */
export function safeFilename(name: string, ext: string): string {
  const stem =
    (name.split(/[\\/]/).pop() ?? "file")
      .replace(/\.[^.]*$/, "")
      .normalize("NFKD")
      .replace(/[^\w\- ]+/g, "")
      .trim()
      .replace(/\s+/g, "-")
      .slice(0, 60) || "download";
  return `${stem}.${ext}`;
}

export function fileDTO(f: Pick<OwnerFile, "id" | "filename" | "kind" | "mime" | "size" | "title" | "description" | "downloads" | "createdAt">, origin = ""): FileDTO {
  return { id: f.id, filename: f.filename, kind: f.kind, mime: f.mime.split(";")[0], size: f.size, title: f.title, description: f.description, downloads: f.downloads, createdAt: f.createdAt.toISOString(), url: `${origin}/api/downloads/${f.id}` };
}

const COLS = { id: ownerFiles.id, filename: ownerFiles.filename, kind: ownerFiles.kind, mime: ownerFiles.mime, size: ownerFiles.size, title: ownerFiles.title, description: ownerFiles.description, downloads: ownerFiles.downloads, createdAt: ownerFiles.createdAt };

export async function listFiles(user: User, origin = ""): Promise<FileDTO[]> {
  const db = await getDb();
  const rows = await db.select(COLS).from(ownerFiles).where(eq(ownerFiles.ownerId, user.id)).orderBy(desc(ownerFiles.createdAt));
  return rows.map((r) => fileDTO(r, origin));
}

export async function fileLimitsFor(user: User) {
  const plan = (await getPlanState(user.id)).plan;
  return filePlanLimits(plan);
}

export async function uploadFile(user: User, input: { bytes: Buffer; filename: string; title?: string; description?: string }, origin = ""): Promise<FileDTO> {
  rateLimit(`agents:upload:${user.id}`, 30, 10 * 60_000);
  const lim = await fileLimitsFor(user);
  if (input.bytes.length > lim.maxBytes) throw new HttpError(413, `Files on the ${lim.label} plan can be up to ${lim.maxBytes / 1048576} MB (this one is ${(input.bytes.length / 1048576).toFixed(1)} MB).${lim.next ? ` ${lim.next}` : ""}`);
  const db = await getDb();
  const [{ n, total }] = await db.select({ n: count(), total: sql<number>`coalesce(sum(${ownerFiles.size}), 0)` }).from(ownerFiles).where(eq(ownerFiles.ownerId, user.id));
  if (Number(n) >= lim.maxFiles) throw new HttpError(413, `The ${lim.label} plan holds ${lim.maxFiles} files. Remove one first (remove_file).${lim.next ? ` ${lim.next}` : ""}`);
  if (Number(total) + input.bytes.length > lim.totalBytes) throw new HttpError(413, `Storage full: the ${lim.label} plan includes ${lim.totalBytes / 1048576} MB of downloads.`);
  const sniffed = sniffFile(input.bytes, input.filename);
  const hash = sha256(input.bytes.toString("base64"));
  const [dup] = await db.select(COLS).from(ownerFiles).where(and(eq(ownerFiles.ownerId, user.id), eq(ownerFiles.sha256, hash))).limit(1);
  if (dup) return fileDTO(dup, origin);
  const title = (input.title?.trim() || input.filename.replace(/\.[^.]*$/, "")).slice(0, 60) || "Download";
  const [row] = await db
    .insert(ownerFiles)
    .values({ id: newId("file"), ownerId: user.id, filename: safeFilename(input.filename, sniffed.ext), kind: sniffed.kind, mime: sniffed.mime, size: input.bytes.length, sha256: hash, bytes: input.bytes, title, description: input.description?.trim().slice(0, 140) || null })
    .returning(COLS);
  return fileDTO(row, origin);
}

export async function updateFileMeta(user: User, id: string, patch: { title?: string; description?: string | null }, origin = ""): Promise<FileDTO> {
  const db = await getDb();
  const set: Partial<typeof ownerFiles.$inferInsert> = {};
  if (patch.title !== undefined) set.title = patch.title.trim().slice(0, 60) || "Download";
  if (patch.description !== undefined) set.description = patch.description?.trim().slice(0, 140) || null;
  const [row] = await db.update(ownerFiles).set(set).where(and(eq(ownerFiles.id, id), eq(ownerFiles.ownerId, user.id))).returning(COLS);
  if (!row) throw new HttpError(404, `No file ${id} on this account.`);
  return fileDTO(row, origin);
}

/** Owner removal is immediate (a takedown does not wait for review). */
export async function removeFile(user: User, id: string): Promise<void> {
  const db = await getDb();
  const rows = await db.delete(ownerFiles).where(and(eq(ownerFiles.id, id), eq(ownerFiles.ownerId, user.id))).returning({ id: ownerFiles.id });
  if (!rows.length) throw new HttpError(404, `No file ${id} on this account.`);
}

/** Is this file listed by the owner's APPROVED room version (i.e. public)? */
export async function isPublicFile(ownerId: string, fileId: string): Promise<boolean> {
  const db = await getDb();
  const [row] = await db
    .select({ profile: schema.roomVersions.profile })
    .from(schema.rooms)
    .innerJoin(schema.roomVersions, eq(schema.roomVersions.id, schema.rooms.approvedVersionId))
    .where(eq(schema.rooms.ownerId, ownerId))
    .limit(1);
  return !!row?.profile?.downloads?.some((d) => d.id === fileId);
}

export async function getFileForDownload(id: string): Promise<OwnerFile | null> {
  if (!/^file_[0-9a-z]{16}$/.test(id)) return null;
  const db = await getDb();
  const [f] = await db.select().from(ownerFiles).where(eq(ownerFiles.id, id)).limit(1);
  return f ?? null;
}

export async function countDownload(id: string): Promise<void> {
  const db = await getDb();
  await db.update(ownerFiles).set({ downloads: sql`${ownerFiles.downloads} + 1` }).where(eq(ownerFiles.id, id));
}

/** Public file list for a live room (only files its approved profile lists, in that order). */
export async function publicDownloads(ownerId: string, refs: { id: string; title: string; description?: string }[], origin = ""): Promise<(FileDTO & { title: string })[]> {
  if (!refs.length) return [];
  const db = await getDb();
  const rows = await db.select(COLS).from(ownerFiles).where(eq(ownerFiles.ownerId, ownerId));
  const by = new Map(rows.map((r) => [r.id, r]));
  return refs.flatMap((r) => {
    const f = by.get(r.id);
    return f ? [{ ...fileDTO(f, origin), title: r.title, description: r.description ?? f.description }] : [];
  });
}

export { FILE_LIMITS };
