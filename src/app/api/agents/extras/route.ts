import { getExtras, saveProfileDraft, setDownloads, setHours, setLinks } from "@/features/agents/server/extras";
import { fileLimitsFor, listFiles } from "@/features/agents/server/files";
import { withSession } from "@/features/agents/server/http";

export const dynamic = "force-dynamic";

/** Dashboard (session): links, hours, downloads working copy + files. */
export async function GET(req: Request) {
  return withSession(req, async (user, origin) => {
    const [extras, files, limits] = await Promise.all([getExtras(user), listFiles(user, origin), fileLimitsFor(user)]);
    return Response.json({ extras, files, limits });
  });
}

/** PUT { links?, hours?, downloads? } */
export async function PUT(req: Request) {
  return withSession(req, async (user) => {
    const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    if ("links" in b) await setLinks(user, b.links);
    if ("hours" in b) await setHours(user, b.hours);
    if ("downloads" in b) await setDownloads(user, b.downloads);
    return Response.json({ extras: await getExtras(user) });
  });
}

/** POST { submit? } -> private draft (optionally submitted for review). */
export async function POST(req: Request) {
  return withSession(req, async (user) => {
    const b = (await req.json().catch(() => ({}))) as { submit?: unknown };
    return Response.json(await saveProfileDraft(user, { submit: b.submit === true, source: "web" }), { status: 201 });
  });
}
