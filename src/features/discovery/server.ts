import "server-only";
import { after } from "next/server";
import { and, eq, inArray, lt, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { discoveryCache, discoveryMatches } from "@/db/schema-discovery";
import { listLiveRooms, type LiveRoom } from "@/lib/rooms";
import { sha256 } from "@/lib/crypto";
import { askClaude, claudeEnabled, parseJson } from "./claude";
import { buildGraph, reasonLabel, scorePairs, templateTour, type Match, type MatchGraph, type PairScore, type TourScript } from "./match";

/**
 * Lane H server logic. Everything is computed lazily from the live rooms and cached in Postgres:
 *  - pair intros in discovery_matches, keyed by BOTH approved version ids (a re-approved room gets fresh intros)
 *  - Claude's per-room picks + tour scripts in discovery_cache, keyed by version ids / world signature
 * Nothing blocks a request on Claude: we answer with templates and enrich in `after()`.
 */

export type MatchesResponse = {
  sig: string;
  source: "template" | "claude" | "mixed";
  pending: boolean;
  matches: MatchGraph;
};

const CANDIDATES = 6;

export function worldSig(rooms: LiveRoom[]): string {
  return sha256(rooms.map((r) => `${r.slug}:${r.versionId}`).sort().join(",")).slice(0, 16);
}

function pairKey(a: LiveRoom, b: LiveRoom): string {
  return [a.versionId, b.versionId].sort().join("|");
}

function candidatesFor(slug: string, pairs: PairScore[], n = CANDIDATES): { slug: string; p: PairScore }[] {
  return pairs
    .filter((p) => p.a === slug || p.b === slug)
    .map((p) => ({ slug: p.a === slug ? p.b : p.a, p }))
    .sort((x, y) => y.p.score - x.p.score)
    .slice(0, n);
}

function pickKey(room: LiveRoom, cands: { slug: string }[], bySlug: Map<string, LiveRoom>): string {
  return `pick:v1:${room.versionId}:${sha256(cands.map((c) => bySlug.get(c.slug)!.versionId).join(",")).slice(0, 12)}`;
}

type Pick = { slug: string; intro: string };

/** Run work after the response when inside a request; otherwise fire and forget. */
function background(fn: () => Promise<void>) {
  const run = () => fn().catch((e) => console.warn("[discovery] background task failed:", e instanceof Error ? e.message : e));
  try {
    after(run);
  } catch {
    void run();
  }
}

async function tryLock(name: string, ttlSeconds: number): Promise<boolean> {
  const db = await getDb();
  const key = `lock:${name}`;
  const rows = await db
    .insert(discoveryCache)
    .values({ key, value: { at: Date.now() } })
    .onConflictDoUpdate({
      target: discoveryCache.key,
      set: { value: { at: Date.now() }, createdAt: new Date() },
      where: lt(discoveryCache.createdAt, new Date(Date.now() - ttlSeconds * 1000)),
    })
    .returning({ key: discoveryCache.key });
  return rows.length > 0;
}

async function unlock(name: string) {
  const db = await getDb();
  await db.delete(discoveryCache).where(eq(discoveryCache.key, `lock:${name}`));
}

async function cacheGet<T>(keys: string[]): Promise<Map<string, T>> {
  if (!keys.length) return new Map();
  const db = await getDb();
  const rows = await db.select().from(discoveryCache).where(inArray(discoveryCache.key, keys));
  return new Map(rows.map((r) => [r.key, r.value as T]));
}

async function cacheSet(key: string, value: unknown) {
  const db = await getDb();
  await db.insert(discoveryCache).values({ key, value }).onConflictDoUpdate({ target: discoveryCache.key, set: { value, createdAt: new Date() } });
}

/* ----------------------------------- matches ---------------------------------- */

export async function getMatches(opts: { rooms?: LiveRoom[]; enrich?: boolean } = {}): Promise<MatchesResponse> {
  const rooms = opts.rooms ?? (await listLiveRooms());
  const sig = worldSig(rooms);
  const bySlug = new Map(rooms.map((r) => [r.slug, r]));
  const pairs = scorePairs(rooms);
  const pairBy = new Map<string, PairScore>();
  for (const p of pairs) pairBy.set(`${p.a}|${p.b}`, p).set(`${p.b}|${p.a}`, p);
  const graph = buildGraph(rooms, pairs);

  // Claude's per-room picks (re-ranking among the top candidates), if any were computed already.
  const ai = claudeEnabled();
  const pickKeys = new Map<string, string>();
  for (const r of rooms) pickKeys.set(r.slug, pickKey(r, candidatesFor(r.slug, pairs), bySlug));
  const picks = ai ? await cacheGet<Pick[]>([...pickKeys.values()]) : new Map<string, Pick[]>();

  let claudeRooms = 0;
  for (const r of rooms) {
    const pk = picks.get(pickKeys.get(r.slug)!);
    if (!pk?.length) continue;
    const list: Match[] = [];
    for (const p of pk) {
      const ps = pairBy.get(`${r.slug}|${p.slug}`);
      if (!ps || list.some((m) => m.slug === p.slug)) continue;
      list.push({ slug: p.slug, score: ps.score, intro: p.intro, reasons: ps.reasons.map(reasonLabel), source: "claude" });
    }
    if (list.length) {
      graph[r.slug] = list.slice(0, 3);
      claudeRooms++;
    }
  }

  // Pair-intro cache keyed by both version ids: Claude intros written for one side are reused for the other.
  const db = await getDb();
  const wanted = new Map<string, { a: LiveRoom; b: LiveRoom; m: Match }[]>();
  for (const [slug, list] of Object.entries(graph))
    for (const m of list) {
      const a = bySlug.get(slug)!;
      const b = bySlug.get(m.slug)!;
      const k = pairKey(a, b);
      (wanted.get(k) ?? wanted.set(k, []).get(k)!).push({ a, b, m });
    }
  const keys = [...wanted.keys()];
  const stored = keys.length ? await db.select().from(discoveryMatches).where(inArray(discoveryMatches.pairKey, keys)) : [];
  const storedBy = new Map(stored.map((s) => [s.pairKey, s]));
  const missing: (typeof discoveryMatches.$inferInsert)[] = [];
  for (const [k, uses] of wanted) {
    const s = storedBy.get(k);
    if (s?.source === "claude") for (const u of uses) if (u.m.source === "template") Object.assign(u.m, { intro: s.intro, source: "claude" });
    if (!s) {
      const { a, b, m } = uses.find((u) => u.m.source === "claude") ?? uses[0];
      missing.push({ pairKey: k, versionA: a.versionId, versionB: b.versionId, roomA: a.id, roomB: b.id, score: m.score, intro: m.intro, source: m.source });
    }
  }
  if (missing.length) await db.insert(discoveryMatches).values(missing).onConflictDoNothing();

  const pending = ai && claudeRooms < rooms.length;
  if (pending && opts.enrich !== false) background(async () => void (await enrichMatches()));
  return { sig, source: !ai || claudeRooms === 0 ? "template" : claudeRooms === rooms.length ? "claude" : "mixed", pending, matches: graph };
}

const MATCH_SYSTEM = `You are the matchmaker of Vibe Tribe, an isometric world where small businesses and creators open rooms side by side.
For one business you get up to 6 candidate neighbours. Choose the 3 they should meet first: favour concrete, complementary value (one offers what the other needs), then shared audience or craft.
For each pick write one short, warm, professional, specific line (max 28 words) on why these two should meet, naming both. No hype, no slang, no emojis, no invented facts or numbers.
Reply with JSON only: {"picks":[{"slug":"...","intro":"..."}]}`;

function brief(r: LiveRoom): string {
  const p = r.profile;
  return [
    `slug: ${r.slug}`,
    `name: ${p.name}`,
    `category: ${p.category}`,
    `from: ${[p.region, p.country].filter(Boolean).join(", ")}`,
    `tagline: ${p.tagline}`,
    `story: ${p.story.slice(0, 400)}`,
    p.audience ? `audience: ${p.audience}` : "",
    p.problem ? `problem: ${p.problem}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

let enriching = false;

/** Ask Claude to re-rank + write intros for every room whose picks aren't cached yet. Best-effort, bounded. */
export async function enrichMatches(maxRooms = 24): Promise<number> {
  if (!claudeEnabled() || enriching) return 0;
  if (!(await tryLock("enrich-matches", 120))) return 0;
  enriching = true;
  let done = 0;
  try {
    const rooms = await listLiveRooms();
    const bySlug = new Map(rooms.map((r) => [r.slug, r]));
    const pairs = scorePairs(rooms);
    const todo: { room: LiveRoom; key: string; cands: { slug: string; p: PairScore }[] }[] = [];
    const keyFor = new Map(rooms.map((r) => [r.slug, pickKey(r, candidatesFor(r.slug, pairs), bySlug)]));
    const have = await cacheGet<Pick[]>([...keyFor.values()]);
    for (const r of rooms) if (!have.has(keyFor.get(r.slug)!)) todo.push({ room: r, key: keyFor.get(r.slug)!, cands: candidatesFor(r.slug, pairs) });
    const db = await getDb();
    const queue = todo.slice(0, maxRooms);
    const worker = async () => {
      for (let job = queue.shift(); job; job = queue.shift()) {
        if (job.cands.length === 0) continue;
        try {
          const text = await askClaude(
            MATCH_SYSTEM,
            `BUSINESS\n${brief(job.room)}\n\nCANDIDATES\n${job.cands.map((c, i) => `#${i + 1} (hint: ${c.p.reasons.map(reasonLabel).join("; ") || "none"})\n${brief(bySlug.get(c.slug)!)}`).join("\n\n")}`,
            700,
          );
          const parsed = parseJson<{ picks: Pick[] }>(text);
          const valid = (parsed.picks ?? [])
            .filter((p) => job.cands.some((c) => c.slug === p.slug) && typeof p.intro === "string" && p.intro.trim())
            .map((p) => ({ slug: p.slug, intro: p.intro.trim().slice(0, 240) }))
            .slice(0, 3);
          if (valid.length < Math.min(3, job.cands.length)) {
            for (const c of job.cands) if (valid.length < 3 && !valid.some((v) => v.slug === c.slug)) valid.push({ slug: c.slug, intro: c.p.intro });
          }
          await cacheSet(job.key, valid);
          for (const v of valid) {
            const other = bySlug.get(v.slug)!;
            const k = pairKey(job.room, other);
            const ps = job.cands.find((c) => c.slug === v.slug)!.p;
            await db
              .insert(discoveryMatches)
              .values({ pairKey: k, versionA: job.room.versionId, versionB: other.versionId, roomA: job.room.id, roomB: other.id, score: ps.score, intro: v.intro, source: "claude" })
              .onConflictDoUpdate({ target: discoveryMatches.pairKey, set: { intro: v.intro, source: "claude", createdAt: new Date() } });
          }
          done++;
        } catch (e) {
          console.warn(`[discovery] Claude match for ${job.room.slug} failed:`, e instanceof Error ? e.message : e);
        }
      }
    };
    await Promise.all([worker(), worker(), worker()]);
  } finally {
    enriching = false;
    await unlock("enrich-matches");
  }
  return done;
}

/** Matches for one room (used by MCP + profile tab SSR if ever needed). */
export async function getMatchesFor(slug: string): Promise<{ room: LiveRoom; matches: (Match & { room: LiveRoom })[] } | null> {
  const rooms = await listLiveRooms();
  const room = rooms.find((r) => r.slug === slug);
  if (!room) return null;
  const g = await getMatches({ rooms });
  const by = new Map(rooms.map((r) => [r.slug, r]));
  return { room, matches: (g.matches[slug] ?? []).map((m) => ({ ...m, room: by.get(m.slug)! })) };
}

/* ------------------------------------- tour ----------------------------------- */

export type TourResponse = TourScript & { pending: boolean };

const TOUR_SYSTEM = `You narrate a guided walking tour of Vibe Tribe, an isometric world of small business rooms. The tour is read aloud by a speech synthesizer and shown as captions.
For each stop write ONE short paragraph (40-70 words) in a calm, professional, warm voice, like a knowledgeable host walking a guest through a business district. Concrete and conversational, second person. Say what the business does and who runs it, using only the facts given. End every stop except the last with a natural bridge to the next stop that says why the two are related (use the hint). The last stop closes the tour in one sentence inviting the visitor to step into a room and meet its owner.
No emojis, no markdown, no invented numbers or claims, no exclamation marks in a row.
Reply with JSON only: {"title":"...","stops":[{"slug":"...","text":"..."}]} with the stops in the given order.`;

export async function getTour(opts: { enrich?: boolean } = {}): Promise<TourResponse> {
  const rooms = await listLiveRooms();
  const sig = worldSig(rooms);
  const ai = claudeEnabled();
  if (ai) {
    const hit = (await cacheGet<TourScript>([`tour:v1:${sig}`])).get(`tour:v1:${sig}`);
    if (hit) return { ...hit, pending: false };
  }
  // Use the (possibly Claude-refined) match intros for the bridges.
  const pairs = scorePairs(rooms);
  const g = await getMatches({ rooms, enrich: opts.enrich });
  for (const p of pairs) {
    const m = g.matches[p.a]?.find((x) => x.slug === p.b) ?? g.matches[p.b]?.find((x) => x.slug === p.a);
    if (m) p.intro = m.intro;
  }
  const script = templateTour(rooms, pairs, sig);
  if (ai && opts.enrich !== false) background(() => writeTour(rooms, script));
  return { ...script, pending: ai };
}

async function writeTour(rooms: LiveRoom[], template: TourScript) {
  if (!(await tryLock(`tour-${template.sig}`, 90))) return;
  try {
    const by = new Map(rooms.map((r) => [r.slug, r]));
    const user = template.stops
      .map((s, i) => `STOP ${i + 1}\n${brief(by.get(s.slug)!)}${s.nextReason ? `\nbridge hint to next stop: ${s.nextReason}` : "\n(last stop)"}`)
      .join("\n\n");
    const text = await askClaude(TOUR_SYSTEM, user, 2500, 45_000);
    const parsed = parseJson<{ title?: string; stops: { slug: string; text: string }[] }>(text);
    const stops = template.stops.map((s, i) => {
      const w = parsed.stops?.find((x) => x.slug === s.slug) ?? parsed.stops?.[i];
      return w?.text?.trim() ? { ...s, text: w.text.trim().slice(0, 700) } : s;
    });
    await cacheSet(`tour:v1:${template.sig}`, { title: parsed.title?.slice(0, 80) || template.title, stops, source: "claude", sig: template.sig } satisfies TourScript);
  } finally {
    await unlock(`tour-${template.sig}`);
  }
}

/* ---------------------------------- housekeeping -------------------------------- */

/** Drop cache rows for worlds that no longer exist (cheap; called opportunistically). */
export async function pruneCache(): Promise<void> {
  const db = await getDb();
  await db.delete(discoveryCache).where(and(sql`${discoveryCache.key} LIKE 'tour:%'`, lt(discoveryCache.createdAt, new Date(Date.now() - 14 * 86_400_000))));
}
