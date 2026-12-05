import type { Metadata } from "next";
import { PageHead } from "@/components/dashboard/console/PageHead";
import { ButtonLink } from "@/components/ui/Button";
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
      <main className="mx-auto w-full max-w-5xl px-4 pb-16 pt-6 sm:px-8 sm:pt-10">
        <PageHead eyebrow="Space editor" title="Your space starts with a room" sub="Build your room first (MCP, API key, a kit or a PNG upload). Once it exists you can furnish the plot, roof and facades, add screens and interior hotspots here." />
        <section data-reveal="" className="vt-ink hp-glow flex flex-col items-start gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
          <p className="hp-label flex items-center gap-2 text-[#9FD8D1]">
            <span className="hp-sq hp-pulse" aria-hidden />
            No room on your account yet
          </p>
          <ButtonLink href="/dashboard/build">Build my room</ButtonLink>
        </section>
      </main>
    );
  return <SpaceEditorLoader initial={state} />;
}
