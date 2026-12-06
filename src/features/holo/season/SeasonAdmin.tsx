"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { applySeason, currentSeason } from "./state";
import { SEASON_LABEL, SEASONS, type Season } from "./types";

/**
 * F-2: the admin's season switch (/admin). Saving sets the site setting and every open world switches live over SSE
 * (no reload). "Preview here" only changes this tab (nothing saved) so an admin can look before turning it on.
 */
export function SeasonAdmin({ initial }: { initial: Season }) {
  const [saved, setSaved] = useState<Season>(initial);
  const [preview, setPreview] = useState<Season | null>(null);
  const [busy, setBusy] = useState<Season | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  // leaving the page drops a local preview again
  const savedRef = useRef(saved);
  useEffect(() => {
    savedRef.current = saved;
  }, [saved]);
  useEffect(
    () => () => {
      if (currentSeason() !== savedRef.current) applySeason(savedRef.current);
    },
    [],
  );

  const save = async (s: Season) => {
    setBusy(s);
    setErr(null);
    setNote(null);
    try {
      const r = await fetch("/api/season", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ season: s }) });
      const d = (await r.json()) as { season?: Season; error?: string };
      if (!r.ok || !d.season) throw new Error(d.error ?? "Could not change the season");
      setSaved(d.season);
      setPreview(null);
      applySeason(d.season);
      setNote(d.season === "none" ? "Season off: every open world is back to normal." : `${SEASON_LABEL[d.season]} is live on every open world.`);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  const togglePreview = (s: Season) => {
    const next = preview === s ? null : s;
    setPreview(next);
    applySeason(next ?? saved);
  };

  return (
    <section className="mx-auto mt-6 max-w-6xl px-4 text-sm" aria-label="Season" data-testid="season-admin">
      <div className="flex flex-wrap items-center gap-3 border border-[rgba(244,241,233,0.18)] bg-[rgba(16,21,29,0.6)] px-4 py-3">
        <span className="hp-label text-[#F2C06B]">Season</span>
        <span className="text-[#F4F1E9]/70">
          Site-wide theme for the world, HUD, menu and pages. Now:{" "}
          <strong className="text-[#F4F1E9]" data-testid="season-current">
            {SEASON_LABEL[saved]}
          </strong>
          {preview && preview !== saved && <span className="text-[#72C6BD]"> · previewing {SEASON_LABEL[preview]} in this tab</span>}
        </span>
        <span className="ml-auto flex flex-wrap gap-2" role="group" aria-label="Choose the season">
          {SEASONS.map((s) => (
            <Button
              key={s}
              size="sm"
              variant={saved === s ? "primary" : "outline"}
              loading={busy === s}
              disabled={!!busy || saved === s}
              aria-pressed={saved === s}
              data-season-option={s}
              onClick={() => save(s)}
            >
              {s === "none" ? "Turn season off" : `Turn on ${SEASON_LABEL[s]}`}
            </Button>
          ))}
          {SEASONS.filter((s) => s !== "none" && s !== saved).map((s) => (
            <Button key={`p-${s}`} size="sm" variant="ghost" aria-pressed={preview === s} onClick={() => togglePreview(s)} data-season-preview={s}>
              {preview === s ? "End preview" : `Preview ${SEASON_LABEL[s]} here`}
            </Button>
          ))}
        </span>
      </div>
      {(note || err) && (
        <p role={err ? "alert" : "status"} className={`mt-2 ${err ? "text-[#F08A7E]" : "text-[#72C6BD]"}`}>
          {err ?? note}
        </p>
      )}
    </section>
  );
}
