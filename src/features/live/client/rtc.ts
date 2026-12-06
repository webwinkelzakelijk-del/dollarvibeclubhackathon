"use client";
/**
 * R-3 voice / video / screen share: a WebRTC MESH between the people in a brand space who joined audio/video
 * (max MEDIA_CAP, enforced by the server). Plain RTCPeerConnection with the "perfect negotiation" pattern;
 * signalling rides the live SSE stream (live.signal, addressed to one pid) + POST /api/live/signal.
 * No extra server, STUN from public servers, TURN optional via env (LIVE_TURN_URLS / _USERNAME / _CREDENTIAL).
 *
 * Privacy: nothing starts without a click. Joining media asks for nothing; the mic and camera are OFF until the
 * person turns them on (the browser's own permission prompt then appears). Nothing is recorded, ever: media goes
 * peer-to-peer and never touches our server. Remote audio only plays after the local person joined media.
 */
import { useSyncExternalStore } from "react";
import type { LiveEvent, LiveMedia, Participant } from "../shared";
import { getLive, getLocalPose, liveApi, onLiveEvent, patchMe, remotes, subscribeLive, toast } from "./store";

type Peer = {
  pid: string;
  pc: RTCPeerConnection;
  polite: boolean;
  makingOffer: boolean;
  ignoreOffer: boolean;
  pending: RTCIceCandidateInit[];
  chain: Promise<void>;
  streams: Map<string, MediaStream>;
  senders: Map<string, RTCRtpSender>;
  state: RTCPeerConnectionState;
};

export type MeshState = {
  /** I joined audio/video (consent given) */
  on: boolean;
  joining: boolean;
  mic: boolean;
  micMuted: boolean;
  cam: boolean;
  screen: boolean;
  ptt: boolean;
  talking: boolean;
  spatial: boolean;
  /** pids I muted / hid locally (personal block list) */
  blocked: string[];
  /** bumps when remote streams change */
  rev: number;
  error: string | null;
};

const BLOCK_KEY = "vt_live_blocked";
function loadBlocked(): string[] {
  try {
    return JSON.parse(localStorage.getItem(BLOCK_KEY) ?? "[]").filter((x: unknown) => typeof x === "string").slice(0, 200);
  } catch {
    return [];
  }
}

class Mesh {
  s: MeshState = { on: false, joining: false, mic: false, micMuted: false, cam: false, screen: false, ptt: false, talking: false, spatial: true, blocked: [], rev: 0, error: null };
  private listeners = new Set<() => void>();
  private peers = new Map<string, Peer>();
  private camStream: MediaStream | null = null;
  private screenStream: MediaStream | null = null;
  private micTrack: MediaStreamTrack | null = null;
  private camTrack: MediaStreamTrack | null = null;
  private screenTrack: MediaStreamTrack | null = null;
  private audioEls = new Map<string, HTMLAudioElement>();
  private meetingEl: HTMLVideoElement | null = null;
  private meetingListeners = new Set<(v: HTMLVideoElement | null, info: { pid: string; name: string } | null) => void>();
  private meetingKey = "";
  private volTimer: ReturnType<typeof setInterval> | null = null;
  private started = false;

  init() {
    if (this.started || typeof window === "undefined") return;
    this.started = true;
    this.s = { ...this.s, blocked: loadBlocked() };
    onLiveEvent((e) => this.onEvent(e));
    subscribeLive(() => this.reconcile());
    window.addEventListener("keydown", this.onKey);
    window.addEventListener("keyup", this.onKey);
    window.addEventListener("blur", () => this.setTalking(false));
  }

  subscribe = (l: () => void) => {
    this.listeners.add(l);
    return () => void this.listeners.delete(l);
  };
  get = () => this.s;
  private set(p: Partial<MeshState>) {
    this.s = { ...this.s, ...p };
    this.listeners.forEach((l) => l());
  }
  private bump() {
    this.set({ rev: this.s.rev + 1 });
    this.updateMeeting();
  }

  /* ------------------------------------------- consent + devices ------------------------------------------- */

  /** "Join audio & video" (explicit consent). Nothing is captured yet. */
  async join() {
    const sp = getLive().space;
    if (!sp?.token || this.s.on || this.s.joining) return;
    if (typeof RTCPeerConnection === "undefined") {
      this.set({ error: "This browser cannot do audio/video calls." });
      return;
    }
    this.set({ joining: true, error: null });
    try {
      await this.publish(true);
      this.set({ on: true, joining: false });
      this.startVolumes();
      this.reconcile();
    } catch (e) {
      this.set({ joining: false, error: e instanceof Error ? e.message : "Could not join audio/video" });
    }
  }

  async leave() {
    this.stopTrack("mic");
    this.stopTrack("cam");
    this.stopTrack("screen");
    for (const pid of [...this.peers.keys()]) this.closePeer(pid);
    for (const el of this.audioEls.values()) el.remove();
    this.audioEls.clear();
    if (this.volTimer) clearInterval(this.volTimer);
    this.volTimer = null;
    const was = this.s.on;
    this.set({ on: false, mic: false, cam: false, screen: false, talking: false, micMuted: false });
    this.bump();
    if (was && getLive().space?.token) await this.publish(false).catch(() => {});
  }

  async toggleMic() {
    if (!this.s.on) return;
    if (!this.micTrack) {
      try {
        const st = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false });
        const t = st.getAudioTracks()[0];
        if (!t) return;
        this.micTrack = t;
        this.ensureCamStream().addTrack(t);
        t.enabled = !this.s.ptt;
        this.addTrackAll(t, this.camStream!);
        this.set({ mic: true, micMuted: false, error: null });
        await this.publish(true);
      } catch (e) {
        this.set({ error: deviceError(e, "microphone") });
      }
      return;
    }
    // mute / unmute (no renegotiation)
    const muted = !this.s.micMuted;
    if (!this.s.ptt) this.micTrack.enabled = !muted;
    this.set({ micMuted: muted });
    await this.publish(true);
  }

  async toggleCam() {
    if (!this.s.on) return;
    if (this.camTrack) {
      // camera OFF really stops the device (the light goes out)
      this.stopTrack("cam");
      await this.publish(true);
      return;
    }
    try {
      const st = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 360 }, frameRate: { ideal: 24, max: 30 } }, audio: false });
      const t = st.getVideoTracks()[0];
      if (!t) return;
      this.camTrack = t;
      this.ensureCamStream().addTrack(t);
      this.addTrackAll(t, this.camStream!);
      this.set({ cam: true, error: null });
      this.bump();
      await this.publish(true);
    } catch (e) {
      this.set({ error: deviceError(e, "camera") });
    }
  }

  async toggleScreen() {
    if (!this.s.on) return;
    if (this.screenTrack) {
      this.stopTrack("screen");
      await this.publish(true);
      return;
    }
    try {
      const st = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: 15, max: 30 } }, audio: false });
      const t = st.getVideoTracks()[0];
      if (!t) return;
      try {
        t.contentHint = "detail";
      } catch {}
      t.addEventListener("ended", () => {
        if (this.screenTrack === t) {
          this.stopTrack("screen");
          void this.publish(true).catch(() => {});
        }
      });
      this.screenTrack = t;
      this.screenStream = new MediaStream([t]);
      this.addTrackAll(t, this.screenStream);
      this.set({ screen: true, error: null });
      this.bump();
      await this.publish(true);
    } catch (e) {
      if ((e as DOMException)?.name !== "NotAllowedError") this.set({ error: deviceError(e, "screen") });
    }
  }

  /** Push-to-talk: the mic only sends while Space (or the PTT button) is held. */
  setPtt(on: boolean) {
    this.set({ ptt: on, talking: false });
    if (this.micTrack) this.micTrack.enabled = on ? false : !this.s.micMuted;
    void this.publish(true).catch(() => {});
  }
  setTalking(down: boolean) {
    if (!this.s.ptt || this.s.talking === down) return;
    this.set({ talking: down });
    if (this.micTrack) this.micTrack.enabled = down;
    void this.publish(true).catch(() => {});
  }
  private onKey = (e: KeyboardEvent) => {
    if (!this.s.ptt || e.code !== "Space" || e.repeat) return;
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
    e.preventDefault();
    this.setTalking(e.type === "keydown");
  };

  setSpatial(on: boolean) {
    this.set({ spatial: on });
  }

  /** Personal block list: hide their chat + video, mute their audio (this browser only). */
  toggleBlock(pid: string) {
    const blocked = this.s.blocked.includes(pid) ? this.s.blocked.filter((x) => x !== pid) : [...this.s.blocked, pid];
    try {
      localStorage.setItem(BLOCK_KEY, JSON.stringify(blocked.slice(-200)));
    } catch {}
    this.set({ blocked });
    const a = this.audioEls.get(pid);
    if (a) a.muted = blocked.includes(pid);
    this.bump();
  }

  private ensureCamStream() {
    return (this.camStream ??= new MediaStream());
  }

  private stopTrack(kind: "mic" | "cam" | "screen") {
    const t = kind === "mic" ? this.micTrack : kind === "cam" ? this.camTrack : this.screenTrack;
    if (!t) return;
    t.stop();
    for (const p of this.peers.values()) {
      const snd = p.senders.get(t.id);
      if (snd) {
        try {
          p.pc.removeTrack(snd);
        } catch {}
        p.senders.delete(t.id);
      }
    }
    if (kind === "mic") {
      this.camStream?.removeTrack(t);
      this.micTrack = null;
      this.set({ mic: false, micMuted: false });
    } else if (kind === "cam") {
      this.camStream?.removeTrack(t);
      this.camTrack = null;
      this.set({ cam: false });
    } else {
      this.screenTrack = null;
      this.screenStream = null;
      this.set({ screen: false });
    }
    this.bump();
  }

  private media(on: boolean): LiveMedia {
    const micLive = !!this.micTrack && (this.s.ptt ? this.s.talking : !this.s.micMuted);
    return {
      on,
      mic: on && micLive,
      cam: on && !!this.camTrack,
      screen: on && !!this.screenTrack,
      camStream: this.camStream?.id,
      screenStream: this.screenStream?.id,
    };
  }
  private async publish(on: boolean) {
    const sp = getLive().space;
    if (!sp?.token) return;
    const m = this.media(on);
    patchMe(m);
    const r = await liveApi<{ media: LiveMedia }>("media", { token: sp.token, ...m });
    return r.media;
  }

  /* ------------------------------------------------- peers ------------------------------------------------- */

  private reconcile() {
    const sp = getLive().space;
    if (!sp || !sp.token || sp.ended) {
      if (this.s.on) void this.leave();
      return;
    }
    if (!this.s.on) return;
    const want = new Set(sp.roster.filter((p) => p.pid !== sp.me.pid && p.media?.on).map((p) => p.pid));
    for (const pid of want) if (!this.peers.has(pid)) this.makePeer(pid);
    for (const pid of [...this.peers.keys()]) if (!want.has(pid)) this.closePeer(pid);
  }

  private makePeer(pid: string): Peer {
    const sp = getLive().space!;
    const pc = new RTCPeerConnection({ iceServers: sp.ice as RTCIceServer[] });
    const peer: Peer = { pid, pc, polite: sp.me.pid < pid, makingOffer: false, ignoreOffer: false, pending: [], chain: Promise.resolve(), streams: new Map(), senders: new Map(), state: "new" };
    this.peers.set(pid, peer);
    pc.onnegotiationneeded = async () => {
      try {
        peer.makingOffer = true;
        await pc.setLocalDescription();
        this.send(pid, { description: pc.localDescription?.toJSON() });
      } catch (e) {
        console.warn("[live] offer failed", e);
      } finally {
        peer.makingOffer = false;
      }
    };
    pc.onicecandidate = ({ candidate }) => {
      if (candidate) this.send(pid, { candidate: candidate.toJSON() });
    };
    pc.ontrack = (e) => {
      const st = e.streams[0] ?? new MediaStream([e.track]);
      if (!peer.streams.has(st.id)) {
        peer.streams.set(st.id, st);
        st.addEventListener("removetrack", () => {
          if (!st.getTracks().length) peer.streams.delete(st.id);
          this.syncAudio(pid);
          this.bump();
        });
      }
      e.track.addEventListener("unmute", () => this.bump());
      e.track.addEventListener("ended", () => this.bump());
      this.syncAudio(pid);
      this.bump();
    };
    pc.onconnectionstatechange = () => {
      peer.state = pc.connectionState;
      if (pc.connectionState === "failed") {
        try {
          pc.restartIce();
        } catch {}
      }
      this.bump();
    };
    // send what we already capture
    if (this.micTrack && this.camStream) this.addTrack(peer, this.micTrack, this.camStream);
    if (this.camTrack && this.camStream) this.addTrack(peer, this.camTrack, this.camStream);
    if (this.screenTrack && this.screenStream) this.addTrack(peer, this.screenTrack, this.screenStream);
    return peer;
  }

  private addTrack(p: Peer, t: MediaStreamTrack, s: MediaStream) {
    if (p.senders.has(t.id)) return;
    try {
      p.senders.set(t.id, p.pc.addTrack(t, s));
    } catch (e) {
      console.warn("[live] addTrack", e);
    }
  }
  private addTrackAll(t: MediaStreamTrack, s: MediaStream) {
    for (const p of this.peers.values()) this.addTrack(p, t, s);
  }

  private closePeer(pid: string) {
    const p = this.peers.get(pid);
    if (!p) return;
    this.peers.delete(pid);
    try {
      p.pc.close();
    } catch {}
    const a = this.audioEls.get(pid);
    if (a) {
      a.srcObject = null;
      a.remove();
      this.audioEls.delete(pid);
    }
    this.bump();
  }

  private send(to: string, data: Record<string, unknown>) {
    const sp = getLive().space;
    if (!sp?.token) return;
    void liveApi("signal", { token: sp.token, to, data }).catch((e) => console.warn("[live] signal", e?.message));
  }

  private onEvent(e: LiveEvent) {
    if (e.type !== "live.signal" || !this.s.on) return;
    const from = String(e.payload.from);
    const data = e.payload.data as { description?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit };
    const sp = getLive().space;
    if (!sp || from === sp.me.pid) return;
    const peer = this.peers.get(from) ?? this.makePeer(from);
    // strictly in order per peer
    peer.chain = peer.chain.then(() => this.onSignal(peer, data)).catch((err) => console.warn("[live] signal handling", err));
  }

  private async onSignal(peer: Peer, data: { description?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit }) {
    const pc = peer.pc;
    if (data.description) {
      const d = data.description;
      const collision = d.type === "offer" && (peer.makingOffer || pc.signalingState !== "stable");
      peer.ignoreOffer = !peer.polite && collision;
      if (peer.ignoreOffer) return;
      await pc.setRemoteDescription(d);
      for (const c of peer.pending.splice(0)) await pc.addIceCandidate(c).catch(() => {});
      if (d.type === "offer") {
        await pc.setLocalDescription();
        this.send(peer.pid, { description: pc.localDescription?.toJSON() });
      }
    } else if (data.candidate) {
      if (!pc.remoteDescription) {
        peer.pending.push(data.candidate);
        return;
      }
      try {
        await pc.addIceCandidate(data.candidate);
      } catch (err) {
        if (!peer.ignoreOffer) console.warn("[live] candidate", err);
      }
    }
  }

  /* ------------------------------------------------ playback ------------------------------------------------ */

  private syncAudio(pid: string) {
    const p = this.peers.get(pid);
    const st = p ? [...p.streams.values()].find((s) => s.getAudioTracks().length) : undefined;
    let el = this.audioEls.get(pid);
    if (!st) {
      if (el) {
        el.srcObject = null;
        el.remove();
        this.audioEls.delete(pid);
      }
      return;
    }
    if (!el) {
      el = document.createElement("audio");
      el.autoplay = true;
      el.dataset.livePid = pid;
      el.style.display = "none";
      document.body.appendChild(el);
      this.audioEls.set(pid, el);
    }
    if (el.srcObject !== st) el.srcObject = st;
    el.muted = this.s.blocked.includes(pid);
    void el.play().catch(() => {});
  }

  /** Spatial-ish volume: quieter with distance from my avatar (when the space reports poses). 4 Hz. */
  private startVolumes() {
    if (this.volTimer) return;
    this.volTimer = setInterval(() => {
      const me = getLocalPose();
      for (const [pid, el] of this.audioEls) {
        let v = 1;
        const r = remotes.get(pid);
        if (this.s.spatial && r && Number.isFinite(me.x)) {
          const d = Math.hypot(r.x - me.x, r.z - me.z);
          v = Math.max(0.12, Math.min(1, 1.25 - d / 14));
        }
        if (Math.abs(el.volume - v) > 0.02) el.volume = v;
      }
    }, 250);
  }

  /* ------------------------------------------------ read API ------------------------------------------------ */

  /** Streams per participant, classified by the ids they announced (cam vs screen). */
  streamsOf(p: Participant): { cam: MediaStream | null; screen: MediaStream | null } {
    const sp = getLive().space;
    if (sp && p.pid === sp.me.pid) return { cam: this.camTrack ? this.camStream : null, screen: this.screenStream };
    const peer = this.peers.get(p.pid);
    if (!peer || this.s.blocked.includes(p.pid)) return { cam: null, screen: null };
    let cam: MediaStream | null = null;
    let screen: MediaStream | null = null;
    for (const st of peer.streams.values()) {
      const live = st.getVideoTracks().some((t) => t.readyState === "live");
      if (p.media?.screenStream && st.id === p.media.screenStream) screen = live && p.media.screen ? st : null;
      else if (live && p.media?.cam) cam = st;
    }
    return { cam, screen };
  }
  peerState(pid: string): RTCPeerConnectionState | null {
    return this.peers.get(pid)?.state ?? null;
  }

  /** The current screen share (latest presenter wins), for the 3D meeting screen and the big DOM tile. */
  presenter(): { pid: string; name: string; stream: MediaStream } | null {
    const sp = getLive().space;
    if (!sp) return null;
    const list = [...sp.roster].reverse();
    for (const p of list) {
      const s = this.streamsOf(p).screen;
      if (s) return { pid: p.pid, name: p.name, stream: s };
    }
    return null;
  }

  /**
   * R-1 video texture slot: a muted, inline <video> that always shows the current screen share (or nothing).
   *   const v = liveMeetingVideo(); const tex = new THREE.VideoTexture(v);   // + onMeetingChange to show/hide
   */
  meetingVideo(): HTMLVideoElement | null {
    if (typeof document === "undefined") return null;
    if (!this.meetingEl) {
      const v = document.createElement("video");
      v.muted = true;
      v.playsInline = true;
      v.autoplay = true;
      v.setAttribute("aria-hidden", "true");
      v.dataset.liveMeeting = "1";
      this.meetingEl = v;
      this.updateMeeting();
    }
    return this.meetingEl;
  }
  onMeetingChange(cb: (v: HTMLVideoElement | null, info: { pid: string; name: string } | null) => void) {
    this.meetingListeners.add(cb);
    return () => void this.meetingListeners.delete(cb);
  }
  private updateMeeting() {
    const pr = this.presenter();
    const key = pr ? `${pr.pid}:${pr.stream.id}` : "";
    if (key === this.meetingKey) return;
    this.meetingKey = key;
    if (this.meetingEl) {
      this.meetingEl.srcObject = pr?.stream ?? null;
      if (pr) void this.meetingEl.play().catch(() => {});
    }
    const info = pr ? { pid: pr.pid, name: pr.name } : null;
    this.meetingListeners.forEach((cb) => cb(pr ? this.meetingEl : null, info));
  }
}

function deviceError(e: unknown, what: string): string {
  const n = (e as DOMException)?.name;
  if (n === "NotAllowedError") return `Permission for the ${what} was denied. Allow it in the browser's address bar to use it.`;
  if (n === "NotFoundError") return `No ${what} found on this device.`;
  if (n === "NotReadableError") return `The ${what} is busy in another app.`;
  return `Could not start the ${what}.`;
}

export const mesh = new Mesh();
if (typeof window !== "undefined") mesh.init();

export function useMesh(): MeshState {
  return useSyncExternalStore(mesh.subscribe, mesh.get, mesh.get);
}

/** Small helper for leaving everything on unmount of the space. */
export function stopMedia() {
  void mesh.leave();
}
// toast re-export so UI code has one import site for notices
export { toast };
