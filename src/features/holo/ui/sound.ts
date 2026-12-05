"use client";
/**
 * HOLO audio manager (C-7): ambient score + sound effects on one WebAudio graph.
 *
 *   import { holoSound, useHoloSound, useHoloAudioScene } from "@/features/holo/ui/sound";
 *   holoSound.play("click");              // no-op while sound is OFF
 *   holoSound.scene("city");              // crossfade the ambient bed: "boot" | "home" | "city" | "room" | null
 *   holoSound.enter();                    // call from the ENTER gesture: turns sound on unless the visitor chose OFF
 *   useHoloAudioScene(roomView ? "room" : "city");
 *   const { on, toggle } = useHoloSound();
 *
 * Graph:  sfx one-shots -> sfxBus ─┐
 *         ambient <audio> x3 -> sceneGain -> ambBus -> duck ─┴-> master -> compressor -> out
 *
 * - OFF by default and nothing plays before a user gesture: the AudioContext, the samples and the ambient
 *   streams are only created once the visitor turns sound on (toggle or ENTER). The choice persists ("holo:sound").
 * - Samples (public/audio/sfx, CC0 from Openverse, ~70 KB in all) are decoded lazily on first enable;
 *   until they are in (or if a file fails) every cue falls back to the original synthesized sound.
 * - Ambient beds (public/audio/ambient, ~0.4 MB each) stream through <audio> elements (no 30 MB decoded
 *   buffers), loop seamlessly (crossfaded loop points baked in), crossfade between scenes and duck under
 *   transitions. If a bed cannot play, the synthesized pad takes over.
 * - The tab going hidden suspends the context and pauses the streams.
 * - One-shot graphs only; nothing allocates per frame.
 */
import { useEffect, useSyncExternalStore, type PointerEvent as RPointerEvent } from "react";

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
  | "error"
  // C-7 sample cues
  | "confirm"
  | "back"
  | "riser"
  | "crtOn"
  | "crtOff"
  | "scan"
  | "door"
  | "glitch"
  | "notify"
  | "blip";

export type HoloScene = "boot" | "home" | "city" | "room";
type Bed = "home" | "city" | "room";

const KEY = "holo:sound";
const BASE = "/audio";

/** cue -> sample file(s) (one picked at random), level, and how hard it ducks the ambience (1 = no duck). */
const SAMPLES: Partial<Record<HoloSfx, { files: string[]; gain: number; duck?: number; jitter?: number }>> = {
  hover: { files: ["hover"], gain: 0.32, jitter: 0.06 },
  click: { files: ["click"], gain: 0.55 },
  confirm: { files: ["confirm"], gain: 0.55 },
  back: { files: ["back"], gain: 0.5 },
  close: { files: ["back"], gain: 0.45 },
  whoosh: { files: ["whoosh"], gain: 0.5, duck: 0.45 },
  riser: { files: ["riser"], gain: 0.42, duck: 0.3 },
  open: { files: ["scan"], gain: 0.45 },
  scan: { files: ["scan"], gain: 0.45 },
  door: { files: ["door"], gain: 0.42, duck: 0.5 },
  glitch: { files: ["glitch"], gain: 0.22, jitter: 0.12 },
  toast: { files: ["chime"], gain: 0.45 },
  notify: { files: ["chime"], gain: 0.5 },
  crtOn: { files: ["crt-on"], gain: 0.6 },
  thump: { files: ["crt-on"], gain: 0.6 },
  crtOff: { files: ["crt-off"], gain: 0.55, duck: 0.5 },
  blip: { files: ["blip-1", "blip-2", "blip-3"], gain: 0.14, jitter: 0.3 },
};
const SFX_FILES = [...new Set(Object.values(SAMPLES).flatMap((s) => s!.files))];

/** scene -> bed + level; "boot" is the home bed with the CRT hum under it */
const SCENES: Record<HoloScene, { bed: Bed; level: number; hum: boolean }> = {
  boot: { bed: "home", level: 0.7, hum: true },
  home: { bed: "home", level: 0.9, hum: false },
  city: { bed: "city", level: 0.8, hum: false },
  room: { bed: "room", level: 0.85, hum: false },
};
const AMBIENT_LEVEL = 0.55;

type Listener = () => void;
type BedNode = { el: HTMLAudioElement; gain: GainNode; failed: boolean; pauseTimer: number };

class HoloSoundEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private ambBus: GainNode | null = null;
  private duckGain: GainNode | null = null;
  private padBus: GainNode | null = null;
  private padNodes: AudioScheduledSourceNode[] = [];
  private noise: AudioBuffer | null = null;
  private listeners = new Set<Listener>();
  private enabled = false;
  private chosen = false; // the visitor (or a past visit) made an explicit ON/OFF choice
  private loaded = false;
  private lastHover = 0;
  private lastBlip = 0;
  private wantAmbient = false;
  private sceneName: HoloScene | null = null;
  private hiddenHandler: (() => void) | null = null;
  private buffers = new Map<string, AudioBuffer>();
  private samplesLoading = false;
  private beds = new Map<Bed, BedNode>();
  private hum: { src: AudioBufferSourceNode; gain: GainNode } | null = null;

  /** Current ON/OFF (reads persisted choice on first call in the browser). */
  isOn(): boolean {
    if (!this.loaded && typeof window !== "undefined") {
      this.loaded = true;
      try {
        const v = window.localStorage.getItem(KEY);
        this.enabled = v === "on";
        this.chosen = v === "on" || v === "off";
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
    this.chosen = true;
    try {
      window.localStorage.setItem(KEY, on ? "on" : "off");
    } catch {
      /* ignore */
    }
    if (on) {
      this.ensure();
      void this.ctx?.resume();
      if (this.master && this.ctx) this.master.gain.setTargetAtTime(0.9, this.ctx.currentTime, 0.05);
      this.loadSamples();
      this.primeBeds();
      this.applyScene();
    } else if (this.ctx && this.master) {
      this.master.gain.setTargetAtTime(0, this.ctx.currentTime, 0.04);
      this.stopPad();
      this.stopHum();
      this.beds.forEach((b) => this.fadeBed(b, 0, 0.1));
    }
    this.listeners.forEach((l) => l());
  }

  toggle() {
    this.setOn(!this.isOn());
  }

  /**
   * The ENTER gesture (boot "press Enter", how-to ENTER): turns sound on unless the visitor already chose OFF.
   * Call it synchronously inside the click / keydown handler.
   */
  enter() {
    this.isOn();
    if (!this.chosen) this.setOn(true);
    else this.unlock();
  }

  /** Ask for the ambient bed without a scene (legacy: SoundToggle `ambient`). A host scene wins over this. */
  ambient(on: boolean) {
    this.wantAmbient = on;
    this.applyScene();
  }

  /** Crossfade the ambient score to a scene ("boot" | "home" | "city" | "room"), or null for silence. */
  scene(name: HoloScene | null) {
    if (name === this.sceneName) return;
    this.sceneName = name;
    this.applyScene();
  }

  /**
   * Resume a context the browser created suspended (call from any pointerdown when sound is ON
   * but the page was reloaded: the persisted ON needs one gesture before audio can start).
   */
  unlock() {
    if (!this.isOn()) return;
    this.ensure();
    if (this.ctx?.state === "suspended") void this.ctx.resume();
    this.loadSamples();
    this.primeBeds();
    this.applyScene();
  }

  /** Dip the ambience (transitions): depth 0..1 (lower = quieter), held for `hold` seconds, then recovers. */
  duck(depth = 0.4, hold = 0.6) {
    const ctx = this.ctx;
    if (!ctx || !this.duckGain || !this.isOn()) return;
    const g = this.duckGain.gain;
    const t = ctx.currentTime;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.setTargetAtTime(Math.max(0.05, depth), t, 0.06);
    g.setTargetAtTime(1, t + hold, 0.55);
  }

  /** A soft data blip for traffic near the cursor (self-throttled; only in the city). */
  trafficBlip() {
    if (!this.isOn() || this.currentScene() !== "city") return;
    const now = performance.now();
    if (now - this.lastBlip < 420 || Math.random() > 0.3) return;
    this.lastBlip = now;
    this.play("blip", { gain: 0.6 + Math.random() * 0.4, pitch: 0.85 + Math.random() * 0.35 });
  }

  play(name: HoloSfx, opts: { gain?: number; pitch?: number; delay?: number } = {}) {
    if (!this.isOn()) return;
    const ctx = this.ensure();
    if (!ctx || !this.sfxBus) return;
    if (ctx.state === "suspended") void ctx.resume();
    const t = ctx.currentTime + 0.005 + Math.max(0, opts.delay ?? 0);
    const g = opts.gain ?? 1;
    const p = opts.pitch ?? 1;
    if (name === "hover") {
      const now = performance.now();
      if (now - this.lastHover < 70) return;
      this.lastHover = now;
    }
    const spec = SAMPLES[name];
    if (spec) {
      const file = spec.files[(Math.random() * spec.files.length) | 0];
      const buf = this.buffers.get(file);
      if (buf) {
        const rate = p * (spec.jitter ? 1 + (Math.random() * 2 - 1) * spec.jitter * 0.5 : 1);
        this.playBuffer(buf, t, spec.gain * g, rate);
        if (spec.duck) this.duck(spec.duck, Math.min(1.6, buf.duration / rate));
        if (name === "thump") this.blip(t, 110, 38, 0.45, 0.18 * g, "sine"); // keep the low CRT thump under the sample
        return;
      }
    }
    this.synth(name, t, g, p);
  }

  // ---------- internals ----------

  private currentScene(): HoloScene | null {
    return this.sceneName ?? (this.wantAmbient ? "city" : null);
  }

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
    const duck = ctx.createGain();
    duck.gain.value = 1;
    duck.connect(master);
    const amb = ctx.createGain();
    amb.gain.value = AMBIENT_LEVEL;
    amb.connect(duck);
    const pad = ctx.createGain();
    pad.gain.value = 0;
    pad.connect(duck);
    // 1 s of white noise, reused by every synthesized noise sound
    const buf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.ctx = ctx;
    this.master = master;
    this.sfxBus = sfx;
    this.ambBus = amb;
    this.duckGain = duck;
    this.padBus = pad;
    this.noise = buf;
    this.hiddenHandler = () => {
      if (!this.ctx) return;
      if (document.hidden) {
        void this.ctx.suspend();
        this.beds.forEach((b) => b.el.pause());
      } else if (this.enabled) {
        void this.ctx.resume();
        this.applyScene();
      }
    };
    document.addEventListener("visibilitychange", this.hiddenHandler);
    return ctx;
  }

  private ext(): "webm" | "m4a" {
    try {
      const a = document.createElement("audio");
      if (a.canPlayType('audio/webm; codecs="opus"')) return "webm";
    } catch {
      /* ignore */
    }
    return "m4a";
  }

  /** Fetch + decode the CC0 effects (once, after sound is turned on). */
  private loadSamples() {
    const ctx = this.ctx;
    if (!ctx || this.samplesLoading) return;
    this.samplesLoading = true;
    const first = this.ext();
    const order = first === "webm" ? (["webm", "m4a"] as const) : (["m4a"] as const);
    const decode = (data: ArrayBuffer) =>
      new Promise<AudioBuffer>((res, rej) => {
        // callback form for older Safari; promise form elsewhere
        const p = ctx.decodeAudioData(data, res, rej);
        if (p && typeof p.then === "function") p.then(res, rej);
      });
    for (const f of SFX_FILES) {
      void (async () => {
        for (const e of order) {
          try {
            const r = await fetch(`${BASE}/sfx/${f}.${e}`);
            if (!r.ok) continue;
            this.buffers.set(f, await decode(await r.arrayBuffer()));
            return;
          } catch {
            /* try the next format; the synth stays as fallback */
          }
        }
      })();
    }
    // the CRT hum loop is not a cue, load it alongside
    void (async () => {
      for (const e of order) {
        try {
          const r = await fetch(`${BASE}/sfx/crt-hum.${e}`);
          if (!r.ok) continue;
          this.buffers.set("crt-hum", await decode(await r.arrayBuffer()));
          this.applyScene();
          return;
        } catch {
          /* no hum then */
        }
      }
    })();
  }

  private bed(name: Bed): BedNode | null {
    const have = this.beds.get(name);
    if (have) return have;
    const ctx = this.ctx;
    if (!ctx || !this.ambBus) return null;
    const el = document.createElement("audio");
    el.loop = true;
    el.preload = "auto";
    for (const [ext, type] of [
      ["webm", 'audio/webm; codecs="opus"'],
      ["m4a", "audio/mp4"],
    ] as const) {
      const s = document.createElement("source");
      s.src = `${BASE}/ambient/${name}.${ext}`;
      s.type = type;
      el.appendChild(s);
    }
    const gain = ctx.createGain();
    gain.gain.value = 0;
    const node: BedNode = { el, gain, failed: false, pauseTimer: 0 };
    try {
      ctx.createMediaElementSource(el).connect(gain).connect(this.ambBus);
    } catch {
      node.failed = true;
    }
    // the last <source> failing = no playable file
    el.lastElementChild?.addEventListener("error", () => {
      node.failed = true;
      this.applyScene();
    });
    this.beds.set(name, node);
    return node;
  }

  /** Inside a gesture: touch every bed once so iOS lets them play later (they sit at gain 0). */
  private primeBeds() {
    if (!this.ctx || !this.isOn()) return;
    (["home", "city", "room"] as const).forEach((n) => {
      const b = this.bed(n);
      if (!b || b.failed || !b.el.paused) return;
      b.el
        .play()
        .then(() => {
          if (this.currentBed() !== n || !this.isOn()) b.el.pause();
        })
        .catch(() => {
          /* not allowed yet: the next gesture tries again */
        });
    });
  }

  private currentBed(): Bed | null {
    const s = this.currentScene();
    return s ? SCENES[s].bed : null;
  }

  private fadeBed(b: BedNode, level: number, tau: number) {
    const ctx = this.ctx!;
    const g = b.gain.gain;
    const t = ctx.currentTime;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.setTargetAtTime(level, t, tau);
    window.clearTimeout(b.pauseTimer);
    if (level === 0) b.pauseTimer = window.setTimeout(() => b.el.pause(), tau * 6000);
  }

  /** Bring the ambient graph in line with the wanted scene (crossfade beds, hum, synth fallback). */
  private applyScene() {
    const ctx = this.ctx;
    if (!ctx) return;
    const s = this.currentScene();
    const on = this.isOn() && !document.hidden;
    const spec = s ? SCENES[s] : null;
    let fallback = false;
    for (const name of ["home", "city", "room"] as const) {
      const want = on && spec?.bed === name;
      const b = want ? this.bed(name) : this.beds.get(name);
      if (!b) {
        if (want) fallback = true;
        continue;
      }
      if (want && !b.failed) {
        window.clearTimeout(b.pauseTimer);
        if (b.el.paused) void b.el.play().catch(() => this.useFallback());
        this.fadeBed(b, spec!.level, 0.7);
      } else {
        if (want) fallback = true;
        if (b.gain.gain.value > 0.001 || !b.el.paused) this.fadeBed(b, 0, 0.6);
      }
    }
    if (on && fallback) this.startPad();
    else this.stopPad();
    if (on && spec?.hum) this.startHum();
    else this.stopHum();
  }

  private useFallback() {
    if (this.isOn() && this.currentScene()) this.startPad();
  }

  private startHum() {
    const ctx = this.ctx;
    const buf = this.buffers.get("crt-hum");
    if (!ctx || !buf || this.hum || !this.ambBus) return;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.gain.setTargetAtTime(0.35, ctx.currentTime, 0.4);
    src.connect(gain).connect(this.ambBus);
    src.start();
    this.hum = { src, gain };
  }

  private stopHum() {
    const ctx = this.ctx;
    if (!ctx || !this.hum) return;
    const { src, gain } = this.hum;
    this.hum = null;
    gain.gain.setTargetAtTime(0, ctx.currentTime, 0.25);
    src.stop(ctx.currentTime + 1.5);
  }

  private playBuffer(buf: AudioBuffer, t: number, peak: number, rate: number) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    const env = ctx.createGain();
    env.gain.value = peak;
    src.connect(env).connect(this.sfxBus!);
    src.start(t);
  }

  /** The original synthesized cues: fallback for every sample, and the boot's disk/arpeggio sounds. */
  private synth(name: HoloSfx, t: number, g: number, p: number) {
    switch (name) {
      case "hover":
      case "blip":
        this.blip(t, 2400 * p, 3200 * p, 0.035, (name === "blip" ? 0.025 : 0.05) * g, "sine");
        break;
      case "click":
      case "confirm":
        this.blip(t, 1400 * p, 700 * p, 0.06, 0.12 * g, "square", 2600);
        this.blip(t + 0.012, 3600 * p, 3600 * p, 0.02, 0.04 * g, "sine");
        break;
      case "tick":
        this.blip(t, 3000 * p, 2600 * p, 0.018, 0.05 * g, "square", 5000);
        break;
      case "open":
      case "scan":
      case "door":
        this.blip(t, 520 * p, 1240 * p, 0.18, 0.08 * g, "triangle");
        this.blip(t + 0.06, 1240 * p, 1860 * p, 0.16, 0.05 * g, "sine");
        break;
      case "close":
      case "back":
      case "crtOff":
        this.blip(t, 1240 * p, 480 * p, 0.16, 0.07 * g, "triangle");
        break;
      case "toast":
      case "notify":
        this.blip(t, 988 * p, 988 * p, 0.12, 0.07 * g, "sine");
        this.blip(t + 0.09, 1480 * p, 1480 * p, 0.22, 0.07 * g, "sine");
        break;
      case "whoosh":
        this.noiseSweep(t, 0.9, 300 * p, 3200 * p, 0.16 * g);
        this.duck(0.5, 0.6);
        break;
      case "riser":
        this.noiseSweep(t, 1.4, 200 * p, 5200 * p, 0.12 * g, 2);
        this.duck(0.35, 1.2);
        break;
      case "glitch":
        this.noiseSweep(t, 0.12, 2600, 900, 0.05 * g, 6);
        this.blip(t + 0.03, 90, 60, 0.06, 0.05 * g, "square", 1200);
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
      case "crtOn":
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

  /** Synthesized fallback bed: a slow, airy minor-ninth pad (detuned saws through a breathing lowpass). */
  private startPad() {
    const ctx = this.ctx;
    if (!ctx || !this.padBus || this.padNodes.length) return;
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

/** The host's ambient scene: `useHoloAudioScene(roomView ? "room" : "city")`. Clears on unmount. */
export function useHoloAudioScene(scene: HoloScene | null) {
  useEffect(() => {
    holoSound.scene(scene);
  }, [scene]);
  useEffect(() => () => holoSound.scene(null), []);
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
