import "server-only";
import { z } from "zod";
import { renderAsync } from "@resvg/resvg-js";
import fs from "node:fs";
import path from "node:path";
import type { User } from "@/db/schema";
import { HttpError } from "@/lib/auth";
import { BrandSchema, BuildingSchema, type Building, type Profile } from "@/lib/profile";
import { svgHasExternalRefs } from "@/lib/svg-sanitize";
import { createDraft, getRoomByOwner, listVersionsForOwner, submitDraft } from "@/lib/rooms";
import { buildingHeight, buildingSvg, resolveBuilding, VIEW } from "../building-svg";

const LOGO_MAX_BYTES = 150 * 1024;

export const SaveInput = z.object({
  building: BuildingSchema,
  /** data:image/svg+xml|png|webp;base64 URI (≤ 150 KB), null to remove, undefined to keep */
  logo: z.string().nullable().optional(),
  submit: z.boolean().optional(),
});

/** The brand's latest profile + art: the approved version, else the newest one. */
async function baseVersion(user: User) {
  const room = await getRoomByOwner(user.id);
  if (!room) throw new HttpError(404, "You don't have a room yet — build one first (MCP, API key or PNG upload), then design its building.");
  const versions = await listVersionsForOwner(user.id);
  const v = versions.find((x) => x.id === room.approvedVersionId) ?? versions[0];
  if (!v) throw new HttpError(404, "No room version found");
  return { room, version: v };
}

export async function currentBuilding(user: User) {
  const { room, version } = await baseVersion(user);
  return { room, version, profile: version.profile as Profile };
}

/**
 * Save the building as a NEW private draft (copies the current room art + profile, swaps in the
 * building spec / logo). It goes through admin approval like every other edit.
 */
export async function saveBuildingDraft(user: User, raw: unknown) {
  const input = SaveInput.parse(raw);
  const { version } = await baseVersion(user);
  const profile = structuredClone(version.profile) as Profile;
  if (input.logo !== undefined) {
    if (input.logo === null) {
      if (profile.brand) delete profile.brand.logo;
    } else {
      const logo = BrandSchema.shape.logo.parse(input.logo)!;
      const bytes = Buffer.byteLength(logo.split(",")[1] ?? "", "base64");
      if (bytes > LOGO_MAX_BYTES) throw new HttpError(400, "Logo must be 150 KB or smaller");
      profile.brand = { primary: profile.brand?.primary ?? "#F2C06B", ...profile.brand, logo };
    }
  }
  profile.building = input.building as Building;
  const art = version.artKind === "png" && version.artPng ? { kind: "png" as const, png: Buffer.from(version.artPng) } : { kind: "svg" as const, svg: version.artSvg ?? "" };
  const { version: draft } = await createDraft(user, { source: "web", profile, mainframe: version.mainframe, art });
  const final = input.submit ? await submitDraft(user, draft.id) : draft;
  return { versionId: final.id, version: final.version, status: final.status, building: profile.building };
}

/* --------------------------------- PNG preview --------------------------------- */
const FONT = path.join(/*turbopackIgnore: true*/ process.cwd(), "node_modules/next/dist/compiled/@vercel/og/Geist-Regular.ttf");
const fontFiles = (() => {
  try {
    return fs.existsSync(/*turbopackIgnore: true*/ FONT) ? [FONT] : [];
  } catch {
    return [];
  }
})();

export type PreviewSpec = { name: string; category?: string; brand?: Profile["brand"]; building?: Partial<Building>; netVotes?: number };

/** Building on a little street plot, rendered server-side (resvg) — used by MCP design_building. */
export async function buildingPreviewPng(spec: PreviewSpec, daylight = 1): Promise<Buffer> {
  const b = resolveBuilding(spec, spec.netVotes ?? 0);
  const inner = buildingSvg(b, { id: "pv", daylight }).replace(/^<svg[^>]*>/, "").replace(/<\/svg>$/, "");
  const d = daylight >= 0.5;
  const bg = d ? "#f1ede4" : "#0e141d";
  const road = d ? "#cfc9bd" : "#151c26";
  const walk = d ? "#f4f0e8" : "#232c38";
  const y0 = Math.max(VIEW.y, 150 - buildingHeight(b) - 70);
  const vh = 290 - y0;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${VIEW.x} ${y0} ${VIEW.w} ${vh}" width="${VIEW.w * 2}" height="${vh * 2}">
<rect x="${VIEW.x}" y="${y0}" width="${VIEW.w}" height="${vh}" fill="${bg}"/>
<polygon points="128,128 256,192 128,256 0,192" fill="${road}"/>
<polygon points="128,141 230,192 128,243 26,192" fill="${walk}" stroke="#72c6bd" stroke-opacity="${d ? 0.4 : 0.8}"/>
${inner}
<text x="128" y="${y0 + 22}" text-anchor="middle" font-family="Geist, sans-serif" font-size="11" font-weight="700" letter-spacing="2" fill="${d ? "#9a6514" : "#f2c06b"}">VIBE TRIBE · ${b.style.toUpperCase()} · ${b.floors + 1} FLOORS</text>
</svg>`;
  // SECURITY (lane S): resvg reads <image href="/abs/path"> from local disk; never render a
  // composed SVG that references anything but #ids or embedded rasters.
  if (svgHasExternalRefs(svg)) throw new HttpError(400, "Building spec produced an unsafe SVG");
  const img = await renderAsync(svg, { font: { loadSystemFonts: true, fontFiles, defaultFontFamily: fontFiles.length ? "Geist" : undefined }, logLevel: "off" });
  return img.asPng();
}
