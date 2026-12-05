import "server-only";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { showcaseGithubCache } from "@/db/schema-showcase";
import { safeFetch } from "@/lib/brand-import/net";
import type { GithubCard } from "../types";

/**
 * Public repo stats for GitHub cards. Fetched through Lane A's SSRF-hardened safeFetch
 * (only ever https://api.github.com/repos/<owner>/<repo>), cached 1 h in Postgres
 * (misses too, so a 404 or a rate-limit doesn't hammer the API). Unauthenticated: 60 req/h/IP is
 * plenty with the cache.
 */
const TTL_MS = 60 * 60 * 1000;
const REPO = /^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/;

type Raw = {
  full_name?: string;
  html_url?: string;
  description?: string | null;
  stargazers_count?: number;
  forks_count?: number;
  language?: string | null;
  pushed_at?: string | null;
  archived?: boolean;
  private?: boolean;
};

function toCard(repo: string, raw: Raw, fetchedAt: Date): GithubCard {
  return {
    repo: raw.full_name ?? repo,
    url: `https://github.com/${raw.full_name ?? repo}`,
    description: raw.description ? String(raw.description).slice(0, 300) : null,
    stars: Number(raw.stargazers_count ?? 0),
    forks: Number(raw.forks_count ?? 0),
    language: raw.language ? String(raw.language).slice(0, 40) : null,
    pushedAt: raw.pushed_at ?? null,
    archived: !!raw.archived,
    fetchedAt: fetchedAt.toISOString(),
  };
}

const inflight = new Map<string, Promise<GithubCard | null>>();

export async function githubCard(repoIn: string): Promise<GithubCard | null> {
  const repo = repoIn.replace(/\.git$/, "");
  if (!REPO.test(repo)) return null;
  const key = repo.toLowerCase();
  const db = await getDb();
  const [hit] = await db.select().from(showcaseGithubCache).where(eq(showcaseGithubCache.repo, key)).limit(1);
  if (hit && Date.now() - hit.fetchedAt.getTime() < TTL_MS) return hit.status === 200 && hit.data ? toCard(repo, hit.data as Raw, hit.fetchedAt) : null;

  let p = inflight.get(key);
  if (!p) {
    p = (async () => {
      let status = 200;
      let data: Raw | null = null;
      try {
        const r = await safeFetch(new URL(`https://api.github.com/repos/${repo}`), { accept: ["application/json"], maxBytes: 200_000, acceptHeader: "application/vnd.github+json" });
        const j = JSON.parse(r.body.toString("utf8")) as Raw;
        if (j.private) status = 404;
        else
          data = {
            full_name: j.full_name,
            html_url: j.html_url,
            description: j.description,
            stargazers_count: j.stargazers_count,
            forks_count: j.forks_count,
            language: j.language,
            pushed_at: j.pushed_at,
            archived: j.archived,
          };
      } catch (e) {
        const m = /HTTP (\d{3})/.exec((e as Error).message);
        status = m ? Number(m[1]) : 503;
        // Rate-limited or GitHub down: keep serving the stale card if we have one.
        if (hit?.status === 200 && hit.data && status !== 404) return toCard(repo, hit.data as Raw, hit.fetchedAt);
      }
      const now = new Date();
      await db
        .insert(showcaseGithubCache)
        .values({ repo: key, data, status, fetchedAt: now })
        .onConflictDoUpdate({ target: showcaseGithubCache.repo, set: { data, status, fetchedAt: now } });
      return status === 200 && data ? toCard(repo, data, now) : null;
    })().finally(() => inflight.delete(key));
    inflight.set(key, p);
  }
  return p;
}
