import "server-only";
import { z } from "zod";
import type { McpToolExtension } from "../types";
import { addMilestone, addProject, addTestimonial, ownerShowcase, reorderProjects, setAvailability } from "@/features/showcase/server/service";

/**
 * MCP tools contributed by Lane L (showcase). Lane A's MCP server registers these.
 * Agents act on the signed-in member's OWN room (admins may pass room_slug). Agents can add
 * curated testimonials but can never approve visitor-submitted ones — that stays with the owner.
 */

const roomSlug = z
  .string()
  .optional()
  .describe("Admins only: manage another room by its slug. Members always act on their own room - omit it.");

const str = (v: unknown): string | undefined => (typeof v === "string" && v.trim() ? v : undefined);

export const tools: McpToolExtension[] = [
  {
    name: "add_project",
    description:
      "Add a featured project to your room's showcase (profile tab 'Work'). Visitors can play the live demo inside your room when the site allows framing, " +
      "and a GitHub card (stars, forks, language, last push) is shown when you pass a public repo URL. Max 12 projects. Upload a cover image in the dashboard (/dashboard/showcase); otherwise a cover is generated.",
    inputShape: {
      title: z.string().min(1).max(80).describe("Project name, e.g. 'Invoice Ninja clone'"),
      summary: z.string().max(160).optional().describe("One-liner: what it does (max 160 chars)"),
      url: z.string().max(600).describe("Live demo / product URL (http or https)"),
      repo_url: z.string().max(600).optional().describe("Public GitHub repo URL, e.g. https://github.com/owner/repo"),
      stack: z.array(z.string().max(24)).max(8).optional().describe("'Built with' tags, e.g. ['Next.js','Postgres','Claude']"),
      room_slug: roomSlug,
    },
    handler: async ({ user, origin }, a) => {
      const project = await addProject(user, { title: a.title, summary: a.summary ?? "", url: a.url, repoUrl: a.repo_url ?? null, stack: a.stack ?? [] }, str(a.room_slug), origin);
      const mine = await ownerShowcase(user, str(a.room_slug));
      return {
        ok: true,
        project,
        order: mine.projects.map((p) => ({ id: p.id, title: p.title })),
        profile: `${origin}/p/${mine.slug}?tab=work`,
        message: `Added "${project.title}" to ${mine.roomName}'s featured work (position ${project.position + 1}). Use reorder_projects to change the order.`,
      };
    },
  },
  {
    name: "reorder_projects",
    description: "Reorder the featured projects in your showcase. Pass every project id in the new order (ids come from add_project or list_showcase).",
    inputShape: {
      ids: z.array(z.string()).min(1).max(12).describe("Project ids, first = shown first"),
      room_slug: roomSlug,
    },
    handler: async ({ user }, a) => {
      const projects = await reorderProjects(user, { ids: a.ids }, str(a.room_slug));
      return { ok: true, order: projects.map((p, i) => `${i + 1}. ${p.title} (${p.id})`) };
    },
  },
  {
    name: "add_milestone",
    description:
      "Add a dated milestone to your room's timeline (profile tab 'Milestones'), e.g. 'Shipped v1', '100 users', 'First paying customer'. " +
      "Set share=true to also post it to your followers as a room update (when your room is live).",
    inputShape: {
      title: z.string().min(1).max(100).describe("What happened, e.g. '100 paying users'"),
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe("When, as YYYY-MM-DD"),
      body: z.string().max(500).optional().describe("Optional detail (max 500 chars)"),
      url: z.string().max(600).optional().describe("Optional link (announcement, release notes, ...)"),
      share: z.boolean().optional().describe("Also share with followers as a room update (default false)"),
      room_slug: roomSlug,
    },
    handler: async ({ user }, a) => {
      const milestone = await addMilestone(user, { title: a.title, date: a.date, body: a.body ?? "", url: a.url ?? null }, str(a.room_slug), { share: a.share === true });
      return { ok: true, milestone, message: `Added milestone "${milestone.title}" (${milestone.date}).${milestone.shareResult ? ` ${milestone.shareResult}` : ""}` };
    },
  },
  {
    name: "add_testimonial",
    description:
      "Add a curated testimonial (a real quote you have permission to publish) to your room's profile tab 'Testimonials'. It is published right away. " +
      "Visitor-submitted testimonials are approved by the owner in the dashboard; agents cannot approve them.",
    inputShape: {
      name: z.string().min(1).max(60).describe("Who said it"),
      quote: z.string().min(12).max(600).describe("Their words, verbatim"),
      role: z.string().max(60).optional().describe("e.g. 'Founder'"),
      company: z.string().max(60).optional(),
      rating: z.number().int().min(1).max(5).optional().describe("Optional 1-5 star rating"),
      room_slug: roomSlug,
    },
    handler: async ({ user }, a) => {
      const testimonial = await addTestimonial(user, { name: a.name, quote: a.quote, role: a.role ?? "", company: a.company ?? "", rating: a.rating ?? null }, str(a.room_slug));
      return { ok: true, testimonial };
    },
  },
  {
    name: "set_availability",
    description:
      "Set your availability for work (freelancers/agencies). Shows as a small pill on your building on the map and a 'Hire' / 'Book a call' button on your profile. " +
      "status: available | booked (with booked_until) | hiring | closed (hides the pill).",
    inputShape: {
      status: z.enum(["available", "booked", "hiring", "closed"]),
      booked_until: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe("YYYY-MM-DD, for status 'booked'"),
      services: z.array(z.string().max(40)).max(8).optional().describe("e.g. ['Landing pages','MVP builds','AI agents']"),
      rate: z.string().max(60).optional().describe("Free text rate range, e.g. '€80-120/h' or 'from $3k per project'"),
      booking_url: z.string().max(600).optional().describe("Calendly / Cal.com / booking link (http/https)"),
      response_time: z.string().max(40).optional().describe("e.g. 'within 24h'"),
      room_slug: roomSlug,
    },
    handler: async ({ user, origin }, a) => {
      const availability = await setAvailability(
        user,
        { status: a.status, bookedUntil: a.booked_until ?? null, services: a.services ?? [], rate: a.rate ?? "", bookingUrl: a.booking_url ?? null, responseTime: a.response_time ?? "" },
        str(a.room_slug),
      );
      return { ok: true, availability, search: `${origin}/api/showcase/availability` };
    },
  },
  {
    name: "list_showcase",
    description: "List your room's showcase: projects (with ids for reorder_projects), milestones, published testimonials, pending visitor testimonials (count only) and availability.",
    inputShape: { room_slug: roomSlug },
    handler: async ({ user, origin }, a) => {
      const s = await ownerShowcase(user, str(a.room_slug));
      return {
        room: { slug: s.slug, name: s.roomName, live: s.isLive, profile: `${origin}/p/${s.slug}` },
        projects: s.projects.map((p) => ({ id: p.id, title: p.title, url: p.url, repoUrl: p.repoUrl, stack: p.stack, embeddable: p.embed.status })),
        milestones: s.milestones,
        testimonials: s.testimonials.map((t) => ({ id: t.id, name: t.name, quote: t.quote, source: t.source })),
        pendingVisitorTestimonials: s.pending.length,
        availability: s.availability,
        audioIntro: s.audio ? { seconds: Math.round(s.audio.durationMs / 1000) } : null,
        dashboard: `${origin}/dashboard/showcase`,
      };
    },
  },
];
