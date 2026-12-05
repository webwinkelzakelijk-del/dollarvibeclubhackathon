import LaunchesDashboard from "./LaunchesDashboard";

export const metadata = { title: "Launch nights - Vibe Tribe" };

/** Owner tools (Lane G): schedule / edit / cancel launches and post updates for your live room. */
export default async function Page({ searchParams }: { searchParams: Promise<{ [key: string]: string | string[] | undefined }> }) {
  const room = (await searchParams).room;
  return <LaunchesDashboard initialRoom={typeof room === "string" ? room : ""} />;
}
