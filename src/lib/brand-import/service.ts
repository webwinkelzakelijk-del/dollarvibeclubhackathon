import "server-only";
import { and, eq, gt } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { User } from "@/db/schema";
import { HttpError } from "@/lib/auth";
import { newId } from "@/lib/crypto";
import { importBrand, type BrandImportResult } from "./index";
import { FetchBlocked } from "./net";

/** 10 imports per minute per member (per instance; imports are cheap but hit third-party sites). */
const WINDOW_MS = 60_000;
const LIMIT = 10;
const hits = new Map<string, number[]>();

export function checkRateLimit(userId: string, now = Date.now()): { ok: true } | { ok: false; retryAfterS: number } {
  const recent = (hits.get(userId) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= LIMIT) {
    hits.set(userId, recent);
    return { ok: false, retryAfterS: Math.ceil((WINDOW_MS - (now - recent[0])) / 1000) };
  }
  recent.push(now);
  hits.set(userId, recent);
  if (hits.size > 5000) for (const [k, v] of hits) if (!v.some((t) => now - t < WINDOW_MS)) hits.delete(k);
  return { ok: true };
}

export type StoredImport = BrandImportResult & { importId: string };

/** Run an import for a member: rate-limited, errors as HttpError, proposal stored for 24 h. */
export async function runBrandImport(user: User, url: string): Promise<StoredImport> {
  const rl = checkRateLimit(user.id);
  if (!rl.ok) throw new HttpError(429, `Too many imports. Try again in ${rl.retryAfterS} s (limit ${LIMIT} per minute).`);
  let result: BrandImportResult;
  try {
    result = await importBrand(url);
  } catch (e) {
    if (e instanceof FetchBlocked) throw new HttpError(400, e.message);
    console.error("[brand-import]", e);
    throw new HttpError(502, "Couldn't import that website. Check the address or fill the brand in by hand.");
  }
  const db = await getDb();
  const importId = newId("imp");
  await db.insert(schema.brandImports).values({ id: importId, userId: user.id, url: result.url.slice(0, 2000), result: result as unknown as Record<string, unknown> });
  return { ...result, importId };
}

/** Load a stored proposal (owner only, last 24 h). */
export async function getBrandImport(user: User, importId: string): Promise<BrandImportResult | null> {
  const db = await getDb();
  const [row] = await db
    .select()
    .from(schema.brandImports)
    .where(and(eq(schema.brandImports.id, importId), eq(schema.brandImports.userId, user.id), gt(schema.brandImports.createdAt, new Date(Date.now() - 864e5))))
    .limit(1);
  return (row?.result as unknown as BrandImportResult) ?? null;
}
