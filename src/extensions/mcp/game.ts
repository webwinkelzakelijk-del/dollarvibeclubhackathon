import "server-only";
import { z } from "zod";
import type { McpToolExtension } from "../types";
import { listLiveRooms } from "@/lib/rooms";
import { listStamps } from "@/features/game/server";

/** MCP tools contributed by: Lane F - game layer. Lane A's MCP server registers these. */
export const tools: McpToolExtension[] = [
  {
    name: "tribe_passport",
    description:
      "Show the places on the Vibe Tribe map the member has visited ('Places you've been'), and suggest places to visit next with links.",
    inputShape: { limit: z.number().int().min(1).max(20).optional().describe("How many unvisited rooms to suggest (default 3)") },
    handler: async (ctx, args) => {
      const [rooms, stamps] = await Promise.all([listLiveRooms(), listStamps(ctx.user.id)]);
      const stamped = new Set(stamps.map((s) => s.slug));
      const count = rooms.filter((r) => stamped.has(r.slug)).length;
      const limit = typeof args.limit === "number" ? args.limit : 3;
      return {
        visitedCount: count,
        total: rooms.length,
        summary: `Explorer · ${count} of ${rooms.length} visited`,
        visited: rooms.filter((r) => stamped.has(r.slug)).map((r) => r.profile.name),
        suggestions: rooms
          .filter((r) => !stamped.has(r.slug))
          .slice(0, limit)
          .map((r) => ({ name: r.profile.name, tagline: r.profile.tagline, url: `${ctx.origin}/p/${r.slug}` })),
      };
    },
  },
];
