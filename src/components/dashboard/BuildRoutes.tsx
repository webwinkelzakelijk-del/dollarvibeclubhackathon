"use client";
import type { ReactNode } from "react";
import { ButtonLink } from "@/components/ui/Button";
import { CopyField } from "@/components/ui/CopyField";
import { cx } from "@/components/ui/cx";
import { AGENT_ENDPOINTS } from "./endpoints";

function RouteCard({ n, title, accent, icon, children }: { n: string; title: string; accent: string; icon: ReactNode; children: ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col rounded-xl border border-[#F4F1E9]/12 bg-[#0B0F15]/50 p-4 sm:p-5">
      <div className="flex items-center gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border-[1.5px]" style={{ borderColor: accent, color: accent }}>
          {icon}
        </span>
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#F4F1E9]/45">Route {n}</p>
          <h4 className="font-semibold leading-tight">{title}</h4>
        </div>
      </div>
      <div className="mt-3 flex flex-1 flex-col gap-3 text-[13px] text-[#F4F1E9]/65">{children}</div>
    </section>
  );
}

const SAMPLE = `{
  "profile": {
    "name": "My Business",
    "tagline": "What it is, in one sentence.",
    "ownerName": "Your Name",
    "category": "AI tools",
    "country": "Belgium",
    "story": "Why it exists.",
    "cta": { "label": "Try it", "url": "https://example.com" }
  },
  "mainframe": { "x": 220, "y": 230, "w": 72, "h": 60 },
  "svg": "<svg xmlns=\\"http://www.w3.org/2000/svg\\" viewBox=\\"0 0 512 512\\">…</svg>"
}`;

export function BuildRoutes({ origin, locked }: { origin: string; locked: boolean }) {
  return (
    <div className="relative">
      <div className={cx("grid gap-4 lg:grid-cols-3", locked && "pointer-events-none select-none opacity-40 blur-[1.5px]")} aria-hidden={locked || undefined}>
        <RouteCard
          n="1"
          title="Ask your agent (MCP)"
          accent="#72C6BD"
          icon={
            <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden>
              <path d="M4 6h16v10H9l-5 4z" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
              <path d="M8 10h8M8 13h5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
            </svg>
          }
        >
          <p>With the MCP server connected, just ask:</p>
          <CopyField value="Build my Vibe Tribe room" />
          <p>Your agent reads the art rules, draws the room, fills in your profile and saves a private draft here.</p>
        </RouteCard>

        <RouteCard
          n="2"
          title="POST with your API key"
          accent="#F2C06B"
          icon={
            <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden>
              <path d="M8 7l-5 5 5 5M16 7l5 5-5 5M14 4l-4 16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          }
        >
          <CopyField
            multiline
            value={`curl -X POST ${origin}${AGENT_ENDPOINTS.apiCreateRoom} \\\n  -H "Authorization: Bearer vt_live_…" \\\n  -H "Content-Type: application/json" \\\n  -d @room.json`}
          />
          <details className="group rounded-lg border border-[#F4F1E9]/10 bg-[#0B0F15]">
            <summary className="cursor-pointer px-3 py-2 text-[12px] font-semibold text-[#F4F1E9]/75 hover:text-[#F4F1E9]">room.json example</summary>
            <pre className="max-h-56 overflow-auto px-3 pb-3 font-mono text-[11px] leading-5 text-[#F4F1E9]/75">{SAMPLE}</pre>
          </details>
          <a href={AGENT_ENDPOINTS.docs} className="text-[13px] font-semibold text-[#F2C06B] hover:underline">
            Full schema &amp; examples →
          </a>
        </RouteCard>

        <RouteCard
          n="3"
          title="PDF brief + PNG upload"
          accent="#F4F1E9"
          icon={
            <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden>
              <path d="M6 3h8l4 4v14H6z" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
              <path d="M14 3v4h4M9 14l3-3 3 3M12 11v7" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          }
        >
          <p>Hand the PDF brief to any image-capable agent, then upload the transparent 512×512 PNG it makes.</p>
          <div className="mt-auto flex flex-col gap-2 sm:flex-row lg:flex-col xl:flex-row">
            <ButtonLink href={AGENT_ENDPOINTS.brief} external variant="outline" size="md" className="flex-1">
              Download the PDF brief
            </ButtonLink>
            <ButtonLink href={AGENT_ENDPOINTS.upload} variant="primary" size="md" className="flex-1">
              Upload a transparent PNG
            </ButtonLink>
          </div>
        </RouteCard>
      </div>
      {locked && (
        <div className="absolute inset-0 grid place-items-center p-4">
          <div className="vt-ink-strong flex max-w-sm items-center gap-3 rounded-xl bg-[#151C26] px-4 py-3">
            <LockIcon />
            <p className="text-sm">
              <span className="font-semibold">Routes unlock after steps 1 &amp; 2.</span>
              <span className="text-[#F4F1E9]/60"> Pay the listing fee and make one real agent connection.</span>
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

export function LockIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" className={cx("h-5 w-5 shrink-0 text-[#F2C06B]", className)} aria-hidden>
      <rect x="4" y="9" width="12" height="8.5" rx="1.8" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <path d="M7 9V6.5a3 3 0 0 1 6 0V9" fill="none" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );
}
