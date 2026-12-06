"use client";
import Link from "next/link";
import { useEffect } from "react";

/** C-9: branded error boundary (brief palette). Next 16: `retry` re-fetches and re-renders the segment. */
export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  const digest = error instanceof Error && "digest" in error ? String((error as Error & { digest?: string }).digest ?? "") : "";
  return (
    <main className="holo min-h-dvh bg-[#10151d] px-4 py-16 text-[#F4F1E9] sm:px-8">
      <section className="mx-auto max-w-2xl border border-[#F4F1E9]/15 bg-[#0c1017]/80 p-6 sm:p-10" role="alert" aria-labelledby="err-title">
        <p className="font-mono text-xs uppercase tracking-[0.14em] text-[#F2C06B]">Signal lost</p>
        <h1 id="err-title" className="mt-3 text-3xl font-semibold uppercase tracking-tight sm:text-4xl">
          Something went wrong
        </h1>
        <p className="mt-4 text-[#F4F1E9]/70">The district hit a glitch loading this page. Try again; if it keeps happening, head back to the map.</p>
        {digest && <p className="mt-2 font-mono text-xs text-[#8593a1]">Reference {digest}</p>}
        <div className="mt-8 flex flex-wrap gap-3">
          <button type="button" onClick={() => retry()} className="border border-[#72C6BD] bg-[#72C6BD] px-5 py-3 font-mono text-xs font-semibold uppercase tracking-[0.12em] text-[#10151d] hover:bg-[#9FD8D1] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F4F1E9]">
            Try again
          </button>
          <Link href="/" className="border border-[#F4F1E9]/40 px-5 py-3 font-mono text-xs font-semibold uppercase tracking-[0.12em] hover:border-[#F4F1E9] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#72C6BD]">
            Back to the map
          </Link>
        </div>
      </section>
    </main>
  );
}
