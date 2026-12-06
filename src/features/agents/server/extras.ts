import "server-only";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import type { User } from "@/db/schema";
import { ownerExtrasWorking } from "@/db/schema-agents";
import { HttpError } from "@/lib/auth";
import { DownloadRefSchema, HoursSchema, LinkSchema, type DownloadRef, type OpeningHours, type Profile, type ProfileLink } from "@/lib/profile";
import { createDraft, listVersionsForOwner, submitDraft } from "@/lib/rooms";
import { rateLimit } from "@/lib/business/server";
import { z } from "zod";
import { listFiles } from "./files";

/**
 * F-4 OWNER EXTRAS: social / website / custom links, opening hours and the Downloads list.
 * They are part of the public profile, so they follow the brief's rule: edits land in a private
 * WORKING COPY (shared by the dashboard, MCP and the REST API), save_profile_draft turns it into a new
 * private room draft (same art + mainframe), and visitors see it only after an admin approves it.
 */

export type Extras = { links: ProfileLink[]; hours: OpeningHours | null; downloads: DownloadRef[] };
export type ExtrasState = Extras & { dirty: boolean; baseVersionId: string | null; baseStatus: string | null; live: Extras };

const LinksSchema = z.array(LinkSchema).max(16);
const DownloadsSchema = z.array(DownloadRefSchema).max(50);

function fromProfile(p: Profile | null | undefined): Extras {
  return { links: p?.links ?? [], hours: p?.hours ?? null, downloads: p?.downloads ?? [] };
}

async function base(user: User) {
  const versions = await listVersionsForOwner(user.id);
  return versions[0] ?? null;
}

export async function getExtras(user: User): Promise<ExtrasState> {
  const db = await getDb();
  const [w] = await db.select().from(ownerExtrasWorking).where(eq(ownerExtrasWorking.userId, user.id)).limit(1);
  const versions = await listVersionsForOwner(user.id);
  const latest = versions[0] ?? null;
  const approved = versions.find((v) => v.status === "approved") ?? null;
  const fromBase = fromProfile(latest?.profile);
  const cur: Extras = w ? { links: w.links ?? fromBase.links, hours: w.hours !== undefined ? w.hours : fromBase.hours, downloads: w.downloads ?? fromBase.downloads } : fromBase;
  const dirty = !!w && JSON.stringify(cur) !== JSON.stringify(fromBase);
  return { ...cur, dirty, baseVersionId: latest?.id ?? null, baseStatus: latest?.status ?? null, live: fromProfile(approved?.profile) };
}

async function put(user: User, patch: Partial<Extras>): Promise<ExtrasState> {
  rateLimit(`agents:extras:${user.id}`, 120, 10 * 60_000);
  const cur = await getExtras(user);
  const next: Extras = {
    links: patch.links !== undefined ? LinksSchema.parse(patch.links) : cur.links,
    hours: patch.hours !== undefined ? (patch.hours === null ? null : HoursSchema.parse(patch.hours)) : cur.hours,
    downloads: patch.downloads !== undefined ? DownloadsSchema.parse(patch.downloads) : cur.downloads,
  };
  if (patch.downloads) {
    const mine = new Set((await listFiles(user)).map((f) => f.id));
    const bad = next.downloads.filter((d) => !mine.has(d.id));
    if (bad.length) throw new HttpError(400, `Unknown file id(s): ${bad.map((b) => b.id).join(", ")}. Upload with upload_file first (list_files shows your ids).`);
  }
  const db = await getDb();
  await db
    .insert(ownerExtrasWorking)
    .values({ userId: user.id, links: next.links, hours: next.hours, downloads: next.downloads, baseVersionId: cur.baseVersionId, updatedAt: new Date() })
    .onConflictDoUpdate({ target: ownerExtrasWorking.userId, set: { links: next.links, hours: next.hours, downloads: next.downloads, updatedAt: new Date() } });
  return getExtras(user);
}

export const setLinks = (user: User, links: unknown) => put(user, { links: links as ProfileLink[] });
export const setHours = (user: User, hours: unknown) => put(user, { hours: hours as OpeningHours | null });
export const setDownloads = (user: User, downloads: unknown) => put(user, { downloads: downloads as DownloadRef[] });

export async function addLink(user: User, link: unknown, position?: number): Promise<ExtrasState> {
  const l = LinkSchema.parse(link);
  const cur = await getExtras(user);
  if (cur.links.length >= 16) throw new HttpError(400, "16 links maximum. Remove one first (remove_link).");
  const links = [...cur.links];
  links.splice(position === undefined ? links.length : Math.max(0, Math.min(links.length, position)), 0, l);
  return put(user, { links });
}

export async function removeLink(user: User, index: number): Promise<ExtrasState> {
  const cur = await getExtras(user);
  if (!(index >= 0 && index < cur.links.length)) throw new HttpError(404, `No link at index ${index} (there are ${cur.links.length}).`);
  return put(user, { links: cur.links.filter((_, i) => i !== index) });
}

export async function reorderLinks(user: User, order: number[]): Promise<ExtrasState> {
  const cur = await getExtras(user);
  const n = cur.links.length;
  if (order.length !== n || new Set(order).size !== n || order.some((i) => !(i >= 0 && i < n))) throw new HttpError(400, `order must be a permutation of 0..${n - 1} (current link indexes).`);
  return put(user, { links: order.map((i) => cur.links[i]) });
}

/** Called when a file is deleted: drop it from the working copy too. */
export async function forgetDownload(user: User, fileId: string): Promise<void> {
  const cur = await getExtras(user);
  if (cur.downloads.some((d) => d.id === fileId)) await put(user, { downloads: cur.downloads.filter((d) => d.id !== fileId) });
}

/** Turn the working copy into a new private draft of the room (same art + mainframe). Optional submit. */
export async function saveProfileDraft(user: User, opts: { submit?: boolean; source?: "web" | "mcp" | "api" } = {}) {
  rateLimit(`agents:save:${user.id}`, 30, 10 * 60_000);
  const v = await base(user);
  if (!v) throw new HttpError(409, "There is no room yet. Build the room first (create_room_from_kit or create_room_draft), then add links, hours and downloads.");
  const cur = await getExtras(user);
  const profile = structuredClone(v.profile) as Profile;
  profile.links = cur.links.length ? cur.links : undefined;
  profile.hours = cur.hours ?? undefined;
  profile.downloads = cur.downloads.length ? cur.downloads : undefined;
  const art = v.artKind === "png" && v.artPng ? { kind: "png" as const, png: Buffer.from(v.artPng) } : { kind: "svg" as const, svg: v.artSvg ?? "" };
  const { version: draft } = await createDraft(user, { source: opts.source ?? "web", profile, mainframe: v.mainframe, art });
  const final = opts.submit ? await submitDraft(user, draft.id) : draft;
  const db = await getDb();
  await db.delete(ownerExtrasWorking).where(eq(ownerExtrasWorking.userId, user.id));
  return {
    versionId: final.id,
    version: final.version,
    status: final.status,
    counts: { links: cur.links.length, downloads: cur.downloads.length, hours: !!cur.hours },
    next:
      final.status === "submitted"
        ? "Submitted for admin review. Visitors keep seeing the approved version until it is approved."
        : `Private draft v${final.version} saved (${final.id}). Submit it for review (submit_for_review { versionId }) when the owner is happy.`,
  };
}
