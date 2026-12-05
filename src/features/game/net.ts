"use client";
import { game } from "./store";

/** Presence networking: throttled ~4/s while moving, heartbeat every 10s, beacon on leave. */
let lastSent = 0;
let lastHeartbeat = 0;
let pending: ReturnType<typeof setTimeout> | null = null;
let inflight = false;

function payload(extra: Record<string, unknown> = {}) {
  const { me } = game().sim;
  return {
    clientId: me.id,
    name: me.name,
    look: me.look,
    x: Math.round(me.x * 1000) / 1000,
    y: Math.round(me.y * 1000) / 1000,
    facing: me.facing,
    moving: me.moving,
    emote: me.emote,
    ...extra,
  };
}

async function post(body: Record<string, unknown>) {
  if (inflight && !body.emote && !body.leave && !body.hello) return; // drop: next tick resends
  inflight = true;
  lastSent = Date.now();
  lastHeartbeat = lastSent;
  try {
    await fetch("/api/game/presence", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      keepalive: true,
    });
  } catch {
    // offline / cold start: the next heartbeat retries
  } finally {
    inflight = false;
  }
}

/** Send now (emote, stop, hello) or throttled (moving). */
export function sendPresence(opts: { force?: boolean; hello?: boolean } = {}) {
  const now = Date.now();
  if (opts.force || opts.hello) {
    if (pending) clearTimeout(pending);
    pending = null;
    void post(payload(opts.hello ? { hello: true } : {}));
    return;
  }
  const wait = 250 - (now - lastSent);
  if (wait <= 0) void post(payload());
  else if (!pending)
    pending = setTimeout(() => {
      pending = null;
      void post(payload());
    }, wait);
}

export function heartbeatDue(): boolean {
  return Date.now() - lastHeartbeat > 10_000;
}

export function sendLeave() {
  const body = JSON.stringify({ ...payload(), leave: true });
  try {
    if (navigator.sendBeacon) navigator.sendBeacon("/api/game/presence", new Blob([body], { type: "application/json" }));
    else void fetch("/api/game/presence", { method: "POST", body, keepalive: true, headers: { "content-type": "application/json" } });
  } catch {}
}
