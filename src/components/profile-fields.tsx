"use client";

/**
 * Reusable profile form for the business profile (ProfileSchema in src/lib/profile.ts).
 *
 *   const [form, setForm] = useState(emptyProfileForm());
 *   <ProfileFields value={form} onChange={setForm} errors={errors} />
 *   const result = ProfileSchema.safeParse(toProfile(form));
 *
 * `errors` is keyed by the profile path, e.g. "cta.url", "metric.asOf", "featuredWork.0.title".
 */
import { useId } from "react";
import type { Profile } from "@/lib/profile";

export type FeaturedWorkForm = { title: string; description: string; url: string };
export type ProfileForm = {
  name: string;
  tagline: string;
  ownerName: string;
  category: string;
  country: string;
  region: string;
  headline: string;
  story: string;
  audience: string;
  problem: string;
  price: string;
  metricValue: string;
  metricLabel: string;
  metricAsOf: string;
  ctaLabel: string;
  ctaUrl: string;
  website: string;
  contactEmail: string;
  contactUrl: string;
  contactLabel: string;
  featuredWork: FeaturedWorkForm[];
};

export function emptyProfileForm(): ProfileForm {
  return {
    name: "",
    tagline: "",
    ownerName: "",
    category: "",
    country: "",
    region: "",
    headline: "",
    story: "",
    audience: "",
    problem: "",
    price: "",
    metricValue: "",
    metricLabel: "",
    metricAsOf: "",
    ctaLabel: "",
    ctaUrl: "",
    website: "",
    contactEmail: "",
    contactUrl: "",
    contactLabel: "",
    featuredWork: [],
  };
}

export function profileToForm(p: Partial<Profile> | null | undefined): ProfileForm {
  const f = emptyProfileForm();
  if (!p) return f;
  return {
    ...f,
    name: p.name ?? "",
    tagline: p.tagline ?? "",
    ownerName: p.ownerName ?? "",
    category: p.category ?? "",
    country: p.country ?? "",
    region: p.region ?? "",
    headline: p.headline ?? "",
    story: p.story ?? "",
    audience: p.audience ?? "",
    problem: p.problem ?? "",
    price: p.price ?? "",
    metricValue: p.metric?.value ?? "",
    metricLabel: p.metric?.label ?? "",
    metricAsOf: p.metric?.asOf ?? "",
    ctaLabel: p.cta?.label ?? "",
    ctaUrl: p.cta?.url ?? "",
    website: p.website ?? "",
    contactEmail: p.contact?.email ?? "",
    contactUrl: p.contact?.url ?? "",
    contactLabel: p.contact?.label ?? "",
    featuredWork: (p.featuredWork ?? []).map((w) => ({ title: w.title ?? "", description: w.description ?? "", url: w.url ?? "" })),
  };
}

const opt = (s: string) => (s.trim() ? s.trim() : undefined);

/** Form state -> profile payload (drops empty optional fields so zod sees `undefined`). */
export function toProfile(f: ProfileForm): Record<string, unknown> {
  const anyMetric = f.metricValue.trim() || f.metricLabel.trim() || f.metricAsOf.trim();
  const contact = { email: opt(f.contactEmail), url: opt(f.contactUrl), label: opt(f.contactLabel) };
  return {
    name: f.name.trim(),
    tagline: f.tagline.trim(),
    ownerName: f.ownerName.trim(),
    category: f.category.trim(),
    country: f.country.trim(),
    region: opt(f.region),
    headline: opt(f.headline),
    story: f.story.trim(),
    audience: opt(f.audience),
    problem: opt(f.problem),
    price: opt(f.price),
    metric: anyMetric ? { value: f.metricValue.trim(), label: f.metricLabel.trim(), asOf: f.metricAsOf.trim() } : undefined,
    cta: { label: f.ctaLabel.trim(), url: f.ctaUrl.trim() },
    contact: JSON.parse(JSON.stringify(contact)),
    featuredWork: f.featuredWork
      .filter((w) => w.title.trim() || w.description.trim() || w.url.trim())
      .map((w) => ({ title: w.title.trim(), description: w.description.trim(), url: opt(w.url) })),
    website: opt(f.website),
  };
}

type Key = Exclude<keyof ProfileForm, "featuredWork">;

/** Which form key shows the error for a given profile path. */
const PATH_TO_KEY: Record<string, Key> = {
  name: "name",
  tagline: "tagline",
  ownerName: "ownerName",
  category: "category",
  country: "country",
  region: "region",
  headline: "headline",
  story: "story",
  audience: "audience",
  problem: "problem",
  price: "price",
  "metric.value": "metricValue",
  "metric.label": "metricLabel",
  "metric.asOf": "metricAsOf",
  "cta.label": "ctaLabel",
  "cta.url": "ctaUrl",
  website: "website",
  "contact.email": "contactEmail",
  "contact.url": "contactUrl",
  "contact.label": "contactLabel",
};
export function errorKeyForPath(path: string): string {
  return PATH_TO_KEY[path] ?? path;
}

const inputCls =
  "w-full rounded-[10px] border-2 border-[#DCE6FF]/25 bg-[#0B1017] px-3 py-2 text-[15px] text-[#DCE6FF] placeholder:text-[#DCE6FF]/30 outline-none transition focus:border-[#72C6BD] focus:ring-2 focus:ring-[#72C6BD]/25 aria-[invalid=true]:border-[#E58A75]";

function Field({
  label,
  hint,
  required,
  error,
  max,
  value,
  onChange,
  placeholder,
  type = "text",
  multiline,
  rows = 3,
}: {
  label: string;
  hint?: string;
  required?: boolean;
  error?: string;
  max?: number;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  type?: string;
  multiline?: boolean;
  rows?: number;
}) {
  const id = useId();
  const over = max != null && value.length > max;
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={id} className="text-[13px] font-semibold text-[#DCE6FF]">
          {label}
          {required ? <span className="ml-1 text-[#5FB6FF]">*</span> : <span className="ml-1.5 text-[11px] font-normal text-[#DCE6FF]/40">optional</span>}
        </label>
        {max != null && value.length > max * 0.7 && (
          <span className={`text-[11px] tabular-nums ${over ? "text-[#E58A75]" : "text-[#DCE6FF]/40"}`}>
            {value.length}/{max}
          </span>
        )}
      </div>
      {multiline ? (
        <textarea
          id={id}
          className={`${inputCls} resize-y leading-relaxed`}
          rows={rows}
          value={value}
          placeholder={placeholder}
          aria-invalid={!!error || over}
          aria-describedby={`${id}-h`}
          onChange={(e) => onChange(e.target.value)}
        />
      ) : (
        <input
          id={id}
          className={inputCls}
          type={type}
          value={value}
          placeholder={placeholder}
          aria-invalid={!!error || over}
          aria-describedby={`${id}-h`}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
      <p id={`${id}-h`} className={`text-[12px] leading-snug ${error ? "text-[#E58A75]" : "text-[#DCE6FF]/45"}`}>
        {error ?? hint}
      </p>
    </div>
  );
}

function Section({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <fieldset className="flex flex-col gap-3 border-t-2 border-dashed border-[#DCE6FF]/12 pt-4 first:border-t-0 first:pt-0">
      <legend className="sr-only">{title}</legend>
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-[12px] font-bold hp-mono uppercase tracking-[0.12em] text-[#5FB6FF]">{title}</h3>
        {note && <span className="text-[11px] text-[#DCE6FF]/40">{note}</span>}
      </div>
      {children}
    </fieldset>
  );
}

export function ProfileFields({
  value,
  onChange,
  errors = {},
}: {
  value: ProfileForm;
  onChange: (next: ProfileForm) => void;
  /** keyed by profile path ("cta.url") or form key ("ctaUrl") */
  errors?: Record<string, string>;
}) {
  const err = (k: Key) => errors[k] ?? Object.entries(errors).find(([p]) => PATH_TO_KEY[p] === k)?.[1];
  const set = (k: Key) => (v: string) => onChange({ ...value, [k]: v });
  const f = (k: Key, label: string, o: Partial<Parameters<typeof Field>[0]> = {}) => (
    <Field label={label} value={value[k]} onChange={set(k)} error={err(k)} {...o} />
  );
  const work = value.featuredWork;
  const setWork = (i: number, patch: Partial<FeaturedWorkForm>) =>
    onChange({ ...value, featuredWork: work.map((w, j) => (j === i ? { ...w, ...patch } : w)) });

  return (
    <div className="flex flex-col gap-5">
      <Section title="The basics">
        <div className="grid gap-3 sm:grid-cols-2">
          {f("name", "Business name", { required: true, max: 60, placeholder: "CoLateral", hint: "Shown on your sign and profile." })}
          {f("ownerName", "Who runs it", { required: true, max: 80, placeholder: "Nic Vandewetering" })}
        </div>
        {f("tagline", "Tagline", { required: true, max: 120, placeholder: "One sentence: what it is" })}
        <div className="grid gap-3 sm:grid-cols-3">
          {f("category", "Category", { required: true, max: 40, placeholder: "AI tools" })}
          {f("country", "Country", { required: true, max: 60, placeholder: "Belgium" })}
          {f("region", "City / region", { max: 60, placeholder: "Ghent" })}
        </div>
      </Section>

      <Section title="The story">
        {f("headline", "Profile headline", { max: 80, placeholder: "Inside Nic's basement studio" })}
        {f("story", "Why it exists", { required: true, max: 1200, multiline: true, rows: 4, placeholder: "The story behind it, in the owner's words." })}
        <div className="grid gap-3 sm:grid-cols-2">
          {f("audience", "Who it's for", { max: 300, multiline: true, rows: 2 })}
          {f("problem", "Problem it solves", { max: 400, multiline: true, rows: 2 })}
        </div>
        {f("price", "Price", { max: 80, placeholder: "CA$139 one-time license · Free · $9/month" })}
      </Section>

      <Section title="Proof" note="a dated user or sales count — all three or none">
        <div className="grid gap-3 sm:grid-cols-3">
          {f("metricValue", "Number", { max: 40, placeholder: "305K" })}
          {f("metricLabel", "What it counts", { max: 60, placeholder: "YouTube subscribers" })}
          {f("metricAsOf", "As of", { type: "date" })}
        </div>
      </Section>

      <Section title="Call to action">
        <div className="grid gap-3 sm:grid-cols-2">
          {f("ctaLabel", "Button label", { required: true, max: 40, placeholder: "Try it free" })}
          {f("ctaUrl", "Button link", { required: true, type: "url", placeholder: "https://…" })}
        </div>
        {f("website", "Website", { type: "url", placeholder: "https://…" })}
      </Section>

      <Section title="Contact">
        <div className="grid gap-3 sm:grid-cols-3">
          {f("contactEmail", "Email", { type: "email", placeholder: "hello@…" })}
          {f("contactUrl", "Contact link", { type: "url", placeholder: "https://…" })}
          {f("contactLabel", "Link label", { max: 40, placeholder: "Contact Tommy" })}
        </div>
      </Section>

      <Section title="Featured work" note={`${work.length}/6`}>
        {work.map((w, i) => (
          <div key={i} className="relative grid gap-3 rounded-[12px] border-2 border-[#DCE6FF]/12 p-3 sm:grid-cols-2">
            <Field label={`Item ${i + 1} title`} required max={80} value={w.title} onChange={(v) => setWork(i, { title: v })} error={errors[`featuredWork.${i}.title`]} />
            <Field label="Link" type="url" value={w.url} onChange={(v) => setWork(i, { url: v })} placeholder="https://…" error={errors[`featuredWork.${i}.url`]} />
            <div className="sm:col-span-2">
              <Field label="Description" max={200} value={w.description} onChange={(v) => setWork(i, { description: v })} error={errors[`featuredWork.${i}.description`]} />
            </div>
            <button
              type="button"
              onClick={() => onChange({ ...value, featuredWork: work.filter((_, j) => j !== i) })}
              className="absolute right-2 top-2 rounded-md px-2 py-0.5 text-[12px] text-[#DCE6FF]/50 hover:bg-[#DCE6FF]/10 hover:text-[#DCE6FF]"
              aria-label={`Remove item ${i + 1}`}
            >
              Remove
            </button>
          </div>
        ))}
        {work.length < 6 && (
          <button
            type="button"
            onClick={() => onChange({ ...value, featuredWork: [...work, { title: "", description: "", url: "" }] })}
            className="self-start rounded-[10px] border-2 border-dashed border-[#DCE6FF]/30 px-3 py-1.5 text-[13px] font-semibold text-[#DCE6FF]/80 hover:border-[#72C6BD] hover:text-[#72C6BD]"
          >
            + Add featured work
          </button>
        )}
      </Section>
    </div>
  );
}
