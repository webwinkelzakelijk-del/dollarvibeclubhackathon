/**
 * Dev-only: create a draft for a user through the real lifecycle (createDraft), as Lane A's MCP/API would.
 * Usage (server stopped, PGlite is single-process):
 *   npx tsx --conditions=react-server scripts/lane-d-create-draft.ts <username> [variant=1]
 */
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { createDraft } from "@/lib/rooms";

const [username = "demo-cafe", variantArg = "1"] = process.argv.slice(2);
const variant = Number(variantArg);

function art(v: number) {
  const wall = v === 1 ? "#2B3442" : "#3A2F2A";
  const sign = v === 1 ? "DEMO CAFE" : "DEMO CAFE v2";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <style>@keyframes s{0%,100%{opacity:.55}50%{opacity:1}} .scr{animation:s 2s infinite}</style>
  <path d="M256 256 512 384 256 512 0 384Z" fill="#3B2E25" stroke="#F4F1E9" stroke-width="3"/>
  <path d="M256 256 256 120 0 248 0 384Z" fill="${wall}" stroke="#F4F1E9" stroke-width="3"/>
  <path d="M256 256 256 120 512 248 512 384Z" fill="#232B37" stroke="#F4F1E9" stroke-width="3"/>
  <rect x="300" y="190" width="150" height="34" rx="6" fill="#10151D" stroke="#F2C06B" stroke-width="3" transform="skewY(26.57) translate(0,-150)"/>
  <text x="318" y="64" font-family="monospace" font-size="18" fill="#F2C06B" transform="skewY(26.57)">${sign}</text>
  <path d="M190 350 300 405 300 425 190 370Z" fill="#6B4A33" stroke="#F4F1E9" stroke-width="3"/>
  <path d="M190 350 230 330 340 385 300 405Z" fill="#8A6244" stroke="#F4F1E9" stroke-width="3"/>
  <rect class="scr" x="236" y="290" width="70" height="52" rx="4" fill="#72C6BD" stroke="#F4F1E9" stroke-width="3"/>
  <path d="M266 342v14" stroke="#F4F1E9" stroke-width="3"/>
  <circle cx="120" cy="410" r="22" fill="#566675" opacity=".6"/>
  <path d="M110 380c0-30 20-40 20-40s20 10 20 40z" fill="#3E7D5A" stroke="#F4F1E9" stroke-width="3"/>
  ${v > 1 ? '<circle cx="400" cy="420" r="16" fill="#F2C06B" stroke="#F4F1E9" stroke-width="3"/>' : ""}
</svg>`;
}

async function main() {
  const db = await getDb();
  const [user] = await db.select().from(schema.users).where(eq(schema.users.username, username));
  if (!user) throw new Error(`no user ${username}`);
  const { room, version } = await createDraft(user, {
    source: variant === 1 ? "api" : "mcp",
    art: { kind: "svg", svg: art(variant) },
    mainframe: { x: 236, y: 290, w: 70, h: 52 },
    profile: {
      name: "Demo Cafe",
      tagline: "Specialty coffee and a quiet corner to build in.",
      ownerName: "Demo Cafe team",
      category: "Food & drink",
      country: "Belgium",
      region: "Ghent",
      headline: variant > 1 ? "Inside our tiny roastery" : undefined,
      story: "We roast small batches every morning and keep the wifi fast. Built by makers, for makers.",
      audience: "Remote workers and indie hackers who need good coffee.",
      problem: "Finding a cafe where you can actually focus.",
      price: "€3.50 flat white",
      metric: variant > 1 ? { value: "1,240", label: "cups poured last month", asOf: "2026-11-30" } : undefined,
      cta: { label: "See the menu", url: "https://example.com/menu" },
      contact: { email: "hello@example.com" },
      featuredWork: variant > 1 ? [{ title: "Cold brew kit", description: "Our recipe, bottled.", url: "https://example.com/kit" }] : [],
      website: "https://example.com",
    },
  });
  console.log(JSON.stringify({ roomId: room.id, slug: room.slug, versionId: version.id, version: version.version, status: version.status }));
  process.exit(0);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
