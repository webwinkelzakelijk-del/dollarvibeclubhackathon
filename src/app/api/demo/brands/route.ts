import { errorResponse, HttpError, requireAdmin } from "@/lib/auth";
import { demoBrandsHidden, demoHiddenByEnv, seedDemoBrandsNow, setDemoBrandsHidden } from "@/features/demo/brands-seed";
import { DEMO_BRANDS } from "@/features/demo/brands";

export const dynamic = "force-dynamic";

/**
 * C-9: the fictional demo brands (src/features/demo/brands.ts). Admin only.
 *   GET  -> { hidden, envLocked, count }
 *   POST { hidden: boolean } -> hide or show them on the map (live for every visitor)
 *   POST { seed: true }      -> seed any missing ones now (idempotent)
 * The brief's ten brands are never affected.
 */
export async function GET() {
  try {
    await requireAdmin();
    return Response.json({ hidden: await demoBrandsHidden(), envLocked: demoHiddenByEnv(), count: DEMO_BRANDS.length }, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST(req: Request) {
  try {
    await requireAdmin();
    const body = (await req.json().catch(() => ({}))) as { hidden?: unknown; seed?: unknown };
    if (body.seed === true) return Response.json({ result: await seedDemoBrandsNow(), hidden: await demoBrandsHidden() });
    if (typeof body.hidden !== "boolean") throw new HttpError(400, 'Send { "hidden": true | false } or { "seed": true }');
    if (demoHiddenByEnv() && !body.hidden) throw new HttpError(409, "VT_HIDE_DEMO_BRANDS=1 is set on the server; unset it to show the demo brands");
    return Response.json({ hidden: await setDemoBrandsHidden(body.hidden), envLocked: demoHiddenByEnv(), count: DEMO_BRANDS.length });
  } catch (e) {
    return errorResponse(e);
  }
}
