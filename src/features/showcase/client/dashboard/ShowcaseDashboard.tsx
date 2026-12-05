"use client";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { PageHead } from "@/components/dashboard/console/PageHead";
import { ButtonLink } from "@/components/ui/Button";
import { Toasts, useToasts } from "@/components/ui/Toast";
import { Pill } from "@/components/ui/Pill";
import type { OwnerShowcase } from "../../types";
import { api, ApiError } from "../store";
import { ProjectsSection } from "./Projects";
import { MilestonesSection } from "./Milestones";
import { TestimonialsSection } from "./Testimonials";
import { AvailabilitySection } from "./Availability";
import { AudioSection } from "./Audio";
import "../showcase.css";

export type Ctx = {
  data: OwnerShowcase;
  /** "?room=<slug>" for admins managing another room, else "". */
  q: string;
  reload: () => Promise<void>;
  toast: (msg: string, tone?: "teal" | "amber" | "coral") => void;
};

export default function ShowcaseDashboard({ initialRoom }: { initialRoom: string }) {
  const router = useRouter();
  const [room, setRoom] = useState(initialRoom);
  const [data, setData] = useState<OwnerShowcase | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { toasts, push } = useToasts();

  const load = useCallback(
    async (slug: string) => {
      try {
        setData(await api<OwnerShowcase>(`/api/showcase/mine${slug ? `?room=${encodeURIComponent(slug)}` : ""}`));
        setError(null);
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) return router.replace("/login?next=/dashboard/showcase");
        setError((e as Error).message);
      }
    },
    [router],
  );
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on mount; state is set after the request resolves
    void load(initialRoom);
  }, [load, initialRoom]);

  const pick = (slug: string) => {
    setRoom(slug);
    const u = new URL(window.location.href);
    if (slug) u.searchParams.set("room", slug);
    else u.searchParams.delete("room");
    window.history.replaceState(null, "", u);
    setData(null);
    void load(slug);
  };

  const head = (
    <PageHead
      eyebrow="Showcase"
      title="Show off your work"
      sub="Featured projects with live demos, milestones, testimonials, your availability and a short audio intro — all on your public profile."
      right={
        data && (
          <div className="flex flex-wrap items-center gap-2">
            {data.isAdmin && data.rooms && (
              <select
                aria-label="Room"
                value={room || data.slug}
                onChange={(e) => pick(e.target.value)}
                className="h-10 max-w-[220px] rounded-[3px] border border-white/10 bg-[#171D26] px-3 text-sm focus:outline-none"
              >
                {!data.rooms.some((r) => r.slug === data.slug) && <option value={data.slug}>{data.roomName} (yours)</option>}
                {data.rooms.map((r) => (
                  <option key={r.slug} value={r.slug}>
                    {r.name}
                  </option>
                ))}
              </select>
            )}
            {data.isLive && (
              <ButtonLink href={`/p/${data.slug}?tab=work`} variant="outline">
                View profile →
              </ButtonLink>
            )}
          </div>
        )
      }
    />
  );

  if (error)
    return (
      <div className="mx-auto max-w-5xl px-4 pb-24 pt-8 sm:px-6 sm:pt-10">
        {head}
        <div className="vt-ink rounded-[3px] bg-[#171D26] p-6">
          <p className="text-lg font-semibold">Nothing to showcase yet</p>
          <p className="mt-1 text-sm text-[#F4F1E9]/65">{error}</p>
          <ButtonLink href="/dashboard/build" className="mt-4">
            Build my room
          </ButtonLink>
        </div>
      </div>
    );
  if (!data)
    return (
      <div className="mx-auto max-w-5xl px-4 pb-24 pt-8 sm:px-6 sm:pt-10">
        {head}
        <div className="space-y-4">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-40 animate-pulse rounded-[3px] bg-white/[0.04]" />
          ))}
        </div>
      </div>
    );

  const ctx: Ctx = {
    data,
    q: data.isAdmin && room ? `?room=${encodeURIComponent(room)}` : "",
    reload: () => load(room),
    toast: (m, tone = "teal") => push(m, tone),
  };
  const nav = [
    { id: "projects", label: "Projects", n: data.projects.length },
    { id: "milestones", label: "Milestones", n: data.milestones.length },
    { id: "testimonials", label: "Testimonials", n: data.pending.length, hot: data.pending.length > 0 },
    { id: "availability", label: "Availability" },
    { id: "audio", label: "Audio intro" },
  ];

  return (
    <div className="mx-auto max-w-5xl px-4 pb-24 pt-8 sm:px-6 sm:pt-10" style={{ ["--vts-brand" as string]: "#9FD8D1" }}>
      {head}
      <div className="mb-5 flex flex-wrap items-center gap-2 text-sm">
        <span className="font-semibold">{data.roomName}</span>
        {data.isLive ? <Pill tone="teal" dot>Live on the map</Pill> : <Pill tone="muted">Not on the map yet — you can prepare everything now</Pill>}
      </div>
      <nav className="sticky top-14 z-20 -mx-4 mb-6 flex gap-2 overflow-x-auto bg-[#10151d]/90 px-4 py-2 backdrop-blur lg:top-0" aria-label="Sections">
        {nav.map((n) => (
          <a key={n.id} href={`#${n.id}`} className="inline-flex h-9 shrink-0 items-center gap-2 rounded-full border border-white/10 px-3.5 text-[13px] font-semibold text-[#F4F1E9]/80 hover:border-white/25 hover:text-[#F4F1E9]">
            {n.label}
            {n.n !== undefined && n.n > 0 && (
              <span className={`grid h-5 min-w-5 place-items-center rounded-full px-1.5 text-[11px] ${n.hot ? "bg-gradient-to-b from-[#72c6bd] to-[#4f9e96] text-[#10151D]" : "bg-white/10"}`}>{n.n}</span>
            )}
          </a>
        ))}
      </nav>
      <div className="space-y-6">
        <ProjectsSection ctx={ctx} />
        <MilestonesSection ctx={ctx} />
        <TestimonialsSection ctx={ctx} />
        <AvailabilitySection ctx={ctx} />
        <AudioSection ctx={ctx} />
        <p className="text-xs text-[#F4F1E9]/45">
          Agents can do this too: MCP tools <code className="text-[#72C6BD]">add_project</code>, <code className="text-[#72C6BD]">reorder_projects</code>,{" "}
          <code className="text-[#72C6BD]">add_milestone</code>, <code className="text-[#72C6BD]">add_testimonial</code>, <code className="text-[#72C6BD]">set_availability</code> and{" "}
          <code className="text-[#72C6BD]">list_showcase</code>. Approving visitor testimonials stays with you.
        </p>
      </div>
      <Toasts toasts={toasts} />
    </div>
  );
}
