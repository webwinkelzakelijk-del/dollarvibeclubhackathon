import "server-only";
import { z } from "zod";
import type { McpToolExtension } from "../types";
import { getMatchesFor, getTour } from "@/features/discovery/server";
import { addItems, createCollection } from "@/features/discovery/collections";
import { getRoomByOwner, listLiveRooms } from "@/lib/rooms";

/** MCP tools contributed by: Lane H - matchmaking walkways, AI-narrated tour, search, random room, new arrivals, bookmarks/collections. Lane A's MCP server registers these. */

const fold = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "");

export const tools: McpToolExtension[] = [
  {
    name: "find_neighbours",
    description:
      "Vibe Tribe matchmaking: the 3 businesses on the map a room should meet, each with a one-line 'why you two should meet' intro. Defaults to the caller's own room; pass `slug` for any live room.",
    inputShape: { slug: z.string().max(80).optional().describe("Room slug, e.g. 'tommyyipxyz'. Omit for your own room.") },
    handler: async (ctx, args) => {
      let slug = typeof args.slug === "string" && args.slug ? args.slug : null;
      if (!slug) {
        const own = await getRoomByOwner(ctx.user.id);
        if (!own || own.gridX == null) return { error: "You don't have a room on the map yet. Pass `slug` to look up another room." };
        slug = own.slug;
      }
      const res = await getMatchesFor(slug);
      if (!res) return { error: `No live room with slug '${slug}'.` };
      return {
        room: { slug: res.room.slug, name: res.room.profile.name },
        neighbours: res.matches.map((m) => ({
          slug: m.slug,
          name: m.room.profile.name,
          category: m.room.profile.category,
          country: m.room.profile.country,
          why: m.intro,
          reasons: m.reasons,
          url: `${ctx.origin}/?highlight=${encodeURIComponent(m.slug)}`,
        })),
      };
    },
  },
  {
    name: "search_rooms",
    description: "Search live Vibe Tribe rooms by name, skill/industry (category) or country. Returns matching rooms with tagline and map link.",
    inputShape: {
      query: z.string().max(100).optional().describe("Free text: name, skill, industry, keyword"),
      category: z.string().max(40).optional().describe("Exact category filter, e.g. 'Web design'"),
      country: z.string().max(60).optional().describe("Exact country filter, e.g. 'Belgium'"),
    },
    handler: async (ctx, args) => {
      const terms = fold(String(args.query ?? "")).split(/\s+/).filter(Boolean);
      const cat = args.category ? fold(String(args.category)) : null;
      const country = args.country ? fold(String(args.country)) : null;
      const rooms = (await listLiveRooms()).filter((r) => {
        const p = r.profile;
        if (cat && fold(p.category) !== cat) return false;
        if (country && fold(p.country) !== country) return false;
        const hay = fold([p.name, p.tagline, p.category, p.country, p.region ?? "", p.ownerName, p.story].join(" "));
        return terms.every((t) => hay.includes(t));
      });
      return {
        count: rooms.length,
        rooms: rooms.slice(0, 25).map((r) => ({
          slug: r.slug,
          name: r.profile.name,
          tagline: r.profile.tagline,
          category: r.profile.category,
          country: r.profile.country,
          url: `${ctx.origin}/?highlight=${encodeURIComponent(r.slug)}`,
        })),
      };
    },
  },
  {
    name: "create_collection",
    description: "Create a public, shareable collection of Vibe Tribe rooms (e.g. 'Belgian builders'). Returns the share URL. Room slugs come from search_rooms / find_neighbours.",
    inputShape: {
      name: z.string().min(1).max(60).describe("Collection name"),
      description: z.string().max(280).optional(),
      slugs: z.array(z.string().max(80)).max(50).describe("Room slugs to include, in order"),
    },
    handler: async (ctx, args) => {
      const c = await createCollection(ctx.user, { name: args.name, description: args.description ?? "", slugs: [] });
      const slugs = Array.isArray(args.slugs) ? args.slugs.filter((s): s is string => typeof s === "string") : [];
      const added = slugs.length ? await addItems(ctx.user, c.id, slugs).catch(() => []) : [];
      return { id: c.id, name: c.name, rooms: added, url: `${ctx.origin}/c/${c.id}`, mapUrl: `${ctx.origin}/?highlight=${added.join(",")}` };
    },
  },
  {
    name: "get_tour_script",
    description: "The current guided-tour script of the Vibe Tribe map: an ordered chain of rooms where each stop explains why the next neighbour is related.",
    inputShape: {},
    handler: async () => {
      const t = await getTour();
      return { title: t.title, source: t.source, stops: t.stops.map(({ slug, title, text }) => ({ slug, title, text })) };
    },
  },
];
