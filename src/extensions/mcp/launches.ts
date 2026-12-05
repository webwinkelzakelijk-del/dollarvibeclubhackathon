import "server-only";
import { z } from "zod";
import type { McpToolExtension } from "../types";
import { cancelLaunch, editLaunch, myLaunches, managedRoomData, postUpdate, scheduleLaunch } from "@/features/launches/server";

/** MCP tools contributed by: Lane G - launch nights, RSVPs, fireworks, follow, launch updates. Lane A's MCP server registers these. */

const roomSlug = z
  .string()
  .optional()
  .describe("Admins only: manage another live room by its slug. Members always act on their own live room - omit it.");

function str(v: unknown): string | undefined {
  return typeof v === "string" && v.trim() ? v : undefined;
}

export const tools: McpToolExtension[] = [
  {
    name: "schedule_launch",
    description:
      "Schedule a launch event for your live room on the Vibe Tribe map. Visitors see a countdown above your room, can RSVP and add it to their calendar, " +
      "followers get notified, and the sky above your room lights up in your brand colours when it goes live. Your room must be approved and on the map.",
    inputShape: {
      title: z.string().min(1).max(80).describe("Launch title, e.g. 'v2.0 launch event'"),
      starts_at: z.string().describe("Start time as ISO 8601 with timezone, e.g. '2026-12-05T20:00:00+01:00'. Must be in the future."),
      description: z.string().max(600).optional().describe("What happens at the launch (max 600 chars)"),
      duration_minutes: z.number().int().min(15).max(720).optional().describe("How long the launch is LIVE (default 120)"),
      url: z.string().url().optional().describe("Link for the launch (livestream, product page, ...)"),
      ticketPrice: z.number().min(0).max(1000).optional().describe("Ticket price in USD for a paid event (payments are simulated). Omit or 0 for a free RSVP event."),
      capacity: z.number().int().min(1).max(100000).optional().describe("Maximum attendees (RSVPs + tickets). Omit for unlimited."),
      room_slug: roomSlug,
    },
    handler: async ({ user, origin }, a) => {
      const launch = await scheduleLaunch(
        user,
        {
          title: a.title,
          description: a.description ?? "",
          startsAt: a.starts_at,
          durationMinutes: a.duration_minutes ?? 120,
          url: a.url ?? null,
          ticketPrice: a.ticketPrice ?? null,
          capacity: a.capacity ?? null,
        },
        str(a.room_slug),
      );
      return {
        ok: true,
        launch,
        room: `${origin}/p/${launch.roomSlug}`,
        calendar: `${origin}/api/launches/${launch.id}/ics`,
        message: `Scheduled "${launch.title}" for ${launch.startsAt}${launch.ticketPriceCents ? ` with simulated tickets at $${(launch.ticketPriceCents / 100).toFixed(2)}` : " (free RSVP)"}${launch.capacity ? `, capacity ${launch.capacity}` : ""}. A countdown is now above ${launch.roomName}'s room and followers were notified.`,
      };
    },
  },
  {
    name: "post_update",
    description:
      "Post an update, launch note or milestone to your room's followers. It appears in your profile's Updates tab and in followers' notification bells.",
    inputShape: {
      title: z.string().min(1).max(100).describe("Headline, e.g. 'We just hit 1,000 users'"),
      body: z.string().max(1000).optional().describe("Details (max 1000 chars)"),
      kind: z.enum(["update", "launch", "milestone"]).optional().describe("Default 'update'"),
      url: z.string().url().optional(),
      room_slug: roomSlug,
    },
    handler: async ({ user }, a) => {
      const update = await postUpdate(user, { title: a.title, body: a.body ?? "", kind: a.kind ?? "update", url: a.url ?? null }, str(a.room_slug));
      return { ok: true, update, message: `Posted "${update.title}" to ${update.roomName}'s followers.` };
    },
  },
  {
    name: "list_my_launches",
    description: "List your room's launches (upcoming, live and past), recent updates and follower count.",
    inputShape: { room_slug: roomSlug },
    handler: async ({ user }, a) => {
      const slug = str(a.room_slug);
      const data = slug ? await managedRoomData(user, slug) : await myLaunches(user);
      const now = Date.now();
      return {
        room: data.room,
        followerCount: data.followerCount,
        launches: data.launches.map((l) => {
          const s = Date.parse(l.startsAt);
          const status = now < s ? "upcoming" : now < s + l.durationMinutes * 60_000 ? "live" : "ended";
          return { ...l, status };
        }),
        updates: data.updates.slice(0, 10),
        ...(data.room ? {} : { hint: data.isAdmin ? "You don't own a live room; pass room_slug to inspect another room." : "You don't have a live room yet." }),
      };
    },
  },
  {
    name: "edit_launch",
    description: "Edit or reschedule one of your launches (title, description, starts_at, duration_minutes, url).",
    inputShape: {
      launch_id: z.string().describe("Launch id from list_my_launches"),
      title: z.string().min(1).max(80).optional(),
      starts_at: z.string().optional().describe("New ISO 8601 start time"),
      description: z.string().max(600).optional(),
      duration_minutes: z.number().int().min(15).max(720).optional(),
      url: z.string().url().optional(),
      ticketPrice: z.number().min(0).max(1000).optional().describe("New ticket price in USD (0 = free RSVP)"),
      capacity: z.number().int().min(1).max(100000).optional(),
    },
    handler: async ({ user }, a) => {
      const patch: Record<string, unknown> = {};
      if (a.ticketPrice !== undefined) patch.ticketPrice = a.ticketPrice;
      if (a.capacity !== undefined) patch.capacity = a.capacity;
      if (a.title !== undefined) patch.title = a.title;
      if (a.starts_at !== undefined) patch.startsAt = a.starts_at;
      if (a.description !== undefined) patch.description = a.description;
      if (a.duration_minutes !== undefined) patch.durationMinutes = a.duration_minutes;
      if (a.url !== undefined) patch.url = a.url;
      return { ok: true, launch: await editLaunch(user, String(a.launch_id), patch) };
    },
  },
  {
    name: "cancel_launch",
    description: "Cancel one of your scheduled launches.",
    inputShape: { launch_id: z.string().describe("Launch id from list_my_launches") },
    handler: async ({ user }, a) => {
      await cancelLaunch(user, String(a.launch_id));
      return { ok: true, cancelled: a.launch_id };
    },
  },
];
