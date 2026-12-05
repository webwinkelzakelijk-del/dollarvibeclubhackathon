import { z } from "zod";

/**
 * The public business profile shown when a visitor clicks a room's mainframe.
 * This is THE shared contract for MCP, the REST API, the PDF brief and the PNG upload form.
 * Brief p.17: story, audience, problem, price, location, dated user/sales count,
 * featured work and contact details.
 */
export const FeaturedWorkSchema = z.object({
  title: z.string().min(1).max(80),
  description: z.string().max(200).default(""),
  url: z.string().url().optional(),
});

export const ProfileSchema = z.object({
  name: z.string().min(1).max(60).describe("Business or project name, e.g. 'CoLateral'"),
  tagline: z.string().min(1).max(120).describe("One sentence: what it is"),
  ownerName: z.string().min(1).max(80).describe("Who runs it, e.g. 'Nic Vandewetering'"),
  category: z.string().min(1).max(40).describe("Industry or skill, e.g. 'AI tools', 'Fitness', 'YouTube creator'"),
  country: z.string().min(1).max(60),
  region: z.string().max(60).optional().describe("City / state / province"),
  headline: z.string().max(80).optional().describe("Hero title on the profile, e.g. 'Inside Nic's basement studio'"),
  story: z.string().min(1).max(1200).describe("Why it exists — the story"),
  audience: z.string().max(300).optional().describe("Who it is for"),
  problem: z.string().max(400).optional().describe("The problem it solves"),
  price: z.string().max(80).optional().describe("e.g. 'CA$139 one-time license', 'Free', '$9/month'"),
  metric: z
    .object({
      value: z.string().min(1).max(40).describe("e.g. '305K'"),
      label: z.string().min(1).max(60).describe("e.g. 'YouTube subscribers', 'licenses sold'"),
      asOf: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe("Date of the count, YYYY-MM-DD"),
    })
    .optional()
    .describe("A dated user or sales count"),
  cta: z.object({
    label: z.string().min(1).max(40).describe("Primary button, e.g. 'Watch the channel', 'Try it free'"),
    url: z.string().url(),
  }),
  contact: z
    .object({
      email: z.string().email().optional(),
      url: z.string().url().optional(),
      label: z.string().max(40).optional().describe("e.g. 'Contact Tommy'"),
    })
    .default({}),
  featuredWork: z.array(FeaturedWorkSchema).max(6).default([]),
  website: z.string().url().optional(),
});
export type Profile = z.infer<typeof ProfileSchema>;

/** Clickable mainframe hotspot, in room-canvas coordinates (see room-template.ts). */
export const MainframeSchema = z.object({
  x: z.number().min(0).max(512),
  y: z.number().min(0).max(512),
  w: z.number().min(24).max(256),
  h: z.number().min(24).max(256),
});
export type Mainframe = z.infer<typeof MainframeSchema>;
