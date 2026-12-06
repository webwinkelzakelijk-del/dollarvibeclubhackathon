import { redirect } from "next/navigation";

/** C-9: /share/<slug> (linked in the README and shared around) opens the room's profile; the poster stays at /share/<slug>/poster. */
export default async function ShareRedirect({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  redirect(`/p/${encodeURIComponent(slug)}?ref=share`);
}
