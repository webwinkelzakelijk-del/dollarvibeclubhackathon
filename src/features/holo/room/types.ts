/**
 * C-3 — ROOM TRANSITION contract (types only, no three.js at runtime; the DOM overlay imports this).
 *
 *   const blocks = withRoom(mountBlocks(map.layer("blocks"), …), map, { rooms, onOpenProfile, reducedMotion })
 *
 * `withRoom` wraps the blocks handle: focus(slug) flies to the building, OPENS it (C-2's setRoomCut dissolves the
 * facade top-down; a cutaway shell builds up), dives the camera into the brief's fixed 2:1 dimetric room angle
 * (dolly zoom into an orthographic view) and lays the room art exactly on the shell's floor. focus(null) reverses
 * it all and lands on the exact camera the visitor had. `focus(slug, { instant: true })` (share links) opens
 * directly inside the room. Everything else is passed through to the blocks handle.
 */
import type { LiveRoom } from "@/lib/rooms";

export type P3 = { x: number; y: number; z: number };

/** a clickable object in the room: fixed fields set when the room opens, x / y / ok every frame (css px) */
export type RoomSpotFrame = {
  id: string;
  kind: "screen" | "sign" | "door" | "owner-screen" | "hotspot";
  label: string;
  /** where it leads: an http(s) link, or null (share / exit / info card) */
  href: string | null;
  /** owner hotspot (profile.space.hotspots) details for the info card */
  body?: string;
  price?: string;
  hsKind?: "link" | "product" | "video" | "lead" | "info";
  x: number;
  y: number;
  ok: boolean;
};

/** What the DOM overlay reads every frame (one mutable object, no allocations). */
export type RoomFrame = {
  slug: string;
  room: LiveRoom | null;
  name: string;
  artUrl: string;
  gold: boolean;
  floors: number;
  /** css px (viewport) corners of the 512x512 art canvas: TL x,y, TR x,y, BR x,y, BL x,y */
  quad: Float64Array;
  /** false when a corner is behind the camera (hide the art) */
  quadOk: boolean;
  /** 0..1 art reveal (scan line top-down) */
  art: number;
  /** 0..1 sign / owner card / hotspot */
  ui: number;
  /** 0..1 city veil (darken + blur around the room) */
  veil: number;
  /** css px: where the gold sign stands (bottom centre), and the room's screen centre / radius (blur mask) */
  sign: { x: number; y: number; ok: boolean };
  center: { x: number; y: number; r: number };
  /** the art's mainframe box on the 512 canvas */
  mf: { x: number; y: number; w: number; h: number };
  closing: boolean;
  /** objects visitors can click (screen -> link, sign -> share, door -> exit, owner screens + hotspots) */
  spots: RoomSpotFrame[];
  /** fully inside (transition done) */
  inside: boolean;
};

export type RoomApi = {
  /** the frame for the DOM overlay, or null when no room is open */
  roomFrame: () => RoomFrame | null;
  /** open (slug) / close (null) the room; instant = share link (no fly-in) */
  focus: (slug: string | null, opts?: { instant?: boolean }) => Promise<void>;
  readonly focused: string | null;
  mainframeAnchor: () => { x: number; y: number; width: number; height: number } | null;
};

export type RoomOptions = {
  rooms: LiveRoom[];
  reducedMotion?: boolean;
  onOpenProfile?: (slug: string) => void;
  onRoomView?: (slug: string | null) => void;
  viewport?: () => { width: number; height: number };
  /** device tier 0..4 (tier 0-1: no edge lines, flat shading) */
  tier?: 0 | 1 | 2 | 3 | 4;
  /** the map canvas (drag = a small orbit inside a 3D room) */
  canvas?: HTMLElement | null;
};
