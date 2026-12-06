"use client";
/**
 * #15 ROOM TEMPLATES PER INDUSTRY: the one-click "Apply template" entry point in the owner console's onboarding.
 * R-2 (room-custom) owns the templates themselves (src/features/holo/custom/presets.ts) and the API:
 *   POST /api/space/room { action: "preset", preset }  -> the working copy becomes that template in the brand's colours
 *   POST /api/space/room { action: "save", submit }    -> private draft (submit: true sends it to the curators)
 * The console mounts this only when R-2's editor route exists (hasRoute("dashboard/space/room")).
 * The list mirrors R-2's PRESETS (id, label, blurb) so this file does not pull the 3D builder into the console bundle.
 */
import { useState } from "react";
import { cx } from "@/components/ui/cx";

export const TEMPLATES = [
  { id: "agency", label: "Agency", blurb: "Reception, a boardroom table, a client lounge and a work bay." },
  { id: "creator", label: "Creator studio", blurb: "A filming set with a video wall, mic, camera rig and a lounge for guests." },
  { id: "saas", label: "SaaS HQ", blurb: "Product wall, server racks, a desk bay, a demo kiosk and a stand-up corner." },
  { id: "cafe", label: "Cafe", blurb: "A coffee bar, cafe tables, pendant lights and a menu board." },
  { id: "gallery", label: "Gallery", blurb: "Framed work on clean walls, plinths with product cards and a bench." },
  { id: "game", label: "Game studio", blurb: "Arcade cabinets, a gaming setup, a trophy case and a play corner." },
  { id: "shop", label: "Shop", blurb: "A retail floor: product plinths, display cases, rails, a till counter and a downloads stand." },
  { id: "fintech", label: "Fintech", blurb: "A trading-floor wall, a boardroom, a vault-gold trophy wall and a downloads shelf for reports." },
] as const;
export type TemplateId = (typeof TEMPLATES)[number]["id"];

/** same rules as R-2's presetFor(category, style) */
export function templateFor(category: string | undefined, style?: string | null): TemplateId {
  const c = (category ?? "").toLowerCase();
  if (/youtube|creator|video|media|podcast|stream|music/.test(c) || style === "studio") return "creator";
  if (/game|gaming|esport|arcade/.test(c)) return "game";
  if (/fintech|finance|bank|invest|crypto|insur|account|legal|law/.test(c)) return "fintech";
  if (/shop|store|retail|fashion|merch|commerce|beauty/.test(c)) return "shop";
  if (/coffee|cafe|food|restaurant|bakery|fitness|wellness/.test(c) || style === "storefront") return "cafe";
  if (/design|art|gallery|photo|education|museum|culture/.test(c)) return "gallery";
  if (/ai|dev|tech|software|cloud|saas|data|deploy|tool|telephony|productivity/.test(c) || style === "glass-tower") return "saas";
  return "agency";
}

async function post(body: unknown) {
  const r = await fetch("/api/space/room", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), credentials: "same-origin" });
  const j = (await r.json().catch(() => ({}))) as { error?: string };
  if (!r.ok) throw new Error(j.error ?? `Request failed (${r.status})`);
  return j;
}

export function TemplatePicker({ category, style, editorHref = "/dashboard/space/room" }: { category?: string; style?: string | null; editorHref?: string }) {
  const rec = templateFor(category, style);
  const ordered = [...TEMPLATES].sort((a, b) => (a.id === rec ? -1 : b.id === rec ? 1 : 0));
  const [busy, setBusy] = useState<string | null>(null);
  const [applied, setApplied] = useState<TemplateId | null>(null);
  const [saved, setSaved] = useState<"draft" | "submitted" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const apply = async (id: TemplateId) => {
    setBusy(id);
    setError(null);
    setSaved(null);
    try {
      await post({ action: "preset", preset: id });
      setApplied(id);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  const save = async (submit: boolean) => {
    setBusy("save");
    setError(null);
    try {
      await post({ action: "save", submit });
      setSaved(submit ? "submitted" : "draft");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  const appliedLabel = TEMPLATES.find((t) => t.id === applied)?.label;

  return (
    <section className="vt-ink mt-4 rounded-[3px] bg-[#171D26] p-4 sm:p-5" aria-labelledby="tpl-title">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 id="tpl-title" className="font-semibold">
            Furnish your walk-in space in one click
          </h2>
          <p className="text-[13px] text-[#F4F1E9]/55">Pick a template for your industry. It uses your brand colours; you can change every item in the editor afterwards.</p>
        </div>
        <a href={editorHref} className="text-[13px] font-semibold text-[#9FD8D1] hover:underline">
          Open the editor →
        </a>
      </div>
      <ul className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        {ordered.map((t) => {
          const isRec = t.id === rec;
          const isApplied = t.id === applied;
          return (
            <li key={t.id}>
              <button
                type="button"
                disabled={!!busy}
                onClick={() => void apply(t.id)}
                className={cx(
                  "flex h-full w-full flex-col rounded-[3px] border p-3 text-left transition-colors disabled:opacity-60",
                  isApplied ? "border-[#72C6BD]/70 bg-[#72C6BD]/[0.08]" : isRec ? "border-[#F2C06B]/45 hover:border-[#F2C06B]/80" : "border-white/10 hover:border-white/25",
                )}
                aria-pressed={isApplied}
              >
                <span className="flex items-center gap-2">
                  <span className="font-semibold">{t.label}</span>
                  {isRec && !isApplied && <span className="rounded-[2px] bg-[#F2C06B] px-1.5 py-px text-[10px] font-bold uppercase tracking-wider text-[#10151D]">Suggested</span>}
                  {isApplied && <span className="text-[12px] font-semibold text-[#72C6BD]">✓ Applied</span>}
                </span>
                <span className="mt-1 flex-1 text-[12.5px] text-[#F4F1E9]/55">{t.blurb}</span>
                <span className="mt-2 text-[12.5px] font-semibold text-[#9FD8D1]">{busy === t.id ? "Applying…" : isApplied ? "Apply again" : "Apply template →"}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {applied && (
        <div className="mt-4 flex flex-wrap items-center gap-2 rounded-[3px] border border-[#72C6BD]/30 bg-[#72C6BD]/[0.06] px-3 py-2.5 text-[13px]" role="status">
          <span className="mr-auto">
            {saved === "submitted"
              ? `${appliedLabel} sent to the curators. Visitors keep your current space until it is approved.`
              : saved === "draft"
                ? `${appliedLabel} saved as a private draft.`
                : `${appliedLabel} applied to your working copy. Visitors still see your approved space.`}
          </span>
          <a href={editorHref} className="rounded-[3px] border border-white/15 px-3 py-1.5 font-semibold hover:border-white/30">
            Review in 3D
          </a>
          {saved !== "submitted" && (
            <button type="button" disabled={!!busy} onClick={() => void save(true)} className="rounded-[3px] bg-[#F4F1E9] px-3 py-1.5 font-semibold text-[#10151D] disabled:opacity-60">
              {busy === "save" ? "Saving…" : "Submit for review"}
            </button>
          )}
        </div>
      )}
      {error && (
        <p className="mt-3 text-[13px] text-[#F2C06B]" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
