/** Shared (client + server) DTOs for sponsorship. All payments are simulated. */
export type SponsorKindT = "billboard" | "district" | "tour_stop";

export type SponsorSlotDTO = {
  id: string;
  kind: SponsorKindT;
  roomSlug: string;
  roomName: string;
  tagline: string;
  brand: string;
  accent: string | null;
  headline: string | null;
  startsAt: string;
  endsAt: string;
  /** Simulated booking price. */
  priceCents: number;
  isDemo: boolean;
};

export type DistrictDTO = {
  id: string;
  name: string;
  sponsor: { slug: string; name: string; brand: string } | null;
  cells: [number, number][];
  startsAt: string;
  endsAt: string | null;
  isDemo: boolean;
};

export type SponsorsPayload = {
  now: string;
  billboard: SponsorSlotDTO[];
  districts: DistrictDTO[];
  tourStops: SponsorSlotDTO[];
};

export type SponsorsAdmin = {
  now: string;
  slots: SponsorSlotDTO[];
  districts: DistrictDTO[];
  rooms: { slug: string; name: string; x: number; y: number; brand: string }[];
  bookedCents: number;
  activeCount: number;
};

/** Seconds each billboard slot stays on screen; every viewer sees the same slot (wall clock). */
export const BILLBOARD_ROTATE_MS = 8000;

export function activeBillboard(slots: SponsorSlotDTO[], now: number): SponsorSlotDTO[] {
  return slots.filter((s) => s.kind === "billboard" && Date.parse(s.startsAt) <= now && Date.parse(s.endsAt) > now);
}

export function districtAt(districts: DistrictDTO[], x: number, y: number, now: number): DistrictDTO | null {
  for (const d of districts) {
    if (Date.parse(d.startsAt) > now || (d.endsAt && Date.parse(d.endsAt) <= now)) continue;
    if (d.cells.some(([cx, cy]) => cx === x && cy === y)) return d;
  }
  return null;
}
