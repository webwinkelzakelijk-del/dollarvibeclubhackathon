"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";

type State = { hidden: boolean; envLocked: boolean; count: number };

/** C-9: hide or show the fictional DEMO brands on the map (the brief's ten are never affected). */
export function DemoBrandsToggle() {
  const [s, setS] = useState<State | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    fetch("/api/demo/brands", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setS(d))
      .catch(() => {});
  }, []);
  if (!s) return null;
  const toggle = async () => {
    setBusy(true);
    setErr(null);
    try {
      const r = await fetch("/api/demo/brands", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ hidden: !s.hidden }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error ?? "Could not change it");
      setS(d);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="mx-auto mt-6 flex max-w-6xl flex-wrap items-center gap-3 px-4 text-sm" aria-label="Demo brands" data-testid="demo-brands-toggle">
      <span className="hp-label text-[#F2C06B]">Demo brands</span>
      <span className="text-[#F4F1E9]/70">
        {s.count} fictional businesses (labelled DEMO) fill the district around the brief&apos;s ten brands. They are{" "}
        <strong className="text-[#F4F1E9]">{s.hidden ? "hidden" : "shown"}</strong> on the map.
      </span>
      <Button size="sm" variant="outline" loading={busy} disabled={s.envLocked} onClick={toggle} aria-pressed={!s.hidden}>
        {s.hidden ? "Show demo brands" : "Hide demo brands"}
      </Button>
      {s.envLocked && <span className="text-[#F4F1E9]/50">Locked by VT_HIDE_DEMO_BRANDS=1</span>}
      {err && <span role="alert" className="text-[#F08A7E]">{err}</span>}
    </section>
  );
}
