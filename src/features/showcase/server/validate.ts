import "server-only";
import { z } from "zod";
import { checkUrl } from "@/lib/brand-import/net";
import { LIMITS } from "../types";

/**
 * Input contracts for Lane L. Shared by the REST routes, the dashboard and the MCP tools.
 * All text is cleaned (control chars / zero-width / bidi overrides stripped, whitespace collapsed)
 * and length-capped; React escapes on render, so no HTML ever reaches the page.
 */

/** Control chars, zero-width chars and bidi overrides (built from code points to keep this file ASCII). */
const STRIP_RANGES: [number, number][] = [
  [0x00, 0x08],
  [0x0b, 0x0c],
  [0x0e, 0x1f],
  [0x7f, 0x7f],
  [0x200b, 0x200f],
  [0x202a, 0x202e],
  [0x2066, 0x2069],
  [0xfeff, 0xfeff],
];
const hex4 = (n: number) => "\\" + "u" + n.toString(16).padStart(4, "0");
const CONTROL = new RegExp(`[${STRIP_RANGES.map(([a, b]) => `${hex4(a)}-${hex4(b)}`).join("")}]`, "g");

export function cleanLine(s: string): string {
  return s.replace(CONTROL, "").replace(/\s+/g, " ").trim();
}
export function cleanBlock(s: string): string {
  return s
    .replace(/\r\n?/g, "\n")
    .replace(CONTROL, "")
    .split("\n")
    .map((l) => l.replace(/[ \t]+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const line = (max: number) => z.string().transform(cleanLine).pipe(z.string().max(max));
const reqLine = (max: number, msg = "Required") => z.string().transform(cleanLine).pipe(z.string().min(1, msg).max(max));
const block = (max: number) => z.string().transform(cleanBlock).pipe(z.string().max(max));

/**
 * http(s) only, no credentials, a public hostname, ports 80/443, sane length.
 * Reuses Lane A's checkUrl (src/lib/brand-import/net.ts) so links never point at private networks.
 */
export function isWebUrl(v: string): boolean {
  try {
    if (v.length > 600) return false;
    checkUrl(new URL(v));
    return true;
  } catch {
    return false;
  }
}
/** Adds https:// when missing (agents and people often type "example.com"). */
function withScheme(v: string): string {
  const s = v.trim();
  if (!s) return s;
  return /^[a-z][a-z0-9+.-]*:/i.test(s) ? s : `https://${s}`;
}
export const WebUrl = z
  .string()
  .transform(withScheme)
  .refine(isWebUrl, "Use a public http(s) link, e.g. https://example.com");
const OptUrl = z
  .union([z.literal(""), z.null(), WebUrl])
  .optional()
  .transform((v) => (v ? v : null));

const GITHUB_REPO = /^https?:\/\/(www\.)?github\.com\/([A-Za-z0-9-]{1,39})\/([A-Za-z0-9._-]{1,100}?)(\.git)?\/?(?:[#?].*)?$/;
export function parseGithubRepo(url: string | null | undefined): string | null {
  if (!url) return null;
  const m = GITHUB_REPO.exec(url.trim());
  if (!m) return null;
  return `${m[2]}/${m[3]}`;
}

const DAY = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2026-12-03")
  .refine((s) => !Number.isNaN(Date.parse(`${s}T00:00:00Z`)), "Not a real date");

const Tags = z
  .array(line(24))
  .max(LIMITS.stackTags, `At most ${LIMITS.stackTags} tags`)
  .transform((a) => [...new Set(a.filter(Boolean))]);

export const ProjectInput = z.object({
  title: reqLine(80, "Give the project a title"),
  summary: line(160).default(""),
  url: WebUrl,
  repoUrl: OptUrl,
  stack: Tags.default([]),
});
export const ProjectPatch = ProjectInput.partial();

export const MilestoneInput = z.object({
  title: reqLine(100, "What happened?"),
  body: block(500).default(""),
  date: DAY,
  url: OptUrl,
});
export const MilestonePatch = MilestoneInput.partial();

export const TestimonialInput = z.object({
  name: reqLine(60, "Who said it?"),
  role: line(60).default(""),
  company: line(60).default(""),
  quote: z.string().transform(cleanBlock).pipe(z.string().min(12, "The quote is a bit short").max(600)),
  rating: z.number().int().min(1).max(5).nullish().transform((v) => v ?? null),
});
export const TestimonialPatch = TestimonialInput.partial();

/** Public submission: same fields + honeypot. */
export const TestimonialSubmit = TestimonialInput.extend({
  website: z.string().max(200).optional(),
});

export const AvailabilityInput = z
  .object({
    status: z.enum(["available", "booked", "hiring", "closed"]),
    bookedUntil: z.union([DAY, z.literal(""), z.null()]).optional().transform((v) => v || null),
    services: z
      .array(line(40))
      .max(LIMITS.services, `At most ${LIMITS.services} services`)
      .default([])
      .transform((a) => [...new Set(a.filter(Boolean))]),
    rate: line(60).default(""),
    bookingUrl: OptUrl,
    responseTime: line(40).default(""),
  })
  .transform((a) => ({ ...a, bookedUntil: a.status === "booked" ? a.bookedUntil : null }));

export const ReorderInput = z.object({ ids: z.array(z.string().max(64)).min(1).max(LIMITS.projects) });
