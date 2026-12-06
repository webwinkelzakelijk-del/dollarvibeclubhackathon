import "server-only";
import { PNG } from "pngjs";
import type { RoomVersion, User, VersionSource } from "@/db/schema";
import { getUserFromBearer, HttpError, requireUser } from "@/lib/auth";
import type { Profile } from "@/lib/profile";
import { createDraft, getRoomByOwner, listVersionsForOwner, submitDraft } from "@/lib/rooms";
import { rateLimit } from "@/lib/business/server";
import { sanitizeSvg, SvgRejected } from "@/lib/svg-sanitize";
import { FlagSchema, FLAG_LOGO_MAX, type Flag } from "./schema";
import { clampFlagColor, flagSwatches, resolveFlag } from "./palette";

/**
 * FLAGS — server side of the brand flag: validation (colour clamp, transparent logo, sanitised SVG) and
 * "save as draft": a NEW room version through the core lifecycle (createDraft -> submitDraft -> admin approval),
 * exactly like every other room edit. Visitors keep seeing the last APPROVED flag until an admin approves.
 * Used by POST /api/flags (session or Bearer API key) and the MCP tools get_brand_flag / set_brand_flag.
 */

/** Session cookie (web) or Bearer API key / OAuth token (agents). */
export async function flagUser(req: Request): Promise<User> {
  const bearer = req.headers.get("authorization") ? await getUserFromBearer(req) : null;
  return bearer ?? (await requireUser());
}

const LOGO_MAX_BYTES = 120 * 1024;
const LOGO_MAX_PX = 1024;

/** a transparent PNG logo: real PNG, <= 1024 px, has an alpha channel and real transparent pixels */
function checkPngLogo(buf: Buffer) {
  if (buf.length > LOGO_MAX_BYTES) throw new HttpError(400, `Logo is ${Math.round(buf.length / 1024)} KB; the limit is 120 KB (a 256-512 px PNG is plenty for a flag).`);
  let png: PNG;
  try {
    png = PNG.sync.read(buf);
  } catch (e) {
    throw new HttpError(400, `Logo is not a readable PNG (${(e as Error).message}).`);
  }
  if (png.width > LOGO_MAX_PX || png.height > LOGO_MAX_PX) throw new HttpError(400, `Logo is ${png.width} x ${png.height} px; max ${LOGO_MAX_PX} px per side.`);
  if (png.width < 32 || png.height < 32) throw new HttpError(400, "Logo is smaller than 32 px; upload at least 128 px.");
  const d = png.data;
  let clear = 0, solid = 0;
  for (let i = 3; i < d.length; i += 4) {
    if (d[i] < 16) clear++;
    else if (d[i] > 200) solid++;
  }
  const n = d.length / 4;
  if (clear / n < 0.05) throw new HttpError(400, "Logo has no transparent background. Export it as a PNG with transparency (hide the background layer).");
  if (solid / n < 0.01) throw new HttpError(400, "Logo is almost fully transparent; nothing would show on the flag.");
}

/** validate + normalise a flag (colour clamped, logo checked / sanitised); throws HttpError(400) with a plain reason */
export function validateFlag(raw: unknown): { flag: Flag; notes: string[] } {
  const parsed = FlagSchema.safeParse(raw);
  if (!parsed.success) throw new HttpError(400, `Invalid flag: ${parsed.error.issues.map((i) => `${i.path.join(".") || "flag"}: ${i.message}`).join("; ")}`);
  const f = parsed.data;
  const notes: string[] = [];
  const c = clampFlagColor(f.color);
  if (c.changed) notes.push(`Colour ${f.color} was softened to ${c.hex} to sit in the city palette.`);
  let logo = f.logo;
  if (logo.startsWith("data:")) {
    const m = /^data:image\/(png|svg\+xml|webp);base64,([A-Za-z0-9+/=\s]*)$/.exec(logo);
    if (!m) throw new HttpError(400, "Logo must be a base64 data URI");
    const buf = Buffer.from(m[2], "base64");
    if (m[1] === "webp") throw new HttpError(400, "Upload the logo as a transparent PNG or an SVG.");
    if (m[1] === "png") checkPngLogo(buf);
    else {
      if (buf.length > LOGO_MAX_BYTES) throw new HttpError(400, "SVG logo is over 120 KB.");
      try {
        const clean = sanitizeSvg(buf.toString("utf8"));
        logo = `data:image/svg+xml;base64,${Buffer.from(clean, "utf8").toString("base64")}`;
      } catch (e) {
        if (e instanceof SvgRejected) throw new HttpError(400, `SVG logo rejected: ${e.message}`);
        throw e;
      }
      if (logo.length > FLAG_LOGO_MAX) throw new HttpError(400, "SVG logo is too large after cleaning.");
    }
  }
  const text = f.text?.replace(/\s+/g, " ").trim() || undefined;
  return { flag: { color: c.hex, logo, text, backing: f.backing }, notes };
}

type FlagContext = { base: RoomVersion; approved: RoomVersion | null; slug: string; live: boolean };

async function flagContext(user: User): Promise<FlagContext> {
  const room = await getRoomByOwner(user.id);
  if (!room) throw new HttpError(404, "You don't have a room yet: build one first (MCP, API key, kit or PNG upload), then design its flag.");
  const versions = await listVersionsForOwner(user.id);
  const base = versions[0];
  if (!base) throw new HttpError(404, "No room version found");
  const approved = versions.find((v) => v.id === room.approvedVersionId) ?? null;
  return { base, approved, slug: room.slug, live: !!approved && room.gridX != null };
}

const publicFlag = (p: Profile) => {
  const r = resolveFlag(p as Parameters<typeof resolveFlag>[0]);
  return { color: r.color, logo: p.flag?.logo ?? "brand", text: r.text || null, backing: r.backing, isDefault: !p.flag };
};

/** the owner's flag: what visitors see (approved) + the latest version's flag + review status + swatches */
export async function getFlagState(user: User) {
  const ctx = await flagContext(user);
  const latest = ctx.base.profile as Profile;
  const approved = ctx.approved ? (ctx.approved.profile as Profile) : null;
  return {
    slug: ctx.slug,
    live: ctx.live,
    approved: approved ? publicFlag(approved) : null,
    latest: { ...publicFlag(latest), versionId: ctx.base.id, version: ctx.base.version, status: ctx.base.status, adminNote: ctx.base.adminNote ?? null },
    pendingReview: ctx.base.status === "submitted",
    brand: { name: latest.name, primary: latest.brand?.primary ?? null, accent: latest.brand?.accent ?? null, logo: latest.brand?.logo ?? null },
    swatches: flagSwatches(latest.brand),
  };
}

/** save the flag as a new private draft (copy of the latest version + the flag); submit = straight to review */
export async function saveFlagDraft(user: User, raw: unknown, opts: { submit?: boolean; source?: VersionSource } = {}) {
  rateLimit(`flag:save:${user.id}`, 30, 10 * 60_000);
  const { flag, notes } = validateFlag(raw);
  const ctx = await flagContext(user);
  const v = ctx.base;
  const profile = structuredClone(v.profile) as Profile;
  profile.flag = flag;
  const art = v.artKind === "png" && v.artPng ? { kind: "png" as const, png: Buffer.from(v.artPng) } : { kind: "svg" as const, svg: v.artSvg ?? "" };
  const { version: draft } = await createDraft(user, { source: opts.source ?? "web", profile, mainframe: v.mainframe, art });
  const final = opts.submit ? await submitDraft(user, draft.id) : draft;
  return {
    versionId: final.id,
    version: final.version,
    status: final.status,
    flag: publicFlag(profile),
    notes,
    next:
      final.status === "submitted"
        ? "Submitted for admin review. Visitors keep seeing your approved flag until it is approved."
        : "Private draft saved. Submit it for review (POST /api/drafts/<id>/submit, submit_for_review, or the Flag panel's Submit button).",
  };
}
