"use client";
import { useEffect, useState } from "react";
import { timeAgo } from "./time";

/** Relative time that re-renders every 30 s; server/client minute drift never triggers a hydration error. */
export function TimeAgo({ iso }: { iso: string | null | undefined }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => tick((n) => n + 1), 30000);
    return () => clearInterval(id);
  }, []);
  if (!iso) return null;
  return (
    <time dateTime={iso} title={new Date(iso).toLocaleString()} suppressHydrationWarning>
      {timeAgo(iso)}
    </time>
  );
}
