"use client";
/**
 * FLAGS — the dashboard "Flag" panel (/dashboard/flag): upload a transparent PNG / SVG logo, pick a flag colour
 * (brief palette + brand colours, or a custom colour that is softened into the palette), optional banner text,
 * live 3D preview in wind (day / night). Saving creates a private draft through the normal approval flow.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { backingFor, clampFlagColor, colorAdvice, contrastRatio, inkFor, luminance, resolveFlag, type FlagLike } from "./palette";
import { logoLuminance } from "./atlas";
import { FLAG_TEXT_MAX } from "./schema";
import type { FlagPreview } from "./preview";
import "./flag-editor.css";

type Swatch = { id: string; label: string; hex: string };
type PublicFlag = { color: string; logo: string; text: string | null; backing: "auto" | "disc" | "none"; isDefault: boolean };
type State = {
  slug: string;
  live: boolean;
  approved: PublicFlag | null;
  latest: PublicFlag & { versionId: string; version: number; status: string; adminNote: string | null };
  pendingReview: boolean;
  brand: { name: string; primary: string | null; accent: string | null; logo: string | null };
  swatches: Swatch[];
};

const MAX_PX = 512;

/** PNG -> transparency check + downscale to <= 512 px (keeps alpha); SVG passes through (sanitised on the server) */
async function readLogo(file: File): Promise<{ uri: string; note?: string }> {
  if (file.type === "image/svg+xml" || /\.svg$/i.test(file.name)) {
    if (file.size > 120 * 1024) throw new Error("SVG logo must be 120 KB or smaller.");
    const uri = await new Promise<string>((res, rej) => {
      const r = new FileReader();
      r.onload = () => res(String(r.result));
      r.onerror = () => rej(new Error("Could not read the file."));
      r.readAsDataURL(file);
    });
    return { uri: uri.replace(/^data:[^;,]*/, "data:image/svg+xml") };
  }
  if (file.type !== "image/png") throw new Error("Upload a transparent PNG or an SVG (JPEGs cannot be transparent).");
  if (file.size > 4 * 1024 * 1024) throw new Error("PNG must be 4 MB or smaller.");
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = () => rej(new Error("This PNG could not be decoded."));
      i.src = url;
    });
    const k = Math.min(1, MAX_PX / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * k)), h = Math.max(1, Math.round(img.naturalHeight * k));
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const g = c.getContext("2d", { willReadFrequently: true })!;
    g.drawImage(img, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, h).data;
    let clear = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i] < 16) clear++;
    if (clear / (w * h) < 0.05) throw new Error("This PNG has no transparent background. Export it with transparency (hide the background layer).");
    return { uri: c.toDataURL("image/png"), note: k < 1 ? `Scaled to ${w} x ${h} px for the flag.` : undefined };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function FlagEditor() {
  const [st, setSt] = useState<State | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [color, setColor] = useState("#566675");
  const [custom, setCustom] = useState("#566675");
  const [logo, setLogo] = useState<string>("brand");
  const [text, setText] = useState("");
  const [backing, setBacking] = useState<"auto" | "disc" | "none">("auto");
  const [day, setDay] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const previewRef = useRef<FlagPreview | null>(null);
  const [previewTick, setPreviewTick] = useState(0);

  useEffect(() => {
    let off = false;
    fetch("/api/flags", { cache: "no-store" })
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok) throw new Error(j.error ?? `Error ${r.status}`);
        return j as State;
      })
      .then((s) => {
        if (off) return;
        setSt(s);
        setColor(s.latest.color);
        setCustom(s.latest.color);
        setLogo(s.latest.logo);
        setText(s.latest.text ?? "");
        setBacking(s.latest.backing);
      })
      .catch((e) => !off && setErr(String(e.message ?? e)));
    return () => {
      off = true;
    };
  }, []);

  // the 3D preview (three.js loads only on this page)
  useEffect(() => {
    let disposed = false;
    (async () => {
      const { createFlagPreview } = await import("./preview");
      if (disposed || !canvasRef.current) return;
      try {
        previewRef.current = createFlagPreview(canvasRef.current, { reducedMotion: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches });
        setPreviewTick((n) => n + 1);
      } catch {
        /* no WebGL: the 2D swatch below still shows the face */
      }
    })();
    return () => {
      disposed = true;
      previewRef.current?.dispose();
      previewRef.current = null;
    };
  }, []);
  const flagLike: FlagLike = useMemo(() => ({ color, logo, text: text.trim() || undefined, backing }), [color, logo, text, backing]);
  const resolved = useMemo(
    () => resolveFlag({ name: st?.brand.name ?? "Brand", brand: { primary: st?.brand.primary ?? undefined, accent: st?.brand.accent ?? undefined, logo: st?.brand.logo ?? undefined }, flag: flagLike }),
    [st, flagLike],
  );

  // logo image (for the preview + contrast), keyed by its source so a stale image never shows
  const logoSrc = resolved.logo;
  const [logoInfo, setLogoInfo] = useState<{ src: string; img: HTMLImageElement; lum: number | null } | null>(null);
  const logoLum = logoSrc && logoInfo?.src === logoSrc ? logoInfo.lum : null;
  const logoImg = logoSrc && logoInfo?.src === logoSrc ? logoInfo.img : null;
  useEffect(() => {
    if (!logoSrc) return;
    let off = false;
    const img = new Image();
    img.onload = () => !off && setLogoInfo({ src: logoSrc, img, lum: logoLuminance(img) });
    img.src = logoSrc;
    return () => {
      off = true;
    };
  }, [logoSrc]);
  const draw = useCallback(() => {
    previewRef.current?.set(resolved, logoImg, logoLum);
  }, [resolved, logoImg, logoLum]);
  useEffect(() => draw(), [draw, previewTick]);
  useEffect(() => previewRef.current?.setDay(day), [day, previewTick]);

  const ink = inkFor(resolved.color);
  const textContrast = contrastRatio(luminance(resolved.color), luminance(ink));
  const back = logoLum != null ? backingFor(logoLum, resolved.color, backing) : null;
  const advice = colorAdvice(custom);
  const dirty = !!st && (color !== st.latest.color || logo !== st.latest.logo || (text.trim() || null) !== (st.latest.text ?? null) || backing !== st.latest.backing);

  async function onFile(f: File | undefined) {
    if (!f) return;
    setMsg(null);
    try {
      const r = await readLogo(f);
      setLogo(r.uri);
      if (r.note) setMsg({ ok: true, text: r.note });
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    }
  }

  async function save(submit: boolean) {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/flags", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ flag: { color, logo, text: text.trim() || undefined, backing }, submit }) });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error ?? `Error ${res.status}`);
      setMsg({ ok: true, text: [j.next, ...(j.notes ?? [])].join(" ") });
      setSt((s) => (s ? { ...s, latest: { ...s.latest, ...j.flag, versionId: j.versionId, version: j.version, status: j.status, adminNote: null }, pendingReview: j.status === "submitted" } : s));
      setColor(j.flag.color);
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  if (err) {
    return (
      <main className="fe-root">
        <h1 className="fe-h1">Flag</h1>
        <p className="fe-note">{err}</p>
      </main>
    );
  }

  return (
    <main className="fe-root">
      <header className="fe-head">
        <p className="fe-eyebrow">
          <span className="fe-sq" aria-hidden /> Your building · rooftop flag
        </p>
        <h1 className="fe-h1">Flag</h1>
        <p className="fe-lede">A real cloth flag on your building&apos;s roof. Choose a colour and a transparent logo; keep it calm, it is seen from far away.</p>
      </header>
      <div className="fe-grid">
        <section className="fe-stage" aria-label="Live 3D preview">
          <canvas ref={canvasRef} className="fe-canvas" aria-label={`3D preview of the ${st?.brand.name ?? "brand"} flag in the wind`} />
          <div className="fe-stage-bar">
            <span className="fe-mono">LIVE PREVIEW · WIND</span>
            <div className="fe-seg" role="group" aria-label="Light">
              <button type="button" aria-pressed={!day} onClick={() => setDay(false)}>
                Night
              </button>
              <button type="button" aria-pressed={day} onClick={() => setDay(true)}>
                Day
              </button>
            </div>
          </div>
        </section>

        <section className="fe-panel">
          <fieldset className="fe-field">
            <legend>Flag colour</legend>
            <div className="fe-swatches">
              {(st?.swatches ?? []).map((s) => (
                <button key={s.id} type="button" className="fe-swatch" aria-pressed={color.toUpperCase() === s.hex.toUpperCase()} title={`${s.label} ${s.hex}`} onClick={() => setColor(s.hex)}>
                  <span style={{ background: s.hex }} aria-hidden />
                  {s.label}
                </button>
              ))}
            </div>
            <label className="fe-custom">
              <span>Custom</span>
              <input type="color" value={/^#[0-9a-f]{6}$/i.test(custom) ? custom : "#566675"} onChange={(e) => setCustom(e.target.value)} aria-label="Custom flag colour" />
              <input className="fe-input fe-mono" value={custom} maxLength={7} onChange={(e) => setCustom(e.target.value)} aria-label="Custom colour hex" />
              <button type="button" className="fe-btn" disabled={!/^#[0-9a-f]{6}$/i.test(custom)} onClick={() => setColor(clampFlagColor(custom).hex)}>
                Use
              </button>
            </label>
            {advice.length > 0 && <p className="fe-note">{advice.join(" ")}</p>}
          </fieldset>

          <fieldset className="fe-field">
            <legend>Logo</legend>
            <div className="fe-row">
              <button type="button" className="fe-btn" aria-pressed={logo === "brand"} onClick={() => setLogo("brand")}>
                {st?.brand.logo ? "Brand logo" : "Brand initial"}
              </button>
              <button type="button" className="fe-btn" aria-pressed={logo === "none"} onClick={() => setLogo("none")}>
                No logo
              </button>
              <label className="fe-btn fe-upload">
                Upload PNG / SVG
                <input type="file" accept="image/png,image/svg+xml" onChange={(e) => void onFile(e.target.files?.[0])} />
              </label>
            </div>
            {logo.startsWith("data:") && <p className="fe-note">Custom logo loaded ({Math.round((logo.length * 0.75) / 1024)} KB). It is centred at about 45% of the flag height.</p>}
            <div className="fe-row">
              <span className="fe-mono fe-dim">Backing disc</span>
              {(["auto", "disc", "none"] as const).map((b) => (
                <button key={b} type="button" className="fe-btn fe-btn-sm" aria-pressed={backing === b} onClick={() => setBacking(b)}>
                  {b === "auto" ? "Auto" : b === "disc" ? "Always" : "Never"}
                </button>
              ))}
            </div>
            {back && (
              <p className="fe-note">
                Logo contrast on this colour: {back.ratio.toFixed(1)}:1{back.disc ? ` · a soft ${back.disc === "#F4F1E9" ? "cream" : "canvas"} disc goes behind it` : ""}.
              </p>
            )}
          </fieldset>

          <fieldset className="fe-field">
            <legend>Banner text (optional)</legend>
            <input className="fe-input" value={text} maxLength={FLAG_TEXT_MAX} placeholder="e.g. EST. 2024" onChange={(e) => setText(e.target.value)} aria-label="Banner text" />
            <p className="fe-note">
              {text.length}/{FLAG_TEXT_MAX} · printed in {ink === "#F4F1E9" ? "cream" : "canvas"} ({textContrast.toFixed(1)}:1)
            </p>
          </fieldset>

          <div className="fe-status" role="status">
            <span className="fe-mono">
              {st?.approved ? (st.approved.isDefault ? "LIVE: default flag" : `LIVE: ${st.approved.color}`) : "NOT LIVE YET"} · LATEST v{st?.latest.version ?? "-"} {st?.latest.status?.toUpperCase().replace("_", " ")}
            </span>
            {st?.latest.adminNote && <span className="fe-note">Admin note: {st.latest.adminNote}</span>}
          </div>
          <div className="fe-row">
            <button type="button" className="fe-btn" disabled={busy || !st} onClick={() => void save(false)}>
              Save draft
            </button>
            <button type="button" className="fe-btn fe-btn-primary" disabled={busy || !st} onClick={() => void save(true)}>
              Save &amp; submit for review
            </button>
            {dirty && <span className="fe-mono fe-dim">unsaved changes</span>}
          </div>
          {msg && (
            <p className={msg.ok ? "fe-msg" : "fe-msg fe-msg-err"} role={msg.ok ? "status" : "alert"}>
              {msg.text}
            </p>
          )}
          <p className="fe-note">Visitors keep seeing your approved flag until an admin approves the new version. Agents: MCP <code>set_brand_flag</code> or <code>POST /api/flags</code>.</p>
        </section>
      </div>
    </main>
  );
}
