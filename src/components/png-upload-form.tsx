"use client";

/**
 * PNG upload route (gate 4): drop a transparent 512x512 PNG, see it over the floor diamond,
 * drag a box over the mainframe, fill in the profile, create a PRIVATE DRAFT.
 * Posts multipart to /api/rooms/png. OWNER: Lane B.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { MainframeSchema, ProfileSchema, type Mainframe, type Profile } from "@/lib/profile";
import { FLOOR, FLOOR_POLYGON } from "@/lib/room-template";
import { ProfileFields, profileToForm, toProfile, type ProfileForm } from "./profile-fields";

type Check = { id: string; label: string; ok: boolean | null; detail?: string };
type Gate = { paid: boolean; connected: boolean };
type Draft = { id: string; version: number; status: string; artUrl: string };

const MAX_BYTES = 4 * 1024 * 1024;
const MIN_TRANSPARENT = 0.15;
const SIZES = [512, 1024];

const PENDING_CHECKS: Check[] = [
  { id: "type", label: "PNG file", ok: null },
  { id: "bytes", label: "Under 4 MB", ok: null },
  { id: "size", label: "512 x 512 px", ok: null },
  { id: "alpha", label: "Has transparency (alpha)", ok: null },
  { id: "corners", label: "Corners transparent", ok: null },
  { id: "clear", label: "At least 15% transparent", ok: null },
];

/** Same rules as src/lib/png-validate.ts, run instantly in the browser. */
async function checkPng(file: File): Promise<{ checks: Check[]; width?: number; height?: number }> {
  const checks = PENDING_CHECKS.map((c) => ({ ...c }));
  const set = (id: string, ok: boolean, detail?: string) => Object.assign(checks.find((c) => c.id === id)!, { ok, detail });
  const buf = new Uint8Array(await file.arrayBuffer());
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  const isPng = buf.length > 33 && sig.every((b, i) => buf[i] === b);
  const isJpeg = buf[0] === 0xff && buf[1] === 0xd8;
  set("type", isPng, isPng ? undefined : isJpeg ? "This is a JPEG — JPEGs can't be transparent. Export as PNG." : "Not a PNG. Export the room as PNG.");
  set("bytes", file.size <= MAX_BYTES, `${(file.size / 1024 / 1024).toFixed(2)} MB`);
  if (!isPng) return { checks };

  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const width = dv.getUint32(16);
  const height = dv.getUint32(20);
  const colorType = buf[25];
  let trns = false;
  for (let off = 8; off + 8 <= buf.length; ) {
    const len = dv.getUint32(off);
    const t = String.fromCharCode(buf[off + 4], buf[off + 5], buf[off + 6], buf[off + 7]);
    if (t === "tRNS") trns = true;
    if (t === "IDAT" || t === "IEND") break;
    off += 12 + len;
  }
  const sizeOk = width === height && SIZES.includes(width);
  set("size", sizeOk, `${width} x ${height} px${sizeOk ? "" : " — must be 512 x 512 (or 1024 x 1024)"}`);
  const alpha = colorType === 6 || colorType === 4 || trns;
  set("alpha", alpha, alpha ? (colorType === 6 ? "RGBA" : "transparency chunk") : "No alpha channel — hide the background and export with transparency.");
  if (!alpha) return { checks, width, height };

  try {
    const bmp = await createImageBitmap(file, { premultiplyAlpha: "none", colorSpaceConversion: "none" });
    const canvas = document.createElement("canvas");
    canvas.width = bmp.width;
    canvas.height = bmp.height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    ctx.drawImage(bmp, 0, 0);
    const { data } = ctx.getImageData(0, 0, bmp.width, bmp.height);
    const a = (x: number, y: number) => data[(y * bmp.width + x) * 4 + 3];
    const w = bmp.width - 1;
    const h = bmp.height - 1;
    const bad = [
      ["top-left", a(0, 0)],
      ["top-right", a(w, 0)],
      ["bottom-left", a(0, h)],
      ["bottom-right", a(w, h)],
    ].filter(([, v]) => v !== 0);
    set("corners", bad.length === 0, bad.length ? `${bad.map(([n]) => n).join(", ")} not transparent` : undefined);
    let clear = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i] === 0) clear++;
    const ratio = clear / (bmp.width * bmp.height);
    set("clear", ratio >= MIN_TRANSPARENT, `${Math.round(ratio * 100)}% transparent`);
  } catch {
    set("corners", false, "Could not read the pixels of this PNG.");
  }
  return { checks, width, height };
}

const clampBox = (b: Mainframe): Mainframe => {
  const w = Math.round(Math.min(256, Math.max(24, b.w)));
  const h = Math.round(Math.min(256, Math.max(24, b.h)));
  return { w, h, x: Math.round(Math.min(512 - w, Math.max(0, b.x))), y: Math.round(Math.min(512 - h, Math.max(0, b.y))) };
};

function CheckIcon({ ok }: { ok: boolean | null }) {
  if (ok === null) return <span className="inline-block h-4 w-4 rounded-full border-2 border-[#F4F1E9]/25" aria-hidden />;
  return ok ? (
    <svg viewBox="0 0 16 16" className="h-4 w-4 text-[#72C6BD]" aria-hidden>
      <circle cx="8" cy="8" r="7" fill="currentColor" opacity=".18" />
      <path d="M4.5 8.3 7 10.6l4.6-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ) : (
    <svg viewBox="0 0 16 16" className="h-4 w-4 text-[#E58A75]" aria-hidden>
      <circle cx="8" cy="8" r="7" fill="currentColor" opacity=".18" />
      <path d="m5.5 5.5 5 5m0-5-5 5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

/** Light-weight floor diamond + guides, drawn over the preview. */
function FloorOverlay({ show }: { show: boolean }) {
  const { top, right, bottom, left } = FLOOR;
  if (!show) return null;
  return (
    <g pointerEvents="none">
      <path d={`M${left.x} ${left.y}V0M${top.x} ${top.y}V0M${right.x} ${right.y}V0`} stroke="#F4F1E9" strokeOpacity=".25" strokeDasharray="6 6" strokeWidth="1.5" />
      <polygon points={FLOOR_POLYGON} fill="none" stroke="#9FD8D1" strokeWidth="2.5" strokeDasharray="10 6" strokeLinejoin="round" className="vtu-march" />
      {[top, right, bottom, left].map((p) => (
        <circle key={`${p.x},${p.y}`} cx={Math.min(Math.max(p.x, 5), 507)} cy={Math.min(p.y, 507)} r="5" fill="#9FD8D1" />
      ))}
    </g>
  );
}

export function PngUploadForm({
  gate,
  initialProfile,
  initialMainframe,
}: {
  gate: Gate;
  initialProfile?: Partial<Profile> | null;
  initialMainframe?: Mainframe | null;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [checks, setChecks] = useState<Check[]>(PENDING_CHECKS);
  const [checking, setChecking] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [box, setBox] = useState<Mainframe | null>(initialMainframe ?? null);
  const [showFloor, setShowFloor] = useState(true);
  const [form, setForm] = useState<ProfileForm>(() => profileToForm(initialProfile));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<{ mode: "draw" | "move"; sx: number; sy: number; orig: Mainframe | null } | null>(null);

  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);

  const accept = useCallback(async (f: File | undefined | null) => {
    if (!f) return;
    setServerError(null);
    setDraft(null);
    setFile(f);
    setUrl((old) => {
      if (old) URL.revokeObjectURL(old);
      return URL.createObjectURL(f);
    });
    setChecking(true);
    setChecks(PENDING_CHECKS);
    const r = await checkPng(f);
    setChecks(r.checks);
    setChecking(false);
  }, []);

  const pngOk = !!file && checks.every((c) => c.ok === true);
  const firstFail = checks.find((c) => c.ok === false);
  const canBuild = gate.paid && gate.connected;

  /* ---------------------------- mainframe box drag ---------------------------- */
  const toCanvas = (e: React.PointerEvent) => {
    const r = svgRef.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * 512, y: ((e.clientY - r.top) / r.height) * 512 };
  };
  const onDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!url) return;
    e.preventDefault();
    const p = toCanvas(e);
    const inside = box && p.x >= box.x && p.x <= box.x + box.w && p.y >= box.y && p.y <= box.y + box.h;
    drag.current = { mode: inside ? "move" : "draw", sx: p.x, sy: p.y, orig: box };
    e.currentTarget.setPointerCapture(e.pointerId);
    if (!inside) setBox({ x: p.x, y: p.y, w: 0, h: 0 });
  };
  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const d = drag.current;
    if (!d) return;
    const p = toCanvas(e);
    if (d.mode === "move" && d.orig) {
      setBox(clampBox({ ...d.orig, x: d.orig.x + p.x - d.sx, y: d.orig.y + p.y - d.sy }));
    } else {
      const x = Math.max(0, Math.min(d.sx, p.x));
      const y = Math.max(0, Math.min(d.sy, p.y));
      setBox({ x, y, w: Math.min(512, Math.max(d.sx, p.x)) - x, h: Math.min(512, Math.max(d.sy, p.y)) - y });
    }
  };
  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    setBox((b) => {
      if (!b) return b;
      if (d.mode === "draw" && b.w < 6 && b.h < 6) return d.orig; // a click, not a drag
      return clampBox(b);
    });
  };
  const nudge = (e: React.KeyboardEvent) => {
    if (!box) return;
    const step = e.shiftKey ? 8 : 1;
    const k = e.key;
    const delta: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (!delta[k]) return;
    e.preventDefault();
    setBox(clampBox({ ...box, x: box.x + delta[k][0], y: box.y + delta[k][1] }));
  };

  /* --------------------------------- submit ---------------------------------- */
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setServerError(null);
    const profile = toProfile(form);
    const pr = ProfileSchema.safeParse(profile);
    const errs: Record<string, string> = {};
    if (!pr.success) for (const i of pr.error.issues) errs[i.path.map(String).join(".")] ??= i.message;
    const mf = box ? MainframeSchema.safeParse(box) : null;
    if (!file) return setServerError("Choose your room PNG first.");
    if (!pngOk) return setServerError(firstFail?.detail ?? "Your PNG doesn't pass the checks yet.");
    if (!mf?.success) return setServerError("Drag a box over your mainframe on the preview — that's what visitors tap to open your profile.");
    if (Object.keys(errs).length) {
      setErrors(errs);
      setServerError(`Some profile fields need attention (${Object.keys(errs).length}).`);
      document.querySelector("[aria-invalid=true]")?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    setErrors({});
    setSubmitting(true);
    try {
      const body = new FormData();
      body.set("file", file);
      body.set("profile", JSON.stringify(pr.success ? pr.data : profile));
      body.set("mainframe", JSON.stringify(mf.data));
      const res = await fetch("/api/rooms/png", { method: "POST", body });
      const json = await res.json().catch(() => ({ error: `Upload failed (${res.status})` }));
      if (!res.ok) {
        if (json.fields) setErrors(json.fields);
        setServerError(json.error ?? `Upload failed (${res.status})`);
        return;
      }
      setDraft(json.draft);
      requestAnimationFrame(() => document.getElementById("vtu-draft-done")?.scrollIntoView({ behavior: "smooth", block: "center" }));
    } catch {
      setServerError("Network error — check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  function reset() {
    setDraft(null);
    setFile(null);
    setUrl(null);
    setChecks(PENDING_CHECKS);
    if (inputRef.current) inputRef.current.value = "";
  }

  /* --------------------------------- render ---------------------------------- */
  if (draft) {
    return (
      <section id="vtu-draft-done" className="vtu-pop mx-auto flex max-w-3xl flex-col items-center gap-6 rounded-[22px_18px_24px_20px] border-2 border-[#72C6BD]/60 bg-[#171D26] p-6 text-center sm:p-10">
        <div className="vtu-checker relative aspect-square w-full max-w-[320px] overflow-hidden rounded-[3px] border-2 border-[#F4F1E9]/15">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={draft.artUrl} alt="Your uploaded room" className="absolute inset-0 h-full w-full object-contain" />
        </div>
        <div className="flex flex-col gap-2">
          <span className="mx-auto rounded-full border border-[#9FD8D1]/60 bg-[#9FD8D1]/10 px-3 py-1 text-[12px] font-bold hp-mono uppercase tracking-[0.12em] text-[#9FD8D1]">
            Private draft · v{draft.version}
          </span>
          <h2 className="text-2xl font-bold text-[#F4F1E9] sm:text-3xl">Your room is saved as a private draft</h2>
          <p className="mx-auto max-w-lg text-[15px] leading-relaxed text-[#F4F1E9]/70">
            Only you and the admins can see it. Open your dashboard to preview it and submit it for review — an admin approves it onto the map or sends it back with a note.
          </p>
        </div>
        <div className="flex flex-wrap justify-center gap-3">
          <a href="/dashboard" className="rounded-[3px] bg-gradient-to-b from-[#72c6bd] to-[#4f9e96] px-5 py-3 text-[15px] font-bold text-[#10151D] shadow-[0_0_18px_-4px_rgba(114,198,189,0.7)] transition hover:-translate-y-0.5">
            Back to dashboard
          </a>
          <button type="button" onClick={reset} className="rounded-[3px] border-2 border-[#F4F1E9]/30 px-5 py-3 text-[15px] font-semibold text-[#F4F1E9] hover:border-[#F4F1E9]/70">
            Upload another version
          </button>
        </div>
      </section>
    );
  }

  return (
    <form onSubmit={submit} className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:items-start" noValidate>
      {/* ------------------------------ left: art ------------------------------ */}
      <section className="flex flex-col gap-4 lg:sticky lg:top-6">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            accept(e.dataTransfer.files?.[0]);
          }}
          className={`relative overflow-hidden rounded-[20px_16px_22px_18px] border-2 transition ${
            dragOver ? "border-[#72C6BD] bg-[#72C6BD]/10" : url ? "border-[#F4F1E9]/20" : "border-dashed border-[#F4F1E9]/35 hover:border-[#9FD8D1]/70"
          }`}
        >
          {url ? (
            <div className="vtu-checker relative aspect-square w-full select-none">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={url} alt="Your room PNG" className="pointer-events-none absolute inset-0 h-full w-full object-contain [image-rendering:auto]" draggable={false} />
              <svg
                ref={svgRef}
                viewBox="0 0 512 512"
                className="absolute inset-0 h-full w-full cursor-crosshair touch-none"
                onPointerDown={onDown}
                onPointerMove={onMove}
                onPointerUp={onUp}
                onPointerCancel={onUp}
                role="application"
                aria-label="Drag to mark the mainframe box. Arrow keys nudge it."
                tabIndex={0}
                onKeyDown={nudge}
              >
                <FloorOverlay show={showFloor} />
                {box && box.w > 0 && (
                  <g>
                    <rect x={box.x} y={box.y} width={box.w} height={box.h} fill="#72C6BD" fillOpacity=".14" stroke="#72C6BD" strokeWidth="3" strokeDasharray="8 5" rx="3" className="cursor-move" />
                    <rect x={box.x} y={Math.max(0, box.y - 26)} width={Math.min(150, 512 - box.x)} height="22" rx="5" fill="#10151d" fillOpacity=".85" />
                    <text x={box.x + 8} y={Math.max(0, box.y - 26) + 15.5} fontSize="13" fontWeight="700" fill="#72C6BD" fontFamily="ui-sans-serif, system-ui">
                      MAINFRAME
                    </text>
                  </g>
                )}
              </svg>
              {!checking && (firstFail || pngOk) && (
                <div
                  className={`vtu-pop pointer-events-none absolute inset-x-3 bottom-3 rounded-[3px] border px-3 py-2 text-[13px] font-semibold leading-snug backdrop-blur ${
                    firstFail ? "border-[#E58A75]/60 bg-[#2A1714]/90 text-[#F6B9AA]" : "border-[#72C6BD]/50 bg-[#10201F]/85 text-[#9FE0D8]"
                  }`}
                  role="status"
                >
                  {firstFail
                    ? `✗ ${firstFail.label}: ${firstFail.detail ?? "fix this and export again"}`
                    : box && box.w > 0
                      ? "✓ PNG looks good and the mainframe is marked."
                      : "✓ PNG looks good — now drag a box over your mainframe."}
                </div>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="vtu-checker-faint flex aspect-square w-full flex-col items-center justify-center gap-4 p-6 text-center"
            >
              <svg viewBox="0 0 512 512" className="w-1/2 max-w-[220px] opacity-80" aria-hidden>
                <polygon points={FLOOR_POLYGON} fill="#F4F1E9" fillOpacity=".05" stroke="#F4F1E9" strokeWidth="6" strokeLinejoin="round" strokeDasharray="18 12" className="vtu-march" />
                <path d="M256 70v170M196 130l60-60 60 60" fill="none" stroke="#9FD8D1" strokeWidth="18" strokeLinecap="round" strokeLinejoin="round" className="vtu-bob" />
              </svg>
              <span className="text-lg font-bold text-[#F4F1E9]">Drop your room PNG here</span>
              <span className="text-[13px] text-[#F4F1E9]/55">or tap to choose · transparent 512 x 512 · max 4 MB</span>
            </button>
          )}
          <input
            ref={inputRef}
            type="file"
            accept="image/png"
            className="sr-only"
            onChange={(e) => accept(e.target.files?.[0])}
            aria-label="Choose a PNG file"
          />
        </div>

        {url && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
            <div className="flex items-center gap-2 text-[#F4F1E9]/70">
              {box && box.w > 0 ? (
                <span className="font-mono text-[12px] text-[#72C6BD]">
                  mainframe {"{"} x: {Math.round(box.x)}, y: {Math.round(box.y)}, w: {Math.round(box.w)}, h: {Math.round(box.h)} {"}"}
                </span>
              ) : (
                <span className="font-semibold text-[#9FD8D1]">↖ Drag a box over your mainframe</span>
              )}
            </div>
            <div className="flex gap-2">
              <label className="flex cursor-pointer items-center gap-1.5 rounded-[2px] px-2 py-1 text-[#F4F1E9]/70 hover:bg-[#F4F1E9]/5">
                <input type="checkbox" checked={showFloor} onChange={(e) => setShowFloor(e.target.checked)} className="accent-[#9FD8D1]" />
                Floor guide
              </label>
              <button type="button" onClick={() => inputRef.current?.click()} className="rounded-[2px] border border-[#F4F1E9]/25 px-2.5 py-1 font-semibold text-[#F4F1E9]/85 hover:border-[#F4F1E9]/60">
                Replace
              </button>
            </div>
          </div>
        )}

        <ul className="grid grid-cols-1 gap-x-4 gap-y-2 rounded-[3px] border-2 border-[#F4F1E9]/10 bg-[#171D26] p-4 sm:grid-cols-2" aria-live="polite">
          {checks.map((c) => (
            <li key={c.id} className="flex items-start gap-2">
              <span className="mt-0.5">{checking && c.ok === null && file ? <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-[#72C6BD] border-t-transparent" /> : <CheckIcon ok={c.ok} />}</span>
              <span className="flex flex-col">
                <span className={`text-[13.5px] font-semibold ${c.ok === false ? "text-[#E58A75]" : "text-[#F4F1E9]"}`}>{c.label}</span>
                {c.detail && <span className="text-[12px] leading-snug text-[#F4F1E9]/50">{c.detail}</span>}
              </span>
            </li>
          ))}
        </ul>
        {url && showFloor && (
          <p className="text-[12.5px] leading-relaxed text-[#F4F1E9]/50">
            The dashed diamond is the shared floor. If your floor sits exactly on it, your room will line up with its neighbours on the map.
          </p>
        )}
      </section>

      {/* ---------------------------- right: profile ---------------------------- */}
      <section className="flex flex-col gap-5 rounded-[20px_18px_22px_16px] border-2 border-[#F4F1E9]/10 bg-[#171D26] p-4 sm:p-6">
        <div>
          <h2 className="text-xl font-bold text-[#F4F1E9]">The profile behind your mainframe</h2>
          <p className="mt-1 text-[13.5px] leading-relaxed text-[#F4F1E9]/55">
            Visitors tap your mainframe to open this. Use real facts only — required fields are marked <span className="text-[#9FD8D1]">*</span>.
          </p>
        </div>
        <ProfileFields value={form} onChange={setForm} errors={errors} />

        <div className="sticky bottom-0 -mx-4 -mb-4 flex flex-col gap-3 border-t-2 border-[#F4F1E9]/10 bg-[#171D26]/95 p-4 backdrop-blur sm:-mx-6 sm:-mb-6 sm:px-6">
          {serverError && (
            <p role="alert" className="rounded-[3px] border border-[#E58A75]/50 bg-[#E58A75]/10 px-3 py-2 text-[13.5px] leading-snug text-[#F6B9AA]">
              {serverError}
            </p>
          )}
          {!canBuild && (
            <p className="rounded-[3px] border border-[#9FD8D1]/40 bg-[#9FD8D1]/10 px-3 py-2 text-[13px] leading-snug text-[#9FD8D1]">
              {!gate.paid ? "Complete the simulated $10 membership" : "Connect an agent (MCP or API key) once"} in your{" "}
              <a className="underline underline-offset-2" href="/dashboard">
                dashboard
              </a>{" "}
              to unlock uploads. You can already check your PNG and fill in the profile here.
            </p>
          )}
          <button
            type="submit"
            disabled={submitting || !canBuild}
            className="w-full rounded-[3px] bg-gradient-to-b from-[#72c6bd] to-[#4f9e96] px-5 py-3.5 text-[16px] font-bold text-[#10151D] shadow-[0_0_18px_-4px_rgba(114,198,189,0.7)] transition enabled:hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-45"
          >
            {submitting ? "Creating your private draft…" : "Create private draft"}
          </button>
          <p className="text-center text-[12px] text-[#F4F1E9]/40">Nothing goes public until you submit it and an admin approves it.</p>
        </div>
      </section>
    </form>
  );
}
