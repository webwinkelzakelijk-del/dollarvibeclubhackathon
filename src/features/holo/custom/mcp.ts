import "server-only";
import { z } from "zod";
import type { McpToolExtension } from "@/extensions/types";
import { HttpError } from "@/lib/auth";
import { CATEGORIES, ITEM_KINDS } from "./catalog";
import { PRESET_IDS } from "./presets";
import { addItem, applyPreset, catalogPayload, getRoomState, mutateRoomSpec, putRoomSpec } from "./server";
import { MEDIA_KINDS, TINTS, type BrandSpaceSpec } from "./spec";

/**
 * R-2 — MCP tools for the walk-in BRAND SPACE (profile.space.room). Owner-only, validated on every write, edits the
 * shared working copy (same as the web editor /dashboard/space/room); save_space_draft sends it to admin review.
 */

const FRAME =
  "Grid: 1 cell = 1 unit; size s 12x10, m 16x12, l 20x16. x = column from the LEFT wall, z = row from the BACK (lobby) wall; the door is centred on the front wall. r = quarter turns (0: back against the back wall / faces the entrance, 1: back to the left wall, 2: back to the front wall, 3: back to the right wall). Wall items (shelf, screen, poster...) snap to the nearest wall when r is omitted.";

const MediaIn = z
  .object({
    kind: z.enum(MEDIA_KINDS),
    src: z.string().max(2000).optional().describe("image: uploaded media id (sm_...); video: YouTube URL"),
    title: z.string().max(60).optional(),
    body: z.string().max(200).optional(),
    price: z.string().max(30).optional(),
    url: z.string().max(2000).optional().describe("http(s) link, or a /api/... file path on this site (downloads)"),
  })
  .describe("Media slot content (screens, posters, frames, plinths, kiosks, projectors, whiteboards, display cases, monitors)");

const summary = (s: BrandSpaceSpec) => ({ size: s.size, theme: s.theme, lighting: s.lighting.preset, items: s.items.length, media: s.items.filter((i) => i.media).length, signs: s.signage.length, door: s.door });

export const ROOM_TOOLS: McpToolExtension[] = [
  {
    name: "get_brand_space",
    description:
      "Get the brand's walk-in 3D BRAND SPACE spec (theme, wall/floor/ceiling styles, lighting, signage, furniture items on the grid, media slots, ambience, room name, welcome message, door policy) — the working copy shared with the web editor at /dashboard/space/room. customised:false means the room still shows its seeded default. " +
      FRAME,
    inputShape: {},
    handler: async ({ user, origin }) => {
      const st = await getRoomState(user);
      return { ...st, summary: summary(st.spec), editor: `${origin}/dashboard/space/room`, next: "Change it with set_brand_space / add_room_item / apply_room_preset, then save_space_draft to send it for review." };
    },
  },
  {
    name: "list_room_items",
    description: "List the brand space item library (59 procedural items: kind, label, category, footprint, variants, wall-mounted, media slot) plus every allowed theme, surface style, tint, lighting preset, sign spot, particle effect, music bed and preset. Filter by category or search text.",
    inputShape: { category: z.enum(CATEGORIES).optional(), q: z.string().max(40).optional() },
    handler: async (_ctx, args) => catalogPayload({ category: args.category as string | undefined, q: args.q as string | undefined }),
  },
  {
    name: "set_brand_space",
    description:
      "Set brand space fields. Pass any subset of the spec; top-level fields you pass REPLACE the current ones (items/signage are whole arrays), others are kept. Fields: size (s|m|l), theme, accent (#RRGGBB), walls/floor/ceiling {style, tint, amount 0..1, scale}, lighting {preset, strips, level 0.5..1.3}, signage [{at: lobby|roof|entrance, kind: logo|text, text, style: gold|neon|cream|brand}], items [{id, kind, variant, x, z, r, tint, media}], ambience {particles, density, music}, name, welcome, door (open|ring|locked). Call list_room_items for allowed values. " +
      FRAME,
    inputShape: { spec: z.record(z.string(), z.unknown()).describe("Partial BrandSpaceSpec") },
    handler: async ({ user }, args) => {
      const patch = (args.spec ?? {}) as Record<string, unknown>;
      const st = await getRoomState(user);
      const merged: Record<string, unknown> = { ...st.spec };
      for (const [k, v] of Object.entries(patch)) {
        const cur = merged[k];
        merged[k] = v && typeof v === "object" && !Array.isArray(v) && cur && typeof cur === "object" && !Array.isArray(cur) ? { ...(cur as object), ...(v as object) } : v;
      }
      const spec = await putRoomSpec(user, merged);
      return { ok: true, summary: summary(spec), next: "save_space_draft { submit: true } sends it for admin review." };
    },
  },
  {
    name: "add_room_item",
    description: "Add a furniture / decor / tech item to the brand space. Omit x and z to auto-place it on a free spot (wall items along a wall). " + FRAME,
    inputShape: {
      kind: z.enum(ITEM_KINDS),
      x: z.number().int().min(0).max(31).optional(),
      z: z.number().int().min(0).max(31).optional(),
      r: z.number().int().min(0).max(3).optional(),
      variant: z.number().int().min(0).max(3).optional(),
      tint: z.enum(TINTS).optional(),
      media: MediaIn.optional(),
    },
    handler: async ({ user }, args) => {
      let added: unknown = null;
      const spec = await mutateRoomSpec(user, (s) => void (added = addItem(s, args as Parameters<typeof addItem>[1])));
      return { ok: true, item: added, summary: summary(spec) };
    },
  },
  {
    name: "update_room_item",
    description: "Move / rotate / re-variant / re-tint an item, or set its media (null removes it). Only the fields you pass change. " + FRAME,
    inputShape: {
      id: z.string().min(1).max(40),
      x: z.number().int().min(0).max(31).optional(),
      z: z.number().int().min(0).max(31).optional(),
      r: z.number().int().min(0).max(3).optional(),
      variant: z.number().int().min(0).max(3).optional(),
      tint: z.enum(TINTS).optional(),
      media: MediaIn.nullable().optional(),
    },
    handler: async ({ user }, args) => {
      const { id, ...patch } = args as { id: string } & Record<string, unknown>;
      const spec = await mutateRoomSpec(user, (s) => {
        const it = s.items.find((i) => i.id === id);
        if (!it) throw new HttpError(404, `No item "${id}" — get_brand_space lists them.`);
        for (const [k, v] of Object.entries(patch)) if (v !== undefined) (it as Record<string, unknown>)[k] = v === null ? undefined : v;
      });
      return { ok: true, item: spec.items.find((i) => i.id === id) };
    },
  },
  {
    name: "remove_room_item",
    description: "Remove an item from the brand space by id.",
    inputShape: { id: z.string().min(1).max(40) },
    handler: async ({ user }, args) => {
      const spec = await mutateRoomSpec(user, (s) => {
        const i = s.items.findIndex((x) => x.id === args.id);
        if (i < 0) throw new HttpError(404, `No item "${String(args.id)}".`);
        s.items.splice(i, 1);
      });
      return { ok: true, summary: summary(spec) };
    },
  },
  {
    name: "apply_room_preset",
    description: "Replace the brand space with a one-click INDUSTRY TEMPLATE in the brand's colours (theme, lighting, zones, props, signage), filled with the brand's own CTA / featured work on its screens: agency, creator (creator studio), saas (SaaS HQ), cafe, gallery, game (game studio), shop (retail), fintech. Keeps name, welcome, door and size.",
    inputShape: { preset: z.enum(PRESET_IDS) },
    handler: async ({ user }, args) => {
      const spec = await mutateRoomSpec(user, (s, ctx) => applyPreset(s, String(args.preset), ctx));
      return { ok: true, summary: summary(spec), next: "Tweak with add_room_item / set_brand_space, then save_space_draft." };
    },
  },
];
