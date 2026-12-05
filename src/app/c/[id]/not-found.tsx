import Link from "next/link";

export default function NotFound() {
  return (
    <main className="grid min-h-dvh place-items-center bg-[#10151D] px-6 text-center text-[#F4F1E9]">
      <div>
        <p className="text-xs font-bold tracking-[0.2em] text-[#F2C06B] uppercase">Vibe Tribe</p>
        <h1 className="mt-3 text-3xl font-bold">This collection doesn&apos;t exist (anymore)</h1>
        <Link href="/" className="mt-6 inline-block font-semibold text-[#72C6BD] hover:underline">
          Explore the map instead →
        </Link>
      </div>
    </main>
  );
}
