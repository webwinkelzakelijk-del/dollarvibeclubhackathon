import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getRoomByOwner } from "@/lib/rooms";
import { PageHead } from "@/components/dashboard/console/PageHead";
import { LinksManager } from "@/features/agents/ui/LinksManager";
import "@/features/agents/ui/agents.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Links & files · Vibe Tribe", robots: { index: false } };

/** F-4: owner links & socials, opening hours, downloadable files + the room's Downloads shelf. */
export default async function LinksPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/dashboard/links");
  const room = await getRoomByOwner(user.id);
  return (
    <main className="mx-auto w-full max-w-4xl px-4 pb-24 pt-6 sm:px-8 sm:pt-10">
      <PageHead
        eyebrow="Profile · links & files"
        title="Links, downloads & hours"
        sub={
          <>
            Socials, websites and custom links show on your profile and as link objects in your room; files go on the room&apos;s Downloads shelf.
            Changes are private until an admin approves your draft. Your agent can do all of this too: <code className="ag-mono text-[#72C6BD]">set_links</code>,{" "}
            <code className="ag-mono text-[#72C6BD]">upload_file</code>, <code className="ag-mono text-[#72C6BD]">set_opening_hours</code>.
          </>
        }
      />
      {!room && <p className="ag-label mb-4 text-[#F2C06B]">Build your room first; you can upload files now and save them into a draft once the room exists.</p>}
      <LinksManager hasRoom={!!room} />
    </main>
  );
}
