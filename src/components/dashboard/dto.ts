/**
 * Client-safe shapes shared by the member dashboard, the admin queue and Lane D's JSON APIs.
 * Never ship artSvg / artPng blobs to the browser — art is always rendered via <img src="/api/art/<id>">.
 */
import type { Mainframe, Profile } from "@/lib/profile";
import type { Room, RoomVersion, VersionSource, VersionStatus } from "@/db/schema";

export type VersionDTO = {
  id: string;
  roomId: string;
  version: number;
  status: VersionStatus;
  source: VersionSource;
  artKind: "svg" | "png";
  artUrl: string;
  mainframe: Mainframe;
  profile: Profile;
  adminNote: string | null;
  createdAt: string;
  submittedAt: string | null;
  reviewedAt: string | null;
};

export type RoomDTO = {
  id: string;
  slug: string;
  gridX: number | null;
  gridY: number | null;
  approvedVersionId: string | null;
  placedAt: string | null;
};

export type MeDTO = {
  id: string;
  username: string;
  displayName: string;
  role: "member" | "admin";
  membershipPaid: boolean;
  agentConnected: boolean;
};

export type ApiKeyDTO = {
  id: string;
  name: string;
  prefix: string;
  createdAt: string;
  lastUsedAt: string | null;
};

export type PersonDTO = { id: string; username: string; displayName: string };

export type QueueItemDTO = {
  room: RoomDTO;
  version: VersionDTO;
  owner: PersonDTO | null;
  /** Version number currently live for this room (edits of a placed room), or null for a new room. */
  liveVersion: number | null;
  /** Owner's plan (simulated billing) and the plot they asked for (Pro/Flagship). */
  plan: "starter" | "pro" | "flagship" | null;
  plotRequest: { x: number; y: number; size: number } | null;
};

export type ReviewedItemDTO = {
  room: RoomDTO;
  version: VersionDTO;
  owner: PersonDTO | null;
  reviewer: PersonDTO | null;
};

export type DraftsDTO = { room: RoomDTO | null; versions: VersionDTO[] };

const iso = (d: Date | null | undefined) => (d ? new Date(d).toISOString() : null);

export function toVersionDTO(v: RoomVersion): VersionDTO {
  return {
    id: v.id,
    roomId: v.roomId,
    version: v.version,
    status: v.status,
    source: v.source,
    artKind: v.artKind,
    artUrl: `/api/art/${v.id}`,
    mainframe: v.mainframe,
    profile: v.profile,
    adminNote: v.adminNote,
    createdAt: iso(v.createdAt)!,
    submittedAt: iso(v.submittedAt),
    reviewedAt: iso(v.reviewedAt),
  };
}

export function toRoomDTO(r: Room): RoomDTO {
  return {
    id: r.id,
    slug: r.slug,
    gridX: r.gridX,
    gridY: r.gridY,
    approvedVersionId: r.approvedVersionId,
    placedAt: iso(r.placedAt),
  };
}

export const SOURCE_LABEL: Record<VersionSource, string> = {
  mcp: "MCP",
  api: "API",
  png: "PNG",
  web: "Web",
  seed: "Seed",
};
