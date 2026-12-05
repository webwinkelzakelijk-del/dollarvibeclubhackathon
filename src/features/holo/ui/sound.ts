"use client";
/**
 * HOLO UI sound — everything is synthesized with WebAudio (no samples, nothing to license).
 *
 *   import { holoSound, useHoloSound } from "@/features/holo/ui/sound";
 *   holoSound.play("click");            // no-op while sound is OFF
 *   const { on, toggle } = useHoloSound();
 *
 * OFF by default; the user's choice persists in localStorage ("holo:sound"). The AudioContext
 * is created lazily on the first user gesture that turns sound on (autoplay rules).
 * Hover sounds are throttled; nothing allocates per frame (all sounds are one-shot graphs).
 */
import { useSyncExternalStore, type PointerEvent as RPointerEvent } from "react";

export type HoloSfx =
  | "hover"
  | "click"
  | "whoosh"
  | "open"
  | "close"
  | "toast"
  | "tick"
  | "seek"
  | "chime"
  | "thump"
  | "whine"
  | "error";

const KEY = "holo:sound";

type Listener = () => void;

class HoloSoundEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private padBus: GainNode | null = null;
  private padNodes: AudioScheduledSourceNode[] = [];
  private noise: AudioBuffer | null = null;
  private listeners = new Set<Listener>();
  private enabled = false;
  private loaded = false;
  private lastHover = 0;
  private wantAmbient = false;
  private hiddenHandler: (() => void) | null = null;

  /** Current ON/OFF (reads persisted choice on first call in the browser). */
  isOn(): boolean {
    if (!this.loaded && typeof window !== "undefined") {
      this.loaded = true;
      try {
        this.enabled = window.localStorage.getItem(KEY) === "on";
      } catch {
        /* storage blocked */
      }
    }
    return this.enabled;
  }

  subscribe = (fn: Listener) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };

  /** Must be called from a user gesture the first time it turns sound on. */
  setOn(on: boolean) {
    this.isOn();
    this.enabled = on;
    try {
      window.localStorage.setItem(KEY, on ? "on" : "off");
    } catch {
      /* ignore */
    }
    if (on) {
      this.ensure();
      void this.ctx?.resume();
      if (this.master && this.ctx) this.master.gain.setTargetAtTime(0.9, this.ctx.currentTime, 0.05);
      if (this.wantAmbient) this.startPad();
    } else if (this.ctx && this.master) {
      this.master.gain.setTargetAtTime(0, this.ctx.currentTime, 0.04);
      this.stopPad();
    }
    this.listeners.forEach((l) => l());
  }

  toggle() {
    this.setOn(!this.isOn());
  }

  /** Ask for the ambient pad (plays only while sound is ON and the tab is visible). */
  ambient(on: boolean) {
    this.wantAmbient = on;
    if (on && this.isOn()) {
      this.ensure();
      this.startPad();
    } else this.stopPad();
  }

  /**
   * Resume a context the browser created suspended (call from any pointerdown when sound is ON
   * but the page was reloaded: the persisted ON needs one gesture before audio can start).
   */
  unlock() {
    if (!this.isOn()) return;
    this.ensure();
    if (this.ctx?.state === "suspended") void this.ctx.resume();
    if (this.wantAmbient) this.startPad();
  }

  play(name: HoloSfx, opts: { gain?: number; pitch?: number } = {}) {
    if (!this.isOn()) return;
    const ctx = this.ensure();
    if (!ctx || !this.sfxBus) return;
    if (ctx.state === "suspended") void ctx.resume();
    const t = ctx.currentTime + 0.005;
    const g = opts.gain ?? 1;
    const p = opts.pitch ?? 1;
    switch (name) {
      case "hover": {
        const now = performance.now();
        if (now - this.lastHover < 70) return;
        this.lastHover = now;
        this.blip(t, 2400 * p, 3200 * p, 0.035, 0.05 * g, "sine");
        break;
      }
      case "click":
        this.blip(t, 1400 * p, 700 * p, 0.06, 0.12 * g, "square", 2600);
        this.blip(t + 0.012, 3600 * p, 3600 * p, 0.02, 0.04 * g, "sine");
        break;
      case "tick":
        this.blip(t, 3000 * p, 2600 * p, 0.018, 0.05 * g, "square", 5000);
        break;
      case "open":
        this.blip(t, 520 * p, 1240 * p, 0.18, 0.08 * g, "triangle");
        this.blip(t + 0.06, 1240 * p, 1860 * p, 0.16, 0.05 * g, "sine");
        break;
      case "close":
        this.blip(t, 1240 * p, 480 * p, 0.16, 0.07 * g, "triangle");
        break;
      case "toast":
        this.blip(t, 988 * p, 988 * p, 0.12, 0.07 * g, "sine");
        this.blip(t + 0.09, 1480 * p, 1480 * p, 0.22, 0.07 * g, "sine");
        break;
      case "whoosh":
        this.noiseSweep(t, 0.9, 300 * p, 3200 * p, 0.16 * g);
        break;
      case "seek":
        // disk seek: a short filtered noise burst + a tiny click
        this.noiseSweep(t, 0.05, 1800, 2400, 0.06 * g, 8);
        this.blip(t, 180, 120, 0.03, 0.05 * g, "square", 900);
        break;
      case "chime":
        [784, 1175, 1568, 2349].forEach((f, i) => this.blip(t + i * 0.07, f * p, f * p, 0.9, 0.06 * g, "sine"));
        break;
      case "thump":
        // CRT power-on: low thump + degauss-ish buzz
        this.blip(t, 110, 38, 0.45, 0.35 * g, "sine");
        this.noiseSweep(t, 0.25, 120, 600, 0.12 * g, 2);
        break;
      case "whine":
        // flyback whine fading in then away
        this.blip(t, 15600, 15600, 1.6, 0.012 * g, "sine", 0, 0.25);
        break;
      case "error":
        this.blip(t, 220 * p, 180 * p, 0.14, 0.09 * g, "square", 1200);
        this.blip(t + 0.15, 196 * p, 150 * p, 0.2, 0.09 * g, "square", 1200);
        break;
    }
  }

  // ---------- internals ----------

  private ensure(): AudioContext | null {
    if (this.ctx) return this.ctx;
    if (typeof window === "undefined") return null;
    const AC: typeof AudioContext | undefined =
      window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    const ctx = new AC({ latencyHint: "interactive" });
    const master = ctx.createGain();
    master.gain.value = this.enabled ? 0.9 : 0;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.ratio.value = 4;
    master.connect(comp).connect(ctx.destination);
    const sfx = ctx.createGain();
    sfx.gain.value = 1;
    sfx.connect(master);
    const pad = ctx.createGain();
    pad.gain.value = 0;
    pad.connect(master);
    // 1 s of white noise, reused by every noise sound
    const buf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.ctx = ctx;
    this.master = master;
    this.sfxBus = sfx;
    this.padBus = pad;
    this.noise = buf;
    this.hiddenHandler = () => {
      if (!this.ctx) return;
      if (document.hidden) void this.ctx.suspend();
      else if (this.enabled) void this.ctx.resume();
    };
    document.addEventListener("visibilitychange", this.hiddenHandler);
    return ctx;
  }

  private blip(
    t: number,
    f0: number,
    f1: number,
    dur: number,
    peak: number,
    type: OscillatorType,
    lowpass = 0,
    attack = 0.004,
  ) {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(peak, t + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let node: AudioNode = osc;
    if (lowpass) {
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = lowpass;
      osc.connect(lp);
      node = lp;
    }
    node.connect(env).connect(this.sfxBus!);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  private noiseSweep(t: number, dur: number, f0: number, f1: number, peak: number, q = 1.2) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.Q.value = q;
    bp.frequency.setValueAtTime(f0, t);
    bp.frequency.exponentialRampToValueAtTime(f1, t + dur * 0.6);
    bp.frequency.exponentialRampToValueAtTime(f0, t + dur);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(peak, t + dur * 0.4);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(bp).connect(env).connect(this.sfxBus!);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  private startPad() {
    const ctx = this.ctx;
    if (!ctx || !this.padBus || this.padNodes.length) return;
    // A slow, airy minor-ninth pad: detuned saws through a breathing lowpass.
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 520;
    lp.Q.value = 0.6;
    lp.connect(this.padBus);
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.05;
    const lfoAmt = ctx.createGain();
    lfoAmt.gain.value = 240;
    lfo.connect(lfoAmt).connect(lp.frequency);
    lfo.start();
    this.padNodes.push(lfo);
    const notes = [110, 164.81, 220, 261.63, 246.94 * 2];
    notes.forEach((f, i) => {
      [-6, 6].forEach((cents) => {
        const o = ctx.createOscillator();
        o.type = i === 4 ? "sine" : "sawtooth";
        o.frequency.value = f;
        o.detune.value = cents;
        const g = ctx.createGain();
        g.gain.value = i === 4 ? 0.05 : 0.022;
        o.connect(g).connect(lp);
        o.start();
        this.padNodes.push(o);
      });
    });
    this.padBus.gain.cancelScheduledValues(ctx.currentTime);
    this.padBus.gain.setTargetAtTime(0.32, ctx.currentTime, 1.6);
  }

  private stopPad() {
    const ctx = this.ctx;
    if (!ctx || !this.padBus || !this.padNodes.length) return;
    const nodes = this.padNodes;
    this.padNodes = [];
    this.padBus.gain.cancelScheduledValues(ctx.currentTime);
    this.padBus.gain.setTargetAtTime(0, ctx.currentTime, 0.4);
    const stopAt = ctx.currentTime + 2;
    nodes.forEach((n) => n.stop(stopAt));
  }
}

export const holoSound = new HoloSoundEngine();

const serverSnapshot = () => false;

/** React binding: `{ on, toggle, set }`, re-renders when sound is toggled anywhere. */
export function useHoloSound() {
  const on = useSyncExternalStore(holoSound.subscribe, () => holoSound.isOn(), serverSnapshot);
  return { on, toggle: () => holoSound.toggle(), set: (v: boolean) => holoSound.setOn(v) };
}

/** Props that add hover + click sounds to any element: <button {...sfxProps()} /> */
export function sfxProps(click: HoloSfx = "click") {
  return {
    onPointerEnter: (e: RPointerEvent) => {
      if (e.pointerType === "mouse") holoSound.play("hover");
    },
    onPointerDown: () => holoSound.play(click),
  };
}
