import { KitFrame } from "@/features/holo/ui/dev/KitFrame";

export const metadata = { title: "HOLO kit frame · dev" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const view = typeof sp.view === "string" ? sp.view : "hud";
  return <KitFrame view={view} />;
}
