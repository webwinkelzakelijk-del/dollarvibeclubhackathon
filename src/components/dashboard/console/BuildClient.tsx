"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Toasts, useToasts } from "@/components/ui/Toast";
import { BuildRoutes, LockIcon } from "../BuildRoutes";
import { CheckoutModal } from "../CheckoutModal";
import { ConnectAgent } from "../ConnectAgent";
import type { ApiKeyDTO } from "../dto";
import { useOwnerLive } from "./useOwnerLive";

export function BuildClient({
  origin,
  initialKeys,
  paid,
  connected,
  roomId,
  name,
}: {
  origin: string;
  initialKeys: ApiKeyDTO[];
  paid: boolean;
  connected: boolean;
  roomId: string | null;
  name: string;
}) {
  const router = useRouter();
  const [keys, setKeys] = useState(initialKeys);
  const [checkout, setCheckout] = useState(false);
  const { toasts, push } = useToasts();
  useOwnerLive({
    roomId,
    waitingForAgent: paid && !connected,
    onConnected: () => push(<span className="font-semibold text-[#72C6BD]">Agent connected ✓ — build routes unlocked.</span>),
  });

  return (
    <div className="space-y-6">
      <section className="vt-ink rounded-2xl bg-[#141C29] p-4 sm:p-6">
        <div className="mb-4">
          <p className="text-[10.5px] font-semibold uppercase tracking-[0.2em] text-[#F4F1E9]/45">Step 1</p>
          <h2 className="text-lg font-semibold tracking-tight sm:text-xl">Connect your agent</h2>
        </div>
        {paid ? (
          <ConnectAgent origin={origin} keys={keys} connected={connected} onKeysChange={setKeys} notify={push} />
        ) : (
          <div className="flex flex-col gap-3 rounded-xl border border-dashed border-white/15 p-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="flex items-center gap-2 text-sm text-[#F4F1E9]/70">
              <LockIcon /> Pay the $10 listing fee (simulated) to connect an agent.
            </p>
            <Button onClick={() => setCheckout(true)}>Pay $10 listing fee</Button>
          </div>
        )}
      </section>

      <section className="vt-ink rounded-2xl bg-[#141C29] p-4 sm:p-6">
        <div className="mb-4">
          <p className="text-[10.5px] font-semibold uppercase tracking-[0.2em] text-[#F4F1E9]/45">Step 2</p>
          <h2 className="text-lg font-semibold tracking-tight sm:text-xl">Build your room</h2>
          <p className="mt-1 text-sm text-[#F4F1E9]/60">Pick any route. Every route makes a private draft that only you and the curators can see.</p>
        </div>
        <BuildRoutes origin={origin} locked={!(paid && connected)} />
      </section>

      <CheckoutModal open={checkout} onClose={() => setCheckout(false)} name={name} onPaid={() => router.refresh()} />
      <Toasts toasts={toasts} />
    </div>
  );
}
