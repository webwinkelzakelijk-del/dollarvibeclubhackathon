import "server-only";
import { z } from "zod";
import type { McpToolExtension } from "../types";
import { createPoll, closeMyPoll, getRoomPoll } from "@/features/community/server/polls";
import { getRoomByOwner } from "@/lib/rooms";
import { getSupporters, thankDonation } from "@/features/community/server/coins";
import { listGuestbook } from "@/features/community/server/guestbook";
import { liveRoomBySlug } from "@/features/community/server/util";
import { POLL_OPTION_MAX, POLL_OPTIONS_MAX, POLL_OPTIONS_MIN, POLL_QUESTION_MAX } from "@/features/community/shared";
import { getDb, schema } from "@/db";
import { eq } from "drizzle-orm";

async function myLiveRoomSlug(userId: string): Promise<string> {
  const room = await getRoomByOwner(userId);
  if (!room || room.gridX === null) throw new Error("Your room isn't live on the map yet — community features open once an admin approves it.");
  return room.slug;
}

/** MCP tools contributed by: Lane J - guestbook, coin donations + supporter wall, visitor poll, live room chat. Lane A's MCP server registers these. */
export const tools: McpToolExtension[] = [
  {
    name: "create_poll",
    description:
      "Ask the visitors of YOUR room a question: creates a visitor poll (2–5 options) shown in the room profile's Poll tab with live animated results. Replaces your room's current open poll.",
    inputShape: {
      question: z.string().min(1).max(POLL_QUESTION_MAX).describe("The question, e.g. 'Which feature should I build next?'"),
      options: z.array(z.string().min(1).max(POLL_OPTION_MAX)).min(POLL_OPTIONS_MIN).max(POLL_OPTIONS_MAX).describe("2–5 answer options"),
    },
    handler: async ({ user, origin }, args) => {
      const { poll, roomSlug } = await createPoll(user, args.question, args.options);
      return { ok: true, poll, viewAt: `${origin}/p/${roomSlug}?tab=poll`, manageAt: `${origin}/dashboard/poll` };
    },
  },
  {
    name: "get_poll_results",
    description: "Current results of the visitor poll in YOUR room (vote counts per option).",
    inputShape: {},
    handler: async ({ user }) => {
      const room = await getRoomByOwner(user.id);
      if (!room) throw new Error("You don't have a room yet.");
      const d = await getRoomPoll(room.id, null);
      if (!d.poll) return { poll: null, message: "No poll yet — use create_poll." };
      return { question: d.poll.question, status: d.poll.status, total: d.total, results: d.poll.options.map((o, i) => ({ option: o, votes: d.counts[i] })) };
    },
  },
  {
    name: "close_poll",
    description: "Close the open visitor poll in YOUR room (results stay visible).",
    inputShape: {},
    handler: async ({ user }) => {
      await closeMyPoll(user);
      return { ok: true };
    },
  },
  {
    name: "read_guestbook",
    description: "Read the latest guestbook signatures visitors left in YOUR room.",
    inputShape: { limit: z.number().int().min(1).max(60).optional().describe("How many entries (default 20)") },
    handler: async ({ user }, args) => {
      const room = await liveRoomBySlug(await myLiveRoomSlug(user.id));
      const r = await listGuestbook(room, user, Number(args.limit) || 20);
      return { count: r.count, entries: r.entries.map((e) => ({ name: e.name, message: e.message, at: e.createdAt, hidden: e.hidden })) };
    },
  },
  {
    name: "list_supporters",
    description: "See who supported YOUR room with simulated tips (no real money): totals, top supporters and recent notes with donation ids (use thank_supporter to reply).",
    inputShape: {},
    handler: async ({ user }) => {
      const room = await liveRoomBySlug(await myLiveRoomSlug(user.id));
      const s = await getSupporters(room, user);
      return { simulated: true, total: s.total, count: s.count, top: s.top, recent: s.recent };
    },
  },
  {
    name: "thank_supporter",
    description: "Reply a thank-you to a donation in YOUR room. It appears on the supporter wall and the donor gets a notification.",
    inputShape: {
      donationId: z.string().min(1).describe("Donation id from list_supporters"),
      message: z.string().min(1).max(200).describe("Your thank-you message"),
    },
    handler: async ({ user }, args) => {
      const db = await getDb();
      const [d] = await db.select({ ownerId: schema.rooms.ownerId }).from(schema.rooms).where(eq(schema.rooms.ownerId, user.id)).limit(1);
      if (!d) throw new Error("You don't have a room yet.");
      const donation = await thankDonation(user, String(args.donationId), args.message);
      return { ok: true, donation };
    },
  },
];
