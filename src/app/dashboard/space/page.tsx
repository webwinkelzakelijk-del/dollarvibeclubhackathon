import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser, HttpError } from "@/lib/auth";
import { editorState, type EditorState } from "@/features/space/server/state";
import { SpaceEditorLoader } from "@/features/space/editor/SpaceEditorLoader";
import "@/features/space/editor/boot.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Space editor · Vibe Tribe",
  description: "Customise the space you own in the district: objects, screens, interior hotspots, atmosphere and your own 3D model.",
};

export default async function SpacePage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/dashboard/space");
  let state: EditorState | null = null;
  try {
    state = await editorState(user);
  } catch (e) {
    if (!(e instanceof HttpError) || e.status !== 404) throw e;
  }
  if (!state)
    return (
      <main className="vts-empty">
        <span className="vts-boot-eyebrow">Space editor</span>
        <h1>Your space starts with a room</h1>
        <p>Build your room first (MCP, API key, a kit or a PNG upload). Once it exists you can furnish the plot, roof and facades, add screens and interior hotspots here.</p>
        <Link href="/dashboard/build" className="vts-empty-cta">
          Build my room
        </Link>
      </main>
    );
  return <SpaceEditorLoader initial={state} />;
}
