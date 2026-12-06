/** F-4 agents-live: client-safe types, plan limits and link metadata (no server imports). */
import type { LinkKind } from "@/lib/profile";

export type FileKind = "pdf" | "image" | "zip" | "doc" | "sheet" | "slides" | "text";

export type FileDTO = {
  id: string;
  filename: string;
  kind: FileKind;
  mime: string;
  size: number;
  title: string;
  description: string | null;
  downloads: number;
  createdAt: string;
  /** Always /api/downloads/<id> (attachment, nosniff); public once an approved version lists it. */
  url: string;
};

export type FilePlanLimits = { plan: string; label: string; maxBytes: number; maxFiles: number; totalBytes: number; next: string | null };

const MB = 1024 * 1024;
export const FILE_LIMITS = {
  starter: { label: "Starter", maxBytes: 5 * MB, maxFiles: 5, totalBytes: 20 * MB },
  pro: { label: "Pro", maxBytes: 12 * MB, maxFiles: 20, totalBytes: 80 * MB },
  flagship: { label: "Flagship", maxBytes: 20 * MB, maxFiles: 50, totalBytes: 200 * MB },
} as const;

export function filePlanLimits(plan: string | null | undefined): FilePlanLimits {
  const id = plan === "pro" || plan === "flagship" ? plan : "starter";
  const l = FILE_LIMITS[id];
  const next = id === "starter" ? "Pro lifts this to 12 MB per file and 20 files (/dashboard/plan)." : id === "pro" ? "Flagship lifts this to 20 MB per file and 50 files." : null;
  return { plan: id, label: l.label, maxBytes: l.maxBytes, maxFiles: l.maxFiles, totalBytes: l.totalBytes, next };
}

export const ACCEPT_ATTR = ".pdf,.png,.jpg,.jpeg,.webp,.gif,.zip,.docx,.xlsx,.pptx,.odt,.ods,.odp,.txt,.csv,.md";

export const FILE_KIND_LABEL: Record<FileKind, string> = { pdf: "PDF", image: "Image", zip: "ZIP", doc: "Document", sheet: "Spreadsheet", slides: "Slides", text: "Text" };

export function fmtBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < MB) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / MB).toFixed(n < 10 * MB ? 1 : 0)} MB`;
}

/** Display name + short glyph per link kind (glyphs are drawn as mono text in the HOLO style; no brand logos). */
export const LINK_META: Record<LinkKind, { name: string; glyph: string }> = {
  website: { name: "Website", glyph: "WWW" },
  x: { name: "X", glyph: "X" },
  linkedin: { name: "LinkedIn", glyph: "IN" },
  instagram: { name: "Instagram", glyph: "IG" },
  youtube: { name: "YouTube", glyph: "YT" },
  tiktok: { name: "TikTok", glyph: "TT" },
  github: { name: "GitHub", glyph: "GH" },
  discord: { name: "Discord", glyph: "DC" },
  facebook: { name: "Facebook", glyph: "FB" },
  threads: { name: "Threads", glyph: "TH" },
  bluesky: { name: "Bluesky", glyph: "BS" },
  mastodon: { name: "Mastodon", glyph: "MA" },
  twitch: { name: "Twitch", glyph: "TW" },
  spotify: { name: "Spotify", glyph: "SP" },
  whatsapp: { name: "WhatsApp", glyph: "WA" },
  telegram: { name: "Telegram", glyph: "TG" },
  pinterest: { name: "Pinterest", glyph: "PI" },
  dribbble: { name: "Dribbble", glyph: "DR" },
  behance: { name: "Behance", glyph: "BE" },
  substack: { name: "Substack", glyph: "SU" },
  medium: { name: "Medium", glyph: "ME" },
  calendar: { name: "Booking", glyph: "CAL" },
  shop: { name: "Shop", glyph: "SHOP" },
  podcast: { name: "Podcast", glyph: "POD" },
  email: { name: "Email", glyph: "@" },
  custom: { name: "Link", glyph: "↗" },
};

/** Guess the kind from a URL (dashboard + agents can omit kind). */
export function guessLinkKind(url: string): LinkKind {
  const u = url.toLowerCase();
  if (u.startsWith("mailto:")) return "email";
  const host = (/^https?:\/\/([^/?#]+)/.exec(u)?.[1] ?? "").replace(/^www\./, "");
  const map: [RegExp, LinkKind][] = [
    [/(^|\.)(x|twitter)\.com$/, "x"],
    [/linkedin\.com$/, "linkedin"],
    [/instagram\.com$/, "instagram"],
    [/(youtube\.com|youtu\.be)$/, "youtube"],
    [/tiktok\.com$/, "tiktok"],
    [/github\.com$/, "github"],
    [/(discord\.gg|discord\.com)$/, "discord"],
    [/(facebook\.com|fb\.com)$/, "facebook"],
    [/threads\.net$/, "threads"],
    [/bsky\.app$/, "bluesky"],
    [/twitch\.tv$/, "twitch"],
    [/spotify\.com$/, "spotify"],
    [/(wa\.me|whatsapp\.com)$/, "whatsapp"],
    [/(t\.me|telegram\.me)$/, "telegram"],
    [/pinterest\./, "pinterest"],
    [/dribbble\.com$/, "dribbble"],
    [/behance\.net$/, "behance"],
    [/substack\.com$/, "substack"],
    [/medium\.com$/, "medium"],
    [/(calendly\.com|cal\.com)$/, "calendar"],
  ];
  for (const [re, k] of map) if (re.test(host)) return k;
  return "website";
}

export const DAY_LABEL: Record<string, string> = { mon: "Mon", tue: "Tue", wed: "Wed", thu: "Thu", fri: "Fri", sat: "Sat", sun: "Sun" };
