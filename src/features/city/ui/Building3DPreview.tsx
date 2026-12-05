"use client";
import { useEffect, useRef, useState } from "react";
import type { PreviewProfile } from "@/features/city3d/preview";

type Handle = { update: (p: PreviewProfile, votes?: number) => void; setDaylight: (d: number) => void; dispose: () => void };

/** Live 3D preview (three.js loaded on demand). Falls back to the SVG preview if WebGL fails. */
export function Building3DPreview({ profile, votes, night, fallback }: { profile: PreviewProfile; votes: number; night: boolean; fallback: React.ReactNode }) {
  const host = useRef<HTMLDivElement>(null);
  const handle = useRef<Handle | null>(null);
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);
  const key = JSON.stringify(profile);

  useEffect(() => {
    let dead = false;
    import("@/features/city3d/preview")
      .then(({ mountBuildingPreview }) => {
        if (dead || !host.current) return;
        handle.current = mountBuildingPreview(host.current);
        setReady(true);
      })
      .catch(() => setFailed(true));
    return () => {
      dead = true;
      handle.current?.dispose();
      handle.current = null;
    };
  }, []);

  useEffect(() => {
    if (!ready || !handle.current) return;
    try {
      handle.current.setDaylight(night ? 0 : 1);
      handle.current.update(JSON.parse(key), votes);
    } catch {
      queueMicrotask(() => setFailed(true));
    }
  }, [ready, key, votes, night]);

  if (failed) return <>{fallback}</>;
  return <div ref={host} className="vtk-d-3d" aria-label="3D preview of your building" />;
}
