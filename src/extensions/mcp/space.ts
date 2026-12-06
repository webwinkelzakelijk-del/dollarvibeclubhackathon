import "server-only";
import { z } from "zod";
import type { McpToolExtension } from "../types";
import { HttpError } from "@/lib/auth";
import type { Space } from "@/lib/profile";
import { CATEGORIES, codeAsset, fullLibrary, kitAssets } from "@/features/space/library";
import { fitToLimits, PRESETS, presetById } from "@/features/space/presets";
import { getWorking, LimitError, mutateWorking, readKitManifest, saveSpaceDraft, spaceContext, statusOf } from "@/features/space/server/space";
import { uploadMedia } from "@/features/space/server/media";
import { MEDIA_LIMITS } from "@/features/space/limits";
import { ROOM_TOOLS } from "@/features/holo/custom/mcp";

/**
 * MCP tools contributed by: Lane N - space editor. Owner-only (the authenticated user's own room),
 * plan-limited and validated by SpaceSchema on every write. Tools edit a WORKING COPY shared with
 * the web editor (/dashboard/space); save_space_draft turns it into a private draft for review.
 */

const HEX = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const URL_ = z.string().url().max(2000);
const ANCHOR = z.enum(["plot", "roof", "facade-left", "facade-right"]);
const rid = (p: string) => `${p}${Date.now().toString(36).slice(-4)}${Math.random().toString(36).slice(2, 6)}`;

function summary(space: Space) {
  return { placements: space.placements.length, screens: space.screens.length, hotspots: space.hotspots.length };
}

function assetDef(id: string) {
  if (id === "custom") return { anchor: "plot" as const };
  return codeAsset(id) ?? kitAssets(readKitManifest()).find((a) => a.id === id);
}

const CONVENTIONS =
  "Coordinates: anchor 'plot' = around the building, x/z 0..1 across the plot cell (building block covers 0.12..0.88; the camera sees the front strips z≈0.95 (front-left) and x≈0.95 (front-right)). " +
  "'roof' = x/z 0..1 across the roof. 'facade-left' (+Z face) / 'facade-right' (+X face) = x 0..1 along the face, y = height in world units (ground floor 0.22, each floor +0.16). " +
  "rotY degrees (0 faces front-left, 90 faces front-right), scale 0.2..3, tint #RRGGBB, label ≤ 40 chars (rendered by signs), link http(s).";

const raw: McpToolExtension[] = [
  {
    name: "get_space",
    description:
      "Get the brand's SPACE (the plot they paid for): placed 3D objects, screens (facade LED wall, rooftop billboard, lobby, plaza-front), interior hotspots, atmosphere and custom model, plus plan limits and review status. " +
      "This is the working copy shared with the web editor at /dashboard/space. " + CONVENTIONS,
    inputShape: {},
    handler: async ({ user, origin }) => {
      const ctx = await spaceContext(user);
      const w = await getWorking(user, ctx);
      return {
        space: w.space,
        unsavedChanges: w.dirty,
        counts: summary(w.space),
        limits: ctx.limits,
        status: statusOf(ctx),
        brand: ctx.profile.brand ? { primary: ctx.profile.brand.primary, accent: ctx.profile.brand.accent } : null,
        editor: `${origin}/dashboard/space`,
        presets: PRESETS.map((p) => ({ id: p.id, label: p.label, industry: p.industry })),
      };
    },
  },
  {
    name: "list_assets",
    description: "List the space asset library (code-made objects + the city kit's props), optionally by category. Use the ids with place_object. Categories: " + CATEGORIES.join(", ") + ".",
    inputShape: { category: z.enum(CATEGORIES).optional() },
    handler: async (_ctx, args) => {
      const cat = args.category as string | undefined;
      const assets = fullLibrary(readKitManifest(), { custom: true }).filter((a) => !cat || a.category === cat);
      return { count: assets.length, assets: assets.map((a) => ({ id: a.id, label: a.label, category: a.category, anchor: a.anchor, tint: !!a.tint, text: !!a.text, hint: a.hint })) };
    },
  },
  {
    name: "place_object",
    description: "Place a 3D object from the library in the brand's space (working copy). " + CONVENTIONS + " asset 'custom' places the brand's uploaded .glb (Pro/Flagship, upload it first with upload_space_media kind model).",
    inputShape: {
      asset: z.string().min(1).max(80),
      anchor: ANCHOR.optional(),
      x: z.number().min(0).max(1).optional(),
      z: z.number().min(0).max(1).optional(),
      y: z.number().min(0).max(3).optional(),
      rotY: z.number().min(-360).max(360).optional(),
      scale: z.number().min(0.2).max(3).optional(),
      tint: HEX.optional(),
      label: z.string().max(40).optional(),
      link: URL_.optional(),
    },
    handler: async ({ user }, args) => {
      const def = assetDef(String(args.asset));
      if (!def) throw new HttpError(400, `Unknown asset "${String(args.asset)}" — call list_assets.`);
      const id = rid("o");
      const { space } = await mutateWorking(user, (s) => {
        const a = (args.anchor as Space["placements"][number]["anchor"]) ?? def.anchor;
        s.placements.push({
          id,
          asset: String(args.asset),
          anchor: a,
          x: (args.x as number) ?? 0.5,
          z: (args.z as number) ?? (a === "plot" ? 0.95 : 0.5),
          y: (args.y as number) ?? (a.startsWith("facade") ? 0.3 : 0),
          rotY: (args.rotY as number) ?? 0,
          scale: (args.scale as number) ?? 1,
          tint: args.tint as string | undefined,
          label: (args.label as string | undefined) ?? ("defaultText" in def ? def.defaultText : undefined),
          link: args.link as string | undefined,
        });
      });
      return { ok: true, id, counts: summary(space), next: "Keep placing, or call save_space_draft to create a draft for review." };
    },
  },
  {
    name: "update_object",
    description: "Move / rotate / scale / tint / relabel a placed object by id (only the fields you pass change). " + CONVENTIONS,
    inputShape: {
      id: z.string().min(1).max(40),
      anchor: ANCHOR.optional(),
      x: z.number().min(0).max(1).optional(),
      z: z.number().min(0).max(1).optional(),
      y: z.number().min(0).max(3).optional(),
      rotY: z.number().min(-360).max(360).optional(),
      scale: z.number().min(0.2).max(3).optional(),
      tint: HEX.nullable().optional(),
      label: z.string().max(40).nullable().optional(),
      link: URL_.nullable().optional(),
    },
    handler: async ({ user }, args) => {
      const { id, ...patch } = args as { id: string } & Record<string, unknown>;
      const { space } = await mutateWorking(user, (s) => {
        const p = s.placements.find((x) => x.id === id);
        if (!p) throw new HttpError(404, `No placed object "${id}" — get_space lists them.`);
        for (const [k, v] of Object.entries(patch)) {
          if (v === undefined) continue;
          (p as Record<string, unknown>)[k] = v === null ? undefined : v;
        }
      });
      return { ok: true, object: space.placements.find((p) => p.id === id) };
    },
  },
  {
    name: "remove_object",
    description: "Remove a placed object (or, with kind, a screen or hotspot) from the space by id.",
    inputShape: { id: z.string().min(1).max(40), kind: z.enum(["placement", "screen", "hotspot"]).optional() },
    handler: async ({ user }, args) => {
      const id = String(args.id);
      const kind = (args.kind as string) ?? "placement";
      const { space } = await mutateWorking(user, (s) => {
        const list = kind === "screen" ? s.screens : kind === "hotspot" ? s.hotspots : s.placements;
        const i = list.findIndex((x) => x.id === id);
        if (i < 0) throw new HttpError(404, `No ${kind} "${id}".`);
        list.splice(i, 1);
      });
      return { ok: true, counts: summary(space) };
    },
  },
  {
    name: "set_screen",
    description:
      "Create or update a screen. slot: facade-led (LED wall on the right facade), rooftop-billboard, lobby (behind the entrance glass), plaza-front (free-standing screen at the front corner). " +
      "kind: text (title/body), youtube (src = a YouTube video URL; visitors see the thumbnail and click to play in a modal, never autoplay), product (title, price, link), image (src = a media id from upload_space_media). " +
      "Pass id to update an existing screen, omit it to add one (plan limits apply: Starter 1, Pro 4, Flagship 12).",
    inputShape: {
      id: z.string().max(40).optional(),
      slot: z.enum(["facade-led", "rooftop-billboard", "lobby", "plaza-front"]),
      kind: z.enum(["image", "text", "youtube", "product"]),
      src: z.string().max(2000).optional(),
      title: z.string().max(60).optional(),
      body: z.string().max(200).optional(),
      price: z.string().max(30).optional(),
      link: URL_.optional(),
    },
    handler: async ({ user }, args) => {
      const id = (args.id as string | undefined) || rid("s");
      const { space } = await mutateWorking(user, (s) => {
        const next = { id, slot: args.slot, kind: args.kind, src: args.src, title: args.title, body: args.body, price: args.price, link: args.link } as Space["screens"][number];
        const i = s.screens.findIndex((x) => x.id === id);
        if (i >= 0) s.screens[i] = next;
        else s.screens.push(next);
      });
      return { ok: true, screen: space.screens.find((x) => x.id === id), counts: summary(space) };
    },
  },
  {
    name: "upload_space_media",
    description: `Upload an image (PNG/JPEG/WebP ≤ 1.5 MB, re-encoded to WebP) for an image screen or hotspot, or a .glb model (≤ ${MEDIA_LIMITS.modelBytes / 1024 / 1024} MB, ≤ ${MEDIA_LIMITS.modelTris.toLocaleString("en")} triangles, textures ≤ ${MEDIA_LIMITS.modelTexturePx} px, no external URIs; Pro/Flagship) as the brand's custom model. base64 = the file bytes. Returns a media id. For kind model, the custom model is also set on the space (place it with place_object asset "custom").`,
    inputShape: { base64: z.string().min(16).max(Math.ceil(MEDIA_LIMITS.modelBytes * 1.37) + 64), kind: z.enum(["image", "model"]).optional() },
    handler: async ({ user, origin }, args) => {
      const buf = Buffer.from(String(args.base64).replace(/^data:[^,]*,/, ""), "base64");
      const media = await uploadMedia(user, buf);
      if (args.kind && args.kind !== media.kind) throw new HttpError(400, `That file is ${media.kind === "model" ? "a .glb model" : "an image"}, not ${args.kind === "model" ? "a model" : "an image"}.`);
      if (media.kind === "model") await mutateWorking(user, (s) => void (s.customModel = { id: media.id, scale: s.customModel?.scale ?? 1 }));
      return { ok: true, id: media.id, kind: media.kind, url: origin + media.url, meta: media.meta, next: media.kind === "model" ? 'Place it with place_object { asset: "custom" }.' : "Use it with set_screen { kind: \"image\", src: id }." };
    },
  },
  {
    name: "add_hotspot",
    description:
      "Add (or update, by id) an interactive hotspot on the room interior (the room art, 512x512 canvas px; the floor diamond spans roughly x 40..472, y 150..420). " +
      "kind: link (url), product (label, price, body, url = buy link), video (url = YouTube video, plays in a modal on click), lead (opens the lead form), info (label + body). Plan limits: Starter 3, Pro 12, Flagship 24.",
    inputShape: {
      id: z.string().max(40).optional(),
      kind: z.enum(["link", "product", "video", "lead", "info"]),
      x: z.number().min(0).max(512),
      y: z.number().min(0).max(512),
      label: z.string().min(1).max(40),
      body: z.string().max(300).optional(),
      price: z.string().max(30).optional(),
      url: URL_.optional(),
      image: z.string().max(200).optional(),
    },
    handler: async ({ user }, args) => {
      const id = (args.id as string | undefined) || rid("h");
      const { space } = await mutateWorking(user, (s) => {
        const h = { id, kind: args.kind, x: args.x, y: args.y, label: args.label, body: args.body, price: args.price, url: args.url, image: args.image } as Space["hotspots"][number];
        const i = s.hotspots.findIndex((x) => x.id === id);
        if (i >= 0) s.hotspots[i] = h;
        else s.hotspots.push(h);
      });
      return { ok: true, hotspot: space.hotspots.find((x) => x.id === id), counts: summary(space) };
    },
  },
  {
    name: "set_ambient",
    description: "Set the space's atmosphere: light (accent light colour pooled around the building at night), effect (none | sparkles | confetti | aurora | snow), music (an http(s) audio URL; never autoplays, visitors press play; null removes it).",
    inputShape: { light: HEX.nullable().optional(), effect: z.enum(["none", "sparkles", "confetti", "aurora", "snow"]).optional(), music: URL_.nullable().optional() },
    handler: async ({ user }, args) => {
      const { space } = await mutateWorking(user, (s) => {
        if (args.light !== undefined) s.ambient.light = (args.light as string | null) ?? undefined;
        if (args.effect !== undefined) s.ambient.effect = args.effect as Space["ambient"]["effect"];
        if (args.music !== undefined) s.ambient.music = (args.music as string | null) ?? undefined;
      });
      return { ok: true, ambient: space.ambient };
    },
  },
  {
    name: "apply_space_preset",
    description: "Replace the working copy with a one-click preset in the brand's colours (trimmed to the plan's limits): launch (event stage), retail (showroom), studio (creator), agency (HQ), cafe (terrace), tech (campus).",
    inputShape: { preset: z.enum(PRESETS.map((p) => p.id) as [string, ...string[]]) },
    handler: async ({ user }, args) => {
      const preset = presetById(String(args.preset))!;
      const { space } = await mutateWorking(user, (s, ctx) => {
        const p = ctx.profile;
        const built = preset.build({ name: p.name, tagline: p.tagline, primary: p.brand?.primary ?? "#F2C06B", accent: p.brand?.accent, cta: p.cta, website: p.website });
        return fitToLimits({ ...built, customModel: s.customModel }, ctx.limits);
      });
      return { ok: true, preset: preset.label, counts: summary(space) };
    },
  },
  {
    name: "save_space_draft",
    description: "Save the space working copy as a NEW private room draft (copies the current room art + profile, sets profile.space). It goes through admin approval like every edit; visitors keep seeing the last approved version. submit:true also submits it for review.",
    inputShape: { submit: z.boolean().optional() },
    handler: async ({ user, origin }, args) => {
      const r = await saveSpaceDraft(user, { submit: args.submit === true });
      return { ok: true, draft: r, editor: `${origin}/dashboard/space`, follow: `${origin}/dashboard/room` };
    },
  },
];

/**
 * The MCP server's generic hints for 400/402 talk about SVG rules and the $10 listing; space
 * validation and plan-limit errors carry their own guidance, so they are re-raised as 422.
 */
export const tools: McpToolExtension[] = [...raw, ...ROOM_TOOLS].map((t) => ({
  ...t,
  handler: async (ctx, args) => {
    try {
      return await t.handler(ctx, args);
    } catch (e) {
      if (e instanceof LimitError) throw new HttpError(422, `${e.message} Upgrade in ${ctx.origin}/dashboard/plan (plans are simulated).`);
      if (e instanceof HttpError && e.status === 400) throw new HttpError(422, e.message);
      throw e;
    }
  },
}));
