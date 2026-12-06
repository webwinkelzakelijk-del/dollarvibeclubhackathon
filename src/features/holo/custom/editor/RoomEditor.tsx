"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { CATALOG, CATEGORIES, catalogItem, footprint, searchCatalog, type Category, type CatalogItem } from "../catalog";
import { findSpot, fits, newItemId, snapToWall, wallRotation } from "../layout";
import { PRESETS } from "../presets";
import {
  BrandSpaceSpecSchema,
  DOOR_POLICIES,
  LIGHTING_PRESETS,
  MEDIA_KINDS,
  MUSIC,
  PARTICLES,
  SIGN_SPOTS,
  SIGN_STYLES,
  STRIP_COLOURS,
  SURFACE_STYLES,
  THEMES,
  TINTS,
  type BrandSpaceSpec,
  type Item,
  type Media,
  type Sign,
  type Surface,
  type ThemeId,
} from "../spec";
import { LIGHTING_DEFS, mixRgb, PAL, rgbToHex, stripColour, THEME_DEFS, tintColour, toneBrand, hexToRgb } from "../themes";
import type { Preview } from "./preview";
import "./room-editor.css";

export type RoomEditorInitial = {
  slug: string;
  spec: BrandSpaceSpec;
  customised: boolean;
  status: { live: boolean; approvedVersion: number | null; latest: { id: string; version: number; status: string; adminNote: string | null }; pendingReview: boolean };
  brand: { name: string; primary: string | null; accent: string | null; logo: string | null; tagline: string; category: string };
  canSave: boolean;
};

type Hist = { past: BrandSpaceSpec[]; present: BrandSpaceSpec; future: BrandSpaceSpec[] };
type Act = { t: "set"; spec: BrandSpaceSpec } | { t: "live"; spec: BrandSpaceSpec } | { t: "commit"; base: BrandSpaceSpec } | { t: "undo" } | { t: "redo" };
function hist(h: Hist, a: Act): Hist {
  switch (a.t) {
    case "set":
      return { past: [...h.past, h.present].slice(-80), present: a.spec, future: [] };
    case "live":
      return { ...h, present: a.spec };
    case "commit":
      return { past: [...h.past, a.base].slice(-80), present: h.present, future: [] };
    case "undo":
      return h.past.length ? { past: h.past.slice(0, -1), present: h.past[h.past.length - 1], future: [h.present, ...h.future] } : h;
    case "redo":
      return h.future.length ? { past: [...h.past, h.present], present: h.future[0], future: h.future.slice(1) } : h;
  }
}

type Tab = "library" | "look" | "signs" | "ambience" | "room" | "presets";
const TABS: { id: Tab; label: string }[] = [
  { id: "library", label: "Items" },
  { id: "look", label: "Look" },
  { id: "signs", label: "Signs" },
  { id: "ambience", label: "Ambience" },
  { id: "room", label: "Room" },
  { id: "presets", label: "Presets" },
];
const CAT_GLYPH: Record<Category, string> = { seating: "⌂", tables: "▭", storage: "▤", decor: "✿", lighting: "✦", tech: "▣", hospitality: "☕", work: "✎", fun: "◆", structure: "▥" };
const SIGN_LABEL: Record<Sign["at"], string> = { lobby: "Lobby wall", roof: "Hanging (roof)", entrance: "Above the entrance" };
const DOOR_HELP: Record<(typeof DOOR_POLICIES)[number], string> = { open: "Anyone can walk in.", ring: "Guests ring the doorbell; you, a co-owner or an admin lets them in.", locked: "Closed: only you and your team." };

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { ...init, headers: { ...(typeof init?.body === "string" ? { "Content-Type": "application/json" } : {}), ...init?.headers } });
  const j = (await r.json().catch(() => ({}))) as T & { error?: string };
  if (!r.ok) throw new Error(j.error ?? `Request failed (${r.status})`);
  return j;
}

const clone = <T,>(v: T): T => structuredClone(v);

export default function RoomEditor({ initial }: { initial: RoomEditorInitial }) {
  const [h, dispatch] = useReducer(hist, { past: [], present: initial.spec, future: [] });
  const spec = h.present;
  const [tab, setTab] = useState<Tab>("library");
  const [selected, setSelected] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<Category | null>(null);
  const [saveState, setSaveState] = useState<{ kind: "idle" | "saving" | "saved" | "error"; msg?: string }>({ kind: "idle" });
  const [status, setStatus] = useState(initial.status);
  const [drawCalls, setDrawCalls] = useState(0);
  const [banner, setBanner] = useState<string | null>(null);
  const [panelOpen, setPanelOpen] = useState(true);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const previewRef = useRef<Preview | null>(null);
  const specRef = useRef(spec);
  useEffect(() => {
    specRef.current = spec;
  }, [spec]);
  const dragBase = useRef<BrandSpaceSpec | null>(null);
  const dragKind = useRef<string | null>(null);
  const firstSave = useRef(true);

  const brandRgb = useMemo(() => toneBrand(spec.accent ?? initial.brand.primary ?? undefined, 0.42), [spec.accent, initial.brand.primary]);
  const accentRgb = useMemo(() => mixRgb(toneBrand(initial.brand.accent ?? initial.brand.primary ?? undefined, 0.3), PAL.shadows, 0.35), [initial.brand.accent, initial.brand.primary]);

  const set = useCallback((fn: (s: BrandSpaceSpec) => void) => {
    const next = clone(specRef.current);
    fn(next);
    dispatch({ t: "set", spec: next });
  }, []);

  /* ------------------------------------------------ preview ------------------------------------------------ */
  useEffect(() => {
    let alive = true;
    let p: Preview | null = null;
    void import("./preview").then(({ createPreview }) => {
      if (!alive || !canvasRef.current) return;
      p = createPreview(canvasRef.current, {
        spec: specRef.current,
        name: initial.brand.name,
        brand: initial.brand.primary,
        brandAccent: initial.brand.accent,
        logo: initial.brand.logo,
        onSelect: (id) => setSelected(id),
        onDrag: (id, x, z) => {
          const cur = specRef.current;
          const it = cur.items.find((i) => i.id === id);
          if (!it) return;
          const [fw, fd] = footprint(it.kind, it.r);
          let nx = Math.max(0, Math.min(x, cur.size === "s" ? 12 - fw : cur.size === "l" ? 20 - fw : 16 - fw));
          let nz = Math.max(0, Math.min(z, cur.size === "s" ? 10 - fd : cur.size === "l" ? 16 - fd : 12 - fd));
          if (catalogItem(it.kind)?.wall) {
            const r = wallRotation(cur, nx, nz);
            ({ x: nx, z: nz } = snapToWall(cur, it.kind, nx, nz, r));
            if (r !== it.r || nx !== it.x || nz !== it.z) {
              if (!dragBase.current) dragBase.current = cur;
              const next = clone(cur);
              Object.assign(next.items.find((i) => i.id === id)!, { x: nx, z: nz, r });
              dispatch({ t: "live", spec: next });
            }
            return;
          }
          if (nx === it.x && nz === it.z) return;
          if (!dragBase.current) dragBase.current = cur;
          const next = clone(cur);
          Object.assign(next.items.find((i) => i.id === id)!, { x: nx, z: nz });
          dispatch({ t: "live", spec: next });
          p?.ghost({ kind: it.kind, x: nx, z: nz, r: it.r, ok: fits(next, it.kind, nx, nz, it.r, id) });
        },
        onDragEnd: () => {
          p?.ghost(null);
          if (dragBase.current) dispatch({ t: "commit", base: dragBase.current });
          dragBase.current = null;
        },
      });
      previewRef.current = p;
      (window as unknown as { __vtRoomEditor?: Preview }).__vtRoomEditor = p;
      setDrawCalls(p.drawCalls());
    });
    return () => {
      alive = false;
      p?.dispose();
      previewRef.current = null;
    };
  }, [initial.brand]);

  useEffect(() => {
    previewRef.current?.setSpec(spec);
    if (previewRef.current) setDrawCalls(previewRef.current.drawCalls());
  }, [spec]);
  useEffect(() => previewRef.current?.setSelected(selected), [selected, spec]);

  /* ------------------------------------------------ autosave (working copy) ------------------------------------------------ */
  useEffect(() => {
    if (firstSave.current) {
      firstSave.current = false;
      return;
    }
    if (dragBase.current) return;
    setSaveState({ kind: "saving" });
    const t = setTimeout(() => {
      api<{ spec: BrandSpaceSpec }>("/api/space/room", { method: "PUT", body: JSON.stringify({ spec }) })
        .then(() => setSaveState({ kind: "saved" }))
        .catch((e: Error) => setSaveState({ kind: "error", msg: e.message }));
    }, 650);
    return () => clearTimeout(t);
  }, [spec]);

  const saveDraft = async (submit: boolean) => {
    setBanner(null);
    try {
      await api("/api/space/room", { method: "PUT", body: JSON.stringify({ spec }) });
      const r = await api<{ draft: { versionId: string; version: number; status: string; next: string } }>("/api/space/room", { method: "POST", body: JSON.stringify({ action: "save", submit }) });
      setStatus((s) => ({ ...s, latest: { id: r.draft.versionId, version: r.draft.version, status: r.draft.status, adminNote: null }, pendingReview: r.draft.status === "submitted" }));
      setBanner(`Version ${r.draft.version}: ${r.draft.next}`);
    } catch (e) {
      setBanner((e as Error).message);
    }
  };

  /* ------------------------------------------------ item ops ------------------------------------------------ */
  const sel = spec.items.find((i) => i.id === selected) ?? null;
  const selMeta = sel ? catalogItem(sel.kind) : null;

  const addAt = useCallback(
    (kind: string, at?: { x: number; z: number }) => {
      const cur = specRef.current;
      if (cur.items.length >= 120) return setBanner("A space holds at most 120 items.");
      const meta = catalogItem(kind)!;
      let pos: { x: number; z: number; r: number } | null;
      if (at) {
        const r = meta.wall ? wallRotation(cur, at.x, at.z) : 0;
        const [fw, fd] = footprint(kind, r);
        const dims = cur.size === "s" ? [12, 10] : cur.size === "l" ? [20, 16] : [16, 12];
        let x = Math.min(at.x, dims[0] - fw);
        let z = Math.min(at.z, dims[1] - fd);
        if (meta.wall) ({ x, z } = snapToWall(cur, kind, x, z, r));
        pos = { x, z, r };
      } else pos = findSpot(cur, kind);
      if (!pos) return setBanner(`No free spot for a ${meta.label}. Drag it onto the floor, remove something or pick size L.`);
      const id = newItemId(cur);
      set((s) => void s.items.push({ id, kind: kind as Item["kind"], variant: 0, x: pos.x, z: pos.z, r: pos.r, tint: meta.category === "seating" || meta.kind === "rug" ? "brand" : "neutral" }));
      setSelected(id);
    },
    [set],
  );

  const patchSel = (fn: (it: Item) => void) => selected && set((s) => { const it = s.items.find((i) => i.id === selected); if (it) fn(it); });
  const rotateSel = (dir: 1 | -1) =>
    patchSel((it) => {
      it.r = (it.r + dir + 4) % 4;
      const [fw, fd] = footprint(it.kind, it.r);
      const dims = spec.size === "s" ? [12, 10] : spec.size === "l" ? [20, 16] : [16, 12];
      it.x = Math.min(it.x, dims[0] - fw);
      it.z = Math.min(it.z, dims[1] - fd);
      if (catalogItem(it.kind)?.wall) Object.assign(it, snapToWall(spec, it.kind, it.x, it.z, it.r));
    });
  const deleteSel = () => {
    if (!selected) return;
    set((s) => void (s.items = s.items.filter((i) => i.id !== selected)));
    setSelected(null);
  };
  const duplicateSel = () => {
    if (!sel) return;
    const spot = findSpot(spec, sel.kind, sel.r);
    if (!spot) return setBanner("No free spot for a copy.");
    const id = newItemId(spec);
    set((s) => void s.items.push({ ...clone(sel), id, x: spot.x, z: spot.z, r: spot.r }));
    setSelected(id);
  };

  // keyboard
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "z") {
        e.preventDefault();
        dispatch({ t: e.shiftKey ? "redo" : "undo" });
      } else if (mod && e.key.toLowerCase() === "y") {
        e.preventDefault();
        dispatch({ t: "redo" });
      } else if (!mod && (e.key === "Delete" || e.key === "Backspace")) deleteSel();
      else if (!mod && e.key.toLowerCase() === "r") rotateSel(e.shiftKey ? -1 : 1);
      else if (!mod && e.key.toLowerCase() === "d") duplicateSel();
      else if (e.key === "Escape") setSelected(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  /* ------------------------------------------------ drag from the library ------------------------------------------------ */
  const onCanvasDragOver = (e: React.DragEvent) => {
    const kind = dragKind.current;
    if (!kind) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
    const c = previewRef.current?.cellAt(e.clientX, e.clientY);
    if (!c) return previewRef.current?.ghost(null);
    const r = catalogItem(kind)?.wall ? wallRotation(spec, c.x, c.z) : 0;
    const p = catalogItem(kind)?.wall ? snapToWall(spec, kind, c.x, c.z, r) : c;
    previewRef.current?.ghost({ kind, x: p.x, z: p.z, r, ok: fits(spec, kind, p.x, p.z, r) });
  };
  const onCanvasDrop = (e: React.DragEvent) => {
    const kind = dragKind.current ?? e.dataTransfer.getData("text/x-vt-item");
    dragKind.current = null;
    previewRef.current?.ghost(null);
    if (!kind || !catalogItem(kind)) return;
    e.preventDefault();
    const c = previewRef.current?.cellAt(e.clientX, e.clientY);
    addAt(kind, c ?? undefined);
  };

  const results = useMemo(() => searchCatalog(q, cat), [q, cat]);
  const tintHex = (t: (typeof TINTS)[number]) => {
    const th = THEME_DEFS[spec.theme].colours;
    const c = tintColour(t, th, brandRgb, accentRgb) ?? th.furn;
    return rgbToHex(c);
  };

  const statusLabel = status.pendingReview ? `v${status.latest.version} in review` : status.latest.status === "draft" ? `v${status.latest.version} draft` : status.live ? `Live v${status.approvedVersion}` : "Not live yet";

  return (
    <div className="vtr">
      <header className="vtr-top">
        <div className="vtr-title">
          <span className="vtr-eyebrow">Brand space · 2.0</span>
          <h1>{spec.name || initial.brand.name}</h1>
        </div>
        <span className={`vtr-chip ${status.pendingReview ? "is-gold" : status.live ? "is-teal" : ""}`}>{statusLabel}</span>
        <div className="vtr-top-actions">
          <button type="button" onClick={() => dispatch({ t: "undo" })} disabled={!h.past.length} title="Undo (Ctrl+Z)" aria-label="Undo">↶</button>
          <button type="button" onClick={() => dispatch({ t: "redo" })} disabled={!h.future.length} title="Redo (Ctrl+Shift+Z)" aria-label="Redo">↷</button>
          <span className="vtr-sep" />
          <button type="button" onClick={() => previewRef.current?.view("overview")}>Overview</button>
          <button type="button" onClick={() => previewRef.current?.view("top")}>Top</button>
          <button type="button" onClick={() => previewRef.current?.view("inside")}>Inside</button>
          <span className="vtr-sep" />
          <span className="vtr-save" data-state={saveState.kind} title={saveState.msg}>
            {saveState.kind === "saving" ? "Saving…" : saveState.kind === "saved" ? "Working copy saved" : saveState.kind === "error" ? "Not saved" : initial.customised ? "Up to date" : "Seeded default"}
          </span>
          <button type="button" className="vtr-btn" onClick={() => saveDraft(false)} disabled={!initial.canSave} title={initial.canSave ? "Save a private draft" : "Pay the $10 membership and connect an agent first"}>
            Save draft
          </button>
          <button type="button" className="vtr-btn is-primary" onClick={() => saveDraft(true)} disabled={!initial.canSave} title={initial.canSave ? "Save and submit for admin review" : "Pay the $10 membership and connect an agent first"}>
            Submit for review
          </button>
        </div>
      </header>
      {(banner || saveState.kind === "error") && (
        <div className="vtr-banner" role="status">
          <span>{banner ?? saveState.msg}</span>
          <button type="button" onClick={() => (setBanner(null), saveState.kind === "error" && setSaveState({ kind: "idle" }))} aria-label="Dismiss">×</button>
        </div>
      )}
      {status.latest.adminNote && <div className="vtr-banner is-note">Admin note on v{status.latest.version}: {status.latest.adminNote}</div>}

      <div className="vtr-body">
        <aside className={`vtr-panel ${panelOpen ? "" : "is-closed"}`}>
          <nav className="vtr-tabs" role="tablist">
            {TABS.map((t) => (
              <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className={tab === t.id ? "is-on" : ""} onClick={() => setTab(t.id)}>
                {t.label}
              </button>
            ))}
          </nav>
          <div className="vtr-panel-body">
            {tab === "library" && (
              <>
                <input className="vtr-search" type="search" placeholder={`Search ${CATALOG.length} items…`} value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search items" />
                <div className="vtr-cats">
                  <button type="button" className={!cat ? "is-on" : ""} onClick={() => setCat(null)}>All</button>
                  {CATEGORIES.map((c) => (
                    <button key={c} type="button" className={cat === c ? "is-on" : ""} onClick={() => setCat(cat === c ? null : c)}>
                      {c}
                    </button>
                  ))}
                </div>
                <p className="vtr-hint">Drag onto the floor, or click to drop it on a free spot. Wall items snap to the nearest wall.</p>
                <div className="vtr-lib">
                  {results.map((c) => (
                    <LibCard key={c.kind} c={c} onAdd={() => addAt(c.kind)} onDragStart={() => (dragKind.current = c.kind)} onDragEnd={() => ((dragKind.current = null), previewRef.current?.ghost(null))} />
                  ))}
                  {!results.length && <p className="vtr-hint">Nothing matches “{q}”.</p>}
                </div>
              </>
            )}

            {tab === "look" && (
              <>
                <Section title="Theme">
                  <div className="vtr-themes">
                    {THEMES.map((t) => (
                      <ThemeSwatch key={t} id={t} on={spec.theme === t} brand={brandRgb} onPick={() => set((s) => {
                        const d = THEME_DEFS[t].suggest;
                        s.theme = t;
                        s.walls.style = d.walls;
                        s.floor.style = d.floor;
                        s.ceiling.style = d.ceiling;
                        s.lighting.preset = d.lighting;
                        s.lighting.strips = d.strips;
                      })} />
                    ))}
                  </div>
                  <label className="vtr-row">
                    <span>Brand accent</span>
                    <input type="color" value={spec.accent ?? initial.brand.primary ?? "#72C6BD"} onChange={(e) => set((s) => void (s.accent = e.target.value.toUpperCase()))} />
                    {spec.accent && <button type="button" className="vtr-link" onClick={() => set((s) => void delete s.accent)}>Use brand colour</button>}
                  </label>
                </Section>
                {(["walls", "floor", "ceiling"] as const).map((k) => (
                  <SurfaceEditor key={k} label={k[0].toUpperCase() + k.slice(1)} value={spec[k]} tintHex={tintHex} onChange={(v) => set((s) => void (s[k] = v))} />
                ))}
                <Section title="Lighting">
                  <Chips options={LIGHTING_PRESETS.map((l) => ({ id: l, label: LIGHTING_DEFS[l].label }))} value={spec.lighting.preset} onPick={(v) => set((s) => void (s.lighting.preset = v))} />
                  <p className="vtr-sub">Strip lights</p>
                  <div className="vtr-swatches">
                    {STRIP_COLOURS.map((c) => {
                      const rgb = stripColour(c, hexToRgb(spec.accent ?? initial.brand.primary ?? "#72C6BD"));
                      return <button key={c} type="button" title={c} aria-label={`Strips ${c}`} className={`vtr-sw ${spec.lighting.strips === c ? "is-on" : ""}`} style={{ background: rgb ? rgbToHex(rgb) : "transparent" }} onClick={() => set((s) => void (s.lighting.strips = c))}>{rgb ? "" : "off"}</button>;
                    })}
                  </div>
                  <Slider label="Level" min={0.5} max={1.3} step={0.05} value={spec.lighting.level} onChange={(v) => set((s) => void (s.lighting.level = v))} />
                </Section>
                <Section title="Size">
                  <Chips options={[{ id: "s", label: "S · 12×10" }, { id: "m", label: "M · 16×12" }, { id: "l", label: "L · 20×16" }]} value={spec.size} onPick={(v) => set((s) => {
                    s.size = v as BrandSpaceSpec["size"];
                    s.items = BrandSpaceSpecSchema.parse(s).items;
                  })} />
                </Section>
              </>
            )}

            {tab === "signs" && (
              <>
                {SIGN_SPOTS.map((at) => {
                  const s = spec.signage.find((x) => x.at === at);
                  return (
                    <Section key={at} title={SIGN_LABEL[at]}>
                      <label className="vtr-row">
                        <input type="checkbox" checked={!!s} onChange={(e) => set((sp) => void (sp.signage = e.target.checked ? [...sp.signage, { at, kind: "text", style: "gold" }] : sp.signage.filter((x) => x.at !== at)))} />
                        <span>Show a sign here</span>
                      </label>
                      {s && (
                        <>
                          <Chips options={[{ id: "text", label: "Text" }, { id: "logo", label: initial.brand.logo ? "Logo" : "Logo (none yet)" }]} value={s.kind} onPick={(v) => set((sp) => void (sp.signage.find((x) => x.at === at)!.kind = v as Sign["kind"]))} />
                          {s.kind === "text" && <input className="vtr-input" maxLength={28} placeholder={spec.name || initial.brand.name} value={s.text ?? ""} onChange={(e) => set((sp) => void (sp.signage.find((x) => x.at === at)!.text = e.target.value || undefined))} />}
                          {s.kind === "logo" && <ImageUpload label="Upload a logo (PNG/WebP)" onUploaded={(id) => set((sp) => void (sp.signage.find((x) => x.at === at)!.logoMedia = id))} current={s.logoMedia} />}
                          <Chips options={SIGN_STYLES.map((x) => ({ id: x, label: x }))} value={s.style} onPick={(v) => set((sp) => void (sp.signage.find((x) => x.at === at)!.style = v as Sign["style"]))} />
                        </>
                      )}
                    </Section>
                  );
                })}
              </>
            )}

            {tab === "ambience" && (
              <>
                <Section title="Particles">
                  <Chips options={PARTICLES.map((p) => ({ id: p, label: p }))} value={spec.ambience.particles} onPick={(v) => set((s) => void (s.ambience.particles = v))} />
                  <Slider label="Density" min={0} max={1} step={0.05} value={spec.ambience.density} onChange={(v) => set((s) => void (s.ambience.density = v))} />
                </Section>
                <Section title="Music">
                  <Chips options={MUSIC.map((m) => ({ id: m, label: m === "none" ? "Silence" : `${m} bed` }))} value={spec.ambience.music} onPick={(v) => set((s) => void (s.ambience.music = v))} />
                  <p className="vtr-hint">From the district&apos;s own score. Never autoplays: visitors turn sound on.</p>
                </Section>
              </>
            )}

            {tab === "room" && (
              <>
                <Section title="Room name">
                  <input className="vtr-input" maxLength={40} placeholder={initial.brand.name} value={spec.name ?? ""} onChange={(e) => set((s) => void (s.name = e.target.value || undefined))} />
                </Section>
                <Section title="Welcome message">
                  <textarea className="vtr-input" rows={3} maxLength={160} placeholder={initial.brand.tagline} value={spec.welcome ?? ""} onChange={(e) => set((s) => void (s.welcome = e.target.value || undefined))} />
                </Section>
                <Section title="Door policy (default)">
                  {DOOR_POLICIES.map((d) => (
                    <label key={d} className={`vtr-door ${spec.door === d ? "is-on" : ""}`}>
                      <input type="radio" name="door" checked={spec.door === d} onChange={() => set((s) => void (s.door = d))} />
                      <span>
                        <b>{d === "ring" ? "Doorbell" : d[0].toUpperCase() + d.slice(1)}</b>
                        <small>{DOOR_HELP[d]}</small>
                      </span>
                    </label>
                  ))}
                </Section>
                <Section title="Budget">
                  <p className="vtr-hint">
                    {spec.items.length}/120 items · {spec.items.filter((i) => i.media).length}/13 media · {drawCalls} draw calls (all items merged; limit 40)
                  </p>
                </Section>
              </>
            )}

            {tab === "presets" && (
              <div className="vtr-presets">
                {PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className="vtr-preset"
                    onClick={async () => {
                      try {
                        const r = await api<{ spec: BrandSpaceSpec }>("/api/space/room", { method: "POST", body: JSON.stringify({ action: "preset", preset: p.id }) });
                        dispatch({ t: "set", spec: r.spec });
                        firstSave.current = true; // already stored server-side
                        setSelected(null);
                      } catch (e) {
                        setBanner((e as Error).message);
                      }
                    }}
                  >
                    <b>{p.label}</b>
                    <small>{p.blurb}</small>
                  </button>
                ))}
                <p className="vtr-hint">Presets use your brand colours and put your CTA and featured work on the screens. Undo brings your layout back.</p>
              </div>
            )}
          </div>
        </aside>

        <section className="vtr-stage" onDragOver={onCanvasDragOver} onDrop={onCanvasDrop} onDragLeave={() => previewRef.current?.ghost(null)}>
          <canvas ref={canvasRef} className="vtr-canvas" aria-label="3D preview of your brand space. Drag items to move them; drag empty space to orbit." />
          <button type="button" className="vtr-panel-toggle" onClick={() => setPanelOpen((v) => !v)} aria-label={panelOpen ? "Hide panel" : "Show panel"}>
            {panelOpen ? "‹" : "›"}
          </button>
          <div className="vtr-stage-hud">
            <span>{spec.items.length} items</span>
            <span>{drawCalls} draw calls</span>
            <span className="vtr-keys">drag item = move · R rotate · D duplicate · Del delete</span>
          </div>
          {sel && selMeta && (
            <div className="vtr-inspector" role="dialog" aria-label={`${selMeta.label} settings`}>
              <div className="vtr-ins-head">
                <b>{selMeta.label}</b>
                <small>
                  cell {sel.x},{sel.z} · {["faces entrance", "faces right", "faces back", "faces left"][sel.r]}
                </small>
                <button type="button" className="vtr-x" onClick={() => setSelected(null)} aria-label="Close">×</button>
              </div>
              {selMeta.variants.length > 1 && <Chips options={selMeta.variants.map((v, i) => ({ id: String(i), label: v }))} value={String(sel.variant)} onPick={(v) => patchSel((it) => void (it.variant = Number(v)))} />}
              <div className="vtr-swatches">
                {TINTS.map((t) => (
                  <button key={t} type="button" title={t} aria-label={`Tint ${t}`} className={`vtr-sw ${sel.tint === t ? "is-on" : ""}`} style={{ background: tintHex(t) }} onClick={() => patchSel((it) => void (it.tint = t))} />
                ))}
              </div>
              <div className="vtr-ins-actions">
                <button type="button" onClick={() => rotateSel(-1)} title="Rotate left (Shift+R)">⟲</button>
                <button type="button" onClick={() => rotateSel(1)} title="Rotate right (R)">⟳</button>
                <button type="button" onClick={duplicateSel} title="Duplicate (D)">Duplicate</button>
                <button type="button" className="is-danger" onClick={deleteSel} title="Delete (Del)">Delete</button>
              </div>
              {selMeta.media && <MediaEditor value={sel.media} onChange={(m) => patchSel((it) => void (it.media = m))} />}
            </div>
          )}
        </section>
      </div>
      <footer className="vtr-foot">
        Edits save to a private working copy. <b>Save draft</b> → admin review → visitors see it; until then they see your approved version. Agents can do all of this too: <code>PUT /api/space/room</code> or the MCP tools <code>set_brand_space</code> / <code>add_room_item</code>.{" "}
        <Link href="/dashboard/space">Exterior & screens editor</Link>
      </footer>
    </div>
  );
}

/* ------------------------------------------------ small components ------------------------------------------------ */

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="vtr-sec">
      <h3>{title}</h3>
      {children}
    </section>
  );
}

function Chips<T extends string>({ options, value, onPick }: { options: { id: T; label: string }[]; value: T; onPick: (v: T) => void }) {
  return (
    <div className="vtr-chips">
      {options.map((o) => (
        <button key={o.id} type="button" className={o.id === value ? "is-on" : ""} aria-pressed={o.id === value} onClick={() => onPick(o.id)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Slider({ label, min, max, step, value, onChange }: { label: string; min: number; max: number; step: number; value: number; onChange: (v: number) => void }) {
  return (
    <label className="vtr-row">
      <span>{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
      <output>{value.toFixed(2)}</output>
    </label>
  );
}

function LibCard({ c, onAdd, onDragStart, onDragEnd }: { c: CatalogItem; onAdd: () => void; onDragStart: () => void; onDragEnd: () => void }) {
  return (
    <button
      type="button"
      className="vtr-card"
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData("text/x-vt-item", c.kind);
        e.dataTransfer.effectAllowed = "copy";
        onDragStart();
      }}
      onDragEnd={onDragEnd}
      onClick={onAdd}
      title={`${c.label}: ${c.variants.join(", ")}`}
    >
      <span className="vtr-card-glyph" aria-hidden>
        {CAT_GLYPH[c.category]}
      </span>
      <span className="vtr-card-fp" aria-hidden style={{ gridTemplateColumns: `repeat(${c.fp[0]}, 6px)` }}>
        {Array.from({ length: c.fp[0] * c.fp[1] }, (_, i) => (
          <i key={i} />
        ))}
      </span>
      <b>{c.label}</b>
      <small>
        {c.variants.length > 1 ? `${c.variants.length} variants` : c.variants[0]}
        {c.wall ? " · wall" : ""}
        {c.media ? " · media" : ""}
      </small>
    </button>
  );
}

function ThemeSwatch({ id, on, brand, onPick }: { id: ThemeId; on: boolean; brand: ReturnType<typeof toneBrand>; onPick: () => void }) {
  const d = THEME_DEFS[id];
  const wall = d.brandWall ? mixRgb(d.colours.wall, brand, d.brandWall) : d.colours.wall;
  const strip = d.suggest.strips === "brand" ? mixRgb(brand, PAL.outline, 0.3) : (stripColour(d.suggest.strips, PAL.active) ?? PAL.active);
  return (
    <button type="button" className={`vtr-theme ${on ? "is-on" : ""}`} onClick={onPick} aria-pressed={on}>
      <span className="vtr-theme-art" style={{ background: `linear-gradient(180deg, ${rgbToHex(wall)} 0 58%, ${rgbToHex(strip)} 58% 61%, ${rgbToHex(d.colours.floor)} 61% 100%)` }}>
        <i style={{ background: rgbToHex(d.colours.furn) }} />
        <i style={{ background: rgbToHex(brand) }} />
      </span>
      <small>{d.label}</small>
    </button>
  );
}

function SurfaceEditor({ label, value, tintHex, onChange }: { label: string; value: Surface; tintHex: (t: (typeof TINTS)[number]) => string; onChange: (v: Surface) => void }) {
  return (
    <Section title={label}>
      <Chips options={SURFACE_STYLES.map((s) => ({ id: s, label: s }))} value={value.style} onPick={(s) => onChange({ ...value, style: s })} />
      <div className="vtr-swatches">
        {TINTS.map((t) => (
          <button key={t} type="button" title={t} aria-label={`${label} tint ${t}`} className={`vtr-sw ${value.tint === t ? "is-on" : ""}`} style={{ background: tintHex(t) }} onClick={() => onChange({ ...value, tint: t, amount: t === "neutral" ? 0 : value.amount || 0.35 })} />
        ))}
      </div>
      {value.tint !== "neutral" && <Slider label="Tint" min={0} max={1} step={0.05} value={value.amount} onChange={(v) => onChange({ ...value, amount: v })} />}
      <Slider label="Pattern scale" min={0.5} max={3} step={0.1} value={value.scale} onChange={(v) => onChange({ ...value, scale: v })} />
    </Section>
  );
}

function ImageUpload({ label, onUploaded, current }: { label: string; onUploaded: (id: string) => void; current?: string }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <label className="vtr-upload">
      <span>{busy ? "Uploading…" : current ? `✓ ${current.slice(0, 10)}… · replace` : label}</span>
      <input
        type="file"
        accept="image/png,image/jpeg,image/webp"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          setBusy(true);
          setErr(null);
          try {
            const fd = new FormData();
            fd.append("file", f);
            const r = await fetch("/api/space/media", { method: "POST", body: fd });
            const j = (await r.json()) as { id?: string; kind?: string; error?: string };
            if (!r.ok || !j.id) throw new Error(j.error ?? "Upload failed");
            if (j.kind !== "image") throw new Error("That is not an image.");
            onUploaded(j.id);
          } catch (x) {
            setErr((x as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      />
      {err && <em>{err}</em>}
    </label>
  );
}

function MediaEditor({ value, onChange }: { value: Media | undefined; onChange: (m: Media | undefined) => void }) {
  const kind = value?.kind ?? "none";
  const upd = (p: Partial<Media>) => onChange({ ...(value ?? { kind: "link" }), ...p } as Media);
  return (
    <div className="vtr-media">
      <p className="vtr-sub">Media slot</p>
      <Chips options={[{ id: "none", label: "Idle" }, ...MEDIA_KINDS.map((k) => ({ id: k, label: k }))]} value={kind} onPick={(k) => onChange(k === "none" ? undefined : ({ kind: k, title: value?.title, url: value?.url } as Media))} />
      {value && (
        <>
          {value.kind === "image" && <ImageUpload label="Upload an image (PNG/JPEG/WebP ≤ 1.5 MB)" current={value.src} onUploaded={(id) => upd({ src: id })} />}
          {value.kind === "video" && <input className="vtr-input" placeholder="YouTube URL" value={value.src ?? ""} onChange={(e) => upd({ src: e.target.value })} />}
          <input className="vtr-input" maxLength={60} placeholder="Title" value={value.title ?? ""} onChange={(e) => upd({ title: e.target.value || undefined })} />
          {(value.kind === "link" || value.kind === "product") && (
            <>
              <textarea className="vtr-input" rows={2} maxLength={200} placeholder="Short text" value={value.body ?? ""} onChange={(e) => upd({ body: e.target.value || undefined })} />
              {value.kind === "product" && <input className="vtr-input" maxLength={30} placeholder="Price, e.g. $49" value={value.price ?? ""} onChange={(e) => upd({ price: e.target.value || undefined })} />}
              <input className="vtr-input" placeholder="https://…" value={value.url ?? ""} onChange={(e) => upd({ url: e.target.value || undefined })} />
            </>
          )}
        </>
      )}
    </div>
  );
}
