"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { ProfileFields, profileToForm, toProfile, type ProfileForm } from "@/components/profile-fields";
import { ProfileSchema, type Mainframe, type Profile } from "@/lib/profile";
import type { KitMeta } from "@/lib/room-kits";
import { createKitDraft, submitKitDraft, type KitActionResult } from "./actions";

type Samples = Record<string, { name: string; category: string }>;

type ImportResult = {
  importId: string;
  url: string;
  profile: { name: string; tagline?: string; category: string; website: string; cta: { label: string; url: string } };
  brand: { primary: string; accent: string; logo?: string };
  building: NonNullable<Profile["building"]>;
  kit: string;
  suggestions: { story?: string };
  warnings: string[];
  confidence: "high" | "medium" | "low";
};

const PRESETS = ["#1F4E3D", "#C2622D", "#D9667A", "#E0302F", "#2BA79A", "#2F6BFF", "#1C1F24", "#7C3AED", "#C8A25A"];
const HEX = /^#[0-9a-fA-F]{6}$/;
const MAX_LOGO = 140 * 1024;

/** Debounce by VALUE (JSON key), not object identity, so unrelated re-renders don't reset the timer. */
function useDebounced<T>(value: T, ms: number): T {
  const key = JSON.stringify(value);
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(JSON.parse(key) as T), ms);
    return () => clearTimeout(t);
  }, [key, ms]);
  return v;
}

export function KitStudio(props: {
  kits: KitMeta[];
  samples: Samples;
  initialKit: string;
  initialProfile: Profile | null;
  canBuild: boolean;
  membershipPaid: boolean;
  agentConnected: boolean;
}) {
  const { kits, samples } = props;
  const initialBrand = props.initialProfile?.brand;
  const [kit, setKit] = useState(props.initialKit);
  const kitMeta = kits.find((k) => k.id === kit) ?? kits[0];
  const [brandTouched, setBrandTouched] = useState(!!initialBrand);
  const [primary, setPrimary] = useState(initialBrand?.primary ?? kitMeta.defaultBrand.primary);
  const [accent, setAccent] = useState(initialBrand?.accent ?? kitMeta.defaultBrand.accent);
  const [logo, setLogo] = useState<string | undefined>(initialBrand?.logo);
  const [logoErr, setLogoErr] = useState<string | null>(null);
  const [form, setForm] = useState<ProfileForm>(() => profileToForm(props.initialProfile));
  const [building, setBuilding] = useState<Profile["building"]>(props.initialProfile?.building);
  const [importUrl, setImportUrl] = useState(props.initialProfile?.website ?? "");
  const [importing, setImporting] = useState(false);
  const [imported, setImported] = useState<ImportResult | null>(null);
  const [importErr, setImportErr] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [result, setResult] = useState<KitActionResult | null>(null);
  const [submitted, setSubmitted] = useState<KitActionResult | null>(null);
  const [pending, start] = useTransition();
  const formRef = useRef<HTMLDivElement>(null);

  const pickKit = (id: string) => {
    setKit(id);
    setResult(null);
    if (!brandTouched) {
      const k = kits.find((x) => x.id === id);
      if (k) {
        setPrimary(k.defaultBrand.primary);
        setAccent(k.defaultBrand.accent);
      }
    }
  };

  const B = HEX.test(primary) ? primary : kitMeta.defaultBrand.primary;
  const A = HEX.test(accent) ? accent : kitMeta.defaultBrand.accent;
  const live = useDebounced({ kit, B, A, logo, name: form.name.trim(), category: form.category.trim() }, 220);
  const thumbs = useDebounced({ B, A, name: form.name.trim() }, 500);

  const [art, setArt] = useState<{ href: string; mainframe: Mainframe } | null>(null);
  const liveKey = JSON.stringify(live);
  const [doneKey, setDoneKey] = useState("");
  const rendering = doneKey !== liveKey;
  useEffect(() => {
    const ctl = new AbortController();
    const key = JSON.stringify(live);
    fetch(`/api/v1/kits/${live.kit}/render`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ brand: { primary: live.B, accent: live.A, logo: live.logo }, name: live.name || "Your business", category: live.category || undefined }),
      signal: ctl.signal,
    })
      .then((r) => (r.ok ? r.json() : Promise.reject(r)))
      .then((j: { svg: string; mainframe: Mainframe }) => {
        setArt({ href: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(j.svg)}`, mainframe: j.mainframe });
        setDoneKey(key);
      })
      .catch((e) => {
        if ((e as { name?: string })?.name !== "AbortError") setDoneKey(key);
      });
    return () => ctl.abort();
  }, [live]);

  const onLogo = (file: File | undefined) => {
    setLogoErr(null);
    if (!file) return;
    if (!["image/svg+xml", "image/png", "image/webp"].includes(file.type)) return setLogoErr("Use an SVG, PNG or WebP file.");
    if (file.size > MAX_LOGO) return setLogoErr("Keep the logo under 140 KB (a simple SVG is ideal).");
    const reader = new FileReader();
    reader.onload = () => {
      const url = String(reader.result ?? "");
      if (!/^data:image\/(svg\+xml|png|webp);base64,/.test(url)) return setLogoErr("Could not read that file.");
      setLogo(url);
    };
    reader.readAsDataURL(file);
  };

  const runImport = async () => {
    setImportErr(null);
    setImporting(true);
    try {
      const res = await fetch("/api/brand/import", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ url: importUrl }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error ?? `Import failed (HTTP ${res.status})`);
      const r = j as ImportResult;
      const prev = imported;
      setImported(r);
      setBrandTouched(true);
      setPrimary(r.brand.primary);
      setAccent(r.brand.accent);
      if (r.brand.logo) setLogo(r.brand.logo);
      setBuilding(r.building);
      if (kits.some((k) => k.id === r.kit)) setKit(r.kit);
      // Fill only empty fields: never overwrite what the member already typed.
      // A value that still equals the previous import's proposal was not typed by the member,
      // so a second import (e.g. after a wrong URL) replaces it instead of keeping the old site's data.
      const pick = (cur: string, prevVal: string | undefined, next: string) => (cur && cur !== (prevVal ?? "") ? cur : next);
      setForm((f) => ({
        ...f,
        name: pick(f.name, prev?.profile.name, r.profile.name),
        tagline: pick(f.tagline, prev?.profile.tagline, r.profile.tagline ?? ""),
        category: pick(f.category, prev?.profile.category, r.profile.category),
        website: pick(f.website, prev?.profile.website, r.profile.website),
        ctaLabel: pick(f.ctaLabel, prev?.profile.cta.label, r.profile.cta.label),
        ctaUrl: pick(f.ctaUrl, prev?.profile.cta.url, r.profile.cta.url),
        story: pick(f.story, prev?.suggestions.story, r.suggestions.story ?? ""),
      }));
      setResult(null);
    } catch (e) {
      setImportErr((e as Error).message);
    } finally {
      setImporting(false);
    }
  };

  const create = () => {
    setResult(null);
    setSubmitted(null);
    const bld = building ? { ...building, facade: brandTouched ? B.toUpperCase() : building.facade ?? B.toUpperCase(), accent: brandTouched ? A.toUpperCase() : building.accent, logoOnFacade: !!logo && building.logoOnFacade !== false } : undefined;
    const profile = { ...toProfile(form), brand: { primary: B.toUpperCase(), accent: A.toUpperCase(), ...(logo ? { logo } : {}) }, ...(bld ? { building: bld } : {}) };
    const parsed = ProfileSchema.safeParse(profile);
    if (!parsed.success) {
      const e: Record<string, string> = {};
      for (const i of parsed.error.issues) e[i.path.map(String).join(".")] ??= i.message;
      setErrors(e);
      setResult({ ok: false, error: "A few profile fields need attention." });
      formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    setErrors({});
    start(async () => {
      const r = await createKitDraft({ kit, profile: parsed.data });
      setResult(r);
      if (!r.ok && r.issues) {
        const e: Record<string, string> = {};
        for (const i of r.issues) e[i.path] ??= i.message;
        setErrors(e);
      }
    });
  };

  const submit = (versionId: string) => start(async () => setSubmitted(await submitKitDraft(versionId)));

  const thumbQuery = useMemo(
    () => (id: string) => {
      const s = samples[id];
      const q = new URLSearchParams({ primary: thumbs.B, accent: thumbs.A, name: thumbs.name || s?.name || "Your business", size: "256" });
      if (!thumbs.name && s) q.set("category", s.category);
      return `/api/v1/kits/${id}/preview.png?${q}`;
    },
    [thumbs, samples],
  );

  return (
    <main className="mx-auto w-full max-w-6xl px-4 pb-28 pt-6 sm:px-6 sm:pt-10">
      <Link href="/dashboard" className="text-sm text-[#F4F1E9]/55 transition hover:text-[#F4F1E9]">
        ← Dashboard
      </Link>
      <header className="mt-4 max-w-3xl">
        <p className="text-xs font-semibold hp-mono uppercase tracking-[0.12em] text-[#72C6BD]">Room kits</p>
        <h1 className="mt-2 text-[28px] font-semibold leading-tight sm:text-4xl">A premium room in your colours, in a minute</h1>
        <p className="mt-3 text-[15px] leading-relaxed text-[#F4F1E9]/65">
          Pick the pavilion that fits your business, add your brand colours and logo, and save it as a private draft. Nothing goes on the map until you submit and an admin approves it.
        </p>
      </header>

      {!props.canBuild && (
        <div className="vt-ink mt-6 flex flex-col gap-3 rounded-[3px] p-4 text-sm sm:flex-row sm:items-center sm:justify-between">
          <p className="text-[#F4F1E9]/75">
            Preview freely. Saving unlocks after{" "}
            <span className={props.membershipPaid ? "text-[#72C6BD]" : "text-[#9FD8D1]"}>{props.membershipPaid ? "✓ " : ""}the $10 listing fee (simulated)</span> and{" "}
            <span className={props.agentConnected ? "text-[#72C6BD]" : "text-[#9FD8D1]"}>{props.agentConnected ? "✓ " : ""}connecting an agent (MCP or API key)</span>.
          </p>
          <Link href={props.membershipPaid ? "/dashboard/build#api" : "/dashboard"} className="shrink-0 rounded-[3px] border border-[#F4F1E9]/15 px-3.5 py-2 text-center font-medium hover:border-[#F4F1E9]/35">
            Finish setup
          </Link>
        </div>
      )}

      <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:gap-10">
        {/* Live preview */}
        <section aria-label="Live preview" className="lg:sticky lg:top-20 lg:self-start">
          <div className="vt-ink-strong relative overflow-hidden rounded-[3px]" style={{ background: "radial-gradient(120% 80% at 50% 0%, #1A2333 0%, #10151d 60%)" }}>
            <Stage art={art} brand={B} />
            <div className="pointer-events-none absolute left-4 top-4 flex items-center gap-2 rounded-full border border-[#F4F1E9]/10 bg-[#10151d]/70 px-3 py-1.5 text-xs backdrop-blur">
              <span className="size-2.5 rounded-full" style={{ background: B }} aria-hidden />
              <span className="font-medium">{kitMeta.name} kit</span>
              {rendering && <span className="text-[#F4F1E9]/45">· updating</span>}
            </div>
          </div>
          <p className="mt-3 text-center text-xs text-[#F4F1E9]/45">Live preview · the dashed ring is your mainframe: visitors tap it to meet you</p>
        </section>

        {/* Controls */}
        <section className="flex min-w-0 flex-col gap-8">
          <Step n={0} title="Import from your website" note="optional · fills brand, logo and kit">
            <form
              className="flex flex-col gap-2 sm:flex-row"
              onSubmit={(e) => {
                e.preventDefault();
                if (!importing && importUrl.trim()) void runImport();
              }}
            >
              <input
                value={importUrl}
                onChange={(e) => setImportUrl(e.target.value)}
                placeholder="yourbusiness.com"
                inputMode="url"
                autoCapitalize="none"
                spellCheck={false}
                aria-label="Your website"
                className="h-11 min-w-0 shrink-0 rounded-[3px] sm:flex-1 sm:shrink border border-[#F4F1E9]/15 bg-[#10151d] px-3.5 text-[15px] text-[#F4F1E9] outline-none transition placeholder:text-[#F4F1E9]/30 focus:border-[#72C6BD] focus:ring-2 focus:ring-[#72C6BD]/25"
              />
              <button type="submit" disabled={importing || !importUrl.trim()} className="h-11 shrink-0 rounded-[3px] border border-[#72C6BD]/60 px-4 text-sm font-semibold text-[#72C6BD] transition hover:bg-[#72C6BD]/10 disabled:opacity-45">
                {importing ? "Reading your site…" : "Import"}
              </button>
            </form>
            {importErr && <p className="mt-2 text-sm text-[#F08A7E]" role="alert">{importErr}</p>}
            {imported && (
              <div className="vt-ink mt-3 flex items-start gap-3 rounded-[3px] p-3" aria-live="polite">
                <div className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-[3px] border border-[#F4F1E9]/10 bg-[#10151d]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {imported.brand.logo ? <img src={imported.brand.logo} alt="" className="size-12 object-contain" /> : <span className="text-[10px] text-[#F4F1E9]/40">no logo</span>}
                </div>
                <div className="min-w-0 flex-1 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">{imported.profile.name}</span>
                    <span className="size-3.5 rounded-full border border-[#F4F1E9]/25" style={{ background: imported.brand.primary }} title={imported.brand.primary} />
                    <span className="size-3.5 rounded-full border border-[#F4F1E9]/25" style={{ background: imported.brand.accent }} title={imported.brand.accent} />
                    <span className="rounded-full border border-[#F4F1E9]/10 px-2 py-0.5 text-[11px] text-[#F4F1E9]/55">{imported.confidence} confidence</span>
                  </div>
                  <p className="mt-0.5 text-[12.5px] text-[#F4F1E9]/60">
                    {imported.profile.category} · {kits.find((k) => k.id === imported.kit)?.name ?? imported.kit} kit · {imported.building.style.replace("-", " ")} building, {imported.building.floors} floors
                  </p>
                  {imported.warnings.map((w) => (
                    <p key={w} className="mt-1 text-[12px] text-[#9FD8D1]/85">{w}</p>
                  ))}
                  <p className="mt-1 text-[12px] text-[#F4F1E9]/45">Applied below as a proposal. Review the fields; nothing is saved until you create a draft.</p>
                </div>
              </div>
            )}
          </Step>

          <Step n={1} title="Pick a kit">
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {kits.map((k) => {
                const on = k.id === kit;
                return (
                  <button
                    key={k.id}
                    type="button"
                    onClick={() => pickKit(k.id)}
                    aria-pressed={on}
                    className={`group overflow-hidden rounded-[3px] border text-left transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#72C6BD] ${on ? "bg-[#1A2230]" : "border-[#F4F1E9]/10 bg-[#171D26] hover:border-[#F4F1E9]/30"}`}
                    style={on ? { borderColor: B, boxShadow: `0 0 0 1px ${B}, 0 12px 30px -16px ${B}` } : undefined}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={thumbQuery(k.id)} alt="" width={256} height={256} loading="lazy" className="aspect-square w-full transition group-hover:scale-[1.03]" />
                    <div className="border-t border-[#F4F1E9]/8 px-2.5 py-2">
                      <div className="text-[13px] font-semibold">{k.name}</div>
                      <div className="truncate text-[11px] text-[#F4F1E9]/50">{k.industries.slice(0, 3).join(" · ")}</div>
                    </div>
                  </button>
                );
              })}
            </div>
            <p className="mt-2.5 text-[13px] leading-relaxed text-[#F4F1E9]/55">{kitMeta.description}</p>
          </Step>

          <Step n={2} title="Your brand">
            <div className="grid gap-4 sm:grid-cols-2">
              <ColorField
                label="Primary colour"
                hint="Wall, sign, light edge"
                value={primary}
                onChange={(v) => {
                  setBrandTouched(true);
                  setPrimary(v);
                }}
              />
              <ColorField
                label="Accent colour"
                hint="Details and LED strip"
                value={accent}
                onChange={(v) => {
                  setBrandTouched(true);
                  setAccent(v);
                }}
              />
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2" role="group" aria-label="Colour presets">
              {PRESETS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => {
                    setBrandTouched(true);
                    setPrimary(c);
                  }}
                  className="size-7 rounded-full border border-[#F4F1E9]/20 transition hover:scale-110 focus-visible:outline-2 focus-visible:outline-[#72C6BD]"
                  style={{ background: c, boxShadow: c.toLowerCase() === primary.toLowerCase() ? `0 0 0 2px #10151d, 0 0 0 4px ${c}` : undefined }}
                  aria-label={`Use ${c}`}
                />
              ))}
            </div>
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <div className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-[3px] border border-dashed border-[#F4F1E9]/20 bg-[#10151d]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {logo ? <img src={logo} alt="Your logo" className="size-11 object-contain" /> : <span className="text-[11px] text-[#F4F1E9]/35">Logo</span>}
              </div>
              <label className="cursor-pointer rounded-[3px] border border-[#F4F1E9]/15 px-3.5 py-2 text-sm font-medium transition hover:border-[#F4F1E9]/35">
                {logo ? "Replace logo" : "Upload logo"}
                <input type="file" accept="image/svg+xml,image/png,image/webp" className="sr-only" onChange={(e) => onLogo(e.target.files?.[0])} />
              </label>
              {logo && (
                <button type="button" onClick={() => setLogo(undefined)} className="text-sm text-[#F4F1E9]/55 hover:text-[#F4F1E9]">
                  Remove
                </button>
              )}
              <span className="w-full text-xs text-[#F4F1E9]/45 sm:w-auto">Square SVG, PNG or WebP, up to 140 KB. Shown on your sign.</span>
              {logoErr && <span className="w-full text-xs text-[#F08A7E]">{logoErr}</span>}
            </div>
          </Step>

          <div ref={formRef} className="scroll-mt-24">
            <Step n={3} title="Your profile" note="shown when visitors tap your mainframe">
              <ProfileFields value={form} onChange={setForm} errors={errors} />
            </Step>
          </div>

          <div className={`vt-ink-strong sticky bottom-3 z-10 flex flex-col gap-3 rounded-[3px] bg-[#10151d]/90 p-3 backdrop-blur ${result?.ok ? "" : "sm:flex-row sm:items-center sm:justify-between"}`}>
            <div className="min-w-0 text-sm" aria-live="polite">
              {result?.ok ? (
                <span className="text-[#72C6BD]">
                  Draft v{result.version} saved privately.{" "}
                  {submitted?.ok ? "Submitted for review." : submitted && !submitted.ok ? <span className="text-[#F08A7E]">{submitted.error}</span> : null}
                </span>
              ) : result && !result.ok ? (
                <span className="text-[#F08A7E]">{result.error}</span>
              ) : (
                <span className="hidden text-[#F4F1E9]/55 sm:inline">Saves a private draft. You can make as many as you like.</span>
              )}
            </div>
            <div className="flex shrink-0 flex-wrap gap-2">
              {result?.ok && !submitted?.ok && (
                <button type="button" disabled={pending} onClick={() => submit(result.versionId)} className="h-11 flex-auto whitespace-nowrap rounded-[3px] border border-[#72C6BD]/60 px-4 text-sm font-semibold text-[#72C6BD] transition hover:bg-[#72C6BD]/10 disabled:opacity-50 sm:flex-none">
                  Submit for review
                </button>
              )}
              {result?.ok ? (
                <Link href="/dashboard" className="grid h-11 flex-auto whitespace-nowrap place-items-center rounded-[3px] border border-[#F4F1E9]/15 px-4 text-sm font-semibold hover:border-[#F4F1E9]/35 sm:flex-none">
                  View in dashboard
                </Link>
              ) : null}
              <button
                type="button"
                onClick={create}
                disabled={pending || !props.canBuild}
                className="h-11 flex-auto whitespace-nowrap rounded-[3px] bg-gradient-to-b from-[#9FD8D1] to-[#9FD8D1] px-5 text-sm font-semibold text-[#10151d] shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_8px_24px_-10px_rgba(114,198,189,0.55)] transition hover:brightness-105 disabled:opacity-45 sm:flex-none"
                title={props.canBuild ? undefined : "Finish setup in your dashboard first"}
              >
                {pending ? "Saving…" : result?.ok ? "Save another draft" : "Create draft"}
              </button>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}

function Step({ n, title, note, children }: { n: number; title: string; note?: string; children: React.ReactNode }) {
  return (
    <section>
      <div className="mb-3 flex items-baseline gap-2.5">
        <span className="grid size-6 place-items-center rounded-full border border-[#F4F1E9]/20 font-mono text-[11px] text-[#9FD8D1]">{n}</span>
        <h2 className="text-lg font-semibold">{title}</h2>
        {note && <span className="text-xs text-[#F4F1E9]/45">{note}</span>}
      </div>
      {children}
    </section>
  );
}

function ColorField({ label, hint, value, onChange }: { label: string; hint: string; value: string; onChange: (v: string) => void }) {
  const valid = HEX.test(value);
  return (
    <label className="block">
      <span className="text-sm text-[#F4F1E9]/75">{label}</span>
      <span className="ml-2 text-xs text-[#F4F1E9]/40">{hint}</span>
      <span className="mt-1.5 flex h-11 items-center gap-2 rounded-[3px] border border-[#F4F1E9]/15 bg-[#10151d] px-2 focus-within:border-[#72C6BD]">
        <input type="color" value={valid ? value : "#000000"} onChange={(e) => onChange(e.target.value.toUpperCase())} className="size-7 shrink-0 cursor-pointer rounded-md border-0 bg-transparent p-0" aria-label={`${label} picker`} />
        <input
          value={value}
          onChange={(e) => {
            let v = e.target.value.trim();
            if (v && !v.startsWith("#")) v = `#${v}`;
            onChange(v.slice(0, 7).toUpperCase());
          }}
          spellCheck={false}
          className="min-w-0 flex-1 bg-transparent font-mono text-sm uppercase text-[#F4F1E9] outline-none"
          aria-invalid={!valid}
        />
      </span>
    </label>
  );
}

/** The kit art on a night plinth with a brand-coloured light edge and the mainframe ring. */
function Stage({ art, brand }: { art: { href: string; mainframe: Mainframe } | null; brand: string }) {
  const S = 28;
  return (
    <svg viewBox="-36 40 584 520" className="block aspect-[584/520] w-full" role="img" aria-label="Room preview">
      <defs>
        <linearGradient id="st-l" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#26303C" />
          <stop offset="1" stopColor="#121820" />
        </linearGradient>
        <linearGradient id="st-r" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#19212B" />
          <stop offset="1" stopColor="#0C1017" />
        </linearGradient>
        <filter id="st-blur" x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="12" />
        </filter>
      </defs>
      <polygon points={`0,${384 + S + 8} 256,${512 + S + 8} 512,${384 + S + 8} 256,${512 + S - 40}`} fill={brand} opacity="0.25" filter="url(#st-blur)" />
      <polygon points={`0,384 256,512 256,${512 + S} 0,${384 + S}`} fill="url(#st-l)" />
      <polygon points={`256,512 512,384 512,${384 + S} 256,${512 + S}`} fill="url(#st-r)" />
      <polyline points={`0,${384 + S} 256,${512 + S} 512,${384 + S}`} fill="none" stroke={brand} strokeOpacity="0.35" strokeWidth="1.2" />
      {art ? <image href={art.href} x="0" y="0" width="512" height="512" /> : <polygon points="256,256 512,384 256,512 0,384" fill="#1A222D" />}
      <polyline points="0,384 256,512 512,384" fill="none" stroke={brand} strokeWidth="2" strokeLinejoin="round" />
      {art && (
        <g className="vt-hotspot">
          <rect x={art.mainframe.x} y={art.mainframe.y} width={art.mainframe.w} height={art.mainframe.h} rx="10" fill="none" stroke="#72C6BD" strokeWidth="2" strokeDasharray="6 5" />
        </g>
      )}
    </svg>
  );
}
