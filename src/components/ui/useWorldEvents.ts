"use client";
import { useEffect, useRef } from "react";

export type ClientWorldEvent = { id: number; type: string; roomId: string | null; payload: Record<string, unknown>; createdAt: string };

/** Subscribe to the live SSE feed (/api/events, `event: world`). Reconnects automatically. */
export function useWorldEvents(onEvent: (e: ClientWorldEvent) => void) {
  const cb = useRef(onEvent);
  useEffect(() => {
    cb.current = onEvent;
  });
  useEffect(() => {
    if (typeof EventSource === "undefined") return;
    const es = new EventSource("/api/events");
    const handler = (m: MessageEvent) => {
      try {
        cb.current(JSON.parse(m.data));
      } catch {}
    };
    es.addEventListener("world", handler as EventListener);
    return () => {
      es.removeEventListener("world", handler as EventListener);
      es.close();
    };
  }, []);
}

/** setInterval that only runs while `active` and the tab is visible. */
export function usePoll(fn: () => void, ms: number, active = true) {
  const cb = useRef(fn);
  useEffect(() => {
    cb.current = fn;
  });
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => {
      if (document.visibilityState === "visible") cb.current();
    }, ms);
    return () => clearInterval(id);
  }, [ms, active]);
}
