"use client";
import dynamic from "next/dynamic";
import type { RoomProps, WorldExtension } from "./types";
import { TileSlot } from "@/features/showcase/client/slots";

/**
 * Lane L - showcase ("show off your work"): featured projects with live demos played inside the
 * room, GitHub cards, milestones, testimonials, availability for work and an audio introduction.
 * The extension object stays tiny:
 *  - TileOverlay: a doorstep pill (Available / Booked / Hiring) + speaker icon; renders nothing and
 *    loads nothing unless the room has one (one /api/showcase/map request for the whole map).
 *  - profileTabs: "work" (replaces the host's Featured work), "milestones", "testimonials".
 *  - ProfileActions: "Hire" / "Book a call" + "Hear from the owner".
 * Every tab / action / overlay is code-split (next/dynamic, ssr:false) and fetches on demand.
 * Owner tools: /dashboard/showcase. MCP: src/extensions/mcp/showcase.ts.
 */
const lazy = <P extends object>(load: () => Promise<React.ComponentType<P>>) => dynamic(load, { ssr: false });

const WorkTab = lazy<RoomProps>(() => import("@/features/showcase/client/WorkTab").then((m) => m.WorkTab));
const MilestonesTab = lazy<RoomProps>(() => import("@/features/showcase/client/MilestonesTab").then((m) => m.MilestonesTab));
const TestimonialsTab = lazy<RoomProps>(() => import("@/features/showcase/client/TestimonialsTab").then((m) => m.TestimonialsTab));
const ShowcaseActions = lazy<RoomProps>(() => import("@/features/showcase/client/Actions").then((m) => m.ShowcaseActions));

export const extension: WorldExtension = {
  id: "showcase",
  TileOverlay: TileSlot,
  profileTabs: [
    { id: "work", label: "Work", Component: WorkTab },
    { id: "milestones", label: "Milestones", Component: MilestonesTab },
    { id: "testimonials", label: "Testimonials", Component: TestimonialsTab },
  ],
  ProfileActions: ShowcaseActions,
};
