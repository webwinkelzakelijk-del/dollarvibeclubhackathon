"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { usePoll, useWorldEvents } from "@/components/ui/useWorldEvents";

/**
 * Keeps a server-rendered console page fresh: re-renders on room events for this owner (SSE)
 * and polls /api/auth/me while waiting for the first real agent connection.
 */
export function useOwnerLive({ roomId, waitingForAgent, onConnected }: { roomId: string | null; waitingForAgent: boolean; onConnected?: () => void }) {
  const router = useRouter();
  const cb = useRef(onConnected);
  useEffect(() => {
    cb.current = onConnected;
  });
  useWorldEvents((e) => {
    if (!e.type.startsWith("room.") || e.type === "room.voted") return;
    if (e.roomId === roomId || (e.type === "room.draft_created" && !roomId)) router.refresh();
  });
  usePoll(
    async () => {
      try {
        const j = await (await fetch("/api/auth/me", { cache: "no-store" })).json();
        if (j.user?.agentConnected) {
          cb.current?.();
          router.refresh();
        }
      } catch {}
    },
    3000,
    waitingForAgent,
  );
  usePoll(() => router.refresh(), 15000, !!roomId);
}
