"use server";

import { z } from "zod";
import { getCurrentUser, HttpError } from "@/lib/auth";
import { ProfileSchema } from "@/lib/profile";
import { getKit, renderKit } from "@/lib/room-kits";
import { createDraft, submitDraft } from "@/lib/rooms";

export type KitActionResult =
  | { ok: true; versionId: string; version: number; status: string }
  | { ok: false; error: string; issues?: { path: string; message: string }[] };

function fail(e: unknown): KitActionResult {
  if (e instanceof HttpError) return { ok: false, error: e.message };
  if (e instanceof z.ZodError) return { ok: false, error: "Some fields need attention.", issues: e.issues.map((i) => ({ path: i.path.map(String).join("."), message: i.message })) };
  console.error("[kits] action failed", e);
  return { ok: false, error: "Something went wrong. Try again in a moment." };
}

/** Build the kit room for the signed-in member and save it as a private draft (source web). */
export async function createKitDraft(input: { kit: string; profile: unknown }): Promise<KitActionResult> {
  try {
    const user = await getCurrentUser();
    if (!user) throw new HttpError(401, "Sign in first.");
    if (!getKit(input.kit)) throw new HttpError(400, "Pick a kit first.");
    const profile = ProfileSchema.parse(input.profile);
    const { svg, mainframe } = renderKit(input.kit, profile.brand ?? null, { name: profile.name, category: profile.category });
    const { version } = await createDraft(user, { source: "web", profile, mainframe, art: { kind: "svg", svg } });
    return { ok: true, versionId: version.id, version: version.version, status: version.status };
  } catch (e) {
    return fail(e);
  }
}

export async function submitKitDraft(versionId: string): Promise<KitActionResult> {
  try {
    const user = await getCurrentUser();
    if (!user) throw new HttpError(401, "Sign in first.");
    const v = await submitDraft(user, versionId);
    return { ok: true, versionId: v.id, version: v.version, status: v.status };
  } catch (e) {
    return fail(e);
  }
}
