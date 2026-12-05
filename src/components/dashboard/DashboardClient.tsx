"use client";
import { useRouter } from "next/navigation";
import { useCallback, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { cx } from "@/components/ui/cx";
import { Toasts, useToasts } from "@/components/ui/Toast";
import { usePoll, useWorldEvents } from "@/components/ui/useWorldEvents";
import { BuildRoutes, LockIcon } from "./BuildRoutes";
import { CheckoutModal } from "./CheckoutModal";
import { ConnectAgent } from "./ConnectAgent";
import type { ApiKeyDTO, DraftsDTO, MeDTO, VersionDTO } from "./dto";
import { MyRoom } from "./MyRoom";

type StepState = "done" | "active" | "locked";

function StepBadge({ n, state, className }: { n: number; state: StepState; className?: string }) {
  return (
    <span
      className={cx(
        "grid place-items-center rounded-full border-2 font-bold",
        state === "done" && "vt-pop border-[#72C6BD]/70 bg-[#72C6BD]/15 text-[#72C6BD]",
        state === "active" && "vt-ring border-[#F2C06B] bg-[#10151D] text-[#F2C06B]",
        state === "locked" && "border-[#566675] bg-[#10151D] text-[#566675]",
        className,
      )}
      aria-hidden
    >
      {state === "done" ? (
        <svg viewBox="0 0 16 16" className="h-1/2 w-1/2">
          <path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ) : (
        n
      )}
    </span>
  );
}

function Step({
  n,
  title,
  state,
  summary,
  children,
  collapsible,
}: {
  n: number;
  title: string;
  state: StepState;
  summary?: ReactNode;
  children: ReactNode;
  collapsible?: boolean;
}) {
  const [open, setOpen] = useState(!collapsible);
  return (
    <li className="relative sm:pl-16">
      <StepBadge n={n} state={state} className="absolute left-0 top-0 hidden h-11 w-11 text-base sm:grid" />
      <div className={cx("vt-ink rounded-2xl bg-[#151C26] p-4 sm:p-6", state === "active" && "!border-[#F2C06B]/45")}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <StepBadge n={n} state={state} className="h-8 w-8 shrink-0 text-sm sm:hidden" />
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#F4F1E9]/45">Step {n}</p>
              <h2 className="text-lg font-semibold tracking-tight sm:text-xl">{title}</h2>
            </div>
          </div>
          <div className="flex items-center gap-3">
            {summary}
            {collapsible && (
              <button type="button" onClick={() => setOpen((o) => !o)} className="text-[12px] font-semibold text-[#F4F1E9]/55 hover:text-[#F4F1E9]" aria-expanded={open}>
                {open ? "Hide" : "Show"}
              </button>
            )}
          </div>
        </div>
        {open && <div className="mt-4">{children}</div>}
      </div>
    </li>
  );
}

export function DashboardClient({
  initialMe,
  initialDrafts,
  initialKeys,
  origin,
}: {
  initialMe: MeDTO;
  initialDrafts: DraftsDTO;
  initialKeys: ApiKeyDTO[];
  origin: string;
}) {
  const router = useRouter();
  const [me, setMe] = useState(initialMe);
  const [drafts, setDrafts] = useState(initialDrafts);
  const [keys, setKeys] = useState(initialKeys);
  const [checkout, setCheckout] = useState(false);
  const { toasts, push } = useToasts();
  const roomIdRef = useRef(initialDrafts.room?.id ?? null);
  const statusRef = useRef(new Map(initialDrafts.versions.map((v) => [v.id, v.status])));
  const connectedRef = useRef(initialMe.agentConnected);

  const paid = me.membershipPaid;
  const connected = me.agentConnected;
  const canBuild = paid && connected;
  const done = [paid, connected, drafts.versions.length > 0].filter(Boolean).length;

  const refreshMe = useCallback(async () => {
    try {
      const j = await (await fetch("/api/auth/me", { cache: "no-store" })).json();
      if (!j.user) return router.replace("/login?next=/dashboard");
      if (!connectedRef.current && j.user.agentConnected) push(<span className="font-semibold text-[#72C6BD]">Agent connected ✓ — build routes unlocked.</span>);
      connectedRef.current = j.user.agentConnected;
      setMe(j.user);
    } catch {}
  }, [push, router]);

  const refreshKeys = useCallback(async () => {
    try {
      const res = await fetch("/api/keys", { cache: "no-store" });
      if (res.ok) setKeys((await res.json()).keys);
    } catch {}
  }, []);

  const refreshDrafts = useCallback(async () => {
    try {
      const res = await fetch("/api/drafts", { cache: "no-store" });
      if (!res.ok) return;
      const next: DraftsDTO = await res.json();
      roomIdRef.current = next.room?.id ?? null;
      const before = statusRef.current;
      for (const v of next.versions) {
        const was = before.get(v.id);
        if (!was) push(`New draft v${v.version} arrived from your agent.`, "teal");
        else if (was !== v.status && v.status === "approved") push(<span className="font-semibold text-[#72C6BD]">v{v.version} approved — your room is live!</span>, "teal", 6000);
        else if (was !== v.status && v.status === "changes_requested") push(`An admin sent v${v.version} back with a note.`, "coral", 6000);
      }
      statusRef.current = new Map(next.versions.map((v) => [v.id, v.status]));
      setDrafts(next);
    } catch {}
  }, [push]);

  // Waiting for the first real agent call: poll /api/auth/me every few seconds.
  usePoll(
    () => {
      refreshMe();
      refreshKeys();
    },
    3000,
    paid && !connected,
  );
  // Fallback refresh for drafts (SSE does the fast path).
  usePoll(refreshDrafts, 10000, canBuild);

  useWorldEvents((e) => {
    if (!e.type.startsWith("room.") || e.type === "room.voted") return;
    if (!e.roomId || e.roomId === roomIdRef.current || (e.type === "room.draft_created" && !roomIdRef.current)) {
      refreshDrafts();
      if (!connected) refreshMe();
    }
  });

  const onSubmitted = (v: VersionDTO) => {
    statusRef.current.set(v.id, v.status);
    setDrafts((d) => ({ ...d, versions: d.versions.map((x) => (x.id === v.id ? v : x)) }));
  };

  return (
    <div className="mx-auto max-w-5xl px-4 pb-24 pt-6 sm:px-6 sm:pt-10">
      <header className="vt-fade-up mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#F2C06B]">Member dashboard</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">Welcome, {me.displayName}</h1>
          <p className="mt-1 text-sm text-[#F4F1E9]/60">Three steps to give your business a place in the district.</p>
        </div>
        <div className="w-full sm:w-56">
          <div className="flex justify-between text-[12px] text-[#F4F1E9]/60">
            <span>Progress</span>
            <span className="font-semibold text-[#F4F1E9]">{done} / 3</span>
          </div>
          <div className="mt-1.5 h-2 overflow-hidden rounded-full border border-[#F4F1E9]/15 bg-[#0B0F15]">
            <div className="h-full rounded-full bg-gradient-to-r from-[#F2C06B] to-[#72C6BD] transition-[width] duration-700" style={{ width: `${(done / 3) * 100}%` }} />
          </div>
        </div>
      </header>

      <ol className="relative space-y-6 before:absolute before:bottom-4 before:left-[21px] before:top-4 before:hidden sm:before:block before:w-[2px] before:bg-[repeating-linear-gradient(to_bottom,#566675_0_6px,transparent_6px_12px)]">
        <Step
          n={1}
          title="Membership"
          state={paid ? "done" : "active"}
          summary={paid ? <span className="text-sm font-semibold text-[#72C6BD]">$10.00 paid · simulated</span> : undefined}
        >
          {paid ? (
            <p className="text-sm text-[#F4F1E9]/65">You&apos;re a member. Your listing fee covers one room on the world map.</p>
          ) : (
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="max-w-md text-sm text-[#F4F1E9]/65">
                One-time <span className="font-semibold text-[#F4F1E9]">$10 listing fee</span> puts your business on the map. This demo uses a simulated checkout — no real money.
              </p>
              <Button size="lg" onClick={() => setCheckout(true)}>
                Pay $10 listing fee
              </Button>
            </div>
          )}
        </Step>

        <Step
          n={2}
          title="Connect your agent"
          state={connected ? "done" : paid ? "active" : "locked"}
          collapsible={connected && drafts.versions.length > 0}
          summary={connected ? <span className="text-sm font-semibold text-[#72C6BD]">Agent connected ✓</span> : undefined}
        >
          {paid ? (
            <ConnectAgent origin={origin} keys={keys} connected={connected} onKeysChange={setKeys} notify={push} />
          ) : (
            <p className="flex items-center gap-2 text-sm text-[#F4F1E9]/55">
              <LockIcon /> Complete the membership step first.
            </p>
          )}
        </Step>

        <Step
          n={3}
          title="Build your room"
          state={drafts.versions.length ? "done" : canBuild ? "active" : "locked"}
          summary={drafts.versions.length ? <span className="text-sm font-semibold text-[#72C6BD]">{drafts.versions.length} version{drafts.versions.length > 1 ? "s" : ""}</span> : undefined}
        >
          <p className="mb-4 text-sm text-[#F4F1E9]/65">Pick any route. Every route makes a private draft that only you and the admins can see.</p>
          <BuildRoutes origin={origin} locked={!canBuild} />
        </Step>
      </ol>

      <section className="mt-12" aria-labelledby="my-room">
        <div className="mb-4 flex items-end justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#F2C06B]">My room</p>
            <h2 id="my-room" className="text-xl font-semibold tracking-tight sm:text-2xl">
              Drafts &amp; versions
            </h2>
          </div>
          <Button variant="ghost" size="sm" onClick={refreshDrafts}>
            Refresh
          </Button>
        </div>
        <MyRoom drafts={drafts} onSubmitted={onSubmitted} notify={push} canBuild={canBuild} />
      </section>

      <CheckoutModal
        open={checkout}
        onClose={() => setCheckout(false)}
        name={me.displayName}
        onPaid={() => {
          setMe((m) => ({ ...m, membershipPaid: true }));
          refreshMe();
        }}
      />
      <Toasts toasts={toasts} />
    </div>
  );
}
