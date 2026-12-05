"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { BUILDING_STYLES, ROOFTOPS, type Brand, type Building } from "@/lib/profile";
import { buildingHeight, buildingSvg, resolveBuilding, styleForCategory } from "../building-svg";
import { Building3DPreview } from "./Building3DPreview";

type Props = {
  profile: { name: string; category: string; brand: Brand | null; building: Building | null };
  live: boolean;
  canBuild: boolean;
};

const STYLE_LABEL: Record<Building["style"], [string, string]> = {
  "glass-tower": ["Glass tower", "Tech, finance"],
  office: ["Office", "Agency, law, services"],
  "brick-loft": ["Loft", "Creative, maker"],
  storefront: ["Storefront", "Retail, food, beauty"],
  studio: ["Studio", "Media, creators"],
  landmark: ["Landmark", "Community, culture"],
};
const ROOF_LABEL: Record<Building["rooftop"], string> = { flat: "Landing pad", garden: "Sky garden", terrace: "Terrace", antenna: "Spire", billboard: "Holo billboard", dome: "Glass dome" };
const HEX = /^#[0-9a-fA-F]{6}$/;
const MAX_LOGO = 150 * 1024;

/** /dashboard/building — live preview of the brand's building + save as a private draft. */
export function BuildingDesigner({ profile, live, canBuild }: Props) {
  const init = profile.building;
  const [style, setStyle] = useState<Building["style"]>(init?.style ?? styleForCategory(profile.category));
  const [floors, setFloors] = useState(init?.floors ?? 2);
  const [rooftop, setRooftop] = useState<Building["rooftop"]>(init?.rooftop ?? resolveBuilding({ name: profile.name, category: profile.category, building: { style: init?.style ?? styleForCategory(profile.category) } }).rooftop);
  const [facade, setFacade] = useState(init?.facade ?? profile.brand?.primary ?? "#F2C06B");
  const [accent, setAccent] = useState(init?.accent ?? profile.brand?.accent ?? "#F4F1E9");
  const [signText, setSignText] = useState(init?.signText ?? profile.name.toUpperCase().slice(0, 24));
  const [logo, setLogo] = useState<string | null>(profile.brand?.logo ?? null);
  const [logoChanged, setLogoChanged] = useState(false);
  const [logoOnFacade, setLogoOnFacade] = useState(init?.logoOnFacade ?? true);
  const [night, setNight] = useState(true);
  const [votes, setVotes] = useState(0);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const building: Building = {
    style,
    floors,
    rooftop,
    logoOnFacade,
    ...(HEX.test(facade) && facade.toLowerCase() !== (profile.brand?.primary ?? "").toLowerCase() ? { facade } : {}),
    ...(HEX.test(accent) && accent.toLowerCase() !== (profile.brand?.accent ?? "").toLowerCase() ? { accent } : {}),
    ...(signText.trim() && signText.trim().toUpperCase() !== profile.name.toUpperCase().slice(0, 24) ? { signText: signText.trim().slice(0, 24) } : {}),
  };
  const previewProfile = { name: profile.name, category: profile.category, brand: { primary: profile.brand?.primary ?? "#F2C06B", accent: profile.brand?.accent, logo: logo ?? undefined }, building };
  const resolved = useMemo(() => resolveBuilding(previewProfile, votes), [JSON.stringify(previewProfile), votes]); // eslint-disable-line react-hooks/exhaustive-deps
  const html = useMemo(() => buildingSvg(resolved, { id: "designer", detail: true }), [resolved]);
  // fit tall buildings into the preview (stage ~400px; building needs (height + 165) * 1.5 px)
  const fit = Math.min(1, 400 / ((buildingHeight(resolved) + 165) * 1.5));

  async function onLogo(file: File | undefined) {
    if (!file) return;
    if (!/^image\/(svg\+xml|png|webp)$/.test(file.type)) return setMsg({ ok: false, text: "Logo must be SVG, PNG or WebP." });
    if (file.size > MAX_LOGO) return setMsg({ ok: false, text: "Logo must be 150 KB or smaller." });
    const reader = new FileReader();
    reader.onload = () => {
      setLogo(String(reader.result));
      setLogoChanged(true);
      setMsg(null);
    };
    reader.readAsDataURL(file);
  }

  async function save(submit: boolean) {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/city/building", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ building, submit, ...(logoChanged ? { logo } : {}) }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.issues?.[0]?.message ?? data.error ?? "Could not save");
      setMsg({ ok: true, text: submit ? `Version ${data.version} submitted for review. An admin will approve it, then your building updates on the map.` : `Saved as private draft v${data.version}. Submit it from your dashboard when you're ready.` });
      setLogoChanged(false);
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="vtk-d">
      <header className="vtk-d-head">
        <div>
          <div className="vtk-d-eyebrow">Building designer</div>
          <h1>{profile.name}&apos;s building</h1>
          <p>The outside of your room on the city map. Visitors click it to enter your room. Every 10 net votes adds a floor.</p>
        </div>
        <Link className="vtk-d-link" href="/dashboard">
          ← Dashboard
        </Link>
      </header>

      <div className="vtk-d-grid">
        <section className={`vtk-d-preview${night ? "" : " is-day"}`} style={{ ["--d" as string]: night ? 0 : 1 }} aria-label="Live preview">
          <div className="vtk-d-stage">
            <Building3DPreview
              profile={previewProfile}
              votes={votes}
              night={night}
              fallback={
                <div className="vtk-d-fit" style={{ transform: `scale(${fit.toFixed(3)})` }}>
                  <svg className="vtk-d-plot" viewBox="-24 100 304 180" aria-hidden="true">
                    <polygon points="128,128 256,192 128,256 0,192" className="p-road" />
                    <polygon points="128,141 230,192 128,243 26,192" className="p-walk" />
                  </svg>
                  <div className="vtk-d-building" dangerouslySetInnerHTML={{ __html: html }} />
                </div>
              }
            />
          </div>
          <div className="vtk-d-toolbar">
            <div className="vtk-d-seg" role="group" aria-label="Time of day">
              <button type="button" aria-pressed={night} onClick={() => setNight(true)}>
                Night
              </button>
              <button type="button" aria-pressed={!night} onClick={() => setNight(false)}>
                Day
              </button>
            </div>
            <label className="vtk-d-votes">
              Preview growth: {votes} net votes
              <input type="range" min={0} max={60} step={10} value={votes} onChange={(e) => setVotes(Number(e.target.value))} />
            </label>
          </div>
        </section>

        <section className="vtk-d-form">
          <fieldset>
            <legend>Style</legend>
            <div className="vtk-d-styles">
              {BUILDING_STYLES.map((s) => (
                <button key={s} type="button" className="vtk-d-style" aria-pressed={style === s} onClick={() => setStyle(s)}>
                  <b>{STYLE_LABEL[s][0]}</b>
                  <span>{STYLE_LABEL[s][1]}</span>
                </button>
              ))}
            </div>
          </fieldset>

          <fieldset>
            <legend>Base floors</legend>
            <div className="vtk-d-stepper">
              <button type="button" onClick={() => setFloors((f) => Math.max(1, f - 1))} aria-label="Fewer floors">
                −
              </button>
              <output>{floors}</output>
              <button type="button" onClick={() => setFloors((f) => Math.min(6, f + 1))} aria-label="More floors">
                +
              </button>
              <span className="vtk-d-hint">plus 1 floor per 10 net votes</span>
            </div>
          </fieldset>

          <fieldset>
            <legend>Rooftop</legend>
            <div className="vtk-d-chips">
              {ROOFTOPS.map((r) => (
                <button key={r} type="button" aria-pressed={rooftop === r} onClick={() => setRooftop(r)}>
                  {ROOF_LABEL[r]}
                </button>
              ))}
            </div>
          </fieldset>

          <fieldset className="vtk-d-colours">
            <legend>Colours</legend>
            <Colour label="Brand light (LEDs, sign)" value={facade} onChange={setFacade} reset={profile.brand?.primary} />
            <Colour label="Accent (canopy, trim)" value={accent} onChange={setAccent} reset={profile.brand?.accent} />
          </fieldset>

          <fieldset>
            <legend>Sign</legend>
            <input className="vtk-d-input" value={signText} maxLength={24} onChange={(e) => setSignText(e.target.value.toUpperCase())} aria-label="Sign text" />
          </fieldset>

          <fieldset>
            <legend>Logo</legend>
            <div className="vtk-d-logo">
              {logo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={logo} alt="" width={48} height={48} />
              ) : (
                <span className="vtk-d-nologo">No logo</span>
              )}
              <label className="vtk-d-btn">
                Upload SVG / PNG
                <input type="file" accept="image/svg+xml,image/png,image/webp" hidden onChange={(e) => onLogo(e.target.files?.[0])} />
              </label>
              {logo && (
                <button type="button" className="vtk-d-btn is-ghost" onClick={() => (setLogo(null), setLogoChanged(true))}>
                  Remove
                </button>
              )}
              <label className="vtk-d-check">
                <input type="checkbox" checked={logoOnFacade} onChange={(e) => setLogoOnFacade(e.target.checked)} /> Show on the facade
              </label>
            </div>
          </fieldset>

          {msg && <p className={msg.ok ? "vtk-d-ok" : "vtk-d-err"}>{msg.text}</p>}
          {!canBuild && <p className="vtk-d-hint">Saving needs the simulated $10 membership and a connected agent (see your dashboard).</p>}
          <div className="vtk-d-actions">
            <button type="button" className="vtk-d-primary" disabled={busy || !canBuild} onClick={() => save(true)}>
              Save &amp; submit for review
            </button>
            <button type="button" className="vtk-d-btn" disabled={busy || !canBuild} onClick={() => save(false)}>
              Save as draft
            </button>
          </div>
          <p className="vtk-d-hint">{live ? "Your current building stays on the map until an admin approves the new version." : "Your room isn't on the map yet; the building appears once it's approved."}</p>
        </section>
      </div>
    </main>
  );
}

function Colour({ label, value, onChange, reset }: { label: string; value: string; onChange: (v: string) => void; reset?: string }) {
  return (
    <label className="vtk-d-colour">
      <span>{label}</span>
      <input type="color" value={HEX.test(value) ? value : "#f2c06b"} onChange={(e) => onChange(e.target.value)} />
      <input className="vtk-d-input" value={value} maxLength={7} onChange={(e) => onChange(e.target.value)} aria-label={`${label} hex`} />
      {reset && reset.toLowerCase() !== value.toLowerCase() && (
        <button type="button" className="vtk-d-reset" onClick={() => onChange(reset)}>
          Use brand
        </button>
      )}
    </label>
  );
}
