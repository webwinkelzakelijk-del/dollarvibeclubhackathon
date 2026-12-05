import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { Wordmark } from "@/components/ui/Logo";
import "@/components/ui/ui.css";
import { AUTHORIZE_PARAMS, checkAuthorizeRequest, clientDisplayName, pickAuthorizeParams, type AuthorizeParams } from "@/lib/oauth";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Link your agent · Vibe Tribe", robots: { index: false } };

type SP = Promise<Record<string, string | string[] | undefined>>;

export default async function AuthorizePage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const p = pickAuthorizeParams(sp);
  const one = (k: string) => (Array.isArray(sp[k]) ? sp[k]![0] : (sp[k] as string | undefined));
  const authError = one("auth_error");
  const mode = one("mode") === "signup" ? "signup" : "login";

  const check = await checkAuthorizeRequest(p);
  if (!check.ok && !check.fatal) redirect(check.redirectTo);

  return (
    <main className="vt-page w-full px-4 py-8 sm:py-14">
      <div className="mx-auto w-full max-w-[440px]">
        <header className="mb-6 flex items-center justify-between">
          <Link href="/" className="flex items-center" aria-label="Vibe Tribe">
            <Wordmark />
          </Link>
          <span className="flex items-center gap-1.5 border border-[#9FD8D1]/30 px-2.5 py-1 text-[11px] hp-mono uppercase tracking-[0.12em] text-[#9FD8D1]"><span className="hp-sq hp-pulse" aria-hidden />Agent link</span>
        </header>

        <section className="vt-ink-strong p-5 sm:p-7">
          {!check.ok ? <FatalError message={check.message} /> : <Body p={p} clientName={clientDisplayName(check.client)} redirectUri={check.redirectUri} authError={authError} mode={mode} />}
        </section>

        <p className="mt-5 text-center text-xs leading-relaxed text-[#F4F1E9]/45">
          OAuth 2.1 with PKCE. Your password never reaches the agent. You can revoke access anytime.
          <br />
          <a className="underline decoration-[#F4F1E9]/25 underline-offset-2 hover:text-[#F4F1E9]/80" href="/docs/agents">
            How agent linking works
          </a>
        </p>
      </div>
    </main>
  );
}

async function Body({ p, clientName, redirectUri, authError, mode }: { p: AuthorizeParams; clientName: string; redirectUri: string; authError?: string; mode: "login" | "signup" }) {
  const user = await getCurrentUser();
  const returnHost = (() => {
    try {
      const u = new URL(redirectUri);
      return u.host || u.protocol.replace(":", "");
    } catch {
      return redirectUri;
    }
  })();

  return (
    <>
      <LinkArt />
      <h1 className="mt-5 text-[22px] font-semibold leading-tight sm:text-2xl">
        Link <span className="text-[#9FD8D1]">{clientName}</span> to your Vibe Tribe account
      </h1>

      {!user ? (
        <>
          <p className="mt-2 text-sm leading-relaxed text-[#F4F1E9]/65">
            {mode === "signup" ? "Create your member account, then approve the link." : "Sign in first, then approve the link. Your agent will build your room as a private draft."}
          </p>
          {authError ? (
            <p role="alert" className="mt-4 rounded-[2px] border border-[#9FD8D1]/35 bg-[#9FD8D1]/10 px-3 py-2 text-sm text-[#9FD8D1]">
              {authError}
            </p>
          ) : null}
          {mode === "signup" ? <SignupForm p={p} /> : <LoginForm p={p} />}
          <p className="mt-4 text-center text-sm text-[#F4F1E9]/55">
            {mode === "signup" ? (
              <>
                Already a member?{" "}
                <a className="text-[#72C6BD] hover:underline" href={`/oauth/authorize?${qs(p)}`}>
                  Sign in
                </a>
              </>
            ) : (
              <>
                New here?{" "}
                <a className="text-[#72C6BD] hover:underline" href={`/oauth/authorize?${qs(p, { mode: "signup" })}`}>
                  Create an account
                </a>
              </>
            )}
          </p>
        </>
      ) : (
        <>
          <div className="mt-4 flex items-center justify-between gap-3 rounded-[3px] border border-[#F4F1E9]/10 bg-[#10151d] px-3.5 py-3">
            <div className="flex min-w-0 items-center gap-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-full border border-[#F4F1E9]/25 text-sm font-semibold uppercase text-[#9FD8D1]">
                {user.displayName.slice(0, 1)}
              </span>
              <div className="min-w-0">
                <div className="truncate text-sm font-medium">{user.displayName}</div>
                <div className="truncate text-xs text-[#F4F1E9]/50">@{user.username}</div>
              </div>
            </div>
            <form method="post" action="/oauth/authorize/session">
              <Hidden p={p} />
              <input type="hidden" name="intent" value="logout" />
              <button className="shrink-0 text-xs text-[#F4F1E9]/55 underline-offset-2 hover:text-[#F4F1E9] hover:underline">Switch account</button>
            </form>
          </div>

          <p className="mt-5 text-xs font-medium hp-mono uppercase tracking-[0.12em] text-[#F4F1E9]/45">{clientName} will be able to</p>
          <ul className="mt-2.5 space-y-2 text-sm text-[#F4F1E9]/85">
            <Can>See your membership and room status</Can>
            <Can>Design your room and save it as a private draft</Can>
            <Can>Submit a draft for admin review when you say so</Can>
          </ul>
          <p className="mt-3 text-xs leading-relaxed text-[#F4F1E9]/45">It cannot publish to the world map (an admin approves every room), see your password, or spend real money.</p>

          <form method="post" action="/oauth/authorize/decision" className="mt-6 grid grid-cols-2 gap-3">
            <Hidden p={p} />
            <button
              name="decision"
              value="deny"
              className="hp-btn h-11 text-[12px] text-[#F4F1E9]/85 focus-visible:outline-2 focus-visible:outline-[#72C6BD]"
            >
              Deny
            </button>
            <button
              name="decision"
              value="approve"
              autoFocus
              className="h-11 hp-btn hp-btn--primary text-[12px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#9FD8D1]"
            >
              Approve
            </button>
          </form>
          <p className="mt-3 text-center text-xs text-[#F4F1E9]/40">
            You&apos;ll be sent back to <span className="font-mono text-[#F4F1E9]/65">{returnHost}</span>
          </p>
        </>
      )}
    </>
  );
}

const inputCls =
  "mt-1.5 h-11 w-full rounded-[3px] border border-[#F4F1E9]/15 bg-[#10151d] px-3.5 text-[15px] text-[#F4F1E9] placeholder:text-[#F4F1E9]/30 outline-none transition focus:border-[#72C6BD] focus:ring-2 focus:ring-[#72C6BD]/25";

function LoginForm({ p }: { p: AuthorizeParams }) {
  return (
    <form method="post" action="/oauth/authorize/session" className="mt-5 space-y-3.5">
      <Hidden p={p} />
      <input type="hidden" name="intent" value="login" />
      <label className="block text-sm text-[#F4F1E9]/75">
        Username
        <input name="username" required autoComplete="username" autoCapitalize="none" spellCheck={false} className={inputCls} placeholder="your username" />
      </label>
      <label className="block text-sm text-[#F4F1E9]/75">
        Password
        <input name="password" type="password" required autoComplete="current-password" className={inputCls} />
      </label>
      <button className="h-11 w-full hp-btn hp-btn--primary text-[12px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#9FD8D1]">
        Sign in
      </button>
    </form>
  );
}

function SignupForm({ p }: { p: AuthorizeParams }) {
  return (
    <form method="post" action="/oauth/authorize/session" className="mt-5 space-y-3.5">
      <Hidden p={p} />
      <input type="hidden" name="intent" value="signup" />
      <label className="block text-sm text-[#F4F1E9]/75">
        Your name
        <input name="displayName" required maxLength={60} autoComplete="name" className={inputCls} />
      </label>
      <div className="grid gap-3.5 sm:grid-cols-2">
        <label className="block text-sm text-[#F4F1E9]/75">
          Username
          <input name="username" required pattern="[A-Za-z0-9\-]{3,24}" autoComplete="username" autoCapitalize="none" spellCheck={false} className={inputCls} />
        </label>
        <label className="block text-sm text-[#F4F1E9]/75">
          Email
          <input name="email" type="email" required autoComplete="email" className={inputCls} />
        </label>
      </div>
      <label className="block text-sm text-[#F4F1E9]/75">
        Password
        <input name="password" type="password" required minLength={8} autoComplete="new-password" className={inputCls} placeholder="8+ characters" />
      </label>
      <button className="h-11 w-full hp-btn hp-btn--primary text-[12px]">Create account</button>
    </form>
  );
}

function Hidden({ p }: { p: AuthorizeParams }) {
  return (
    <>
      {AUTHORIZE_PARAMS.map((k) => (p[k] ? <input key={k} type="hidden" name={k} value={p[k]} /> : null))}
    </>
  );
}

function qs(p: AuthorizeParams, extra: Record<string, string> = {}) {
  const q = new URLSearchParams();
  for (const k of AUTHORIZE_PARAMS) if (p[k]) q.set(k, p[k]!);
  for (const [k, v] of Object.entries(extra)) q.set(k, v);
  return q.toString();
}

function Can({ children }: { children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-2.5">
      <svg viewBox="0 0 16 16" className="mt-0.5 size-4 shrink-0" aria-hidden>
        <path d="M3 8.5l3 3 7-7" fill="none" stroke="#72C6BD" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span>{children}</span>
    </li>
  );
}

function FatalError({ message }: { message: string }) {
  return (
    <div>
      <h1 className="text-xl font-semibold">This link request can&apos;t continue</h1>
      <p className="mt-2 text-sm leading-relaxed text-[#F4F1E9]/70">{message}</p>
      <p className="mt-4 text-sm text-[#F4F1E9]/55">
        Setup steps for Claude Code, Codex and Gemini CLI are in the{" "}
        <a href="/docs/agents" className="text-[#72C6BD] hover:underline">
          agent guide
        </a>
        .
      </p>
    </div>
  );
}


/** Agent terminal -> signal -> isometric room with a glowing mainframe. Line-art, upper-left light. */
function LinkArt() {
  return (
    <svg viewBox="0 0 380 120" className="h-auto w-full" role="img" aria-label="Your agent links to your Vibe Tribe room">
      <style>{`
        .vt-sig{stroke-dasharray:4 7;animation:vt-flow 1.1s linear infinite}
        .vt-blink{animation:vt-blink 1.2s steps(2,start) infinite}
        .vt-glow{animation:vt-glow 2.4s ease-in-out infinite}
        @keyframes vt-flow{to{stroke-dashoffset:-22}}
        @keyframes vt-blink{to{visibility:hidden}}
        @keyframes vt-glow{0%,100%{opacity:.55}50%{opacity:1}}
        @media (prefers-reduced-motion: reduce){.vt-sig,.vt-blink,.vt-glow{animation:none}}
      `}</style>
      {/* terminal */}
      <g fill="none" stroke="#F4F1E9" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round">
        <rect x="14" y="26" width="104" height="70" rx="9" fill="#10151d" />
        <path d="M14 40h104" stroke="#8593A1" />
        <circle cx="25" cy="33" r="1.6" fill="#8593A1" stroke="none" />
        <circle cx="32" cy="33" r="1.6" fill="#8593A1" stroke="none" />
        <path d="M30 60l9 7-9 7" stroke="#72C6BD" />
        <path d="M46 74h14" stroke="#72C6BD" className="vt-blink" />
      </g>
      {/* signal */}
      <path d="M126 61 C 170 61, 190 70, 228 72" fill="none" stroke="#9FD8D1" strokeWidth="2" strokeLinecap="round" className="vt-sig" />
      <circle cx="126" cy="61" r="3" fill="#9FD8D1" />
      {/* room tile */}
      <g strokeLinejoin="round" strokeLinecap="round">
        <path d="M296 54l64 32-64 32-64-32z" fill="#1B2430" stroke="#F4F1E9" strokeWidth="1.6" />
        <path d="M232 86v6l64 32 64-32v-6" fill="none" stroke="#8593A1" strokeWidth="1.6" />
        <path d="M262 70l-30 16" stroke="#8593A1" strokeWidth="1" opacity=".6" />
        {/* mainframe desk + screen */}
        <path d="M276 82l22 11 18-9-22-11z" fill="#10151d" stroke="#F4F1E9" strokeWidth="1.4" />
        <path d="M286 56v20l22 11v-20z" fill="#10151d" stroke="#F4F1E9" strokeWidth="1.4" />
        <path d="M289 61v12l16 8v-12z" fill="#72C6BD" className="vt-glow" />
        <path d="M308 87l8-4v-20l-8 4z" fill="#8593A1" stroke="#F4F1E9" strokeWidth="1.2" />
        {/* sign */}
        <path d="M330 40v26" stroke="#F4F1E9" strokeWidth="1.4" />
        <rect x="318" y="28" width="30" height="13" rx="3" fill="#9FD8D1" />
      </g>
    </svg>
  );
}
