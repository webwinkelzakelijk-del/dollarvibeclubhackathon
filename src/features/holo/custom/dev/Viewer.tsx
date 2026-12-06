"use client";
import { useEffect, useRef, useState } from "react";
import type { BrandSpaceSpec } from "../spec";
import type { Preview } from "../editor/preview";
import { DownloadsShelf } from "@/features/agents/ui/ProfileExtras";

export type ViewerRoom = { slug: string; name: string; brand: string | null; brandAccent: string | null; logo: string | null; spec: BrandSpaceSpec; downloads?: { title: string; url?: string }[] };

export function BrandSpaceViewer({ rooms, initialSlug, initialView }: { rooms: ViewerRoom[]; initialSlug: string; initialView: "overview" | "inside" | "top" }) {
  const [slug, setSlug] = useState(initialSlug);
  const [view, setView] = useState(initialView);
  const [calls, setCalls] = useState(0);
  /** F-4: a click on a Downloads shelf / brochure stand / download media opens the room's downloads panel */
  const [shelf, setShelf] = useState(false);
  const ref = useRef<HTMLCanvasElement>(null);
  const room = rooms.find((r) => r.slug === slug) ?? rooms[0];
  const pv = useRef<Preview | null>(null);

  useEffect(() => {
    if (!room) return;
    let alive = true;
    let p: Preview | null = null;
    void import("../editor/preview").then(({ createPreview }) => {
      if (!alive || !ref.current) return;
      p = createPreview(ref.current, { spec: room.spec, name: room.name, brand: room.brand, brandAccent: room.brandAccent, logo: room.logo, downloads: room.downloads, onSelect: (id) => {
        const it = id ? room.spec.items.find((i) => i.id === id) : null;
        if (it && (it.kind === "downloads" || it.kind === "brochure-stand" || it.media?.kind === "download")) setShelf(true);
      }, onDrag: () => {}, onDragEnd: () => {} });
      pv.current = p;
      p.view(view);
      setCalls(p.drawCalls());
      document.documentElement.dataset.brandSpaceReady = slug;
    });
    return () => {
      alive = false;
      p?.dispose();
      delete document.documentElement.dataset.brandSpaceReady;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug]);
  useEffect(() => pv.current?.view(view), [view]);

  return (
    <div style={{ position: "fixed", inset: 0, background: "#0C1017", color: "#F4F1E9", fontFamily: "var(--font-holo-mono, monospace)", fontSize: 12 }}>
      <canvas ref={ref} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", touchAction: "none" }} />
      <div style={{ position: "absolute", left: 12, top: 12, display: "flex", gap: 6, flexWrap: "wrap", maxWidth: "70%" }}>
        {rooms.map((r) => (
          <button key={r.slug} onClick={() => setSlug(r.slug)} style={{ padding: "3px 8px", border: "1px solid rgba(244,241,233,.25)", background: r.slug === slug ? "#72C6BD" : "transparent", color: r.slug === slug ? "#10151D" : "#F4F1E9" }}>
            {r.name}
          </button>
        ))}
      </div>
      <div style={{ position: "absolute", right: 12, top: 12, display: "flex", gap: 6 }}>
        {(["overview", "top", "inside"] as const).map((v) => (
          <button key={v} onClick={() => setView(v)} style={{ padding: "3px 8px", border: "1px solid rgba(244,241,233,.25)", background: v === view ? "#F2C06B" : "transparent", color: v === view ? "#10151D" : "#F4F1E9" }}>
            {v}
          </button>
        ))}
      </div>
      {room && shelf && <DownloadsShelf key={room.slug} slug={room.slug} name={room.name} open onClose={() => setShelf(false)} />}
      <div style={{ position: "absolute", left: 12, bottom: 12, color: "#8593A1" }}>
        {room?.name} · {room?.spec.theme} · {room?.spec.lighting.preset} · {room?.spec.items.length} items · {calls} draw calls
      </div>
    </div>
  );
}
