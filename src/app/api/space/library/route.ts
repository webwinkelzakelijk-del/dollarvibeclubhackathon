import { CATEGORIES, fullLibrary } from "@/features/space/library";
import { readKitManifest } from "@/features/space/server/space";

export const dynamic = "force-dynamic";

/** Public: the asset library (code-made + Lane E's kit props + "custom"), by category. */
export async function GET(req: Request) {
  const cat = new URL(req.url).searchParams.get("category");
  const assets = fullLibrary(readKitManifest(), { custom: true }).filter((a) => !cat || a.category.toLowerCase() === cat.toLowerCase());
  return Response.json({ categories: CATEGORIES, assets }, { headers: { "Cache-Control": "public, max-age=300" } });
}
