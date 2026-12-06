import "server-only";
import { EventEmitter } from "node:events";
import { and, desc, eq, gt, lt } from "drizzle-orm";
import { getDb } from "@/db";
import { agentBuildSteps, type AgentBuildStep, type BuildStepKind, type BuildStepSource } from "@/db/schema-agents";

/**
 * F-4 LIVE BUILD: every write an agent makes through MCP or the REST API becomes a step in the owner's
 * build log ("Agent set the sign to ..."). Steps are PRIVATE (owner, admins, and whoever holds an
 * owner-minted share link): they never go to the public world SSE. Live delivery = an in-process
 * emitter for instant push + a cheap indexed poll in the SSE route (works across instances / cold starts).
 */

const g = globalThis as unknown as { __vtAgentBus?: EventEmitter };
export const stepBus: EventEmitter = (g.__vtAgentBus ??= new EventEmitter().setMaxListeners(2000));

export type StepDTO = { id: number; tool: string; kind: BuildStepKind; source: BuildStepSource; ok: boolean; summary: string; data: Record<string, unknown>; at: string };

export const toStepDTO = (s: AgentBuildStep): StepDTO => ({ id: s.id, tool: s.tool, kind: s.kind, source: s.source, ok: s.ok, summary: s.summary, data: s.data, at: s.createdAt.toISOString() });

/** Tools that only read: they are not logged (the log is the story of the build, not of every lookup). */
const READ_ONLY = /^(get_|list_|read_|search_|find_|tribe_passport|preview_room$|import_brand$)/;

type Args = Record<string, unknown>;
const s = (v: unknown, max = 60) => (typeof v === "string" ? (v.length > max ? v.slice(0, max - 1) + "…" : v) : "");
const obj = (v: unknown): Args => (v && typeof v === "object" && !Array.isArray(v) ? (v as Args) : {});

/** One readable sentence + kind per tool. Unknown tools fall back to "Agent used <tool>". */
export function describe(tool: string, args: Args, result?: unknown): { kind: BuildStepKind; summary: string; data: Args } {
  const p = obj(args.profile);
  const brand = obj(p.brand);
  const res = obj(result);
  const data: Args = {};
  const vid = typeof res.versionId === "string" ? res.versionId : typeof args.versionId === "string" ? args.versionId : undefined;
  if (vid) data.versionId = vid;
  switch (tool) {
    case "create_room_from_kit": {
      const kit = s(args.kit) || "auto";
      if (brand.primary) data.colours = [brand.primary, brand.accent].filter(Boolean);
      data.kit = kit;
      data.name = s(p.name);
      return { kind: "kit", summary: `Agent ${args.dryRun ? "tried" : "built"} the "${kit}" kit for ${s(p.name) || "the room"}${brand.primary ? ` in ${brand.primary}${brand.accent ? ` / ${brand.accent}` : ""}` : ""}`, data };
    }
    case "api_create_draft": {
      if (typeof args.kit === "string" || (!args.svg && !args.pngBase64)) return describe("create_room_from_kit", args, result);
      if (args.pngBase64) return describe("upload_png", args, result);
      return describe("create_room_draft", args, result);
    }
    case "create_room_draft":
      data.name = s(p.name);
      return { kind: "art", summary: `Agent drew a custom room for ${s(p.name) || "the brand"} and saved it as a private draft`, data };
    case "upload_png":
      return { kind: "art", summary: "Agent uploaded transparent PNG room art", data };
    case "submit_for_review":
      return { kind: "review", summary: "Agent submitted the room for admin review", data };
    case "simulate_listing_payment":
      return { kind: "other", summary: "Owner agreed: simulated $10 listing fee recorded", data };
    case "design_building": {
      const b = obj(args.building ?? args);
      const sign = s(b.signText);
      if (sign) data.sign = sign;
      return { kind: "brand", summary: sign ? `Agent set the sign to "${sign}"` : `Agent designed the building${b.style ? ` (${s(b.style)}, ${b.floors ?? "?"} floors)` : ""}`, data };
    }
    case "place_object":
      return { kind: "space", summary: `Agent placed ${s(args.label) ? `"${s(args.label)}" (${s(args.asset)})` : `a ${s(args.asset)}`} on the ${s(args.anchor) || "plot"}`, data: { asset: args.asset } };
    case "update_object":
      return { kind: "space", summary: `Agent moved / restyled object ${s(args.id)}`, data };
    case "remove_object":
      return { kind: "space", summary: `Agent removed object ${s(args.id)}`, data };
    case "set_screen":
      return { kind: "space", summary: `Agent set the ${s(args.slot) || "screen"}${s(args.title) ? ` to "${s(args.title)}"` : ""}`, data };
    case "upload_space_media":
      return { kind: "art", summary: `Agent uploaded ${s(args.kind) === "model" ? "a 3D model" : "an image"} for the space`, data };
    case "add_hotspot":
      return { kind: "space", summary: `Agent added a hotspot "${s(args.label)}"`, data };
    case "set_ambient":
      return { kind: "brand", summary: `Agent set the atmosphere${s(args.effect) ? ` (${s(args.effect)})` : ""}`, data };
    case "apply_space_preset":
      return { kind: "space", summary: `Agent applied the "${s(args.preset ?? args.id)}" space preset`, data };
    case "save_space_draft":
      return { kind: "room", summary: "Agent saved the space as a private draft", data };
    /* R-2 brand space (room-custom) tools */
    case "set_brand_space":
      return { kind: "space", summary: `Agent set the brand space${s(obj(args.spec).template) ? ` (template ${s(obj(args.spec).template)})` : ""}`, data };
    case "add_room_item":
      return { kind: "space", summary: `Agent added ${s(obj(args.item).title ?? args.title) ? `"${s(obj(args.item).title ?? args.title)}"` : `a ${s(obj(args.item).kind ?? args.kind) || "item"}`} to the room`, data };
    case "update_room_item":
      return { kind: "space", summary: `Agent updated room item ${s(args.id)}`, data };
    case "remove_room_item":
      return { kind: "space", summary: `Agent removed room item ${s(args.id)}`, data };
    case "apply_room_preset":
      return { kind: "space", summary: `Agent applied the "${s(args.preset)}" room template`, data };
    case "set_links":
    case "add_link":
    case "remove_link":
    case "reorder_links": {
      if (tool === "add_link") return { kind: "links", summary: `Agent added a ${s(args.kind) || "link"}: ${s(args.label) || s(args.url)}`, data };
      if (tool === "remove_link") return { kind: "links", summary: `Agent removed a link`, data };
      const n = Array.isArray(args.links) ? args.links.length : Array.isArray(args.order) ? args.order.length : 0;
      return { kind: "links", summary: tool === "set_links" ? `Agent set ${n} social & website links` : "Agent reordered the links", data };
    }
    case "set_opening_hours":
      return { kind: "profile", summary: "Agent set the opening hours", data };
    case "upload_file":
      return { kind: "files", summary: `Agent uploaded "${s(args.title) || s(args.filename)}" for download`, data };
    case "remove_file":
      return { kind: "files", summary: "Agent removed a downloadable file", data };
    case "set_downloads":
      return { kind: "files", summary: `Agent put ${Array.isArray(args.files) ? args.files.length : 0} files on the Downloads shelf`, data };
    case "update_profile":
      return { kind: "profile", summary: `Agent updated the profile (${Object.keys(obj(args.patch ?? args)).slice(0, 4).join(", ") || "fields"})`, data };
    case "save_profile_draft":
      return { kind: "room", summary: "Agent saved links, hours and downloads as a private draft", data };
    case "schedule_launch":
      return { kind: "launch", summary: `Agent scheduled a launch: ${s(args.title)}`, data };
    case "edit_launch":
      return { kind: "launch", summary: "Agent updated a launch", data };
    case "cancel_launch":
      return { kind: "launch", summary: "Agent cancelled a launch", data };
    case "post_update":
      return { kind: "post", summary: `Agent posted an update${s(args.title) ? `: ${s(args.title)}` : ""}`, data };
    case "delete_update":
      return { kind: "post", summary: "Agent deleted an update", data };
    case "create_poll":
      return { kind: "poll", summary: `Agent opened a poll: ${s(args.question, 80)}`, data };
    case "close_poll":
      return { kind: "poll", summary: "Agent closed the poll", data };
    case "moderate_guestbook":
      return { kind: "guestbook", summary: `Agent ${s(args.action) === "restore" ? "restored" : "hid"} a guestbook entry`, data };
    default:
      return { kind: "other", summary: `Agent used ${tool.replace(/_/g, " ")}`, data };
  }
}

export function isLoggable(tool: string): boolean {
  return !READ_ONLY.test(tool);
}

/** Record one step (never throws: logging must not break a tool call). */
export async function recordStep(ownerId: string, source: BuildStepSource, tool: string, args: Args, result: unknown, ok = true): Promise<void> {
  if (!isLoggable(tool)) return;
  try {
    const d = describe(tool, args ?? {}, result);
    const summary = ok ? d.summary : `${d.summary.replace(/^Agent /, "Agent tried: ")} — failed`;
    const db = await getDb();
    const [row] = await db.insert(agentBuildSteps).values({ ownerId, source, tool, kind: d.kind, ok, summary: summary.slice(0, 240), data: d.data }).returning();
    stepBus.emit(`steps:${ownerId}`, toStepDTO(row));
    // keep the log bounded (~400 per owner)
    if (row.id % 50 === 0) await db.delete(agentBuildSteps).where(and(eq(agentBuildSteps.ownerId, ownerId), lt(agentBuildSteps.id, row.id - 2000)));
  } catch (e) {
    console.error("[agents] could not record build step", e);
  }
}

export async function listSteps(ownerId: string, afterId = 0, limit = 80): Promise<StepDTO[]> {
  const db = await getDb();
  if (afterId > 0) {
    const rows = await db.select().from(agentBuildSteps).where(and(eq(agentBuildSteps.ownerId, ownerId), gt(agentBuildSteps.id, afterId))).orderBy(agentBuildSteps.id).limit(limit);
    return rows.map(toStepDTO);
  }
  const rows = await db.select().from(agentBuildSteps).where(eq(agentBuildSteps.ownerId, ownerId)).orderBy(desc(agentBuildSteps.id)).limit(limit);
  return rows.reverse().map(toStepDTO);
}

/** Pull a versionId out of an MCP text result ("versionId ver_...") so the live view can repaint. */
export function versionIdFromText(t: string): string | undefined {
  return /\b(ver_[0-9a-z]{16})\b/.exec(t)?.[1];
}

/**
 * REST call -> tool name for the build log ("-" = do not log). /api/v1/tools/<name> logs itself.
 * Body-dependent names (kit vs svg vs png) are resolved in describe() via the args.
 */
export function apiToolName(method: string, path: string): string | null {
  const p = path.replace(/\/+$/, "");
  if (/^\/api\/v1\/tools\//.test(p)) return "-";
  if (/^\/api\/v1\/(preview|brand-import|kits)/.test(p)) return "-";
  if (method === "POST" && p === "/api/v1/drafts") return "api_create_draft";
  if (method === "POST" && /^\/api\/v1\/drafts\/[^/]+\/submit$/.test(p)) return "submit_for_review";
  if (/^\/api\/v1\/files/.test(p)) return method === "DELETE" ? "remove_file" : method === "PATCH" ? "update_file" : "upload_file";
  if (p === "/api/v1/links") return "set_links";
  if (p === "/api/v1/hours") return "set_opening_hours";
  if (p === "/api/v1/downloads") return "set_downloads";
  if (p === "/api/v1/profile/save") return "save_profile_draft";
  return `api_${method.toLowerCase()}_${p.replace(/^\/api\/v1\//, "").replace(/[^a-z0-9]+/gi, "_")}`.slice(0, 60);
}
