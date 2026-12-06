"use client";
/**
 * R-3 live client: ONE EventSource per page (/api/live/stream) for the brand space you are in, the doorbell rings
 * of rooms you manage (owner pop-up anywhere on the site) and the answer to a ring you are waiting on.
 * React reads snapshots via useSyncExternalStore; poses (5 Hz) never touch React — the 3D space (R-1) or the 2D
 * floor read `remotes` and call `stepRemotes(dt)` from their own frame loop (exponential easing, no allocations).
 */
import { useSyncExternalStore } from "react";
import type { ChatMsg, DoorState, JoinResult, LiveAccess, LiveEvent, LiveMedia, LiveMediaPolicy, Participant, RingInfo, RTCIceServerLike } from "../shared";
import { BEAT_MS, POSE_HZ } from "../shared";

export class LiveHttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function liveApi<T>(action: string, body?: Record<string, unknown>, query?: Record<string, string>): Promise<T> {
  const qs = query ? `?${new URLSearchParams(query)}` : "";
  const res = await fetch(`/api/live/${action}${qs}`, {
    method: body ? "POST" : "GET",
    headers: body ? { "content-type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
    credentials: "same-origin",
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new LiveHttpError(res.status, data.error ?? `Request failed (${res.status})`);
  return data as T;
}

/** Same client-id scheme as the rest of the site: localStorage["vt_client_id"]. */
export function clientId(): string {
  if (typeof window === "undefined") return "";
  const KEY = "vt_client_id";
  try {
    let id = localStorage.getItem(KEY);
    if (!id || !/^[A-Za-z0-9_-]{6,64}$/.test(id)) {
      id = (crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`).replace(/[^A-Za-z0-9_-]/g, "");
      localStorage.setItem(KEY, id);
    }
    return id;
  } catch {
    const w = window as unknown as { __vtClientId?: string };
    return (w.__vtClientId ??= `tmp${Math.random().toString(36).slice(2, 14)}`);
  }
}

export function savedGuestName(): string {
  try {
    return localStorage.getItem("vt_live_name") ?? "";
  } catch {
    return "";
  }
}
export function saveGuestName(n: string) {
  try {
    localStorage.setItem("vt_live_name", n);
  } catch {}
}

/* -------------------------------------------- state -------------------------------------------- */

export type Toast = { id: number; text: string; tone: "plain" | "teal" | "gold" };
export type Floater = { id: number; pid: string; e: string; at: number };
export type MyRing = { id: string; key: string; slug: string; status: "pending" | "admitted" | "declined" | "expired" | "cancelled"; expiresAt: string };
export type SpaceState = {
  token: string;
  me: Participant;
  room: JoinResult["room"];
  access: LiveAccess;
  media: LiveMediaPolicy;
  canManage: boolean;
  roster: Participant[];
  chat: ChatMsg[];
  ice: RTCIceServerLike[];
  /** pid -> typing until (ms) */
  typing: Record<string, number>;
  /** set when the host removed you / ended the meeting */
  ended: null | { reason: "kick" | "block" | "ended" | "lost"; by?: string };
};
export type Answered = { id: string; status: string; by?: string; name?: string; roomSlug: string; at: number };

type State = {
  /** owner pop-up: pending rings for rooms I manage */
  rings: RingInfo[];
  answered: Answered[];
  managed: { slug: string; name: string }[];
  myRing: MyRing | null;
  space: SpaceState | null;
  toasts: Toast[];
  floaters: Floater[];
  connected: boolean;
};

let state: State = { rings: [], answered: [], managed: [], myRing: null, space: null, toasts: [], floaters: [], connected: false };
const listeners = new Set<() => void>();
function set(patch: Partial<State>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}
function setSpace(patch: Partial<SpaceState>) {
  if (state.space) set({ space: { ...state.space, ...patch } });
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
export const getLive = () => state;
export function useLive(): State {
  return useSyncExternalStore(subscribe, getLive, getLive);
}
export const subscribeLive = subscribe;

/* ------------------------------------------- raw events ------------------------------------------- */

type EvtCb = (e: LiveEvent) => void;
const evtListeners = new Set<EvtCb>();
/** Low-level tap on every stream event (the RTC mesh uses it for live.signal). */
export function onLiveEvent(cb: EvtCb) {
  evtListeners.add(cb);
  return () => void evtListeners.delete(cb);
}

/* ------------------------------------------- remotes (poses) ------------------------------------------- */

export type Remote = { pid: string; x: number; z: number; r: number; tx: number; tz: number; tr: number; anim: string; seen: boolean; at: number };
/** pid -> eased pose. Mutated in place (no allocations per frame). */
export const remotes = new Map<string, Remote>();
const local = { x: 0, z: 0, r: 0, a: "", sentX: NaN, sentZ: NaN, sentR: NaN, sentA: "", lastSend: 0, timer: 0 as unknown as ReturnType<typeof setTimeout> | 0 };

/** Called by the space's frame loop: ease every remote towards its last pose (frame-rate independent). */
export function stepRemotes(dt: number) {
  const k = 1 - Math.exp(-Math.min(0.1, Math.max(0, dt)) * 9);
  for (const r of remotes.values()) {
    r.x += (r.tx - r.x) * k;
    r.z += (r.tz - r.z) * k;
    let d = r.tr - r.r;
    if (d > Math.PI) d -= Math.PI * 2;
    else if (d < -Math.PI) d += Math.PI * 2;
    r.r += d * k;
  }
}

/** The local avatar moved (call every frame if you like: sends ~5 Hz, only when it changed). */
export function setLocalPose(x: number, z: number, r = 0, anim = "") {
  local.x = x;
  local.z = z;
  local.r = r;
  local.a = anim;
  if (!state.space || local.timer) return;
  const wait = Math.max(0, 1000 / POSE_HZ - (performance.now() - local.lastSend));
  local.timer = setTimeout(flushPose, wait);
}
export function getLocalPose() {
  return local;
}
function flushPose() {
  local.timer = 0;
  const sp = state.space;
  if (!sp) return;
  const moved = Math.abs(local.x - local.sentX) > 0.02 || Math.abs(local.z - local.sentZ) > 0.02 || Math.abs(local.r - local.sentR) > 0.03 || local.a !== local.sentA;
  if (!moved) return;
  local.sentX = local.x;
  local.sentZ = local.z;
  local.sentR = local.r;
  local.sentA = local.a;
  local.lastSend = performance.now();
  void liveApi("pose", { token: sp.token, x: local.x, z: local.z, r: local.r, a: local.a }).catch(() => {});
}

/** Where someone stands before their first pose arrives: a deterministic spot near the entrance (z+). */
export function spawnOf(pid: string): { x: number; z: number } {
  let h = 0;
  for (let i = 0; i < pid.length; i++) h = (h * 31 + pid.charCodeAt(i)) | 0;
  const u = ((h >>> 0) % 1000) / 1000;
  const v = ((h >>> 10) % 1000) / 1000;
  return { x: (u - 0.5) * 8, z: 3 + v * 3 };
}
function placeAtSpawn(pid: string) {
  if (remotes.has(pid)) return;
  const s = spawnOf(pid);
  remotes.set(pid, { pid, x: s.x, z: s.z, r: Math.PI, tx: s.x, tz: s.z, tr: Math.PI, anim: "", seen: false, at: performance.now() });
}
/** Someone new arrived: send them where I stand (poses are only sent on movement otherwise). */
function resendPose() {
  local.sentX = NaN;
  if (Number.isFinite(local.x)) setLocalPose(local.x, local.z, local.r, local.a);
}

function upsertRemote(pid: string, x: number, z: number, r: number, a: string) {
  let m = remotes.get(pid);
  if (!m) {
    m = { pid, x, z, r, tx: x, tz: z, tr: r, anim: a, seen: true, at: performance.now() };
    remotes.set(pid, m);
  } else {
    if (!m.seen) {
      m.x = x;
      m.z = z;
      m.r = r;
    }
    m.tx = x;
    m.tz = z;
    m.tr = r;
    m.anim = a;
    m.seen = true;
    m.at = performance.now();
  }
}

/* -------------------------------------------- toasts / floaters -------------------------------------------- */

let seq = 1;
export function toast(text: string, tone: Toast["tone"] = "plain", ms = 3800) {
  const id = seq++;
  set({ toasts: [...state.toasts.slice(-3), { id, text, tone }] });
  setTimeout(() => set({ toasts: state.toasts.filter((t) => t.id !== id) }), ms);
}
function floater(pid: string, e: string) {
  const id = seq++;
  set({ floaters: [...state.floaters.slice(-12), { id, pid, e, at: Date.now() }] });
  setTimeout(() => set({ floaters: state.floaters.filter((f) => f.id !== id) }), 2600);
}

/* ------------------------------------------------ stream ------------------------------------------------ */

let es: EventSource | null = null;
let esUrl = "";
let lastId = 0;
let wantsInbox = false;
let retryTimer: ReturnType<typeof setTimeout> | null = null;

function streamUrl(): string {
  const q = new URLSearchParams();
  if (state.space) q.set("t", state.space.token);
  if (state.myRing && state.myRing.status === "pending") q.set("ring", `${state.myRing.id}.${state.myRing.key}`);
  if (!q.size && !wantsInbox) return "";
  if (lastId) q.set("since", String(lastId));
  return `/api/live/stream?${q}`;
}

/** (Re)open the single EventSource when the audience changes (join/leave, ring, inbox). */
function connect() {
  if (typeof window === "undefined" || typeof EventSource === "undefined") return;
  const url = streamUrl();
  const base = url.replace(/([?&])since=\d+/, "$1");
  if (es && base === esUrl.replace(/([?&])since=\d+/, "$1")) return;
  es?.close();
  es = null;
  esUrl = url;
  if (!url) {
    set({ connected: false });
    return;
  }
  const src = new EventSource(url);
  es = src;
  src.addEventListener("live", (m) => {
    const me = m as MessageEvent;
    if (me.lastEventId) lastId = Math.max(lastId, Number(me.lastEventId) || 0);
    try {
      handle(JSON.parse(me.data) as LiveEvent);
    } catch (err) {
      console.warn("[live] bad event", err);
    }
  });
  src.addEventListener("ready", () => set({ connected: true }));
  src.onerror = () => {
    set({ connected: false });
    if (src.readyState === EventSource.CLOSED && es === src) {
      // 401 (token gone: kicked, ended, server restarted) or 204 (nothing to listen to)
      es = null;
      esUrl = "";
      if (retryTimer) clearTimeout(retryTimer);
      retryTimer = setTimeout(() => void recover(), 1500);
    }
  };
}

/** The stream refused us: rejoin the space once if we still want to be inside, else drop it. */
async function recover() {
  retryTimer = null;
  const sp = state.space;
  if (sp && !sp.ended) {
    try {
      await liveApi("beat", { token: sp.token });
      connect();
    } catch (e) {
      if (e instanceof LiveHttpError && e.status === 401) {
        try {
          await rejoin();
        } catch {
          setSpace({ ended: { reason: "lost" } });
        }
      } else retryTimer = setTimeout(() => void recover(), 4000);
    }
    return;
  }
  if (state.myRing?.status === "pending") connect();
}

/** Owner / co-owner pop-up: listen for rings of the rooms I manage (call once per page, e.g. from <LiveInbox>). */
export async function startInbox(): Promise<void> {
  try {
    const me = await liveApi<{ user: unknown; rooms: { slug: string; name: string }[]; rings: RingInfo[] }>("me");
    if (!me.user || !me.rooms.length) return;
    wantsInbox = true;
    set({ managed: me.rooms.map((r) => ({ slug: r.slug, name: r.name })), rings: me.rings });
    connect();
  } catch {}
}

/* ------------------------------------------------ handlers ------------------------------------------------ */

function nameOf(pid: string): string {
  return state.space?.roster.find((p) => p.pid === pid)?.name ?? "Someone";
}

function handle(e: LiveEvent) {
  const p = e.payload;
  const sp = state.space;
  switch (e.type) {
    case "live.ring": {
      const r = p.ring as RingInfo;
      if (!state.rings.some((x) => x.id === r.id) && Date.parse(r.expiresAt) > Date.now()) {
        set({ rings: [r, ...state.rings].slice(0, 8) });
        bell();
        notifyDesktop(r);
      }
      break;
    }
    case "live.ring_answer": {
      const id = String(p.id);
      if (state.rings.some((r) => r.id === id)) {
        set({ rings: state.rings.filter((r) => r.id !== id), answered: [{ id, status: String(p.status), by: p.by as string, name: p.name as string, roomSlug: String(p.roomSlug), at: Date.now() }, ...state.answered].slice(0, 4) });
        setTimeout(() => set({ answered: state.answered.filter((a) => a.id !== id) }), 4000);
      }
      if (state.myRing && state.myRing.id === id) set({ myRing: { ...state.myRing, status: p.status as MyRing["status"] } });
      break;
    }
    case "live.coowners":
      void startInbox();
      break;
  }
  if (sp) {
    switch (e.type) {
      case "live.join": {
        const np = p.p as Participant;
        if (!sp.roster.some((x) => x.pid === np.pid)) {
          setSpace({ roster: [...sp.roster, np] });
          if (np.pid !== sp.me.pid) {
            placeAtSpawn(np.pid);
            resendPose();
            toast(`${np.name} joined`, "teal");
          }
        }
        break;
      }
      case "live.leave": {
        const pid = String(p.pid);
        if (pid === sp.me.pid) {
          if (rejoining) break;
          if (p.reason === "timeout") void rejoin().catch(() => setSpace({ ended: { reason: "lost" } }));
          else if (p.reason === "replaced") endLocal("lost");
          break;
        }
        const who = sp.roster.find((x) => x.pid === pid);
        if (who) {
          setSpace({ roster: sp.roster.filter((x) => x.pid !== pid) });
          remotes.delete(pid);
          if (p.reason !== "replaced") toast(`${who.name} left`);
        }
        break;
      }
      case "live.pose": {
        const pid = String(p.pid);
        if (pid !== sp.me.pid) upsertRemote(pid, Number(p.x) || 0, Number(p.z) || 0, Number(p.r) || 0, typeof p.a === "string" ? p.a : "");
        break;
      }
      case "live.media": {
        const pid = String(p.pid);
        setSpace({ roster: sp.roster.map((x) => (x.pid === pid ? { ...x, media: p.media as LiveMedia } : x)) });
        break;
      }
      case "live.chat": {
        const msg = p.msg as ChatMsg;
        if (!sp.chat.some((m) => m.id === msg.id)) {
          const typingNext = { ...sp.typing };
          delete typingNext[msg.pid];
          setSpace({ chat: [...sp.chat, msg].slice(-200), typing: typingNext });
        }
        break;
      }
      case "live.chat_del":
        setSpace({ chat: sp.chat.filter((m) => m.id !== p.id) });
        break;
      case "live.typing": {
        const pid = String(p.pid);
        if (pid !== sp.me.pid) {
          setSpace({ typing: { ...sp.typing, [pid]: Date.now() + 3500 } });
          setTimeout(() => {
            const s2 = state.space;
            if (s2 && (s2.typing[pid] ?? 0) <= Date.now()) {
              const t2 = { ...s2.typing };
              delete t2[pid];
              setSpace({ typing: t2 });
            }
          }, 3600);
        }
        break;
      }
      case "live.react":
        floater(String(p.pid), String(p.e));
        break;
      case "live.settings":
        if (p.access) setSpace({ access: p.access as LiveAccess, media: (p.media as LiveMediaPolicy) ?? sp.media });
        if (p.by && p.access !== sp.access) toast(`${p.by} set the space to ${String(p.access).toUpperCase()}`, "gold");
        break;
      case "live.kicked":
        if (p.pid === sp.me.pid) endLocal(p.reason === "block" ? "block" : "kick");
        break;
      case "live.ended":
        if (p.keep !== sp.me.pid) endLocal("ended", p.by as string);
        else toast("Meeting ended for everyone else", "gold");
        break;
    }
  }
  evtListeners.forEach((cb) => cb(e));
}

/* ------------------------------------------------ doorbell ------------------------------------------------ */

export async function ringBell(slug: string, name: string): Promise<MyRing> {
  const r = await liveApi<{ id: string; key: string; expiresAt: string }>("ring", { room: slug, clientId: clientId(), name });
  const mine: MyRing = { id: r.id, key: r.key, slug, status: "pending", expiresAt: r.expiresAt };
  set({ myRing: mine });
  connect();
  pollRing(mine);
  return mine;
}

/** Fallback when SSE is buffered by a proxy: poll the ring every 3 s until answered or expired. */
function pollRing(r: MyRing) {
  const tick = async () => {
    const cur = state.myRing;
    if (!cur || cur.id !== r.id || cur.status !== "pending") return;
    try {
      const s = await liveApi<{ status: MyRing["status"] }>("ring", undefined, { id: r.id, key: r.key });
      const now = state.myRing;
      if (now && now.id === r.id && now.status === "pending" && s.status !== "pending") set({ myRing: { ...now, status: s.status } });
    } catch {}
    if (state.myRing?.id === r.id && state.myRing.status === "pending") {
      if (Date.parse(r.expiresAt) < Date.now()) set({ myRing: { ...state.myRing, status: "expired" } });
      else setTimeout(tick, 3000);
    }
  };
  setTimeout(tick, 3000);
}

export async function cancelRing() {
  const r = state.myRing;
  set({ myRing: null });
  connect();
  if (r && r.status === "pending") await liveApi("unring", { id: r.id, key: r.key }).catch(() => {});
}
export function clearRing() {
  set({ myRing: null });
  connect();
}

export async function answerRing(id: string, admit: boolean) {
  set({ rings: state.rings.filter((r) => r.id !== id) });
  try {
    await liveApi("answer", { id, admit });
  } catch (e) {
    toast(e instanceof Error ? e.message : "Could not answer", "gold");
  }
}

export async function fetchDoor(slug: string): Promise<DoorState> {
  return liveApi<DoorState>("door", undefined, { room: slug, clientId: clientId() });
}

/* ------------------------------------------------ space ------------------------------------------------ */

let beatTimer: ReturnType<typeof setInterval> | null = null;
let joinArgs: { slug: string; name: string } | null = null;

export async function joinSpace(slug: string, name: string): Promise<SpaceState> {
  const r = await liveApi<JoinResult>("join", { room: slug, clientId: clientId(), name });
  joinArgs = { slug, name };
  remotes.clear();
  lastId = r.cursor;
  const sp: SpaceState = { token: r.token, me: r.me, room: r.room, access: r.access, media: r.media, canManage: r.canManage, roster: r.roster, chat: r.chat, ice: r.ice, typing: {}, ended: null };
  for (const p of r.roster) if (p.pid !== r.me.pid) placeAtSpawn(p.pid);
  set({ space: sp, myRing: null });
  connect();
  if (beatTimer) clearInterval(beatTimer);
  beatTimer = setInterval(() => {
    const s = state.space;
    if (s && !s.ended) void liveApi("beat", { token: s.token }).catch((e) => e instanceof LiveHttpError && e.status === 401 && void recover());
  }, BEAT_MS);
  resendPose();
  return sp;
}

let rejoining = false;
async function rejoin() {
  if (!joinArgs || rejoining) throw new Error("not joined");
  rejoining = true;
  try {
    const prev = state.space;
    const sp = await joinSpace(joinArgs.slug, joinArgs.name);
    if (prev?.chat.length) setSpace({ chat: mergeChat(prev.chat, sp.chat) });
  } finally {
    setTimeout(() => (rejoining = false), 1500);
  }
}
function mergeChat(a: ChatMsg[], b: ChatMsg[]) {
  const seen = new Set(b.map((m) => m.id));
  return [...a.filter((m) => !seen.has(m.id)), ...b].sort((x, y) => x.createdAt.localeCompare(y.createdAt)).slice(-200);
}

function endLocal(reason: "kick" | "block" | "ended" | "lost", by?: string) {
  if (beatTimer) clearInterval(beatTimer);
  beatTimer = null;
  remotes.clear();
  setSpace({ ended: { reason, by } });
  joinArgs = null;
  // keep the space object (UI shows the notice); drop the stream audience
  const sp = state.space;
  if (sp) set({ space: { ...sp, token: "" } });
  es?.close();
  es = null;
  esUrl = "";
  if (wantsInbox) connect();
}

export async function leaveSpace() {
  const sp = state.space;
  if (beatTimer) clearInterval(beatTimer);
  beatTimer = null;
  joinArgs = null;
  remotes.clear();
  set({ space: null });
  connect();
  if (sp?.token) {
    const body = JSON.stringify({ token: sp.token });
    if (!navigator.sendBeacon?.("/api/live/leave", new Blob([body], { type: "application/json" }))) await liveApi("leave", { token: sp.token }).catch(() => {});
  }
}

/** pagehide: leave without waiting (sendBeacon). `window.__vtLive` = read-only debug/e2e handle. */
if (typeof window !== "undefined") {
  (window as unknown as { __vtLive?: unknown }).__vtLive = { getLive, remotes };
  window.addEventListener("pagehide", () => {
    const sp = state.space;
    if (sp?.token) navigator.sendBeacon?.("/api/live/leave", new Blob([JSON.stringify({ token: sp.token })], { type: "application/json" }));
  });
}

let lastTyping = 0;
export function sendTyping() {
  const sp = state.space;
  if (!sp?.token || Date.now() - lastTyping < 2500) return;
  lastTyping = Date.now();
  void liveApi("typing", { token: sp.token }).catch(() => {});
}
export async function sendChat(text: string) {
  const sp = state.space;
  if (!sp?.token) return;
  lastTyping = 0;
  const r = await liveApi<{ message: ChatMsg }>("chat", { token: sp.token, text });
  const s2 = state.space;
  if (s2 && !s2.chat.some((m) => m.id === r.message.id)) setSpace({ chat: [...s2.chat, r.message] });
}
export async function sendReaction(e: string) {
  const sp = state.space;
  if (!sp?.token) return;
  floater(sp.me.pid, e);
  await liveApi("react", { token: sp.token, e }).catch((err) => toast(err.message));
}
export async function manage(action: string, extra: Record<string, unknown> = {}) {
  const sp = state.space;
  const slug = sp?.room.slug ?? (extra.room as string);
  return liveApi<Record<string, unknown>>("manage", { room: slug, action, token: sp?.token, ...extra });
}
export function patchMe(media: LiveMedia) {
  const sp = state.space;
  if (!sp) return;
  setSpace({ me: { ...sp.me, media }, roster: sp.roster.map((x) => (x.pid === sp.me.pid ? { ...x, media } : x)) });
}

/* ------------------------------------------------ bell + desktop alert ------------------------------------------------ */

let actx: AudioContext | null = null;
/** A soft two-tone ding-dong (WebAudio, nothing to license). Uses the site's sound engine when it is ON. */
export function bell() {
  void import("@/features/holo/ui/sound")
    .then(({ holoSound }) => {
      if (holoSound.isOn()) {
        holoSound.play("chime");
        return;
      }
      ding();
    })
    .catch(ding);
}
function ding() {
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    actx ??= new AC();
    if (actx.state === "suspended") void actx.resume();
    const t0 = actx.currentTime + 0.01;
    const out = actx.createGain();
    out.gain.value = 0.16;
    out.connect(actx.destination);
    for (const [f, at] of [
      [988, 0],
      [784, 0.32],
    ] as const) {
      for (const [mul, g] of [
        [1, 1],
        [2.01, 0.25],
        [3.02, 0.08],
      ] as const) {
        const o = actx.createOscillator();
        const v = actx.createGain();
        o.type = "sine";
        o.frequency.value = f * mul;
        v.gain.setValueAtTime(0, t0 + at);
        v.gain.linearRampToValueAtTime(g, t0 + at + 0.012);
        v.gain.exponentialRampToValueAtTime(0.0005, t0 + at + 1.3);
        o.connect(v).connect(out);
        o.start(t0 + at);
        o.stop(t0 + at + 1.4);
      }
    }
  } catch {}
}

function notifyDesktop(r: RingInfo) {
  try {
    if (typeof Notification === "undefined" || Notification.permission !== "granted" || document.visibilityState === "visible") return;
    const n = new Notification(`${r.name} is at the door`, { body: `${r.roomName} · open Vibe Tribe to let them in`, tag: `vt-ring-${r.id}`, silent: false });
    n.onclick = () => {
      window.focus();
      n.close();
    };
  } catch {}
}
