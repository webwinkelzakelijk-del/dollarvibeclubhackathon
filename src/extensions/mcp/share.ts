import "server-only";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { HttpError } from "@/lib/auth";
import { getShareRoom } from "@/features/share/server/data";
import { roomShareText } from "@/features/share/links";
import { embedSnippets, shareTargets } from "@/features/share/targets";
import { qrSvg } from "@/features/share/qr";
import type { McpToolExtension } from "../types";

/** MCP tools contributed by: Lane I - OG images, QR, embed widget, map snapshot, social share. Lane A's MCP server registers these. */
export const tools: McpToolExtension[] = [
  {
    name: "get_share_kit",
    description:
      "Get everything needed to promote a live Vibe Tribe room: the profile link, the 1200x630 social preview image, ready-to-post share text and intent links (X, LinkedIn, Facebook, WhatsApp, Telegram, Reddit, Bluesky, email), website embed snippets (script + iframe), a QR code (SVG) and a printable poster link. Defaults to the caller's own room.",
    inputShape: {
      slug: z.string().min(1).max(80).optional().describe("Room slug (from the room's /p/<slug> URL). Omit to use your own room."),
      includeQrSvg: z.boolean().optional().describe("Include the QR code as an SVG string (default true)."),
    },
    handler: async (ctx, args) => {
      let slug = typeof args.slug === "string" ? args.slug.toLowerCase() : null;
      if (!slug) {
        const db = await getDb();
        const [own] = await db.select({ slug: schema.rooms.slug }).from(schema.rooms).where(eq(schema.rooms.ownerId, ctx.user.id)).limit(1);
        if (!own) throw new HttpError(404, "You don't have a room yet. Build one first (create a draft, submit it, wait for approval).");
        slug = own.slug;
      }
      const room = await getShareRoom(slug);
      if (!room) throw new HttpError(404, `No live room "${slug}". Share kits exist once a room is approved and placed on the map.`);
      const origin = ctx.origin.replace(/\/+$/, "");
      const share = roomShareText(origin, room);
      return {
        room: { slug: room.slug, name: room.profile.name, tagline: room.profile.tagline, netVotes: room.netVotes },
        profileUrl: share.url,
        shareText: share.text,
        ogImageUrl: `${origin}/api/og/${room.slug}`,
        intents: Object.fromEntries(shareTargets(share).map((t) => [t.id, t.href])),
        embed: { ...embedSnippets(origin, room.slug), widgetUrl: `${origin}/embed/${room.slug}` },
        posterUrl: `${origin}/share/${room.slug}/poster`,
        worldSnapshotUrl: `${origin}/api/share/snapshot.png?fit=1&w=1600&h=900`,
        ...(args.includeQrSvg === false ? {} : { qrSvg: qrSvg(share.url, { size: 512 }) }),
      };
    },
  },
];
