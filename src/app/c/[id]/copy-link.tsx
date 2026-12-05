"use client";
import { useState } from "react";

export function CopyLink() {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="inline-flex h-10 items-center gap-2 rounded-full border border-[#DCE6FF]/20 bg-[#121a30]/70 px-4 text-sm font-semibold backdrop-blur hover:border-[#DCE6FF]/40"
      onClick={async () => {
        const url = window.location.href;
        try {
          if (navigator.share && window.innerWidth < 640) await navigator.share({ title: document.title, url });
          else await navigator.clipboard.writeText(url);
          setDone(true);
          setTimeout(() => setDone(false), 2000);
        } catch {}
      }}
    >
      {done ? "Link copied" : "Share"}
    </button>
  );
}
