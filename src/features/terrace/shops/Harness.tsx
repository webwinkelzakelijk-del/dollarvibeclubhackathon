"use client";
import { useEffect, useRef, useState } from "react";
import type { LiveRoom } from "@/lib/rooms";

type Handle = ReturnType<typeof import("./preview")["mountTerracePreview"]>;

export function TerraceShopsHarness() {
  const host = useRef<HTMLDivElement>(null);
  const h = useRef<Handle | null>(null);
  const [rooms, setRooms] = useState<LiveRoom[]>([]);
  const [slug, setSlug] = useState("");
  const [day, setDay] = useState(false);
  const [info, setInfo] = useState("");
  useEffect(() => {
    let dead = false;
    let handle: Handle | null = null;
    Promise.all([fetch("/api/world").then((r) => r.json()), import("./preview")]).then(([w, m]) => {
      if (dead || !host.current) return;
      // only the brief's 10 seeded brands (no local test rooms)
      const list: LiveRoom[] = (Array.isArray(w) ? w : (w.rooms ?? [])).filter((r: LiveRoom) => r.isSeed);
      setRooms(list);
      setSlug(list[0]?.slug ?? "");
      handle = m.mountTerracePreview(host.current, list);
      h.current = handle;
      (window as unknown as { __terraceShops?: Handle }).__terraceShops = handle;
    });
    const t = setInterval(() => {
      const s = h.current?.stats();
      if (s) setInfo(`${Math.round(h.current!.fps)} fps · ${s.calls} calls · ${s.units} units`);
    }, 1000);
    return () => {
      dead = true;
      clearInterval(t);
      handle?.dispose();
    };
  }, []);
  return (
    <div style={{ position: "fixed", inset: 0, background: "#0b1220" }}>
      <div ref={host} style={{ position: "absolute", inset: 0 }} />
      <div style={{ position: "absolute", left: 12, top: 12, display: "flex", gap: 6, flexWrap: "wrap", font: "12px system-ui", color: "#F4F1E9" }}>
        <select value={slug} onChange={(e) => setSlug(e.target.value)}>
          {rooms.map((r) => (
            <option key={r.slug} value={r.slug}>
              {r.profile.name}
            </option>
          ))}
        </select>
        <button onClick={() => h.current?.vote(slug, 10)}>+10 votes</button>
        <button onClick={() => h.current?.vote(slug, -10)}>-10 votes</button>
        <button onClick={() => h.current?.toggleSponsor(slug)}>Sponsor</button>
        <button
          onClick={() => {
            h.current?.setDaylight(day ? 0 : 1);
            setDay(!day);
          }}
        >
          {day ? "Night" : "Day"}
        </button>
        <span style={{ padding: "2px 6px", background: "#1a2230" }}>{info}</span>
      </div>
    </div>
  );
}
