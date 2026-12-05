import "server-only";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { RoomVersion, User } from "@/db/schema";
import { HttpError } from "@/lib/auth";
import { BrandSchema, MainframeSchema, ProfileSchema } from "@/lib/profile";
import { ART_RULES, FLOOR, FLOOR_POLYGON, PALETTE, PLAZA_CELLS, ROOM_CANVAS, SLAB_HEIGHT } from "@/lib/room-template";
import { getRoomByOwner, getVersionForViewer, listLiveRooms, listVersionsForOwner, openSlots } from "@/lib/rooms";
import { EXAMPLE_BRAND, EXAMPLE_ROOM, ISO_HELPER } from "./example-room";
import { listKits } from "@/lib/room-kits";

/**
 * Shared "agent gateway" logic for the MCP server and the /api/v1 REST API,
 * so both routes answer with the same facts and next steps.
 */

export async function freshUser(id: string): Promise<User> {
  const db = await getDb();
  const [u] = await db.select().from(schema.users).where(eq(schema.users.id, id)).limit(1);
  if (!u) throw new HttpError(401, "Account no longer exists");
  return u;
}

export const urls = (origin: string) => ({
  dashboard: `${origin}/dashboard`,
  docs: `${origin}/docs/agents`,
  briefPdf: `${origin}/api/brief`,
  world: `${origin}/`,
  mcp: `${origin}/api/mcp`,
});

/* --------------------------------- drafts ---------------------------------- */

export type DraftSummary = {
  versionId: string;
  version: number;
  status: RoomVersion["status"];
  source: RoomVersion["source"];
  name: string;
  artKind: RoomVersion["artKind"];
  mainframe: RoomVersion["mainframe"];
  adminNote: string | null;
  createdAt: string;
  submittedAt: string | null;
  reviewedAt: string | null;
  artUrl: string;
  previewPngUrl: string;
};

export function summarizeVersion(v: RoomVersion, origin: string): DraftSummary {
  return {
    versionId: v.id,
    version: v.version,
    status: v.status,
    source: v.source,
    name: v.profile.name,
    artKind: v.artKind,
    mainframe: v.mainframe,
    adminNote: v.adminNote,
    createdAt: v.createdAt.toISOString(),
    submittedAt: v.submittedAt?.toISOString() ?? null,
    reviewedAt: v.reviewedAt?.toISOString() ?? null,
    artUrl: `${origin}/api/art/${v.id}`,
    previewPngUrl: `${origin}/api/v1/drafts/${v.id}/preview.png`,
  };
}

export const STATUS_MEANING: Record<RoomVersion["status"], string> = {
  draft: "private draft: only you and admins can see it; not yet submitted",
  submitted: "waiting in the admin review queue",
  approved: "approved and live on the world map",
  changes_requested: "an admin sent it back with a note; fix it and create a new draft (or resubmit)",
  superseded: "an older approved version replaced by a newer one",
};

/** The owner's draft by id, or 404. */
export async function getOwnDraft(user: User, versionId: string) {
  const row = await getVersionForViewer(versionId, user);
  if (!row || row.room.ownerId !== user.id) throw new HttpError(404, `No draft with id ${versionId} on your account. Call list_my_drafts to see your version ids.`);
  return row;
}

/* --------------------------------- status ---------------------------------- */

export async function getStatus(userIn: User, origin: string) {
  const user = await freshUser(userIn.id);
  const room = await getRoomByOwner(user.id);
  const versions = await listVersionsForOwner(user.id);
  const latest = versions[0] ?? null;
  const u = urls(origin);
  const live = room?.approvedVersionId ? versions.find((v) => v.id === room.approvedVersionId) : undefined;

  const next: string[] = [];
  if (!user.membershipPaidAt) {
    next.push(
      "Membership is not paid yet. Ask the owner: \"Building a room needs the one-time $10 listing fee. In this demo it is simulated, no real money moves. Shall I pay it for you?\" Only if they say yes, call simulate_listing_payment with confirm=true.",
    );
  }
  if (!latest) {
    next.push("Interview the owner with the profile questions from get_room_brief (one or two at a time), including brand colours. FASTEST PATH: if they have a website, import_brand { url } proposes name, colours, logo, building and kit; confirm it with them, then create_room_from_kit { importId, profile }. Otherwise list_room_kits, pick the kit that fits, then create_room_from_kit { kit, profile }. Or design a custom SVG (preview_room, then create_room_draft).");
  } else {
    switch (latest.status) {
      case "draft":
        next.push(`Latest version v${latest.version} (${latest.id}) is a private draft. Show it with preview_room, iterate if needed, and when the owner is happy call submit_for_review.`);
        break;
      case "submitted":
        next.push(`v${latest.version} is waiting for admin review. Check back with get_review_status. The owner can follow it at ${u.dashboard}.`);
        break;
      case "changes_requested":
        next.push(`An admin requested changes on v${latest.version}: "${latest.adminNote ?? ""}". Fix the art/profile, create_room_draft again, preview, then submit_for_review.`);
        break;
      case "approved":
        next.push(`v${latest.version} is live on the world map${room?.slug ? ` (${origin}/p/${room.slug})` : ""}. To change the room, create a new draft and submit it; visitors keep seeing the approved version until the new one is approved.`);
        break;
      default:
        break;
    }
  }

  return {
    account: { username: user.username, displayName: user.displayName, role: user.role },
    membershipPaid: !!user.membershipPaidAt,
    agentConnected: !!user.agentConnectedAt,
    canBuild: !!user.membershipPaidAt && !!user.agentConnectedAt,
    room: room
      ? {
          slug: room.slug,
          placed: room.gridX != null,
          grid: room.gridX != null ? { x: room.gridX, y: room.gridY } : null,
          liveVersionId: room.approvedVersionId,
          liveName: live?.profile.name ?? null,
          url: room.gridX != null ? `${origin}/p/${room.slug}` : null,
        }
      : null,
    versions: versions.slice(0, 10).map((v) => ({ versionId: v.id, version: v.version, status: v.status, meaning: STATUS_MEANING[v.status], source: v.source, name: v.profile.name, adminNote: v.adminNote })),
    nextSteps: next,
    links: u,
  };
}

/* --------------------------------- brief ----------------------------------- */

const QUESTION_TEXT: Record<string, string> = {
  name: "What is the business or project called?",
  tagline: "In one sentence, what is it?",
  ownerName: "Who runs it (the name visitors should see)?",
  category: "Which industry or skill fits best (e.g. AI tools, fitness, YouTube creator)?",
  country: "Which country are you based in?",
  region: "City / state / province? (optional)",
  headline: "A short hero title for your profile, e.g. \"Inside Nic's basement studio\"? (optional)",
  story: "Why does it exist? Tell the story in a few sentences.",
  audience: "Who is it for?",
  problem: "What problem does it solve?",
  price: "What does it cost (e.g. Free, $9/month, CA$139 one-time)?",
  metric: "One dated number that shows traction: users, sales or subscribers, and the date of the count?",
  cta: "What should the main button say and where should it link?",
  contact: "How can visitors reach you (email and/or a contact URL)?",
  featuredWork: "Any featured work to show (up to 6: title, one-line description, link)?",
  website: "Your website URL?",
  brand: "What are your brand colours (primary hex like #3B82F6, optional accent)? Do you have a square logo (SVG preferred) to put on your sign?",
};

function isOptional(s: z.ZodType): boolean {
  return s.safeParse(undefined).success;
}

export function profileQuestions() {
  const shape = ProfileSchema.shape as Record<string, z.ZodType>;
  return Object.entries(shape).map(([field, s]) => ({
    field,
    required: !isOptional(s),
    ask: QUESTION_TEXT[field] ?? s.description ?? field,
    hint: s.description ?? null,
  }));
}

export const EXAMPLE_PROFILE = {
  name: "Lumen Studio",
  tagline: "Tiny desk lamps, hand-built in Ghent.",
  ownerName: "Sam Peeters",
  category: "Design & craft",
  country: "Belgium",
  region: "Ghent",
  headline: "Inside Sam's workshop",
  story: "Started as a weekend project to light a cramped desk. Every lamp is turned, wired and tested by hand.",
  audience: "People who work at small desks and care about warm light.",
  problem: "Most desk lamps are either ugly or glare straight into your eyes.",
  price: "€89 per lamp",
  metric: { value: "1,240", label: "lamps shipped", asOf: "2026-11-30" },
  cta: { label: "Shop the lamps", url: "https://example.com/lamps" },
  contact: { email: "hello@example.com", label: "Email Sam" },
  featuredWork: [{ title: "The Pebble", description: "Our bestselling oak lamp.", url: "https://example.com/pebble" }],
  website: "https://example.com",
  brand: EXAMPLE_BRAND,
};

export function roomBrief(origin: string) {
  const u = urls(origin);
  return {
    canvas: { ...ROOM_CANVAS, background: "transparent" },
    floor: { ...FLOOR, polygon: FLOOR_POLYGON, note: "2:1 isometric diamond. Fill it with your floor; nothing below its lower edges." },
    slabHeight: SLAB_HEIGHT,
    isoHelper: ISO_HELPER,
    palette: PALETTE,
    look: {
      summary:
        "Vibe Tribe is a premium business district, not a game. Every plot is the same neutral plinth; your room is a branded glass pavilion or storefront standing on it, and your brand supplies the colour.",
      night: "Default view: dark-glass plinths with a thin light edge (your brand colour) on a calm navy ground; your sign and accent walls glow in your brand colour; warm interior light.",
      day: "The same district as a warm-white architect's scale model (white plinths, slate sides, light concrete paths). The world blends between the two with a real-time day/night cycle, so design for both: clean materials, readable sign, warm interior.",
      do: ["glass facades with thin light frames", "your name/logo on a fascia sign in your brand colour", "furniture and fittings for your industry (desk, counter, shelving, screens)", "warm interior light", "subtle motion: a breathing glow, light sweeping across glass", "one or two small human silhouettes for scale"],
      avoid: ["fantasy terrain, rocks or grass slabs", "cartoon or game-style props", "busy full-colour backgrounds", "drawing the plinth or anything below the floor"],
    },
    brandKit: {
      what: "profile.brand = { primary: '#RRGGBB', accent?: '#RRGGBB', logo?: 'data:image/svg+xml;base64,...' }. The world uses it for the room's sign glow, the plinth's light edge on hover/selection, the profile card accent and share cards. Without a brand kit the world falls back to gold #F2C06B.",
      schema: z.toJSONSchema(BrandSchema, { io: "input" }),
      example: EXAMPLE_BRAND,
      useInArt: "Use brand.primary for the fascia/sign and accent walls in your SVG too, so the room and its plinth edge match.",
    },
    artRules: [...ART_RULES],
    mainframe: {
      what: "The computer / terminal / screen visitors tap to open your profile. Declare its bounding box in canvas px.",
      schema: z.toJSONSchema(MainframeSchema),
      example: EXAMPLE_ROOM.mainframe,
    },
    profile: {
      schema: z.toJSONSchema(ProfileSchema, { io: "input" }),
      questions: profileQuestions(),
      example: EXAMPLE_PROFILE,
    },
    example: { svg: EXAMPLE_ROOM.svg, mainframe: EXAMPLE_ROOM.mainframe },
    fastestPath: {
      how: "Have a website? import_brand { url } (MCP) or POST /api/v1/brand-import proposes the brand kit (name, colours, logo, building, room kit); confirm it with the owner. Then pick a ready-made kit: list_room_kits (MCP) or GET /api/v1/kits, and create_room_from_kit { kit, profile, importId? } (MCP) or POST /api/v1/drafts { kit, profile, importId? } (REST). The kit draws a premium branded glass pavilion in profile.brand colours with the name on the sign and the kiosk mainframe set. No drawing needed.",
      kits: listKits().map((k) => ({ id: k.id, name: k.name, suits: k.industries })),
    },
    workflow: [
      "0. Fastest path: pick a kit (see fastestPath) after the interview. The steps below are for a custom design.",
      "1. get_status: check membership + existing drafts.",
      "2. Interview the owner with profile.questions (a couple at a time). Never invent facts, metrics or contact details.",
      "3. Design the room as SVG on the template: a branded pavilion or storefront on the floor diamond, fittings that say what the business is, the name on a sign in the brand colour, and the mainframe.",
      "4. preview_room with { svg, mainframe, brand } to SEE it on its plinth; fix any reported checks.",
      "5. create_room_draft { profile, mainframe, svg } -> private draft.",
      "6. Show the owner, then submit_for_review. An admin approves it onto the world map.",
    ],
    links: { pdfBrief: u.briefPdf, docs: u.docs, dashboard: u.dashboard, restApi: `${origin}/api/v1` },
  };
}

/* --------------------------------- world ----------------------------------- */

export async function worldSnapshot(origin: string) {
  const [rooms, slots] = await Promise.all([listLiveRooms(), openSlots()]);
  return {
    plaza: { name: "Tribe Center", cells: PLAZA_CELLS.map(([x, y]) => ({ x, y })) },
    rooms: rooms.map((r) => ({
      name: r.profile.name,
      tagline: r.profile.tagline,
      category: r.profile.category,
      owner: r.profile.ownerName,
      grid: { x: r.x, y: r.y },
      netVotes: r.netVotes,
      url: `${origin}/p/${r.slug}`,
    })),
    openSlots: slots.slice(0, 16).map(([x, y]) => ({ x, y })),
    note: "Rooms sit on a square grid around the 2x2 Tribe Center plaza. An admin places each approved room in the next open slot that touches the plaza or an existing room.",
  };
}
