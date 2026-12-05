"use client";
import { useEffect, useRef, useState } from "react";
import type { LiveRoom } from "@/lib/rooms";

type Handle = Awaited<ReturnType<typeof import("./preview")["mountShopsPreview"]>>;

export function ShopsHarness() {
  const host = useRef<HTMLDivElement>(null);
  const h = useRef<Handle | null>(null);
  const [rooms, setRooms] = useState<LiveRoom[]>([]);
  const [slug, setSlug] = useState("");
  const [fps, setFps] = useState(0);
  const [day, setDay] = useState(false);
  useEffect(() => {
    let dead = false;
    let handle: Handle | null = null;
    Promise.all([fetch("/api/world").then((r) => r.json()), import("./preview")]).then(([w, m]) => {
      if (dead || !host.current) return;
      const list: LiveRoom[] = Array.isArray(w) ? w : (w.rooms ?? []);
      setRooms(list);
      setSlug(list[0]?.slug ?? "");
      handle = m.mountShopsPreview(host.current, list);
      h.current = handle;
      (window as unknown as { __mallShops?: Handle }).__mallShops = handle;
    });
    const t = setInterval(() => setFps(Math.round(h.current?.fps ?? 0)), 1000);
    return () => {
      dead = true;
      clearInterval(t);
      handle?.dispose();
    };
  }, []);
  return (
    <div style={{ position: "fixed", inset: 0, background: "#10151D" }}>
      <div ref={host} style={{ position: "absolute", inset: 0 }} />
      <div style={{ position: "absolute", left: 12, top: 12, display: "flex", gap: 6, flexWrap: "wrap", font: "12px system-ui", color: "#F4F1E9" }}>
        <select value={slug} onChange={(e) => setSlug(e.target.value)} style={{ background: "#1a2230", color: "#F4F1E9" }}>
          {rooms.map((r) => (
            <option key={r.slug} value={r.slug}>
              {r.profile.name}
            </option>
          ))}
        </select>
        <button onClick={() => h.current?.construct(slug)}>Construct</button>
        <button onClick={() => h.current?.vote(slug, 10)}>+10 votes</button>
        <button onClick={() => h.current?.vote(slug, -10)}>-10 votes</button>
        <button
          onClick={() => {
            setDay(!day);
            h.current?.setDaylight(day ? 0 : 1);
          }}
        >
          {day ? "Night" : "Day"}
        </button>
        <span style={{ padding: "2px 6px", background: "#1a2230" }}>{fps} fps</span>
      </div>
    </div>
  );
}
