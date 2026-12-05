import "server-only";
import { z } from "zod";
import type { McpToolExtension } from "../types";
import { listLiveRooms } from "@/lib/rooms";
import { listStamps } from "@/features/game/server";

const BADGES = [
  { at: 3, name: "Explorer" },
  { at: 5, name: "Regular" },
  { at: 10, name: "Tribe Elder" },
];

/** MCP tools contributed by: Lane F - game layer. Lane A's MCP server registers these. */
export const tools: McpToolExtension[] = [
  {
    name: "tribe_passport",
    description:
      "Show the member's Tribe Passport: which rooms on the Vibe Tribe map they have visited (stamped), badges earned, and suggested rooms to visit next with links.",
    inputShape: { limit: z.number().int().min(1).max(20).optional().describe("How many unvisited rooms to suggest (default 3)") },
    handler: async (ctx, args) => {
      const [rooms, stamps] = await Promise.all([listLiveRooms(), listStamps(ctx.user.id)]);
      const stamped = new Set(stamps.map((s) => s.slug));
      const count = rooms.filter((r) => stamped.has(r.slug)).length;
      const badges = BADGES.filter((b) => count >= b.at).map((b) => b.name);
      if (rooms.length && count >= rooms.length) badges.push("Tribe Legend");
      const limit = typeof args.limit === "number" ? args.limit : 3;
      return {
        stamped: count,
        total: rooms.length,
        badges,
        visited: rooms.filter((r) => stamped.has(r.slug)).map((r) => r.profile.name),
        suggestions: rooms
          .filter((r) => !stamped.has(r.slug))
          .slice(0, limit)
          .map((r) => ({ name: r.profile.name, tagline: r.profile.tagline, url: `${ctx.origin}/p/${r.slug}` })),
      };
    },
  },
];
