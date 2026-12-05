"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import type { Space } from "@/lib/profile";
import type { EditorState } from "../server/state";
import { CATEGORIES, CODE_ASSETS, CUSTOM_ASSET, kitAssets, type AssetDef, type Anchor, type KitManifest } from "../library";
import { fitToLimits, PRESETS } from "../presets";
import { upgradeFor, type SpaceLimits } from "../limits";
import type { Selection, SpaceSceneHandle } from "../three/editor-scene";
import InteriorHotspots, { HOTSPOT_LABEL, HotspotIcon, MusicButton, VideoModal, youTubeId } from "../interior/InteriorHotspots";
import { BRAND_SWATCHES, freeSpot, histReducer, newId } from "./state";
import "./editor.css";

type Placement = Space["placements"][number];
type Screen = Space["screens"][number];
type Hotspot = Space["hotspots"][number];
type Tab = "library" | "presets" | "screens" | "interior" | "atmosphere" | "model";
type Upsell = { what: "placements" | "screens" | "hotspots" | "customModel"; message?: string } | null;
type Quality = "low" | "medium" | "high";

const TABS: { id: Tab; label: string }[] = [
  { id: "library", label: "Objects" },
  { id: "presets", label: "Presets" },
  { id: "screens", label: "Screens" },
  { id: "interior", label: "Interior" },
  { id: "atmosphere", label: "Atmosphere" },
  { id: "model", label: "3D model" },
];
const SLOTS: { id: Screen["slot"]; label: string; hint: string }[] = [
  { id: "facade-led", label: "Facade LED wall", hint: "Big wall on the right facade" },
  { id: "rooftop-billboard", label: "Rooftop billboard", hint: "Seen across the district" },
  { id: "lobby", label: "Lobby", hint: "Behind the entrance glass" },
  { id: "plaza-front", label: "Plaza-front", hint: "Totem at your front corner" },
];
const ANCHORS: { id: Anchor; label: string }[] = [
  { id: "plot", label: "Plot" },
  { id: "roof", label: "Roof" },
  { id: "facade-left", label: "Left facade" },
  { id: "facade-right", label: "Right facade" },
];
const EFFECTS: { id: Space["ambient"]["effect"]; label: string; glyph: string }[] = [
  { id: "none", label: "None", glyph: "○" },
  { id: "sparkles", label: "Sparkles", glyph: "✦" },
  { id: "confetti", label: "Confetti", glyph: "❖" },
  { id: "aurora", label: "Aurora", glyph: "≋" },
  { id: "snow", label: "Snow", glyph: "❄" },
];

function detectQuality(): Quality {
  if (typeof window === "undefined") return "medium";
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  if (nav.connection?.saveData || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return "low";
  if ((nav.deviceMemory ?? 8) <= 4 || (nav.hardwareConcurrency ?? 8) <= 4 || window.innerWidth < 600) return "medium";
  return "high";
}

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { ...init, headers: { ...(init?.body && typeof init.body === "string" ? { "Content-Type": "application/json" } : {}), ...init?.headers } });
  const j = (await r.json().catch(() => ({}))) as T & { error?: string; limit?: string };
  if (!r.ok) throw Object.assign(new Error(j.error ?? `Request failed (${r.status})`), { status: r.status, limit: j.limit });
  return j;
}

export default function SpaceEditor({ initial }: { initial: EditorState }) {
  const [state, setState] = useState(initial);
  const limits: SpaceLimits = state.limits;
  const brand = state.profile.brand?.primary ?? "#F2C06B";
  const accent = state.profile.brand?.accent ?? "#72C6BD";
  const [h, dispatch] = useReducer(histReducer, { cur: initial.space, past: [], future: [], pending: null });
  const space = h.cur;
  const [sel, setSel] = useState<Selection>(null);
  const [hsSel, setHsSel] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("library");
  const [night, setNight] = useState(true);
  const [snap, setSnap] = useState(true);
  const [quality, setQuality] = useState<Quality>(detectQuality);
  const [upsell, setUpsell] = useState<Upsell>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<{ kind: "idle" | "saving" | "saved" | "error"; msg?: string }>({ kind: "idle" });
  const [busy, setBusy] = useState<string | null>(null);
  const [manifest, setManifest] = useState<KitManifest | null>(null);
  const [sceneFailed, setSceneFailed] = useState(false);
  const hostRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<SpaceSceneHandle | null>(null);
  const [sceneReady, setSceneReady] = useState(false);

  useEffect(() => {
    fetch("/city3d/manifest.json", { cache: "force-cache" })
      .then((r) => (r.ok ? r.json() : null))
      .then((m) => setManifest(m))
      .catch(() => {});
  }, []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  const library: AssetDef[] = useMemo(() => [...CODE_ASSETS, ...kitAssets(manifest), ...(limits.customModel && space.customModel ? [CUSTOM_ASSET] : [])], [manifest, limits.customModel, space.customModel]);
  const assetById = useMemo(() => new Map(library.map((a) => [a.id, a])), [library]);

  /* ------------------------------ mutations ------------------------------ */
  const commit = useCallback((next: Space) => dispatch({ type: "commit", space: next }), []);
  const patchPlacement = useCallback(
    (id: string, patch: Partial<Placement>, mode: "commit" | "live" = "commit") => {
      const next = { ...space, placements: space.placements.map((p) => (p.id === id ? { ...p, ...patch } : p)) };
      dispatch({ type: mode, space: next });
    },
    [space],
  );
  const addPlacement = useCallback(
    (assetId: string, at?: { anchor: Anchor; x: number; z: number; y: number }) => {
      if (space.placements.length >= limits.placements) return setUpsell({ what: "placements" });
      const def = assetById.get(assetId) ?? (assetId === "custom" ? CUSTOM_ASSET : undefined);
      if (!def) return;
      const anchor = at?.anchor ?? def.anchor;
      const spot = at ? { x: at.x, z: at.z, y: at.y, rotY: anchor === "plot" && at.x > 0.88 && at.z < 0.88 ? 90 : 0 } : freeSpot(space, anchor);
      const p: Placement = { id: newId("o"), asset: assetId, anchor, x: spot.x, z: spot.z, y: anchor.startsWith("facade") ? Math.max(0.12, spot.y ?? 0.3) : (spot.y ?? 0), rotY: spot.rotY ?? 0, scale: 1, tint: def.tint ? brand : undefined, label: def.text ? def.defaultText : undefined };
      commit({ ...space, placements: [...space.placements, p] });
      setSel({ kind: "placement", id: p.id });
    },
    [space, limits.placements, assetById, brand, commit],
  );
  const removeSel = useCallback(() => {
    if (sel?.kind === "placement") commit({ ...space, placements: space.placements.filter((p) => p.id !== sel.id) });
    if (sel?.kind === "screen") commit({ ...space, screens: space.screens.filter((p) => p.id !== sel.id) });
    setSel(null);
  }, [sel, space, commit]);
  const duplicateSel = useCallback(() => {
    if (sel?.kind !== "placement") return;
    const p = space.placements.find((x) => x.id === sel.id);
    if (!p) return;
    if (space.placements.length >= limits.placements) return setUpsell({ what: "placements" });
    const c = { ...p, id: newId("o"), x: Math.min(1, p.x + 0.05), z: p.anchor === "plot" || p.anchor === "roof" ? Math.min(1, p.z + 0.03) : p.z };
    commit({ ...space, placements: [...space.placements, c] });
    setSel({ kind: "placement", id: c.id });
  }, [sel, space, limits.placements, commit]);

  /* ------------------------------ 3D scene ------------------------------ */
  const evRef = useRef({ onSelect: (s: Selection) => setSel(s), onMove: (id: string, patch: Partial<Placement>, done: boolean) => void [id, patch, done] });
  useEffect(() => {
    evRef.current.onSelect = (s) => {
      setSel(s);
      if (s?.kind === "screen") setTab("screens");
      else if (s?.kind === "placement" && (tab === "screens" || tab === "interior")) setTab("library");
    };
    evRef.current.onMove = (id, patch, done) => {
      patchPlacement(id, patch, "live");
      if (done) dispatch({ type: "settle" });
    };
  });
  useEffect(() => {
    let dead = false;
    import("../three/editor-scene")
      .then(({ mountSpaceScene }) => {
        if (dead || !hostRef.current) return;
        try {
          sceneRef.current = mountSpaceScene(hostRef.current, { onSelect: (s) => evRef.current.onSelect(s), onMove: (a, b, c) => evRef.current.onMove(a, b, c) });
          (window as unknown as { __vtsScene?: SpaceSceneHandle }).__vtsScene = sceneRef.current;
          setSceneReady(true);
        } catch (e) {
          console.error(e);
          setSceneFailed(true);
        }
      })
      .catch(() => setSceneFailed(true));
    return () => {
      dead = true;
      sceneRef.current?.dispose();
      sceneRef.current = null;
    };
  }, []);
  const profileForScene = useMemo(() => ({ name: state.profile.name, category: state.profile.category, brand: state.profile.brand ? { ...state.profile.brand, logo: state.profile.logo ?? undefined } : null, building: state.profile.building }), [state.profile]);
  useEffect(() => {
    if (!sceneReady) return;
    sceneRef.current?.update({ space, profile: profileForScene, selection: sel, night, quality, plot: limits.plot, snap });
  }, [sceneReady, space, profileForScene, sel, night, quality, limits.plot, snap]);

  /* ------------------------------ autosave ------------------------------ */
  const lastSaved = useRef(JSON.stringify(initial.space));
  useEffect(() => {
    if (h.pending || JSON.stringify(space) === lastSaved.current) return;
    const t = setTimeout(() => {
      setSaveState({ kind: "saving" });
      api<{ space: Space }>("/api/space", { method: "PUT", body: JSON.stringify({ space }) })
        .then(() => {
          lastSaved.current = JSON.stringify(space);
          setSaveState({ kind: "saved" });
        })
        .catch((e: Error & { limit?: string }) => {
          setSaveState({ kind: "error", msg: e.message });
          if (e.limit) setUpsell({ what: e.limit as NonNullable<Upsell>["what"], message: e.message });
        });
    }, 900);
    return () => clearTimeout(t);
  }, [space, h.pending]);

  /* ------------------------------ keyboard ------------------------------ */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest("input, textarea, select, [contenteditable]")) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "z") {
        e.preventDefault();
        dispatch({ type: e.shiftKey ? "redo" : "undo" });
      } else if (mod && e.key.toLowerCase() === "y") {
        e.preventDefault();
        dispatch({ type: "redo" });
      } else if (mod && e.key.toLowerCase() === "d") {
        e.preventDefault();
        duplicateSel();
      } else if (e.key === "Escape") setSel(null);
      else if (sel?.kind === "placement") {
        const p = space.placements.find((x) => x.id === sel.id);
        if (!p) return;
        const step = e.shiftKey ? 0.1 : 0.025;
        if (e.key === "q" || e.key === "Q") patchPlacement(p.id, { rotY: ((p.rotY ?? 0) - 15 + 360) % 360 });
        else if (e.key === "e" || e.key === "E") patchPlacement(p.id, { rotY: ((p.rotY ?? 0) + 15) % 360 });
        else if (e.key === "Delete" || e.key === "Backspace") removeSel();
        else if (e.key.startsWith("Arrow")) {
          e.preventDefault();
          const facade = p.anchor.startsWith("facade");
          const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key] ?? [0, 0];
          if (facade) patchPlacement(p.id, { x: clamp(p.x + d[0], 0, 1), y: clamp((p.y ?? 0) - d[1], 0, 3) });
          else patchPlacement(p.id, { x: clamp(p.x + d[0], 0, 1), z: clamp(p.z + d[1], 0, 1) });
        }
      } else if (sel?.kind === "screen" && (e.key === "Delete" || e.key === "Backspace")) removeSel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sel, space, patchPlacement, removeSel, duplicateSel]);

  /* ------------------------------ save ------------------------------ */
  async function saveDraft(submit: boolean) {
    setBusy(submit ? "submit" : "save");
    try {
      const r = await api<{ versionId: string; version: number; status: string }>("/api/space/draft", { method: "POST", body: JSON.stringify({ space, submit }) });
      const fresh = await api<EditorState>("/api/space");
      setState(fresh);
      setToast(submit ? `v${r.version} submitted — pending review` : `Draft v${r.version} saved`);
    } catch (e) {
      const err = e as Error & { limit?: string };
      if (err.limit) setUpsell({ what: err.limit as NonNullable<Upsell>["what"], message: err.message });
      else setToast(err.message);
    } finally {
      setBusy(null);
    }
  }
  async function submitLatest() {
    setBusy("submit");
    try {
      await api("/api/space/submit", { method: "POST", body: JSON.stringify({ versionId: state.status.latest.id }) });
      setState(await api<EditorState>("/api/space"));
      setToast("Submitted — pending review");
    } catch (e) {
      setToast((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function upload(file: File): Promise<{ id: string; kind: string; meta: Record<string, unknown> } | null> {
    const fd = new FormData();
    fd.append("file", file);
    try {
      const r = await fetch("/api/space/media", { method: "POST", body: fd });
      const j = await r.json();
      if (!r.ok) {
        if (j.limit) setUpsell({ what: j.limit, message: j.error });
        else setToast(j.error ?? "Upload failed");
        return null;
      }
      return j;
    } catch {
      setToast("Upload failed");
      return null;
    }
  }

  /* ------------------------------ render ------------------------------ */
  const selPlacement = sel?.kind === "placement" ? space.placements.find((p) => p.id === sel.id) : undefined;
  const selScreen = sel?.kind === "screen" ? space.screens.find((p) => p.id === sel.id) : undefined;
  const status = state.status;
  const statusText =
    status.latest.status === "submitted"
      ? `v${status.latest.version} pending review`
      : status.latest.status === "changes_requested"
        ? `v${status.latest.version}: changes requested`
        : status.latest.status === "draft"
          ? `Draft v${status.latest.version} (not submitted)`
          : status.latest.status === "approved"
            ? `Live v${status.latest.version}`
            : `v${status.latest.version} ${status.latest.status}`;

  return (
    <div className={`vts-ed${tab === "interior" ? " is-interior" : ""}`} style={{ ["--b" as string]: brand, ["--a" as string]: accent }}>
      {/* top bar */}
      <header className="vts-top">
        <div className="vts-title">
          <span className="vts-eyebrow">Space editor</span>
          <h1>{state.profile.name}</h1>
          <span className={`vts-status is-${status.latest.status}`}>
            <i />
            {statusText}
            {status.live && status.latest.status !== "approved" && <em> · visitors see live v{status.approvedVersion}</em>}
          </span>
        </div>
        <div className="vts-meters" aria-label="Plan limits">
          <Meter label="Objects" n={space.placements.length} max={limits.placements} />
          <Meter label="Screens" n={space.screens.length} max={limits.screens} />
          <Meter label="Hotspots" n={space.hotspots.length} max={limits.hotspots} />
          <Link href="/dashboard/plan" className="vts-plan">
            {limits.label} plan
          </Link>
        </div>
        <div className="vts-actions">
          <button type="button" className="vts-icon" onClick={() => dispatch({ type: "undo" })} disabled={!h.past.length} title="Undo (Ctrl+Z)" aria-label="Undo">
            ↶
          </button>
          <button type="button" className="vts-icon" onClick={() => dispatch({ type: "redo" })} disabled={!h.future.length} title="Redo (Ctrl+Shift+Z)" aria-label="Redo">
            ↷
          </button>
          <span className={`vts-autosave is-${saveState.kind}`} title={saveState.msg}>
            {saveState.kind === "saving" ? "Saving…" : saveState.kind === "saved" ? "Working copy saved" : saveState.kind === "error" ? "Not saved" : "Up to date"}
          </span>
          <button type="button" className="vts-btn-ghost" disabled={!state.canSave || !!busy} onClick={() => saveDraft(false)}>
            {busy === "save" ? "Saving…" : "Save draft"}
          </button>
          {status.latest.status === "draft" && status.latest.hasSpace && saveState.kind !== "saving" && h.past.length === 0 ? (
            <button type="button" className="vts-btn-gold" disabled={!state.canSave || !!busy} onClick={submitLatest}>
              {busy === "submit" ? "Submitting…" : "Submit for review"}
            </button>
          ) : (
            <button type="button" className="vts-btn-gold" disabled={!state.canSave || !!busy} onClick={() => saveDraft(true)}>
              {busy === "submit" ? "Submitting…" : "Save & submit"}
            </button>
          )}
        </div>
      </header>
      {!state.canSave && (
        <p className="vts-banner">
          Saving drafts unlocks after the simulated $10 listing and a real agent connection. <Link href="/dashboard">Open the overview</Link> — you can design your space meanwhile.
        </p>
      )}
      {status.latest.status === "changes_requested" && status.latest.adminNote && (
        <p className="vts-banner is-warn">
          Curator note on v{status.latest.version}: “{status.latest.adminNote}”
        </p>
      )}

      <div className="vts-body">
        {/* left panel */}
        <aside className="vts-panel">
          <nav className="vts-tabs" role="tablist">
            {TABS.map((t) => (
              <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className={tab === t.id ? "is-on" : ""} onClick={() => setTab(t.id)}>
                {t.label}
                {t.id === "screens" && <small>{space.screens.length}</small>}
                {t.id === "interior" && <small>{space.hotspots.length}</small>}
              </button>
            ))}
          </nav>
          <div className="vts-panel-body">
            {tab === "library" && <LibraryPanel library={library} brand={brand} accent={accent} onAdd={(id) => addPlacement(id)} count={space.placements.length} max={limits.placements} />}
            {tab === "presets" && (
              <PresetsPanel
                onApply={(id) => {
                  const p = PRESETS.find((x) => x.id === id)!;
                  const built = p.build({ name: state.profile.name, tagline: state.profile.tagline, primary: brand, accent: state.profile.brand?.accent ?? undefined, cta: state.profile.cta ?? undefined, website: state.profile.website ?? undefined });
                  const fitted = fitToLimits({ ...built, customModel: space.customModel }, limits);
                  const trimmed = built.placements.length - fitted.placements.length + built.screens.length - fitted.screens.length + built.hotspots.length - fitted.hotspots.length;
                  commit(fitted);
                  setSel(null);
                  setToast(trimmed > 0 ? `${p.label} applied — ${trimmed} item${trimmed === 1 ? "" : "s"} trimmed to your ${limits.label} plan` : `${p.label} applied`);
                }}
              />
            )}
            {tab === "screens" && (
              <ScreensPanel
                screens={space.screens}
                selected={selScreen?.id ?? null}
                limits={limits}
                brand={brand}
                onSelect={(id) => setSel(id ? { kind: "screen", id } : null)}
                onAdd={() => {
                  if (space.screens.length >= limits.screens) return setUpsell({ what: "screens" });
                  const used = new Set(space.screens.map((s) => s.slot));
                  const slot = SLOTS.find((s) => !used.has(s.id))?.id ?? "facade-led";
                  const s: Screen = { id: newId("s"), slot, kind: "text", title: state.profile.name.slice(0, 60), body: state.profile.tagline?.slice(0, 200), link: state.profile.cta?.url ?? undefined };
                  commit({ ...space, screens: [...space.screens, s] });
                  setSel({ kind: "screen", id: s.id });
                }}
                onChange={(s) => commit({ ...space, screens: space.screens.map((x) => (x.id === s.id ? s : x)) })}
                onRemove={(id) => {
                  commit({ ...space, screens: space.screens.filter((x) => x.id !== id) });
                  setSel(null);
                }}
                upload={upload}
              />
            )}
            {tab === "interior" && (
              <HotspotsPanel
                hotspots={space.hotspots}
                selected={hsSel}
                max={limits.hotspots}
                onSelect={setHsSel}
                onChange={(hs) => commit({ ...space, hotspots: space.hotspots.map((x) => (x.id === hs.id ? hs : x)) })}
                onRemove={(id) => {
                  commit({ ...space, hotspots: space.hotspots.filter((x) => x.id !== id) });
                  setHsSel(null);
                }}
                upload={upload}
              />
            )}
            {tab === "atmosphere" && <AtmospherePanel ambient={space.ambient} brand={brand} swatches={BRAND_SWATCHES(brand, state.profile.brand?.accent)} onChange={(ambient) => commit({ ...space, ambient })} night={night} setNight={setNight} />}
            {tab === "model" && (
              <ModelPanel
                limits={limits}
                model={space.customModel}
                media={state.media.filter((m) => m.kind === "model")}
                placed={space.placements.filter((p) => p.asset === "custom").length}
                upload={upload}
                onSet={(m) => commit({ ...space, customModel: m ?? undefined, placements: m ? space.placements : space.placements.filter((p) => p.asset !== "custom") })}
                onPlace={() => addPlacement("custom")}
                onUploaded={(m) => setState((s) => ({ ...s, media: [m as EditorState["media"][number], ...s.media] }))}
                onUpsell={() => setUpsell({ what: "customModel" })}
              />
            )}
          </div>
        </aside>

        {/* viewport */}
        <section className="vts-stage">
          <div
            className="vts-viewport"
            onDragOver={(e) => {
              if (e.dataTransfer.types.includes("application/x-vts-asset")) e.preventDefault();
            }}
            onDrop={(e) => {
              const id = e.dataTransfer.getData("application/x-vts-asset");
              if (!id) return;
              e.preventDefault();
              const hit = sceneRef.current?.surfaceAt(e.clientX, e.clientY);
              addPlacement(id, hit ?? undefined);
            }}
          >
            <div ref={hostRef} className="vts-canvas" aria-label="3D preview of your space. Drag to orbit, scroll to zoom, click an object to select it." />
            {!sceneReady && !sceneFailed && <div className="vts-loading">Building your plot…</div>}
            {sceneFailed && <div className="vts-loading">3D preview unavailable on this device — you can still edit everything; changes show in the city after approval.</div>}
            <div className="vts-vtools">
              <button type="button" onClick={() => sceneRef.current?.resetView()} title="Reset view">
                ⌖
              </button>
              <button type="button" onClick={() => sceneRef.current?.zoom(0.8)} title="Zoom in" aria-label="Zoom in">
                +
              </button>
              <button type="button" onClick={() => sceneRef.current?.zoom(1.25)} title="Zoom out" aria-label="Zoom out">
                −
              </button>
              <button type="button" className={night ? "is-on" : ""} onClick={() => setNight((n) => !n)} title="Day / night">
                {night ? "☾" : "☀"}
              </button>
              <button type="button" className={snap ? "is-on" : ""} onClick={() => setSnap((s) => !s)} title="Snap to grid (hold Alt to place freely)">
                #
              </button>
              <select value={quality} onChange={(e) => setQuality(e.target.value as Quality)} aria-label="Render quality" title="Effects quality">
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
            </div>
            <p className="vts-hint">Drag to orbit · scroll to zoom · drag objects to move · Q/E rotate · Del remove</p>
          </div>
          {tab === "interior" && (
            <InteriorEditor
              artUrl={state.art.url}
              hotspots={space.hotspots}
              ambient={space.ambient}
              slug={state.slug}
              brand={brand}
              ownerName={state.profile.ownerName}
              selected={hsSel}
              onSelect={setHsSel}
              onAdd={(x, y) => {
                if (space.hotspots.length >= limits.hotspots) return setUpsell({ what: "hotspots" });
                const hs: Hotspot = { id: newId("h"), kind: "info", x: Math.round(x), y: Math.round(y), label: "New hotspot", body: "" };
                commit({ ...space, hotspots: [...space.hotspots, hs] });
                setHsSel(hs.id);
              }}
              onMove={(id, x, y, done) => {
                const next = { ...space, hotspots: space.hotspots.map((p) => (p.id === id ? { ...p, x: Math.round(x), y: Math.round(y) } : p)) };
                dispatch({ type: "live", space: next });
                if (done) dispatch({ type: "settle" });
              }}
            />
          )}
        </section>

        {/* inspector */}
        {selPlacement && tab !== "interior" && (
          <aside className="vts-inspector">
            <PlacementInspector
              p={selPlacement}
              def={assetById.get(selPlacement.asset)}
              swatches={BRAND_SWATCHES(brand, state.profile.brand?.accent)}
              onPatch={(patch, live) => patchPlacement(selPlacement.id, patch, live ? "live" : "commit")}
              onSettle={() => dispatch({ type: "settle" })}
              onDuplicate={duplicateSel}
              onRemove={removeSel}
              onClose={() => setSel(null)}
            />
          </aside>
        )}
      </div>

      {upsell && <UpsellModal upsell={upsell} limits={limits} onClose={() => setUpsell(null)} />}
      {toast && (
        <div className="vts-toast" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

function Meter({ label, n, max }: { label: string; n: number; max: number }) {
  const pct = Math.min(100, (n / Math.max(1, max)) * 100);
  return (
    <div className={`vts-meter${n >= max ? " is-full" : ""}`} title={`${label}: ${n} of ${max}`}>
      <span>
        {label} <b>{n}</b>/{max}
      </span>
      <i style={{ width: `${pct}%` }} />
    </div>
  );
}

function UpsellModal({ upsell, limits, onClose }: { upsell: NonNullable<Upsell>; limits: SpaceLimits; onClose: () => void }) {
  const up = upgradeFor(limits.plan, upsell.what);
  const what = { placements: "placed objects", screens: "screens", hotspots: "interior hotspots", customModel: "custom 3D models" }[upsell.what];
  return (
    <div className="vts-modal-bg" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="vts-upsell" role="dialog" aria-modal="true" aria-label="Upgrade">
        <span className="vts-eyebrow">Plan limit</span>
        <h2>{upsell.what === "customModel" ? "Bring your own 3D model" : `You've used all your ${what}`}</h2>
        <p>
          {upsell.message ??
            (upsell.what === "customModel"
              ? `Custom .glb models are part of Pro and Flagship.`
              : `Your ${limits.label} plan includes ${limits[upsell.what as "placements"]} ${what}.`)}{" "}
          {up && upsell.what !== "customModel" && `${up.label} includes ${up[upsell.what as "placements"]}.`}
        </p>
        <div className="vts-upsell-row">
          <Link href={`/dashboard/plan${up ? `?plan=${up.plan}` : ""}`} className="vts-btn-gold">
            {up ? `See ${up.label}` : "See plans"}
          </Link>
          <button type="button" className="vts-btn-ghost" onClick={onClose}>
            Not now
          </button>
        </div>
        <small>Plans are simulated in Vibe Tribe — no real money moves.</small>
      </div>
    </div>
  );
}

/* --------------------------------- library --------------------------------- */
function LibraryPanel({ library, brand, accent, onAdd, count, max }: { library: AssetDef[]; brand: string; accent: string; onAdd: (id: string) => void; count: number; max: number }) {
  const [cat, setCat] = useState<string>("All");
  const [q, setQ] = useState("");
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const cats = ["All", ...CATEGORIES.filter((c) => library.some((a) => a.category === c))];
  const list = library.filter((a) => (cat === "All" || a.category === cat) && (!q || a.label.toLowerCase().includes(q.toLowerCase())));
  useEffect(() => {
    let stop: (() => void) | undefined;
    let dead = false;
    import("../three/thumbs").then(({ renderThumbs }) =>
      renderThumbs(cat === "All" && !q ? library.filter((a) => a.source !== "kit") : list, { primary: brand, accent }, (id, url) => !dead && setThumbs((t) => (t[id] === url ? t : { ...t, [id]: url }))).then((s) => {
        stop = s;
        if (dead) s();
      }),
    );
    return () => {
      dead = true;
      stop?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [library, brand, accent, cat, q]);
  return (
    <div className="vts-lib">
      <div className="vts-lib-head">
        <input type="search" placeholder="Search objects" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search objects" />
        <span className={count >= max ? "is-full" : ""}>
          {count}/{max}
        </span>
      </div>
      <div className="vts-chips" role="tablist">
        {cats.map((c) => (
          <button key={c} type="button" className={cat === c ? "is-on" : ""} onClick={() => setCat(c)}>
            {c}
          </button>
        ))}
      </div>
      <div className="vts-grid">
        {list.map((a) => (
          <button
            key={a.id}
            type="button"
            className="vts-asset"
            draggable
            onDragStart={(e) => {
              e.dataTransfer.setData("application/x-vts-asset", a.id);
              e.dataTransfer.effectAllowed = "copy";
            }}
            onClick={() => onAdd(a.id)}
            title={a.hint ? `${a.label} — ${a.hint}` : a.label}
          >
            <span className="vts-thumb">
              {thumbs[a.id] || a.thumb ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={thumbs[a.id] ?? a.thumb} alt="" draggable={false} />
              ) : (
                <i className="vts-thumb-ph" />
              )}
            </span>
            <span className="vts-asset-label">{a.label}</span>
            <span className="vts-asset-where">{a.anchor === "plot" ? "Plot" : a.anchor === "roof" ? "Roof" : "Facade"}</span>
          </button>
        ))}
      </div>
      <p className="vts-note">Click to place, or drag onto the plot, roof or a facade. Kit props from the city library appear here as the library grows.</p>
    </div>
  );
}

/* --------------------------------- presets --------------------------------- */
const PRESET_GLYPH: Record<string, string> = { launch: "M4 20h16M6 20V9l6-5 6 5v11M10 20v-5h4v5", retail: "M5 8h14l-1 12H6L5 8zm4 0a3 3 0 016 0", studio: "M4 6h16v10H4zM9 20h6M12 16v4", agency: "M4 20V6l8-3 8 3v14M9 20v-6h6v6", cafe: "M5 9h11v5a4 4 0 01-4 4H9a4 4 0 01-4-4V9zm11 1h2a2 2 0 010 4h-2", tech: "M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3zm0 6v6" };
function PresetsPanel({ onApply }: { onApply: (id: string) => void }) {
  const [confirm, setConfirm] = useState<string | null>(null);
  return (
    <div className="vts-presets">
      <p className="vts-note">One click fills objects, screens, hotspots and atmosphere in your brand colours. You can tweak everything after.</p>
      {PRESETS.map((p) => (
        <div key={p.id} className={`vts-preset${confirm === p.id ? " is-confirm" : ""}`}>
          <svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d={PRESET_GLYPH[p.id]} />
          </svg>
          <div>
            <b>{p.label}</b>
            <small>{p.industry}</small>
            <p>{p.blurb}</p>
          </div>
          {confirm === p.id ? (
            <span className="vts-preset-go">
              <button type="button" className="vts-btn-gold" onClick={() => (onApply(p.id), setConfirm(null))}>
                Replace layout
              </button>
              <button type="button" className="vts-btn-ghost" onClick={() => setConfirm(null)}>
                Cancel
              </button>
            </span>
          ) : (
            <button type="button" className="vts-btn-ghost" onClick={() => setConfirm(p.id)}>
              Apply
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

/* --------------------------------- screens --------------------------------- */
function ScreensPanel({ screens, selected, limits, brand, onSelect, onAdd, onChange, onRemove, upload }: { screens: Screen[]; selected: string | null; limits: SpaceLimits; brand: string; onSelect: (id: string | null) => void; onAdd: () => void; onChange: (s: Screen) => void; onRemove: (id: string) => void; upload: (f: File) => Promise<{ id: string } | null> }) {
  const s = screens.find((x) => x.id === selected);
  const [video, setVideo] = useState(false);
  const [uploading, setUploading] = useState(false);
  return (
    <div className="vts-screens">
      <div className="vts-list">
        {screens.map((x) => (
          <button key={x.id} type="button" className={`vts-row${x.id === selected ? " is-on" : ""}`} onClick={() => onSelect(x.id)}>
            <b>{SLOTS.find((q) => q.id === x.slot)?.label}</b>
            <small>
              {x.kind} · {x.title ?? x.src ?? ""}
            </small>
          </button>
        ))}
        <button type="button" className="vts-add" onClick={onAdd}>
          + Add screen <small>{screens.length}/{limits.screens}</small>
        </button>
      </div>
      {s && (
        <div className="vts-form">
          <label>Where</label>
          <div className="vts-seg vts-seg-wrap">
            {SLOTS.map((q) => (
              <button key={q.id} type="button" className={s.slot === q.id ? "is-on" : ""} onClick={() => onChange({ ...s, slot: q.id })} title={q.hint}>
                {q.label}
              </button>
            ))}
          </div>
          <label>Content</label>
          <div className="vts-seg">
            {(["text", "image", "youtube", "product"] as const).map((k) => (
              <button key={k} type="button" className={s.kind === k ? "is-on" : ""} onClick={() => onChange({ ...s, kind: k, src: k === "image" || k === "youtube" ? undefined : s.src })}>
                {k === "youtube" ? "YouTube" : k[0].toUpperCase() + k.slice(1)}
              </button>
            ))}
          </div>
          {s.kind === "image" && (
            <>
              <label>Image (PNG, JPEG or WebP, up to 1.5 MB)</label>
              <div className="vts-upload">
                {s.src && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={`/api/space/media/${s.src}`} alt="" />
                )}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  disabled={uploading}
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    setUploading(true);
                    const m = await upload(f);
                    setUploading(false);
                    if (m) onChange({ ...s, src: m.id });
                    e.target.value = "";
                  }}
                />
                {uploading && <small>Uploading + converting to WebP…</small>}
              </div>
            </>
          )}
          {s.kind === "youtube" && (
            <>
              <label htmlFor="vts-yt">YouTube video URL</label>
              <input id="vts-yt" type="url" placeholder="https://www.youtube.com/watch?v=…" value={s.src ?? ""} onChange={(e) => onChange({ ...s, src: e.target.value.slice(0, 2000) })} />
              {youTubeId(s.src) ? (
                <button type="button" className="vts-yt-preview" onClick={() => setVideo(true)}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/api/space/yt/${youTubeId(s.src)}`} alt="" />
                  <span>▶ Test click-to-play</span>
                </button>
              ) : (
                s.src && <small className="vts-err">Paste a video link (youtube.com/watch?v=… or youtu.be/…).</small>
              )}
              {video && s.src && <VideoModal url={s.src} title={s.title} onClose={() => setVideo(false)} />}
            </>
          )}
          {(s.kind !== "image" || true) && (
            <>
              <label htmlFor="vts-st">{s.kind === "product" ? "Product name" : "Title"}</label>
              <input id="vts-st" maxLength={60} value={s.title ?? ""} onChange={(e) => onChange({ ...s, title: e.target.value || undefined })} />
            </>
          )}
          {(s.kind === "text" || s.kind === "product") && (
            <>
              <label htmlFor="vts-sb">{s.kind === "product" ? "Description" : "Text"}</label>
              <textarea id="vts-sb" maxLength={200} rows={3} value={s.body ?? ""} onChange={(e) => onChange({ ...s, body: e.target.value || undefined })} />
            </>
          )}
          {s.kind === "product" && (
            <>
              <label htmlFor="vts-sp">Price</label>
              <input id="vts-sp" maxLength={30} placeholder="$49" value={s.price ?? ""} onChange={(e) => onChange({ ...s, price: e.target.value || undefined })} />
            </>
          )}
          <label htmlFor="vts-sl">Link (opens when visitors click the screen)</label>
          <UrlInput id="vts-sl" value={s.link} onChange={(link) => onChange({ ...s, link })} />
          <div className="vts-form-foot">
            <span className="vts-dot" style={{ background: brand }} /> Shows in your brand colour
            <button type="button" className="vts-danger" onClick={() => onRemove(s.id)}>
              Remove screen
            </button>
          </div>
        </div>
      )}
      {!s && screens.length > 0 && <p className="vts-note">Select a screen to edit it. The 3D preview shows the selected screen in its slot.</p>}
      {!screens.length && <p className="vts-note">Screens put your message on the building: an LED wall, a rooftop billboard, the lobby or a totem at the front. Videos never autoplay — visitors click to play.</p>}
    </div>
  );
}

function UrlInput({ id, value, onChange, placeholder }: { id: string; value?: string; onChange: (v: string | undefined) => void; placeholder?: string }) {
  const [draft, setDraft] = useState(value ?? "");
  const [prev, setPrev] = useState(value);
  if (prev !== value) {
    setPrev(value);
    setDraft(value ?? "");
  }
  const ok = !draft || /^https?:\/\/[^\s]+\.[^\s]+/i.test(draft);
  return (
    <>
      <input
        id={id}
        type="url"
        placeholder={placeholder ?? "https://"}
        value={draft}
        onChange={(e) => {
          const v = e.target.value.slice(0, 2000);
          setDraft(v);
          if (!v) onChange(undefined);
          else if (/^https?:\/\/[^\s]+\.[^\s]+/i.test(v)) onChange(v);
        }}
        aria-invalid={!ok}
      />
      {!ok && <small className="vts-err">Use a full http(s) link.</small>}
    </>
  );
}

/* --------------------------------- hotspots --------------------------------- */
function HotspotsPanel({ hotspots, selected, max, onSelect, onChange, onRemove, upload }: { hotspots: Hotspot[]; selected: string | null; max: number; onSelect: (id: string | null) => void; onChange: (h: Hotspot) => void; onRemove: (id: string) => void; upload: (f: File) => Promise<{ id: string } | null> }) {
  const s = hotspots.find((x) => x.id === selected);
  return (
    <div className="vts-screens">
      <p className="vts-note">Click on your room to drop a hotspot, drag to move it. Visitors see pulsing markers when they enter your room.</p>
      <div className="vts-list">
        {hotspots.map((x) => (
          <button key={x.id} type="button" className={`vts-row${x.id === selected ? " is-on" : ""}`} onClick={() => onSelect(x.id)}>
            <b>
              <HotspotIcon kind={x.kind} size={12} /> {x.label}
            </b>
            <small>{HOTSPOT_LABEL[x.kind]}</small>
          </button>
        ))}
        <span className="vts-count">
          {hotspots.length}/{max} hotspots
        </span>
      </div>
      {s && (
        <div className="vts-form">
          <label>Type</label>
          <div className="vts-seg vts-seg-wrap">
            {(["info", "link", "product", "video", "lead"] as const).map((k) => (
              <button key={k} type="button" className={s.kind === k ? "is-on" : ""} onClick={() => onChange({ ...s, kind: k })}>
                <HotspotIcon kind={k} size={12} /> {HOTSPOT_LABEL[k]}
              </button>
            ))}
          </div>
          <label htmlFor="vts-hl">Label</label>
          <input id="vts-hl" maxLength={40} value={s.label} onChange={(e) => onChange({ ...s, label: e.target.value })} />
          {s.kind !== "video" && s.kind !== "link" && (
            <>
              <label htmlFor="vts-hb">{s.kind === "lead" ? "Intro" : "Text"}</label>
              <textarea id="vts-hb" maxLength={300} rows={3} value={s.body ?? ""} onChange={(e) => onChange({ ...s, body: e.target.value || undefined })} />
            </>
          )}
          {s.kind === "product" && (
            <>
              <label htmlFor="vts-hp">Price</label>
              <input id="vts-hp" maxLength={30} placeholder="$29" value={s.price ?? ""} onChange={(e) => onChange({ ...s, price: e.target.value || undefined })} />
            </>
          )}
          {(s.kind === "product" || s.kind === "link" || s.kind === "video") && (
            <>
              <label htmlFor="vts-hu">{s.kind === "product" ? "Buy link" : s.kind === "video" ? "YouTube video URL" : "URL"}</label>
              <UrlInput id="vts-hu" value={s.url} onChange={(url) => onChange({ ...s, url })} />
              {s.kind === "video" && s.url && !youTubeId(s.url) && <small className="vts-err">Use a YouTube video link.</small>}
            </>
          )}
          {(s.kind === "product" || s.kind === "info") && (
            <>
              <label>Image (optional)</label>
              <div className="vts-upload">
                {s.image && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={`/api/space/media/${s.image}`} alt="" />
                )}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    const m = await upload(f);
                    if (m) onChange({ ...s, image: m.id });
                    e.target.value = "";
                  }}
                />
                {s.image && (
                  <button type="button" className="vts-link" onClick={() => onChange({ ...s, image: undefined })}>
                    Remove image
                  </button>
                )}
              </div>
            </>
          )}
          {s.kind === "lead" && <p className="vts-note">Opens your lead form; messages arrive in Leads.</p>}
          <div className="vts-form-foot">
            <span>
              x {s.x} · y {s.y}
            </span>
            <button type="button" className="vts-danger" onClick={() => onRemove(s.id)}>
              Remove hotspot
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function InteriorEditor({ artUrl, hotspots, ambient, slug, brand, ownerName, selected, onSelect, onAdd, onMove }: { artUrl: string; hotspots: Hotspot[]; ambient: Space["ambient"]; slug: string; brand: string; ownerName?: string; selected: string | null; onSelect: (id: string | null) => void; onAdd: (x: number, y: number) => void; onMove: (id: string, x: number, y: number, done: boolean) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [visitor, setVisitor] = useState(false);
  const [size, setSize] = useState(480);
  const drag = useRef<{ id: string; moved: boolean; x: number; y: number } | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const toCanvas = (e: { clientX: number; clientY: number }) => {
    const r = ref.current!.getBoundingClientRect();
    return { x: clamp(((e.clientX - r.left) / r.width) * 512, 0, 512), y: clamp(((e.clientY - r.top) / r.height) * 512, 0, 512) };
  };
  return (
    <div className="vts-interior-ed">
      <div className="vts-interior-bar">
        <div className="vts-seg">
          <button type="button" className={!visitor ? "is-on" : ""} onClick={() => setVisitor(false)}>
            Edit
          </button>
          <button type="button" className={visitor ? "is-on" : ""} onClick={() => setVisitor(true)}>
            Visitor view
          </button>
        </div>
        {ambient.music && <MusicButton url={ambient.music} brand={brand} />}
      </div>
      <div
        ref={ref}
        className={`vts-room${visitor ? " is-visitor" : ""}`}
        onPointerDown={(e) => {
          if (visitor || (e.target as HTMLElement).closest(".vts-pin")) return;
          const p = toCanvas(e);
          onAdd(p.x, p.y);
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={artUrl} alt="Your room interior" draggable={false} />
        {visitor ? (
          <InteriorHotspots hotspots={hotspots} ambient={ambient} slug={slug} brand={brand} ownerName={ownerName} box={{ left: 0, top: 0, width: size, height: size }} preview showMusic={false} />
        ) : (
          hotspots.map((h) => (
            <button
              key={h.id}
              type="button"
              className={`vts-pin${selected === h.id ? " is-on" : ""}`}
              style={{ left: `${(h.x / 512) * 100}%`, top: `${(h.y / 512) * 100}%` }}
              onPointerDown={(e) => {
                e.stopPropagation();
                (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                drag.current = { id: h.id, moved: false, x: e.clientX, y: e.clientY };
                onSelect(h.id);
              }}
              onPointerMove={(e) => {
                const d = drag.current;
                if (!d || d.id !== h.id) return;
                if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 3) return;
                d.moved = true;
                const p = toCanvas(e);
                onMove(h.id, p.x, p.y, false);
              }}
              onPointerUp={(e) => {
                const d = drag.current;
                drag.current = null;
                if (d?.moved) {
                  const p = toCanvas(e);
                  onMove(h.id, p.x, p.y, true);
                }
              }}
              aria-label={`Hotspot ${h.label}`}
            >
              <HotspotIcon kind={h.kind} size={12} />
              <span>{h.label}</span>
            </button>
          ))
        )}
      </div>
      <p className="vts-hint">{visitor ? "This is what visitors see inside your room." : "Click the room to add a hotspot · drag a marker to move it"}</p>
    </div>
  );
}

/* --------------------------------- atmosphere --------------------------------- */
function AtmospherePanel({ ambient, brand, swatches, onChange, night, setNight }: { ambient: Space["ambient"]; brand: string; swatches: string[]; onChange: (a: Space["ambient"]) => void; night: boolean; setNight: (n: boolean) => void }) {
  return (
    <div className="vts-form vts-atmo">
      <label>Accent light (pools around your building at night)</label>
      <div className="vts-swatches">
        {swatches.map((c) => (
          <button key={c} type="button" className={(ambient.light ?? brand).toUpperCase() === c ? "is-on" : ""} style={{ background: c }} onClick={() => onChange({ ...ambient, light: c })} aria-label={`Light ${c}`} />
        ))}
        <input type="color" value={(ambient.light ?? brand).toLowerCase()} onChange={(e) => onChange({ ...ambient, light: e.target.value.toUpperCase() })} aria-label="Custom light colour" />
      </div>
      {!night && (
        <button type="button" className="vts-link" onClick={() => setNight(true)}>
          Preview at night ☾
        </button>
      )}
      <label>Ambient effect</label>
      <div className="vts-effects">
        {EFFECTS.map((e) => (
          <button key={e.id} type="button" className={ambient.effect === e.id ? "is-on" : ""} onClick={() => onChange({ ...ambient, effect: e.id })}>
            <span>{e.glyph}</span>
            {e.label}
          </button>
        ))}
      </div>
      <label htmlFor="vts-music">Ambient music URL (optional)</label>
      <UrlInput id="vts-music" value={ambient.music} onChange={(music) => onChange({ ...ambient, music })} placeholder="https://…/track.mp3" />
      <p className="vts-note">Music never autoplays: visitors see a play button inside your room. Use audio you have the rights to.</p>
      {ambient.music && <MusicButton url={ambient.music} brand={brand} />}
    </div>
  );
}

/* --------------------------------- custom model --------------------------------- */
function ModelPanel({ limits, model, media, placed, upload, onSet, onPlace, onUploaded, onUpsell }: { limits: SpaceLimits; model?: Space["customModel"]; media: EditorState["media"]; placed: number; upload: (f: File) => Promise<{ id: string; kind: string; meta: Record<string, unknown> } | null>; onSet: (m: Space["customModel"] | null) => void; onPlace: () => void; onUploaded: (m: unknown) => void; onUpsell: () => void }) {
  const [busy, setBusy] = useState(false);
  const [last, setLast] = useState<Record<string, unknown> | null>(null);
  if (!limits.customModel)
    return (
      <div className="vts-locked">
        <b>Bring your own 3D model</b>
        <p>Upload a .glb (up to 3 MB, 60k triangles) — your product, mascot or sculpture — and place it anywhere on your plot. Part of Pro and Flagship.</p>
        <button type="button" className="vts-btn-gold" onClick={onUpsell}>
          Unlock with Pro
        </button>
      </div>
    );
  const cur = media.find((m) => m.id === model?.id);
  const meta = (cur?.meta ?? last) as { tris?: number; size?: number[]; originalBytes?: number } | null;
  return (
    <div className="vts-form">
      <label>Upload a .glb (≤ 3 MB, ≤ 60k triangles, textures ≤ 2048 px, everything embedded)</label>
      <div className="vts-drop">
        <input
          type="file"
          accept=".glb,model/gltf-binary"
          disabled={busy}
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            setBusy(true);
            const m = await upload(f);
            setBusy(false);
            e.target.value = "";
            if (m && m.kind === "model") {
              setLast(m.meta);
              onUploaded({ ...m, url: `/api/space/media/${m.id}`, size: 0, createdAt: new Date().toISOString() });
              onSet({ id: m.id, scale: model?.scale ?? 1 });
            }
          }}
        />
        <span>{busy ? "Validating + compressing (meshopt, WebP)…" : "Choose a .glb file"}</span>
      </div>
      <p className="vts-note">We check it server-side (no external links or scripts), then re-compress geometry with meshopt and textures to WebP.</p>
      {model && (
        <div className="vts-model">
          <b>Current model</b>
          {meta && (
            <small>
              {meta.tris?.toLocaleString("en")} triangles{meta.originalBytes ? ` · uploaded ${(meta.originalBytes / 1024).toFixed(0)} KB` : ""}
            </small>
          )}
          <label htmlFor="vts-ms">Model scale {model.scale.toFixed(2)}×</label>
          <input id="vts-ms" type="range" min={0.1} max={3} step={0.05} value={model.scale} onChange={(e) => onSet({ ...model, scale: Number(e.target.value) })} />
          <div className="vts-row-btns">
            <button type="button" className="vts-btn-gold" onClick={onPlace}>
              Place in my space
            </button>
            <button type="button" className="vts-danger" onClick={() => onSet(null)}>
              Remove model
            </button>
          </div>
          <small>{placed ? `Placed ${placed}× — select it in the 3D view to move, rotate or scale.` : "Not placed yet."}</small>
        </div>
      )}
      {media.length > 1 && (
        <>
          <label>Your models</label>
          <div className="vts-list">
            {media.map((m) => (
              <button key={m.id} type="button" className={`vts-row${m.id === model?.id ? " is-on" : ""}`} onClick={() => onSet({ id: m.id, scale: model?.scale ?? 1 })}>
                <b>{m.id}</b>
                <small>{String((m.meta as { tris?: number }).tris ?? "?")} tris</small>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/* --------------------------------- inspector --------------------------------- */
function PlacementInspector({ p, def, swatches, onPatch, onSettle, onDuplicate, onRemove, onClose }: { p: Placement; def?: AssetDef; swatches: string[]; onPatch: (patch: Partial<Placement>, live?: boolean) => void; onSettle: () => void; onDuplicate: () => void; onRemove: () => void; onClose: () => void }) {
  const facade = p.anchor.startsWith("facade");
  const slider = (label: string, key: "x" | "z" | "y" | "rotY" | "scale", min: number, max: number, step: number, fmt: (v: number) => string) => (
    <div className="vts-slider">
      <label>
        {label} <b>{fmt((p[key] as number) ?? 0)}</b>
      </label>
      <input type="range" min={min} max={max} step={step} value={(p[key] as number) ?? 0} onChange={(e) => onPatch({ [key]: Number(e.target.value) }, true)} onPointerUp={onSettle} onKeyUp={onSettle} onBlur={onSettle} />
    </div>
  );
  return (
    <div className="vts-insp">
      <div className="vts-insp-head">
        <div>
          <span className="vts-eyebrow">{def?.category ?? "Object"}</span>
          <h3>{def?.label ?? p.asset}</h3>
        </div>
        <button type="button" className="vts-icon" onClick={onClose} aria-label="Close inspector">
          ×
        </button>
      </div>
      <label>Anchor</label>
      <div className="vts-seg vts-seg-wrap">
        {ANCHORS.map((a) => (
          <button key={a.id} type="button" className={p.anchor === a.id ? "is-on" : ""} onClick={() => onPatch({ anchor: a.id, ...(a.id.startsWith("facade") ? { y: Math.max(0.12, p.y ?? 0.3), z: 0.5 } : { y: 0 }) })}>
            {a.label}
          </button>
        ))}
      </div>
      {slider(facade ? "Along facade" : "Left ↔ right", "x", 0, 1, 0.005, (v) => v.toFixed(2))}
      {facade ? slider("Height", "y", 0, 1.2, 0.005, (v) => v.toFixed(2)) : slider("Front ↔ back", "z", 0, 1, 0.005, (v) => v.toFixed(2))}
      {!facade && slider("Lift", "y", 0, 1, 0.005, (v) => v.toFixed(2))}
      <div className="vts-slider">
        <label>
          Rotation <b>{Math.round(p.rotY ?? 0)}°</b>
        </label>
        <div className="vts-rot">
          <button type="button" onClick={() => onPatch({ rotY: ((p.rotY ?? 0) - 15 + 360) % 360 })} title="Rotate left (Q)">
            ⟲ Q
          </button>
          <input type="range" min={0} max={360} step={5} value={((p.rotY ?? 0) + 360) % 360} onChange={(e) => onPatch({ rotY: Number(e.target.value) }, true)} onPointerUp={onSettle} onKeyUp={onSettle} />
          <button type="button" onClick={() => onPatch({ rotY: ((p.rotY ?? 0) + 15) % 360 })} title="Rotate right (E)">
            E ⟳
          </button>
        </div>
      </div>
      {slider("Scale", "scale", 0.2, 3, 0.05, (v) => `${v.toFixed(2)}×`)}
      {(def?.tint ?? true) && (
        <>
          <label>Tint</label>
          <div className="vts-swatches">
            {swatches.map((c) => (
              <button key={c} type="button" className={p.tint?.toUpperCase() === c ? "is-on" : ""} style={{ background: c }} onClick={() => onPatch({ tint: c })} aria-label={`Tint ${c}`} />
            ))}
            <input type="color" value={(p.tint ?? swatches[0]).toLowerCase()} onChange={(e) => onPatch({ tint: e.target.value.toUpperCase() }, true)} onBlur={onSettle} aria-label="Custom tint" />
          </div>
        </>
      )}
      {(def?.text || p.label) && (
        <>
          <label htmlFor="vts-pl">Text</label>
          <input id="vts-pl" maxLength={40} value={p.label ?? ""} onChange={(e) => onPatch({ label: e.target.value || undefined })} />
        </>
      )}
      <label htmlFor="vts-pk">Link (optional)</label>
      <UrlInput id="vts-pk" value={p.link} onChange={(link) => onPatch({ link })} />
      <div className="vts-row-btns">
        <button type="button" className="vts-btn-ghost" onClick={onDuplicate} title="Duplicate (Ctrl+D)">
          Duplicate
        </button>
        <button type="button" className="vts-danger" onClick={onRemove} title="Delete (Del)">
          Delete
        </button>
      </div>
    </div>
  );
}
