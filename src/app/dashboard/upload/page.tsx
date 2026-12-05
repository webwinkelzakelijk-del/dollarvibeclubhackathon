import type { Metadata } from "next";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { listVersionsForOwner } from "@/lib/rooms";
import { PngUploadForm } from "@/components/png-upload-form";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Upload your room · Vibe Tribe",
  description: "Download the room brief, export a transparent 512x512 PNG and upload it as a private draft.",
};

const CSS = `
.vtu-checker{background-color:#1A222D;background-image:linear-gradient(45deg,#222A35 25%,transparent 25%),linear-gradient(-45deg,#222A35 25%,transparent 25%),linear-gradient(45deg,transparent 75%,#222A35 75%),linear-gradient(-45deg,transparent 75%,#222A35 75%);background-size:24px 24px;background-position:0 0,0 12px,12px -12px,-12px 0}
.vtu-checker-faint{background-color:#121922;background-image:linear-gradient(45deg,#171D26 25%,transparent 25%),linear-gradient(-45deg,#171D26 25%,transparent 25%),linear-gradient(45deg,transparent 75%,#171D26 75%),linear-gradient(-45deg,transparent 75%,#171D26 75%);background-size:24px 24px;background-position:0 0,0 12px,12px -12px,-12px 0}
@keyframes vtu-march{to{stroke-dashoffset:-32}}
.vtu-march{animation:vtu-march 1.6s linear infinite}
@keyframes vtu-bob{0%,100%{transform:translateY(0)}50%{transform:translateY(-14px)}}
.vtu-bob{animation:vtu-bob 1.8s ease-in-out infinite}
@keyframes vtu-pop{from{opacity:0;transform:translateY(8px) scale(.98)}to{opacity:1;transform:none}}
.vtu-pop{animation:vtu-pop .35s cubic-bezier(.2,.9,.3,1.2) both}
@keyframes vtu-blink{0%,100%{opacity:1}50%{opacity:.35}}
.vtu-blink{animation:vtu-blink 2.2s ease-in-out infinite}
@media (prefers-reduced-motion:reduce){.vtu-march,.vtu-bob,.vtu-pop,.vtu-blink{animation:none}}
`;

function Downloads() {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <a
        href="/api/brief"
        download
        className="group flex items-center gap-4 rounded-[18px_14px_20px_16px] border-2 border-[#9FD8D1] bg-gradient-to-b from-[#72c6bd] to-[#4f9e96] p-4 text-[#10151D] shadow-[0_0_18px_-4px_rgba(114,198,189,0.7)] transition hover:-translate-y-0.5 sm:p-5"
      >
        <svg viewBox="0 0 48 48" className="h-11 w-11 shrink-0" aria-hidden>
          <path d="M12 5h17l9 9v29H12z" fill="#10151d" fillOpacity=".08" stroke="#10151d" strokeWidth="2.5" strokeLinejoin="round" />
          <path d="M29 5v9h9" fill="none" stroke="#10151d" strokeWidth="2.5" strokeLinejoin="round" />
          <path d="M25 21v13m-5.5-5.5L25 34l5.5-5.5" fill="none" stroke="#10151d" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" className="vtu-bob" style={{ animationDuration: "2.4s" }} />
        </svg>
        <span className="flex flex-col">
          <span className="text-[17px] font-extrabold leading-tight">Download the PDF brief</span>
          <span className="text-[13px] font-medium opacity-75">Template, art rules, profile questions — give it to your agent</span>
        </span>
      </a>
      <a
        href="/api/template/png?download"
        download
        className="group flex items-center gap-4 rounded-[16px_20px_14px_18px] border-2 border-[#72C6BD] bg-[#72C6BD]/10 p-4 text-[#F4F1E9] transition hover:-translate-y-0.5 hover:bg-[#72C6BD]/20 sm:p-5"
      >
        <svg viewBox="0 0 48 48" className="h-11 w-11 shrink-0" aria-hidden>
          <path d="M24 18 44 28 24 38 4 28z" fill="#72C6BD" fillOpacity=".15" stroke="#72C6BD" strokeWidth="2.5" strokeLinejoin="round" />
          <path d="M4 28V8M24 18V4M44 28V8" stroke="#72C6BD" strokeWidth="1.6" strokeDasharray="3 3" />
        </svg>
        <span className="flex flex-col">
          <span className="text-[17px] font-extrabold leading-tight">Download template PNG</span>
          <span className="text-[13px] font-medium text-[#F4F1E9]/65">Transparent 512 x 512 floor diamond to draw on</span>
        </span>
      </a>
    </div>
  );
}

const STEPS = [
  ["1", "Brief", "Give the PDF to your agent or designer."],
  ["2", "Draw", "Paint on the template at 512 x 512, light from the upper left."],
  ["3", "Export", "Transparent PNG, background hidden."],
  ["4", "Upload", "Mark the mainframe, answer the questions."],
] as const;

export default async function UploadPage() {
  const user = await getCurrentUser();
  const latest = user ? (await listVersionsForOwner(user.id))[0] : undefined;

  return (
    <main className="min-h-dvh bg-[#10151d] text-[#F4F1E9]">
      <style>{CSS}</style>
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-7 px-4 pb-16 pt-6 sm:px-6 sm:pt-10">
        <nav className="flex items-center justify-between gap-3 text-[13.5px]">
          <Link href="/dashboard" className="rounded-[2px] px-2 py-1 font-semibold text-[#F4F1E9]/70 hover:bg-[#F4F1E9]/5 hover:text-[#F4F1E9]">
            ← Dashboard
          </Link>
          <Link href="/" className="rounded-[2px] px-2 py-1 text-[#F4F1E9]/50 hover:text-[#F4F1E9]">
            View the map
          </Link>
        </nav>

        <header className="flex flex-col gap-3">
          <span className="flex items-center gap-2 text-[12px] font-bold hp-mono uppercase tracking-[0.12em] text-[#9FD8D1]">
            <span className="vtu-blink inline-block h-2 w-2 rounded-full bg-[#72C6BD]" />
            Route 3 · PDF brief + transparent PNG
          </span>
          <h1 className="text-[32px] font-extrabold leading-[1.05] tracking-tight sm:text-[44px]">Upload your room</h1>
          <p className="max-w-2xl text-[15.5px] leading-relaxed text-[#F4F1E9]/65">
            No agent setup needed for this one: hand the brief to any agent or designer, export the room as a transparent PNG and drop it below. It becomes a{" "}
            <strong className="text-[#F4F1E9]">private draft</strong> — only you and the admins see it until it is approved.
          </p>
        </header>

        <Downloads />

        <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {STEPS.map(([n, t, d]) => (
            <li key={n} className="flex gap-2.5 rounded-[3px] border-2 border-[#F4F1E9]/10 p-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#F4F1E9]/10 text-[12px] font-bold text-[#9FD8D1]">{n}</span>
              <span className="flex flex-col">
                <span className="text-[13.5px] font-bold">{t}</span>
                <span className="text-[12px] leading-snug text-[#F4F1E9]/50">{d}</span>
              </span>
            </li>
          ))}
        </ol>

        {user ? (
          <>
            {latest?.status === "changes_requested" && latest.adminNote && (
              <div className="rounded-[3px] border-2 border-[#9FD8D1]/50 bg-[#9FD8D1]/10 p-4 text-[14px] leading-relaxed">
                <strong className="text-[#9FD8D1]">An admin asked for changes on v{latest.version}:</strong> <span className="text-[#F4F1E9]/85">{latest.adminNote}</span>
              </div>
            )}
            <PngUploadForm
              gate={{ paid: !!user.membershipPaidAt, connected: !!user.agentConnectedAt }}
              initialProfile={latest?.profile ?? { ownerName: user.displayName }}
              initialMainframe={latest?.artKind === "png" ? latest.mainframe : null}
            />
          </>
        ) : (
          <section className="flex flex-col items-start gap-3 rounded-[3px] border-2 border-[#F4F1E9]/15 bg-[#171D26] p-6">
            <h2 className="text-xl font-bold">Sign in to upload</h2>
            <p className="text-[14.5px] text-[#F4F1E9]/65">The brief and template are free to download. Uploading creates a draft on your account.</p>
            <a href="/login?next=/dashboard/upload" className="rounded-[3px] bg-gradient-to-b from-[#72c6bd] to-[#4f9e96] px-5 py-3 font-bold text-[#10151D] shadow-[0_0_18px_-4px_rgba(114,198,189,0.7)]">
              Sign in
            </a>
          </section>
        )}
      </div>
    </main>
  );
}
