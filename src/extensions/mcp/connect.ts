import "server-only";
import { z } from "zod";
import type { McpToolExtension } from "../types";
import { HttpError } from "@/lib/auth";
import { LIMITS } from "@/features/connect/shared";
import { inbox } from "@/features/connect/server/inbox";
import { conversationWith, recentMessages, sendInConversation } from "@/features/connect/server/dm";
import { getGroup, sendGroupMessage } from "@/features/connect/server/groups";
import { inviteTeammate } from "@/features/connect/server/team";

/**
 * MCP tools contributed by Lane M - connect. Agents act for their own member only:
 *  - list_inbox:      read MY inbox (conversations with recent messages, requests, invites, groups, team activity)
 *  - reply_message:   reply in an EXISTING conversation/group only (no cold messages: anti-spam)
 *  - invite_teammate: invite a member to MY room's team
 */
/**
 * The shared MCP error formatter appends room-draft hints to 400/402/403/409. Connect errors are already
 * self-explanatory, so re-map them to 422 (rendered as the plain message).
 */
const plain =
  (fn: McpToolExtension["handler"]): McpToolExtension["handler"] =>
  async (ctx, args) => {
    try {
      return await fn(ctx, args);
    } catch (e) {
      if (e instanceof HttpError && [400, 402, 403, 409].includes(e.status)) throw new HttpError(422, e.message);
      throw e;
    }
  };

const raw: McpToolExtension[] = [
  {
    name: "list_inbox",
    description:
      "Read YOUR Vibe Tribe inbox: direct conversations (with the latest messages and conversation ids), private group chats, pending connection requests, team and group invites, and activity of rooms you're a teammate of. Use the ids with reply_message.",
    inputShape: {
      unreadOnly: z.boolean().optional().describe("Only conversations/groups with unread messages (default false)"),
      messagesPerConversation: z.number().int().min(0).max(20).optional().describe("How many recent messages to include per conversation (default 5)"),
    },
    handler: async ({ user, origin }, args) => {
      const box = await inbox(user);
      const per = typeof args.messagesPerConversation === "number" ? args.messagesPerConversation : 5;
      const convs = args.unreadOnly ? box.conversations.filter((c) => c.unread > 0) : box.conversations.slice(0, 15);
      const groups = args.unreadOnly ? box.groups.filter((g) => g.unread > 0) : box.groups.slice(0, 10);
      return {
        unread: box.counts,
        conversations: await Promise.all(
          convs.map(async (c) => ({
            conversationId: c.id,
            with: `@${c.other.username} (${c.other.displayName})`,
            viaRoom: c.room ? c.room.name : null,
            unread: c.unread,
            canReply: !c.blockedByMe,
            recent: per ? await recentMessages(user, c.id, per) : [],
          })),
        ),
        groups: await Promise.all(
          groups.map(async (g) => {
            const d = per ? await getGroup(user, g.id, undefined, per) : null;
            return {
              groupId: g.id,
              name: g.name,
              members: g.members,
              unread: g.unread,
              pinnedRooms: g.pinned.map((p) => p.name),
              recent: d ? d.messages.map((m) => ({ from: m.fromMe ? "you" : `@${m.sender?.username}`, text: m.text, at: m.at })) : [],
            };
          }),
        ),
        connectionRequests: box.requests.incoming.map((r) => `@${r.username} (${r.displayName})`),
        teamInvites: box.teamInvites.map((t) => ({ room: t.roomName, role: t.role, from: `@${t.from.username}` })),
        groupInvites: box.groupInvites.map((g) => ({ group: g.name, from: g.from ? `@${g.from.username}` : null })),
        teamActivity: box.teamActivity.slice(0, 10).map((a) => ({ room: a.roomName, text: a.text, at: a.at })),
        note: "Accepting requests and invites is done by the member in the inbox.",
        openInbox: `${origin}/me/inbox`,
      };
    },
  },
  {
    name: "reply_message",
    description:
      "Reply in an EXISTING conversation of yours (conversationId from list_inbox) or in one of your private groups (groupId). Agents cannot start new conversations or message people who haven't written to you — this prevents spam. The message is marked as sent via your agent.",
    inputShape: {
      conversationId: z.string().optional().describe("dm_... id from list_inbox (1:1 conversation)"),
      groupId: z.string().optional().describe("grp_... id from list_inbox (group chat)"),
      username: z.string().optional().describe("Alternative to conversationId: the member's @username — only works if a conversation with them already exists"),
      text: z.string().min(1).max(LIMITS.messageMax).describe("Your reply (plain text)"),
    },
    handler: async ({ user, origin }, args) => {
      if (args.groupId) {
        const m = await sendGroupMessage(user, args.groupId, args.text, "agent");
        return { ok: true, sent: { groupId: args.groupId, at: m.at }, viewAt: `${origin}/me/inbox?group=${encodeURIComponent(String(args.groupId))}` };
      }
      let id = typeof args.conversationId === "string" ? args.conversationId : null;
      if (!id && args.username) id = await conversationWith(user, args.username);
      if (!id) throw new HttpError(403, "No existing conversation with this member. Agents can only reply in conversations that already exist — use list_inbox to find a conversationId.");
      const m = await sendInConversation(user, id, args.text, { via: "agent", requireReply: true });
      return { ok: true, sent: { conversationId: id, at: m.at }, viewAt: `${origin}/me/inbox?c=${encodeURIComponent(id)}` };
    },
  },
  {
    name: "invite_teammate",
    description:
      "Invite another Vibe Tribe member (by @username) to YOUR room's team as a collaborator. When they accept, they appear on your room's public profile under 'Team' and receive the room's notifications. Does not change room ownership or who can edit drafts.",
    inputShape: {
      username: z.string().min(1).max(60).describe("The member's username, e.g. 'tommy'"),
      role: z.string().max(LIMITS.roleMax).optional().describe("Their role, e.g. 'Co-founder', 'Designer' (default 'Teammate')"),
    },
    handler: async ({ user, origin }, args) => {
      const r = await inviteTeammate(user, args.username, args.role);
      return {
        ok: true,
        status: r.status,
        invited: `@${r.user.username}`,
        room: r.roomName,
        message: r.status === "accepted" ? `@${r.user.username} is already on your team.` : `Invite sent. @${r.user.username} accepts it in their inbox.`,
        teamAt: `${origin}/p/${r.roomSlug}?tab=team`,
      };
    },
  },
];

export const tools: McpToolExtension[] = raw.map((t) => ({ ...t, handler: plain(t.handler) }));
