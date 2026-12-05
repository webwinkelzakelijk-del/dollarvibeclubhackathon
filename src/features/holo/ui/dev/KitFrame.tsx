"use client";
/** /dev/holo-kit/frame?view=hud|howto|boot|boot-short — one kit piece full-screen over a fake map. */
import { useCallback, useEffect, useRef, useState } from "react";
import type { LiveRoom } from "@/lib/rooms";
import type { HoloCameraState } from "@/components/world/holo/contract";
import { HoloHud } from "../hud";
import { HoloHowTo } from "../howto";
import { HoloBoot } from "../boot";
import { MapLabel, holoToast } from "../panels";

const CATS = ["Education", "Developer tools", "Fitness", "AI tools", "Web design", "Telephony", "Community", "YouTube creator", "Productivity"];
const NAMES = ["Lumen Academy", "Forge CLI", "Pulse Gym", "Neuron Labs", "Pixel & Co", "RingRoute", "Tribe Hall", "StudioTube", "FlowDesk", "Canvas Craft", "Orbit Docs", "Kite Coffee"];

export const FAKE_ROOMS = NAMES.map((name, i) => ({
  id: `r${i}`,
  slug: name.toLowerCase().replace(/[^a-z]+/g, "-"),
  x: (i % 4) - 1,
  y: Math.floor(i / 4) - 1,
  netVotes: [24, 12, 3, 41, 0, 7, 18, 2, 9, 0, 5, 1][i],
  placedAt: new Date(Date.now() - i * 2 * 86400000).toISOString(),
  isSeed: i < 10,
  profile: { name, tagline: "A short tagline for " + name, category: CATS[i % CATS.length], country: "NL" },
})) as unknown as LiveRoom[];

function FakeMap() {
  return <div className="holo-kit-fakemap" aria-hidden />;
}

export function KitFrame({ view }: { view: string }) {
  const [stage, setStage] = useState(view);
  const [progress, setProgress] = useState(0);
  const [sound, setSound] = useState(false);
  const [cam, setCam] = useState<HoloCameraState>({ zoom: 1, metresPerPx: 18, heading: 0, tilt: 0, target: { x: 0, y: 0, z: 0 }, settled: true });
  const subs = useRef(new Set<(s: HoloCameraState) => void>());

  // simulated loading: fonts, chunk, textures, /api/world
  useEffect(() => {
    if (!stage.startsWith("boot")) return;
    const steps = [0.12, 0.3, 0.45, 0.7, 0.86, 1];
    const ids = steps.map((p, i) => setTimeout(() => setProgress(p), 300 + i * 520));
    return () => ids.forEach(clearTimeout);
  }, [stage]);

  // spin the compass / breathe the zoom so the imperative path is exercised
  useEffect(() => {
    if (stage !== "hud") return;
    let raf = 0;
    const t0 = performance.now();
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const t = (now - t0) / 1000;
      const s = { zoom: 1.6 + Math.sin(t * 0.4) * 0.9, metresPerPx: 18 / (1.6 + Math.sin(t * 0.4) * 0.9), heading: (t * 9) % 360, tilt: 0.4, target: { x: 0, y: 0, z: 0 }, settled: false };
      subs.current.forEach((f) => f(s));
    };
    raf = requestAnimationFrame(loop);
    const id = setTimeout(() => holoToast({ title: "New neighbor moved in", body: "Kite Coffee opened a room in Productivity", action: { label: "Visit", onClick: () => {} } }), 1800);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(id);
    };
  }, [stage]);

  const subscribeCamera = useCallback((cb: (s: HoloCameraState) => void) => {
    subs.current.add(cb);
    return () => {
      subs.current.delete(cb);
    };
  }, []);
  const noop = useCallback(() => {}, []);
  const onHighlight = useCallback((s: string[] | null) => console.info("[kit] highlight", s), []);

  return (
    <div className="holo-page" style={{ position: "fixed", inset: 0, overflow: "hidden" }}>
      <FakeMap />
      {stage === "hud" && (
        <>
          <MapLabel name="Neuron Labs" category="AI tools" votes={41} x={700} y={360} />
          <HoloHud
            rooms={FAKE_ROOMS}
            camera={cam}
            soundOn={sound}
            onSound={setSound}
            onZoom={(n) => setCam((c) => ({ ...c, zoom: Math.max(0.5, c.zoom + n * 0.5) }))}
            onHome={noop}
            onOpenRoom={(slug) => console.info("[kit] open", slug)}
            onHighlight={onHighlight}
            minimap={null}
            inRoom={false}
            subscribeCamera={subscribeCamera}
          />
        </>
      )}
      {stage === "howto" && <HoloHowTo onEnter={() => setStage("hud")} />}
      {stage.startsWith("boot") && (
        <HoloBoot key={stage} short={stage === "boot-short"} progress={progress} onDone={() => setStage("howto")} />
      )}
    </div>
  );
}
