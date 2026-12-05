import "server-only";
import fs from "node:fs";
import path from "node:path";
import { and, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db";
import type { RoomVersion, User } from "@/db/schema";
import { spaceMedia, spaceWorking } from "@/db/schema-space";
import { errorResponse, getUserFromBearer, HttpError, requireUser } from "@/lib/auth";
import { SpaceSchema, type Profile, type Space } from "@/lib/profile";
import { createDraft, getRoomByOwner, listVersionsForOwner, submitDraft } from "@/lib/rooms";
import { getPlanState, rateLimit } from "@/lib/business/server";
import { CODE_ASSETS, kitAssets, type KitManifest } from "../library";
import { limitsFor, upgradeFor, type SpaceLimits } from "../limits";
import { EMPTY_SPACE } from "../presets";
import { ensureSeedSpaces } from "./backfill";

/**
 * Lane N — the brand's space: working copy (shared by the web editor and MCP tools),
 * validation (zod + sanitising + plan limits + media ownership) and "save as draft"
 * (a NEW room version through the core lifecycle -> admin approval like every edit).
 */

export class LimitError extends HttpError {
  constructor(
    message: string,
    public what: "placements" | "screens" | "hotspots" | "customModel",
    public plan: string,
  ) {
    super(402, message);
  }
}

export function spaceErrorResponse(e: unknown): Response {
  if (e instanceof LimitError) return Response.json({ error: e.message, limit: e.what, plan: e.plan, upgrade: "/dashboard/plan" }, { status: 402 });
  return errorResponse(e);
}

/** Session cookie (web) or Bearer API key / OAuth token (agents). */
export async function spaceUser(req: Request): Promise<User> {
  const bearer = req.headers.get("authorization") ? await getUserFromBearer(req) : null;
  return bearer ?? (await requireUser());
}

/* --------------------------------- library -------------------------------- */

let manifestCache: { at: number; value: KitManifest | null } | null = null;
export function readKitManifest(): KitManifest | null {
  if (manifestCache && Date.now() - manifestCache.at < 60_000) return manifestCache.value;
  let value: KitManifest | null = null;
  try {
    const p = path.join(/*turbopackIgnore: true*/ process.cwd(), "public", "city3d", "manifest.json");
    if (fs.existsSync(p)) value = JSON.parse(fs.readFileSync(p, "utf8")) as KitManifest;
  } catch {
    value = null;
  }
  manifestCache = { at: Date.now(), value };
  return value;
}

export function knownAssetIds(): Set<string> {
  return new Set([...CODE_ASSETS.map((a) => a.id), ...kitAssets(readKitManifest()).map((a) => a.id), "custom"]);
}

/* -------------------------------- sanitising ------------------------------- */

// eslint-disable-next-line no-control-regex
const CTRL = /[\u0000-\u001F\u007F-\u009F<>]/g;
export const cleanText = (s: string | undefined) => (s == null ? s : s.replace(CTRL, " ").replace(/\s+/g, " ").trim() || undefined);

export function youTubeId(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    if (!/^https?:$/.test(u.protocol)) return null;
    const host = u.hostname.replace(/^www\.|^m\./, "");
    let id: string | null = null;
    if (host === "youtu.be") id = u.pathname.slice(1);
    else if (host === "youtube.com" || host === "youtube-nocookie.com") {
      if (u.pathname === "/watch") id = u.searchParams.get("v");
      else {
        const m = u.pathname.match(/^\/(?:embed|shorts|live)\/([\w-]{11})/);
        id = m?.[1] ?? null;
      }
    }
    return id && /^[\w-]{11}$/.test(id) ? id : null;
  } catch {
    return null;
  }
}

const MEDIA_ID = /^sm_[a-z0-9]{16}$/;

/** zod-parse + sanitise + plan limits + asset / media checks. Returns the normalised space. */
export async function validateSpace(raw: unknown, user: User, limits: SpaceLimits): Promise<Space> {
  const space = SpaceSchema.parse(raw ?? {});
  const assets = knownAssetIds();
  const up = (what: "placements" | "screens" | "hotspots" | "customModel") => upgradeFor(limits.plan, what);
  if (space.placements.length > limits.placements)
    throw new LimitError(`Your ${limits.label} plan allows ${limits.placements} placed objects (you have ${space.placements.length}).${up("placements") ? ` ${up("placements")!.label} allows ${up("placements")!.placements}.` : ""}`, "placements", limits.plan);
  if (space.screens.length > limits.screens)
    throw new LimitError(`Your ${limits.label} plan allows ${limits.screens} screen${limits.screens === 1 ? "" : "s"} (you have ${space.screens.length}).${up("screens") ? ` ${up("screens")!.label} allows ${up("screens")!.screens}.` : ""}`, "screens", limits.plan);
  if (space.hotspots.length > limits.hotspots)
    throw new LimitError(`Your ${limits.label} plan allows ${limits.hotspots} interior hotspots (you have ${space.hotspots.length}).${up("hotspots") ? ` ${up("hotspots")!.label} allows ${up("hotspots")!.hotspots}.` : ""}`, "hotspots", limits.plan);
  const usesCustom = space.placements.some((p) => p.asset === "custom") || !!space.customModel;
  if (usesCustom && !limits.customModel) throw new LimitError("Custom 3D models are part of Pro and Flagship.", "customModel", limits.plan);
  if (space.placements.some((p) => p.asset === "custom") && !space.customModel) throw new HttpError(400, 'A placement uses asset "custom" but no customModel is set — upload a .glb first.');

  const ids = new Set<string>();
  const uniq = (id: string, what: string) => {
    if (ids.has(id)) throw new HttpError(400, `Duplicate ${what} id "${id}"`);
    ids.add(id);
  };
  const mediaNeeded = new Map<string, "image" | "model">();

  for (const p of space.placements) {
    uniq(p.id, "placement");
    if (!assets.has(p.asset)) throw new HttpError(400, `Unknown asset "${p.asset}". Use list_assets (MCP) or GET /api/space/library for valid ids.`);
    p.label = cleanText(p.label)?.slice(0, 40);
  }
  for (const s of space.screens) {
    uniq(s.id, "screen");
    s.title = cleanText(s.title)?.slice(0, 60);
    s.body = cleanText(s.body)?.slice(0, 200);
    s.price = cleanText(s.price)?.slice(0, 30);
    if (s.kind === "image") {
      if (!s.src || !MEDIA_ID.test(s.src)) throw new HttpError(400, `Screen "${s.id}": image screens need src = an uploaded media id (upload_space_media / POST /api/space/media).`);
      mediaNeeded.set(s.src, "image");
    } else if (s.kind === "youtube") {
      const id = youTubeId(s.src);
      if (!id) throw new HttpError(400, `Screen "${s.id}": src must be a YouTube video URL (youtube.com/watch?v=… or youtu.be/…).`);
      s.src = `https://www.youtube.com/watch?v=${id}`;
    } else {
      s.src = undefined;
      if (s.kind === "text" && !s.title && !s.body) throw new HttpError(400, `Screen "${s.id}": a text screen needs a title or body.`);
      if (s.kind === "product" && !s.title) throw new HttpError(400, `Screen "${s.id}": a product screen needs a title.`);
    }
  }
  for (const h of space.hotspots) {
    uniq(h.id, "hotspot");
    const label = cleanText(h.label);
    if (!label) throw new HttpError(400, `Hotspot "${h.id}" needs a label.`);
    h.label = label.slice(0, 40);
    h.body = cleanText(h.body)?.slice(0, 300);
    h.price = cleanText(h.price)?.slice(0, 30);
    if (h.kind === "video") {
      const id = youTubeId(h.url);
      if (!id) throw new HttpError(400, `Hotspot "${h.id}": video hotspots need url = a YouTube video URL.`);
      h.url = `https://www.youtube.com/watch?v=${id}`;
    }
    if (h.kind === "link" && !h.url) throw new HttpError(400, `Hotspot "${h.id}": link hotspots need a url.`);
    if (h.image) {
      if (!MEDIA_ID.test(h.image)) throw new HttpError(400, `Hotspot "${h.id}": image must be an uploaded media id.`);
      mediaNeeded.set(h.image, "image");
    }
  }
  if (space.customModel) mediaNeeded.set(space.customModel.id, "model");

  if (mediaNeeded.size) {
    const db = await getDb();
    const rows = await db
      .select({ id: spaceMedia.id, kind: spaceMedia.kind })
      .from(spaceMedia)
      .where(and(eq(spaceMedia.ownerId, user.id), inArray(spaceMedia.id, [...mediaNeeded.keys()])));
    const have = new Map(rows.map((r) => [r.id, r.kind]));
    for (const [id, kind] of mediaNeeded) {
      if (have.get(id) !== kind) throw new HttpError(400, `Media "${id}" is not one of your uploaded ${kind === "model" ? "3D models" : "images"}.`);
    }
  }
  return space;
}

/* ------------------------------- room context ------------------------------ */

export type SpaceContext = {
  room: NonNullable<Awaited<ReturnType<typeof getRoomByOwner>>>;
  base: RoomVersion;
  approved: RoomVersion | null;
  profile: Profile;
  limits: SpaceLimits;
};

export async function spaceContext(user: User): Promise<SpaceContext> {
  await ensureSeedSpaces();
  const room = await getRoomByOwner(user.id);
  if (!room) throw new HttpError(404, "You don't have a room yet — build one first (MCP, API key, kit or PNG upload), then customise its space.");
  const versions = await listVersionsForOwner(user.id);
  const base = versions[0];
  if (!base) throw new HttpError(404, "No room version found");
  const approved = versions.find((v) => v.id === room.approvedVersionId) ?? null;
  const plan = await getPlanState(user.id);
  return { room, base, approved, profile: base.profile as Profile, limits: limitsFor(plan.plan) };
}

export type SpaceStatus = {
  live: boolean;
  approvedVersion: number | null;
  latest: { id: string; version: number; status: RoomVersion["status"]; adminNote: string | null; hasSpace: boolean };
  pendingReview: boolean;
};

export function statusOf(ctx: SpaceContext): SpaceStatus {
  return {
    live: !!ctx.approved,
    approvedVersion: ctx.approved?.version ?? null,
    latest: { id: ctx.base.id, version: ctx.base.version, status: ctx.base.status, adminNote: ctx.base.adminNote ?? null, hasSpace: !!(ctx.base.profile as Profile).space },
    pendingReview: ctx.base.status === "submitted",
  };
}

export async function getWorking(user: User, ctx?: SpaceContext): Promise<{ space: Space; dirty: boolean; updatedAt: string | null }> {
  const c = ctx ?? (await spaceContext(user));
  const db = await getDb();
  const [w] = await db.select().from(spaceWorking).where(eq(spaceWorking.userId, user.id)).limit(1);
  const saved = c.profile.space ?? EMPTY_SPACE;
  if (!w) return { space: SpaceSchema.parse(saved), dirty: false, updatedAt: null };
  return { space: SpaceSchema.parse(w.space), dirty: JSON.stringify(w.space) !== JSON.stringify(SpaceSchema.parse(saved)), updatedAt: w.updatedAt.toISOString() };
}

export async function putWorking(user: User, raw: unknown, ctx?: SpaceContext): Promise<Space> {
  rateLimit(`space:put:${user.id}`, 240, 60_000);
  const c = ctx ?? (await spaceContext(user));
  const space = await validateSpace(raw, user, c.limits);
  const db = await getDb();
  await db
    .insert(spaceWorking)
    .values({ userId: user.id, space, baseVersionId: c.base.id, updatedAt: new Date() })
    .onConflictDoUpdate({ target: spaceWorking.userId, set: { space, baseVersionId: c.base.id, updatedAt: new Date() } });
  return space;
}

/** Apply a mutation to the working copy (MCP tools). */
export async function mutateWorking(user: User, fn: (s: Space, ctx: SpaceContext) => Space | void): Promise<{ space: Space; ctx: SpaceContext }> {
  const ctx = await spaceContext(user);
  const { space } = await getWorking(user, ctx);
  const next = structuredClone(space);
  const out = fn(next, ctx) ?? next;
  return { space: await putWorking(user, out, ctx), ctx };
}

/**
 * Save the space as a NEW private draft: copies the latest version's art, mainframe and profile,
 * swaps in profile.space. Visitors keep seeing the last approved version until an admin approves.
 */
export async function saveSpaceDraft(user: User, opts: { space?: unknown; submit?: boolean } = {}) {
  rateLimit(`space:save:${user.id}`, 30, 10 * 60_000);
  const ctx = await spaceContext(user);
  const space = opts.space !== undefined ? await putWorking(user, opts.space, ctx) : await validateSpace((await getWorking(user, ctx)).space, user, ctx.limits);
  const v = ctx.base;
  const profile = structuredClone(v.profile) as Profile;
  profile.space = space;
  const art = v.artKind === "png" && v.artPng ? { kind: "png" as const, png: Buffer.from(v.artPng) } : { kind: "svg" as const, svg: v.artSvg ?? "" };
  const { version: draft } = await createDraft(user, { source: "web", profile, mainframe: v.mainframe, art });
  const final = opts.submit ? await submitDraft(user, draft.id) : draft;
  const db = await getDb();
  await db.update(spaceWorking).set({ baseVersionId: final.id, updatedAt: new Date() }).where(eq(spaceWorking.userId, user.id));
  return {
    versionId: final.id,
    version: final.version,
    status: final.status,
    counts: { placements: space.placements.length, screens: space.screens.length, hotspots: space.hotspots.length },
    next: final.status === "submitted" ? "Submitted for admin review. Visitors keep seeing your approved version until it is approved." : "Private draft saved. Submit it for review (POST /api/drafts/<id>/submit, submit_for_review, or the editor's Submit button).",
  };
}

export async function submitSpaceDraft(user: User, versionId: string) {
  rateLimit(`space:submit:${user.id}`, 30, 10 * 60_000);
  const v = await submitDraft(user, versionId);
  return { versionId: v.id, version: v.version, status: v.status };
}
