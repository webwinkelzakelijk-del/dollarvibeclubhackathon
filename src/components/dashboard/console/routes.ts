import "server-only";
import fs from "node:fs";
import path from "node:path";

/**
 * Does /dashboard/<seg> exist in this build? Lanes merge at different times; the console hides
 * links to pages that are not here yet instead of linking to a 404.
 * Checks the source tree (dev, and production containers that keep src/) and the build output.
 */
const cache = new Map<string, boolean>();
export function hasRoute(seg: string): boolean {
  const hit = cache.get(seg);
  if (hit !== undefined) return hit;
  const cwd = process.cwd();
  const [base, ...rest] = seg.split("/");
  const candidates = [
    path.join(cwd, "src", "app", base, ...rest, "page.tsx"),
    path.join(cwd, "src", "app", base, ...rest, "page.ts"),
    path.join(cwd, ".next", "server", "app", base, ...rest, "page.js"),
  ];
  const ok = candidates.some((p) => {
    try {
      return fs.existsSync(p);
    } catch {
      return false;
    }
  });
  cache.set(seg, ok);
  return ok;
}
