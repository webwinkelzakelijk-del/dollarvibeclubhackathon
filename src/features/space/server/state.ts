import "server-only";
import type { User } from "@/db/schema";
import type { Profile } from "@/lib/profile";
import { fullLibrary } from "../library";
import { listMedia } from "./media";
import { getWorking, readKitManifest, spaceContext, statusOf } from "./space";

/** Everything the editor (and GET /api/space) needs in one payload. */
export async function editorState(user: User) {
  const ctx = await spaceContext(user);
  const [working, media] = await Promise.all([getWorking(user, ctx), listMedia(user)]);
  const p: Profile = ctx.profile;
  return {
    slug: ctx.room.slug,
    status: statusOf(ctx),
    limits: ctx.limits,
    space: working.space,
    dirty: working.dirty,
    canSave: !!user.membershipPaidAt && !!user.agentConnectedAt,
    profile: {
      name: p.name,
      tagline: p.tagline,
      category: p.category,
      ownerName: p.ownerName,
      brand: p.brand ? { primary: p.brand.primary, accent: p.brand.accent } : null,
      logo: p.brand?.logo ?? null,
      building: p.building ?? null,
      cta: p.cta ?? null,
      website: p.website ?? null,
    },
    art: { url: `/api/art/${ctx.base.id}`, mainframe: ctx.base.mainframe },
    media,
    library: fullLibrary(readKitManifest(), { custom: ctx.limits.customModel }).map((a) => a.id),
  };
}
export type EditorState = Awaited<ReturnType<typeof editorState>>;
