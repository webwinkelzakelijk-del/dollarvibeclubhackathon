import "server-only";
import { z } from "zod";
import type { McpToolExtension } from "../types";
import { HttpError } from "@/lib/auth";
import { HoursSchema, LINK_KINDS, LinkSchema, DownloadRefSchema } from "@/lib/profile";
import { getRoomByOwner } from "@/lib/rooms";
import { addLink, getExtras, removeLink, reorderLinks, saveProfileDraft, setDownloads, setHours, setLinks } from "@/features/agents/server/extras";
import { fileLimitsFor, listFiles, removeFile, updateFileMeta, uploadFile } from "@/features/agents/server/files";
import { forgetDownload } from "@/features/agents/server/extras";
import { guessLinkKind } from "@/features/agents/shared";
import { createShare } from "@/features/agents/server/live";
import { listGuestbook, setGuestbookHidden } from "@/features/community/server/guestbook";
import { liveRoomBySlug } from "@/features/community/server/util";
import { deleteUpdate } from "@/features/launches/server";

/**
 * MCP tools contributed by: F-4 agents-live — owner links & socials, opening hours, downloadable files,
 * guestbook moderation, update deletion and the live-build share link. Every write is scoped to the
 * linked account's own room. Links / hours / downloads edit a private WORKING COPY; save_profile_draft
 * turns it into a private room draft that an admin approves (the brief's draft/approval rule).
 * The same tools run over REST at POST /api/v1/tools/<name> (API key).
 */

const NOTE = "Changes land in a private working copy: call save_profile_draft (then submit_for_review) to send them for approval. Visitors see them after an admin approves.";

function extrasOut(e: Awaited<ReturnType<typeof getExtras>>, origin: string) {
  return {
    links: e.links.map((l, i) => ({ index: i, ...l })),
    hours: e.hours,
    downloads: e.downloads,
    unsavedChanges: e.dirty,
    baseVersion: e.baseVersionId ? { id: e.baseVersionId, status: e.baseStatus } : null,
    live: { links: e.live.links.length, downloads: e.live.downloads.length, hours: !!e.live.hours },
    dashboard: `${origin}/dashboard/links`,
    note: NOTE,
  };
}

async function myLiveRoom(userId: string) {
  const room = await getRoomByOwner(userId);
  if (!room || room.gridX === null || !room.approvedVersionId) throw new HttpError(409, "Your room isn't live on the map yet; the guestbook opens once an admin approves it.");
  return liveRoomBySlug(room.slug);
}

const LinkIn = z.object({
  kind: z.enum(LINK_KINDS).optional().describe("Icon/type; omitted = guessed from the URL"),
  label: z.string().min(1).max(40).optional().describe("Button text; omitted = the platform name"),
  url: z.string().min(3).max(2000).describe("https://... (or mailto:you@example.com for kind email)"),
});

function normLink(l: z.infer<typeof LinkIn>) {
  const kind = l.kind ?? guessLinkKind(l.url);
  const label = l.label ?? (kind === "website" ? (/^https?:\/\/(?:www\.)?([^/?#]+)/i.exec(l.url)?.[1] ?? "Website") : kind === "custom" ? "Link" : kind.charAt(0).toUpperCase() + kind.slice(1));
  return LinkSchema.parse({ kind, label, url: l.url.trim() });
}

export const tools: McpToolExtension[] = [
  {
    name: "get_profile_extras",
    description: "Get the owner's links & socials (with indexes), opening hours and Downloads list (working copy), what is live now, plus their uploaded files and plan limits. Start here before editing links, hours or downloads.",
    inputShape: {},
    handler: async ({ user, origin }) => {
      const [e, files, limits] = await Promise.all([getExtras(user), listFiles(user, origin), fileLimitsFor(user)]);
      return { ...extrasOut(e, origin), files, fileLimits: limits };
    },
  },
  {
    name: "set_links",
    description:
      "Replace the owner's social profiles, websites and custom links (max 16, in display order). They show on the profile and as clickable objects in the room. kinds: " +
      LINK_KINDS.join(", ") +
      ". Ask the owner for their real handles; never guess URLs. " +
      NOTE,
    inputShape: { links: z.array(LinkIn).max(16).describe("The full ordered list") },
    handler: async ({ user, origin }, a) => extrasOut(await setLinks(user, (a.links as z.infer<typeof LinkIn>[]).map(normLink)), origin),
  },
  {
    name: "add_link",
    description: "Add one social profile / website / custom link (kind is guessed from the URL when omitted, e.g. instagram.com -> instagram). position = 0-based index (default: last). " + NOTE,
    inputShape: { ...LinkIn.shape, position: z.number().int().min(0).max(15).optional() },
    handler: async ({ user, origin }, a) => extrasOut(await addLink(user, normLink(a as z.infer<typeof LinkIn>), a.position as number | undefined), origin),
  },
  {
    name: "remove_link",
    description: "Remove the link at an index (see get_profile_extras). " + NOTE,
    inputShape: { index: z.number().int().min(0).max(15) },
    handler: async ({ user, origin }, a) => extrasOut(await removeLink(user, a.index as number), origin),
  },
  {
    name: "reorder_links",
    description: "Reorder the links: order = the current indexes in their new order, e.g. [2,0,1]. " + NOTE,
    inputShape: { order: z.array(z.number().int().min(0).max(15)).max(16) },
    handler: async ({ user, origin }, a) => extrasOut(await reorderLinks(user, a.order as number[]), origin),
  },
  {
    name: "set_opening_hours",
    description:
      "Set weekly opening hours shown on the profile (and an OPEN / CLOSED light in the room). days: { mon: [{open:'09:00', close:'17:30'}], ..., sun: [] } (empty or missing day = closed, up to 3 slots per day, 24 h HH:MM). timezone = IANA, e.g. Europe/Amsterdam. Pass clear=true to remove the hours. " +
      NOTE,
    inputShape: { ...HoursSchema.shape, clear: z.boolean().optional() },
    handler: async ({ user, origin }, a) => {
      const { clear, ...hours } = a as Record<string, unknown>;
      return extrasOut(await setHours(user, clear ? null : HoursSchema.parse(hours)), origin);
    },
  },
  {
    name: "upload_file",
    description:
      "Upload a downloadable file for visitors (brochure, menu, press kit, price list). base64 content; allowed: PDF (no scripts), PNG/JPEG/WebP/GIF, ZIP (no programs, no nested archives, zip-bomb checked), .docx/.xlsx/.pptx (no macros), OpenDocument, .txt/.csv/.md. Size + count limits depend on the plan (get_profile_extras -> fileLimits). The type is detected from the bytes, not the name. Returns a file id; put it on the Downloads shelf with set_downloads, then save_profile_draft.",
    inputShape: {
      filename: z.string().min(1).max(120).describe("Original name, e.g. 'menu-winter-2026.pdf'"),
      contentBase64: z.string().min(8).max(28_000_000).describe("The file as base64 (no data: prefix needed)"),
      title: z.string().max(60).optional().describe("Shown to visitors, e.g. 'Winter menu'"),
      description: z.string().max(140).optional(),
      addToDownloads: z.boolean().optional().describe("Also append it to the Downloads list (working copy). Default true."),
    },
    handler: async ({ user, origin }, a) => {
      const b64 = String(a.contentBase64).replace(/^data:[^,]*,/, "").replace(/\s+/g, "");
      const bytes = Buffer.from(b64, "base64");
      if (!bytes.length) throw new HttpError(400, "contentBase64 is empty or not base64.");
      const file = await uploadFile(user, { bytes, filename: String(a.filename), title: a.title as string | undefined, description: a.description as string | undefined }, origin);
      let downloads;
      if (a.addToDownloads !== false) {
        const e = await getExtras(user);
        if (!e.downloads.some((d) => d.id === file.id)) downloads = (await setDownloads(user, [...e.downloads, { id: file.id, title: file.title, ...(file.description ? { description: file.description } : {}) }])).downloads;
      }
      return { file, downloads, note: `Uploaded (${file.kind}, ${file.size} bytes, download url ${file.url}: private until an approved version lists it). ${NOTE}` };
    },
  },
  {
    name: "list_files",
    description: "List the owner's uploaded files with ids, sizes, kinds and per-file download counts.",
    inputShape: {},
    handler: async ({ user, origin }) => ({ files: await listFiles(user, origin), limits: await fileLimitsFor(user) }),
  },
  {
    name: "update_file",
    description: "Rename a file's visitor-facing title / description.",
    inputShape: { id: z.string().regex(/^file_[0-9a-z]{16}$/), title: z.string().max(60).optional(), description: z.string().max(140).nullable().optional() },
    handler: async ({ user, origin }, a) => ({ file: await updateFileMeta(user, a.id as string, { title: a.title as string | undefined, description: a.description as string | null | undefined }, origin) }),
  },
  {
    name: "remove_file",
    description: "Delete an uploaded file. Takes effect immediately everywhere (also on the live profile); it is dropped from the working Downloads list too.",
    inputShape: { id: z.string().regex(/^file_[0-9a-z]{16}$/) },
    handler: async ({ user }, a) => {
      await removeFile(user, a.id as string);
      await forgetDownload(user, a.id as string);
      return { removed: a.id, note: "Removed. If the approved profile listed it, its download link now returns 404; save_profile_draft to tidy the list." };
    },
  },
  {
    name: "set_downloads",
    description: "Set the Downloads shelf (ordered): [{ id: 'file_...', title, description? }] from uploaded files (max 50). " + NOTE,
    inputShape: { files: z.array(DownloadRefSchema).max(50) },
    handler: async ({ user, origin }, a) => extrasOut(await setDownloads(user, a.files), origin),
  },
  {
    name: "save_profile_draft",
    description:
      "Save the links, opening hours and Downloads working copy as a new PRIVATE draft of the room (same art and mainframe). Set submit=true only after the owner agreed, to send it straight to admin review. Returns the version id.",
    inputShape: { submit: z.boolean().optional() },
    handler: async ({ user }, a) => saveProfileDraft(user, { submit: a.submit === true, source: "mcp" }),
  },
  {
    name: "moderate_guestbook",
    description:
      "Moderate YOUR room's guestbook: action 'list' returns entries with ids (including hidden ones); 'hide' hides an entry from visitors (spam, abuse); 'restore' shows it again. Use it only on the owner's instruction or for clear spam/abuse.",
    inputShape: { action: z.enum(["list", "hide", "restore"]), id: z.string().max(60).optional().describe("Entry id for hide/restore"), limit: z.number().int().min(1).max(60).optional() },
    handler: async ({ user }, a) => {
      const room = await myLiveRoom(user.id);
      if (a.action === "list") {
        const r = await listGuestbook(room, user, Number(a.limit) || 30);
        return { count: r.count, entries: r.entries.map((e) => ({ id: e.id, name: e.name, message: e.message, at: e.createdAt, hidden: e.hidden })) };
      }
      if (!a.id) throw new HttpError(400, "id is required for hide/restore (use action 'list' to see ids).");
      await setGuestbookHidden(room, user, a.id as string, a.action === "hide");
      return { ok: true, id: a.id, hidden: a.action === "hide" };
    },
  },
  {
    name: "delete_update",
    description: "Delete one of the room's posted updates (ids from list_my_launches -> updates).",
    inputShape: { id: z.string().min(1).max(60) },
    handler: async ({ user }, a) => {
      await deleteUpdate(user, a.id as string);
      return { ok: true, deleted: a.id };
    },
  },
  {
    name: "get_live_build_link",
    description:
      "The owner can watch you build in real time: every tool call you make appears in their Live build view (dashboard -> Live build, and as a hologram on their plot in the world). This returns that URL, plus (share=true, only if the owner asks) a private 24-hour link they can send to someone else to watch along. Drafts stay private; visitors of the world never see them.",
    inputShape: { share: z.boolean().optional() },
    handler: async ({ user, origin }, a) => {
      const out: Record<string, unknown> = { ownerView: `${origin}/dashboard/agent-live`, world: `${origin}/?live=1` };
      if (a.share) {
        const s = await createShare(user);
        out.shareLink = `${origin}/watch-build/${s.token}`;
        out.expiresAt = s.expiresAt;
        out.note = "Anyone with this link can watch the build log and the draft preview until it expires; minting a new link revokes the old one (dashboard -> Live build -> Stop sharing).";
      }
      return out;
    },
  },
];
