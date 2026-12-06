import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { demoSettings } from "@/db/schema-demo";
import { artHashOf } from "@/lib/art";
import { hashPassword, newId, randomToken } from "@/lib/crypto";
import { emitEvent } from "@/lib/events";
import type { Profile } from "@/lib/profile";
import { renderKit } from "@/lib/room-kits";
import { openSlots } from "@/lib/rooms";
import { sanitizeSvg } from "@/lib/svg-sanitize";
import { DEMO_BRANDS, DEMO_BRAND_SLUGS, DEMO_OWNER_NAME, type DemoBrand } from "./brands";

/**
 * Seeds the FICTIONAL demo brands (./brands.ts) so the district reads as a growing city.
 *  - Idempotent: only brands whose slug is not in `rooms` yet are added; runs once per process.
 *  - Placement goes through `openSlots()` (the same open-edge rule the admin approval uses, brief p.4), one
 *    brand at a time in list order, AFTER the brief's ten (seedIfEmpty runs first inside getDb()), so the cluster
 *    stays contiguous around Tribe Center and the brief's brands stay closest to the plaza.
 *  - Stored like the brief's seed rooms (is_seed = true, an approved "seed" version): analytics and leads for
 *    them are flagged DEMO by the existing business code, and no world events are emitted (no fake arrivals).
 *  - VT_HIDE_DEMO_BRANDS=1 skips seeding and hides them; admins can hide/show them at runtime (/admin).
 */

const SETTING_HIDDEN = "hide_fictional_brands";

export function demoHiddenByEnv(): boolean {
  return process.env.VT_HIDE_DEMO_BRANDS === "1";
}

/** true when the fictional demo brands are hidden (env flag or the admin toggle). */
export async function demoBrandsHidden(): Promise<boolean> {
  if (demoHiddenByEnv()) return true;
  const db = await getDb();
  const [row] = await db
    .select({ value: demoSettings.value })
    .from(demoSettings)
    .where(eq(demoSettings.key, SETTING_HIDDEN))
    .limit(1)
    .catch(() => [] as { value: unknown }[]); // table not migrated yet (hot reload): shown
  return row?.value === true;
}

export async function setDemoBrandsHidden(hidden: boolean): Promise<boolean> {
  const db = await getDb();
  await db
    .insert(demoSettings)
    .values({ key: SETTING_HIDDEN, value: hidden, updatedAt: new Date() })
    .onConflictDoUpdate({ target: demoSettings.key, set: { value: hidden, updatedAt: new Date() } });
  // clients refetch /api/world on this (public, no private data)
  await emitEvent("world.refresh", null, { reason: hidden ? "demo_hidden" : "demo_shown" });
  return demoBrandsHidden();
}

function publicOrigin(): string {
  const o = process.env.PUBLIC_URL || process.env.PUBLIC_ORIGIN || process.env.NEXT_PUBLIC_SITE_URL || "https://vibetribe.apps.breezedeploy.dev";
  return o.replace(/\/+$/, "");
}

export function demoProfile(d: DemoBrand): Profile {
  return {
    name: d.name,
    tagline: d.tagline,
    ownerName: DEMO_OWNER_NAME,
    category: d.category,
    country: "Fictional demo",
    headline: `${d.name} · fictional demo business`,
    story: `${d.about} DEMO: ${d.name} is a fictional business, not a real company. It shows what a room in Vibe Tribe can look like. Want one like it for your own business? Open a room and let your agent build it.`,
    cta: { label: "Open a room like this", url: `${publicOrigin()}/signup?ref=demo-${d.slug}` },
    contact: {},
    featuredWork: [],
    brand: { primary: d.primary, accent: d.accent },
    building: { style: d.style, floors: d.floors, rooftop: d.rooftop, logoOnFacade: true },
  };
}

/** Brands already seeded: bring their seed version's profile + kit art up to date with ./brands.ts (no-op when equal). */
async function refreshExisting(slugs: string[]): Promise<void> {
  if (!slugs.length) return;
  const db = await getDb();
  const rows = await db
    .select({ slug: schema.rooms.slug, versionId: schema.roomVersions.id, profile: schema.roomVersions.profile })
    .from(schema.rooms)
    .innerJoin(schema.roomVersions, eq(schema.roomVersions.id, schema.rooms.approvedVersionId))
    .where(and(inArray(schema.rooms.slug, slugs), eq(schema.rooms.isSeed, true), eq(schema.roomVersions.source, "seed")));
  for (const r of rows) {
    const d = DEMO_BRANDS.find((x) => x.slug === r.slug);
    if (!d) continue;
    const profile = demoProfile(d);
    if (JSON.stringify(profile) === JSON.stringify(r.profile)) continue;
    const kit = renderKit(d.kit, { primary: d.primary, accent: d.accent }, { name: d.name, category: d.category });
    const artSvg = sanitizeSvg(kit.svg);
    await db
      .update(schema.roomVersions)
      .set({ profile, artSvg, mainframe: kit.mainframe, artHash: artHashOf({ artKind: "svg", artSvg, artPng: null }) })
      .where(eq(schema.roomVersions.id, r.versionId));
  }
}

async function seedMissing(): Promise<number> {
  if (demoHiddenByEnv()) return 0;
  const db = await getDb();
  const have = new Set(
    (await db.select({ slug: schema.rooms.slug }).from(schema.rooms).where(inArray(schema.rooms.slug, [...DEMO_BRAND_SLUGS]))).map((r) => r.slug),
  );
  await refreshExisting([...have]);
  const missing = DEMO_BRANDS.filter((d) => !have.has(d.slug));
  let added = 0;
  for (const d of missing) {
    const [slot] = await openSlots({ includeHiddenDemo: true });
    if (!slot) break;
    const now = new Date();
    const userId = newId("usr");
    await db.insert(schema.users).values({
      id: userId,
      username: `demo-${d.slug}`.slice(0, 40),
      email: `demo-${d.slug}@vibetribe.test`,
      displayName: DEMO_OWNER_NAME,
      passwordHash: hashPassword(randomToken()),
      role: "member",
      membershipPaidAt: now,
      agentConnectedAt: now,
    });
    if (d.plan !== "starter") await db.insert(schema.subscriptions).values({ id: newId("sub"), userId, plan: d.plan, status: "active", simulated: true });
    const profile = demoProfile(d);
    const kit = renderKit(d.kit, { primary: d.primary, accent: d.accent }, { name: d.name, category: d.category });
    const roomId = newId("room");
    const versionId = newId("ver");
    await db.insert(schema.rooms).values({ id: roomId, slug: d.slug, ownerId: userId, gridX: slot[0], gridY: slot[1], isSeed: true, placedAt: now });
    await db.insert(schema.roomVersions).values({
      id: versionId,
      roomId,
      version: 1,
      status: "approved",
      source: "seed",
      artKind: "svg",
      artSvg: sanitizeSvg(kit.svg),
      mainframe: kit.mainframe,
      profile,
      submittedAt: now,
      reviewedAt: now,
    });
    await db.update(schema.rooms).set({ approvedVersionId: versionId }).where(eq(schema.rooms.id, roomId));
    added++;
  }
  if (added) console.log(`[demo] seeded ${added} fictional demo brands`);
  return added;
}

const g = globalThis as unknown as { __vtDemoBrands?: Promise<number> };

/** Seeds the missing fictional brands once per process (cheap after the first call). */
export function ensureDemoBrands(): Promise<number> {
  g.__vtDemoBrands ??= seedMissing().catch((e) => {
    console.error("[demo] seeding fictional brands failed", e);
    g.__vtDemoBrands = undefined;
    return 0;
  });
  return g.__vtDemoBrands;
}

/** For the admin demo seed endpoint: seed now (idempotent) and report. */
export async function seedDemoBrandsNow(): Promise<string> {
  g.__vtDemoBrands = undefined;
  const n = await ensureDemoBrands();
  const hidden = await demoBrandsHidden();
  return `${n} added (${DEMO_BRANDS.length} fictional brands in total)${hidden ? "; currently hidden" : ""}`;
}
