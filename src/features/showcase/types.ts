/** Lane L (showcase) DTOs shared by server, API routes, MCP tools and client. No server imports here. */

export type AvailabilityStatus = "available" | "booked" | "hiring" | "closed";
export type EmbedStatus = "unknown" | "yes" | "no";

export type ProjectDTO = {
  id: string;
  title: string;
  summary: string;
  url: string;
  repoUrl: string | null;
  stack: string[];
  position: number;
  /** null = no upload; the client draws a generated cover. */
  coverUrl: string | null;
  embed: { status: EmbedStatus; reason: string | null };
  isDemo: boolean;
};

export type MilestoneDTO = {
  id: string;
  title: string;
  body: string;
  /** YYYY-MM-DD */
  date: string;
  url: string | null;
  shared: boolean;
  isDemo: boolean;
};

export type TestimonialDTO = {
  id: string;
  name: string;
  role: string;
  company: string;
  quote: string;
  rating: number | null;
  status: "pending" | "approved" | "rejected";
  source: "owner" | "visitor";
  createdAt: string;
  isDemo: boolean;
};

export type AvailabilityDTO = {
  status: AvailabilityStatus;
  /** YYYY-MM-DD when status = booked */
  bookedUntil: string | null;
  services: string[];
  rate: string;
  bookingUrl: string | null;
  responseTime: string;
  updatedAt: string;
};

export type AudioDTO = { url: string; durationMs: number; peaks: number[]; bytes: number; mime: string; showOnMap: boolean };

export type RoomShowcase = {
  slug: string;
  roomName: string;
  ownerName: string;
  projects: ProjectDTO[];
  milestones: MilestoneDTO[];
  testimonials: TestimonialDTO[];
  availability: AvailabilityDTO | null;
  audio: AudioDTO | null;
  /** True if the viewer may manage this room's showcase. */
  canManage: boolean;
};

export type OwnerShowcase = RoomShowcase & {
  roomId: string;
  isLive: boolean;
  pending: TestimonialDTO[];
  isAdmin: boolean;
  /** Admins: every room they can switch to. */
  rooms?: { slug: string; name: string }[];
  /** Lane G room updates are available (milestones can be shared to followers). */
  canShareMilestones: boolean;
};

/** Compact data for the always-on map overlay (one request for the whole map). */
export type MapShowcase = {
  availability: Record<string, { s: AvailabilityStatus; until?: string | null }>;
  audio: string[];
};

export type GithubCard = {
  repo: string;
  url: string;
  description: string | null;
  stars: number;
  forks: number;
  language: string | null;
  pushedAt: string | null;
  archived: boolean;
  fetchedAt: string;
};

export const LIMITS = {
  projects: 12,
  stackTags: 8,
  milestones: 40,
  ownerTestimonials: 30,
  services: 8,
  coverBytes: 300 * 1024,
  coverUploadBytes: 4 * 1024 * 1024,
  audioBytes: 1024 * 1024,
  audioSeconds: 60,
  peaks: 96,
} as const;

export const AVAILABILITY_LABEL: Record<AvailabilityStatus, string> = {
  available: "Available for work",
  booked: "Booked",
  hiring: "Hiring",
  closed: "Not taking work",
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2026-12-03" -> "3 Dec 2026" (no timezone drift). */
export function fmtDay(iso: string | null | undefined, opts: { year?: boolean } = {}): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? "");
  if (!m) return iso ?? "";
  return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]}${opts.year === false ? "" : ` ${m[1]}`}`;
}

export function availabilityLine(a: Pick<AvailabilityDTO, "status" | "bookedUntil">): string {
  if (a.status === "booked") return a.bookedUntil ? `Booked until ${fmtDay(a.bookedUntil)}` : "Booked";
  return AVAILABILITY_LABEL[a.status];
}

/** Short map label. */
export function availabilityShort(s: AvailabilityStatus, until?: string | null): string {
  if (s === "available") return "Available";
  if (s === "booked") return until ? `Booked · ${fmtDay(until, { year: false })}` : "Booked";
  if (s === "hiring") return "Hiring";
  return "Closed";
}
