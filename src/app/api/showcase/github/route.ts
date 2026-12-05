import { githubCard } from "@/features/showcase/server/github";
import { parseGithubRepo } from "@/features/showcase/server/validate";
import { handle } from "@/features/showcase/server/http";

export const dynamic = "force-dynamic";

/** Public: GitHub card for ?repo=owner/name or ?url=https://github.com/owner/name (cached 1 h in Postgres). */
export function GET(req: Request) {
  return handle(async () => {
    const q = new URL(req.url).searchParams;
    const repo = q.get("repo") ?? parseGithubRepo(q.get("url"));
    if (!repo) return Response.json({ error: "Pass ?repo=owner/name" }, { status: 400 });
    const card = await githubCard(repo);
    if (!card) return Response.json({ error: "Repository not found or not public" }, { status: 404, headers: { "Cache-Control": "public, max-age=300" } });
    return Response.json({ card }, { headers: { "Cache-Control": "public, max-age=600, stale-while-revalidate=3600" } });
  });
}
