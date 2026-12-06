import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db";
import type { User } from "@/db/schema";
import { spaceMedia } from "@/db/schema-space";
import { HttpError } from "@/lib/auth";
import { cleanText, getWorking, mutateWorking, saveSpaceDraft, spaceContext, statusOf, youTubeId, type SpaceContext } from "@/features/space/server/space";
import { CATALOG, catalogItem, CATEGORIES, footprint } from "./catalog";
import { findSpot, fits, newItemId, snapToWall, wallRotation } from "./layout";
import { brandCtxOf, buildPreset, effectiveSpec, PRESETS } from "./presets";
import { BrandSpaceSpecSchema, dimsOf, DOOR_POLICIES, LIGHTING_PRESETS, MUSIC, PARTICLES, SIGN_SPOTS, SIGN_STYLES, STRIP_COLOURS, SURFACE_STYLES, THEMES, TINTS, type BrandSpaceSpec, type Item } from "./spec";
import { LIGHTING_DEFS, THEME_DEFS } from "./themes";

/**
 * R-2 — server side of the brand space spec: validation (zod + sanitising + media ownership + grid), the working
 * copy (profile.space.room inside the shared space working copy) and saving through the normal draft -> review flow.
 */

const MEDIA_ID = /^sm_[a-z0-9]{16}$/;
export const MAX_MEDIA_ITEMS = 13;

/** zod + sanitise + grid clamp + media checks. Throws HttpError(400) with an actionable message. */
export async function validateRoomSpec(raw: unknown, user: User): Promise<BrandSpaceSpec> {
  const r = BrandSpaceSpecSchema.safeParse(raw ?? {});
  if (!r.success) {
    const issue = r.error.issues[0];
    throw new HttpError(400, `Invalid brand space spec at ${issue.path.join(".") || "(root)"}: ${issue.message}. GET /api/space/room lists every allowed value.`);
  }
  const spec = r.data;
  const { w, d } = dimsOf(spec);
  spec.name = cleanText(spec.name)?.slice(0, 40);
  spec.welcome = cleanText(spec.welcome)?.slice(0, 160);
  const seen = new Set<string>();
  const signSpots = new Set<string>();
  for (const s of spec.signage) {
    if (signSpots.has(s.at)) throw new HttpError(400, `Two signs at "${s.at}" — one sign per spot (lobby, roof, entrance).`);
    signSpots.add(s.at);
    s.text = cleanText(s.text)?.slice(0, 28);
  }
  const mediaIds = new Set<string>();
  let mediaCount = 0;
  for (const s of spec.signage) if (s.logoMedia) mediaIds.add(s.logoMedia);
  for (const it of spec.items) {
    if (seen.has(it.id)) throw new HttpError(400, `Duplicate item id "${it.id}".`);
    seen.add(it.id);
    const meta = catalogItem(it.kind)!;
    it.variant = Math.min(it.variant, meta.variants.length - 1);
    const [fw, fd] = footprint(it.kind, it.r);
    if (fw > w || fd > d) throw new HttpError(400, `Item "${it.id}" (${it.kind}) does not fit in a size "${spec.size}" space.`);
    it.x = Math.min(it.x, w - fw);
    it.z = Math.min(it.z, d - fd);
    if (!it.media) continue;
    if (!meta.media) throw new HttpError(400, `Item "${it.id}": a ${meta.label} has no media slot. Media items: ${CATALOG.filter((c) => "media" in c && c.media).map((c) => c.kind).join(", ")}.`);
    if (++mediaCount > MAX_MEDIA_ITEMS) throw new HttpError(400, `At most ${MAX_MEDIA_ITEMS} items with media per space.`);
    const m = it.media;
    m.title = cleanText(m.title)?.slice(0, 60);
    m.body = cleanText(m.body)?.slice(0, 200);
    m.price = cleanText(m.price)?.slice(0, 30);
    if (m.kind === "image") {
      if (!m.src || !MEDIA_ID.test(m.src)) throw new HttpError(400, `Item "${it.id}": image media needs src = an uploaded media id (POST /api/space/media or MCP upload_space_media).`);
      mediaIds.add(m.src);
    } else if (m.kind === "video") {
      const id = youTubeId(m.src);
      if (!id) throw new HttpError(400, `Item "${it.id}": video media needs src = a YouTube video URL.`);
      m.src = `https://www.youtube.com/watch?v=${id}`;
    } else {
      m.src = undefined;
      if ((m.kind === "link" || m.kind === "download") && !m.url) throw new HttpError(400, `Item "${it.id}": ${m.kind} media needs a url.`);
      if (m.kind === "product" && !m.title) throw new HttpError(400, `Item "${it.id}": a product card needs a title.`);
    }
  }
  if (mediaIds.size) {
    const db = await getDb();
    const rows = await db
      .select({ id: spaceMedia.id, kind: spaceMedia.kind })
      .from(spaceMedia)
      .where(and(eq(spaceMedia.ownerId, user.id), inArray(spaceMedia.id, [...mediaIds])));
    const have = new Set(rows.filter((r) => r.kind === "image").map((r) => r.id));
    for (const id of mediaIds) if (!have.has(id)) throw new HttpError(400, `Media "${id}" is not one of your uploaded images.`);
  }
  return spec;
}

export type RoomState = {
  slug: string;
  spec: BrandSpaceSpec;
  /** false = the room shows its seed / category default (nothing saved yet) */
  customised: boolean;
  unsavedChanges: boolean;
  status: ReturnType<typeof statusOf>;
  brand: { name: string; primary: string | null; accent: string | null; logo: string | null; tagline: string; category: string };
  canSave: boolean;
};

export async function getRoomState(user: User, ctx?: SpaceContext): Promise<RoomState> {
  const c = ctx ?? (await spaceContext(user));
  const w = await getWorking(user, c);
  const p = c.profile;
  const working = w.space.room ? BrandSpaceSpecSchema.safeParse(w.space.room) : null;
  return {
    slug: c.room.slug,
    spec: working?.success ? working.data : effectiveSpec(c.room.slug, { ...p, space: null }),
    customised: !!working?.success,
    unsavedChanges: w.dirty,
    status: statusOf(c),
    brand: { name: p.name, primary: p.brand?.primary ?? null, accent: p.brand?.accent ?? null, logo: p.brand?.logo ?? null, tagline: p.tagline, category: p.category },
    canSave: !!user.membershipPaidAt && !!user.agentConnectedAt,
  };
}

/** replace the working spec (validated) */
export async function putRoomSpec(user: User, raw: unknown): Promise<BrandSpaceSpec> {
  const spec = await validateRoomSpec(raw, user);
  await mutateWorking(user, (s) => void (s.room = spec));
  return spec;
}

/** read-modify-write on the current (working or effective) spec */
export async function mutateRoomSpec(user: User, fn: (s: BrandSpaceSpec, ctx: SpaceContext) => BrandSpaceSpec | void): Promise<BrandSpaceSpec> {
  const ctx = await spaceContext(user);
  const st = await getRoomState(user, ctx);
  const next = structuredClone(st.spec);
  const out = fn(next, ctx) ?? next;
  return putRoomSpec(user, out);
}

export async function saveRoomDraft(user: User, opts: { spec?: unknown; submit?: boolean } = {}) {
  if (opts.spec !== undefined) await putRoomSpec(user, opts.spec);
  else {
    // make sure the room has an explicit spec (the seed) before saving, so the draft carries it
    const st = await getRoomState(user);
    if (!st.customised) await putRoomSpec(user, st.spec);
  }
  return saveSpaceDraft(user, { submit: opts.submit });
}

export function applyPreset(spec: BrandSpaceSpec, presetId: string, ctx: SpaceContext): BrandSpaceSpec {
  if (!PRESETS.some((p) => p.id === presetId)) throw new HttpError(400, `Unknown preset "${presetId}". Presets: ${PRESETS.map((p) => p.id).join(", ")}.`);
  return buildPreset(presetId, brandCtxOf(ctx.room.slug, ctx.profile), { name: spec.name, welcome: spec.welcome, door: spec.door, accent: spec.accent, size: spec.size });
}

/** add an item; finds a free spot when x / z are omitted, snaps wall items */
export function addItem(spec: BrandSpaceSpec, input: Partial<Item> & { kind: Item["kind"] }): Item {
  const meta = catalogItem(input.kind);
  if (!meta) throw new HttpError(400, `Unknown item kind "${input.kind}" — list_room_items lists them.`);
  if (spec.items.length >= 120) throw new HttpError(400, "A space holds at most 120 items.");
  let x = input.x;
  let z = input.z;
  let r = input.r ?? 0;
  if (x === undefined || z === undefined) {
    const spot = findSpot(spec, input.kind, r);
    if (!spot) throw new HttpError(400, `No free spot for a ${meta.label} — remove something, pass x/z, or use size "l".`);
    ({ x, z, r } = spot);
  } else if (meta.wall && input.r === undefined) {
    r = wallRotation(spec, x, z);
    ({ x, z } = snapToWall(spec, input.kind, x, z, r));
  }
  const item: Item = { id: input.id && !spec.items.some((i) => i.id === input.id) ? input.id : newItemId(spec), kind: input.kind, variant: input.variant ?? 0, x, z, r, tint: input.tint ?? "neutral", media: input.media };
  spec.items.push(item);
  return item;
}

export { fits };

/** the catalog + allowed values, for agents (GET /api/space/room, list_room_items) */
export function catalogPayload(filter?: { category?: string; q?: string }) {
  const q = filter?.q?.trim().toLowerCase();
  return {
    frame:
      "1 grid cell = 1 unit. Sizes: s 12x10, m 16x12, l 20x16 cells. x = column from the LEFT wall, z = row from the BACK (lobby) wall; the entrance door is centred on the front wall (keep the 2 middle columns of the last 2 rows clear). r = quarter turns: 0 faces the entrance (back against the back wall), 1 back against the left wall, 2 back against the front wall, 3 back against the right wall. Footprint fp = [w, d] cells at r 0 (swapped at r 1/3).",
    items: CATALOG.filter((c) => (!filter?.category || c.category === filter.category) && (!q || `${c.label} ${c.kind} ${"tags" in c ? c.tags : ""}`.toLowerCase().includes(q))).map((c) => ({
      kind: c.kind,
      label: c.label,
      category: c.category,
      fp: c.fp,
      variants: c.variants,
      wall: "wall" in c ? !!c.wall : false,
      media: "media" in c ? !!c.media : false,
    })),
    categories: CATEGORIES,
    themes: THEMES.map((t) => ({ id: t, label: THEME_DEFS[t].label })),
    surfaces: SURFACE_STYLES,
    tints: TINTS,
    lighting: LIGHTING_PRESETS.map((l) => ({ id: l, label: LIGHTING_DEFS[l].label })),
    strips: STRIP_COLOURS,
    signSpots: SIGN_SPOTS,
    signStyles: SIGN_STYLES,
    particles: PARTICLES,
    music: MUSIC,
    door: DOOR_POLICIES,
    presets: PRESETS.map((p) => ({ id: p.id, label: p.label, blurb: p.blurb })),
    mediaKinds: { image: "src = uploaded media id (sm_...)", video: "src = YouTube URL", link: "url (+ title, body)", product: "title, price, url (+ body)", download: "url (https or a /api/... file on this site) + title (file name), body (type · size)" },
    zones: "zones[] (<= 8): { id, kind: lobby|lounge|stage|work|meeting|shop|play|gallery|bar|downloads, label?, x, z, w, d } named floor areas (meeting spots, stage, downloads corner)",
    maxMediaItems: MAX_MEDIA_ITEMS,
  };
}
