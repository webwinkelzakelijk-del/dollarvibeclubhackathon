import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PageHead } from "@/components/dashboard/console/PageHead";
import { ButtonLink } from "@/components/ui/Button";
import { getCurrentUser, HttpError } from "@/lib/auth";
import { getRoomState, type RoomState } from "@/features/holo/custom/server";
import { RoomEditorLoader } from "@/features/holo/custom/editor/RoomEditorLoader";
import "@/features/space/editor/boot.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Brand space editor · Vibe Tribe",
  description: "Customise the walk-in 3D brand space: theme, lighting, signage, 59 items, media screens, ambience and the door policy.",
};

export default async function BrandSpaceEditorPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/dashboard/space/room");
  let state: RoomState | null = null;
  try {
    state = await getRoomState(user);
  } catch (e) {
    if (!(e instanceof HttpError) || e.status !== 404) throw e;
  }
  if (!state)
    return (
      <main className="mx-auto w-full max-w-5xl px-4 pb-16 pt-6 sm:px-8 sm:pt-10">
        <PageHead eyebrow="Brand space" title="Your brand space starts with a room" sub="Build your room first (MCP, API key, a kit or a PNG upload). Then furnish the walk-in 3D space here." />
        <ButtonLink href="/dashboard/build">Build my room</ButtonLink>
      </main>
    );
  return <RoomEditorLoader initial={state} />;
}
