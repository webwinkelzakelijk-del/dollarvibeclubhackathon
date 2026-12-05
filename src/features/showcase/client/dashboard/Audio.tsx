"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { LIMITS } from "../../types";
import { api, ApiError } from "../store";
import { AudioPlayer } from "../AudioPlayer";
import type { Ctx } from "./ShowcaseDashboard";
import { Section } from "./ui";

type Take = { blob: Blob; url: string; durationMs: number; peaks: number[] };

const MIMES = ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/webm", "audio/mp4"];

/** Decode once in the owner's browser: duration + 64 peaks, so visitors never decode anything. */
async function analyze(blob: Blob, fallbackMs: number): Promise<{ durationMs: number; peaks: number[] }> {
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AC();
  try {
    const buf = await ctx.decodeAudioData(await blob.arrayBuffer());
    const ch = buf.getChannelData(0);
    const n = 64;
    const block = Math.max(1, Math.floor(ch.length / n));
    const raw: number[] = [];
    for (let i = 0; i < n; i++) {
      let sum = 0;
      const start = i * block;
      const step = Math.max(1, Math.floor(block / 400));
      let count = 0;
      for (let j = start; j < Math.min(ch.length, start + block); j += step) {
        sum += ch[j] * ch[j];
        count++;
      }
      raw.push(Math.sqrt(sum / Math.max(1, count)));
    }
    const max = Math.max(...raw, 1e-4);
    return { durationMs: Math.round(buf.duration * 1000), peaks: raw.map((v) => Math.round(Math.min(1, v / max) * 1000) / 1000) };
  } catch {
    return { durationMs: fallbackMs, peaks: [] };
  } finally {
    void ctx.close();
  }
}

export function AudioSection({ ctx }: { ctx: Ctx }) {
  const { data, q, reload, toast } = ctx;
  const [rec, setRec] = useState<{ mr: MediaRecorder; started: number; stream: MediaStream } | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [level, setLevel] = useState(0);
  const [take, setTake] = useState<Take | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const raf = useRef(0);

  useEffect(() => () => {
    cancelAnimationFrame(raf.current);
    rec?.stream.getTracks().forEach((t) => t.stop());
  }, [rec]);
  useEffect(() => () => {
    if (take) URL.revokeObjectURL(take.url);
  }, [take]);

  const start = async () => {
    setErr(null);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") return setErr("This browser can't record audio — upload a file instead.");
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch {
      return setErr("Microphone access was blocked. Allow it in your browser, or upload a file.");
    }
    const mimeType = MIMES.find((m) => MediaRecorder.isTypeSupported?.(m));
    const mr = new MediaRecorder(stream, { ...(mimeType ? { mimeType } : {}), audioBitsPerSecond: 48_000 });
    const chunks: Blob[] = [];
    const started = performance.now();
    mr.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    mr.onstop = async () => {
      cancelAnimationFrame(raf.current);
      stream.getTracks().forEach((t) => t.stop());
      const blob = new Blob(chunks, { type: mr.mimeType || mimeType || "audio/webm" });
      const ms = Math.min(LIMITS.audioSeconds * 1000, performance.now() - started);
      const a = await analyze(blob, ms);
      setRec(null);
      setLevel(0);
      setTake({ blob, url: URL.createObjectURL(blob), ...a });
    };
    // live level meter + timer (one rAF, only while recording); auto-stop at 60 s
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ac = new AC();
    const an = ac.createAnalyser();
    an.fftSize = 512;
    ac.createMediaStreamSource(stream).connect(an);
    const buf = new Uint8Array(an.fftSize);
    const tick = () => {
      an.getByteTimeDomainData(buf);
      let peak = 0;
      for (const v of buf) peak = Math.max(peak, Math.abs(v - 128));
      setLevel(peak / 128);
      const t = performance.now() - started;
      setElapsed(t);
      if (t >= LIMITS.audioSeconds * 1000) {
        if (mr.state === "recording") mr.stop();
        void ac.close();
        return;
      }
      if (mr.state === "recording") raf.current = requestAnimationFrame(tick);
      else void ac.close();
    };
    mr.start(250);
    setTake(null);
    setRec({ mr, started, stream });
    raf.current = requestAnimationFrame(tick);
  };
  const stop = () => rec?.mr.state === "recording" && rec.mr.stop();

  const pickFile = async (f: File) => {
    setErr(null);
    if (f.size > LIMITS.audioBytes) return setErr("That file is larger than 1 MB. Keep it under 60 seconds (or export at a lower bitrate).");
    const a = await analyze(f, 0);
    if (!a.durationMs) return setErr("Couldn't read that audio file. Try WebM/Opus, M4A, MP3 or WAV.");
    if (a.durationMs > LIMITS.audioSeconds * 1000 + 1500) return setErr("Keep your introduction to 60 seconds or less.");
    setTake({ blob: f, url: URL.createObjectURL(f), ...a });
  };

  const save = async () => {
    if (!take) return;
    if (take.blob.size > LIMITS.audioBytes) return setErr("The recording is larger than 1 MB.");
    setBusy(true);
    setErr(null);
    try {
      const fd = new FormData();
      fd.set("file", take.blob, "intro");
      fd.set("durationMs", String(take.durationMs));
      fd.set("peaks", JSON.stringify(take.peaks));
      const r = await fetch(`/api/showcase/audio${q}`, { method: "PUT", body: fd, credentials: "same-origin" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new ApiError(r.status, d.error ?? "Upload failed");
      toast("Audio intro saved — visitors can hear it on your profile");
      setTake(null);
      void reload();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!confirm("Delete your audio introduction?")) return;
    try {
      await api(`/api/showcase/audio${q}`, { method: "DELETE" });
      toast("Audio intro deleted");
      void reload();
    } catch (e) {
      toast((e as Error).message, "coral");
    }
  };
  const toggleMap = async (show: boolean) => {
    try {
      await api(`/api/showcase/audio${q}`, { method: "PATCH", json: { showOnMap: show } });
      void reload();
    } catch (e) {
      toast((e as Error).message, "coral");
    }
  };

  const secs = Math.floor(elapsed / 1000);
  return (
    <Section id="audio" title="Audio introduction" sub="Up to 60 seconds in your own voice: who you are, what you build, who you'd love to work with. Visitors press “Hear from the owner”.">
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-white/[0.07] bg-[#0F151F] p-4">
          <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#F4F1E9]/55">Record or upload</p>
          {rec ? (
            <div className="flex items-center gap-4">
              <button type="button" onClick={stop} className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-[#F08A7E] text-[#10151D] shadow-[0_0_0_6px_rgba(240,138,126,0.18)]" aria-label="Stop recording">
                <span className="h-4 w-4 rounded-[3px] bg-[#10151D]" />
              </button>
              <div className="min-w-0 flex-1">
                <p className="font-mono text-lg">
                  0:{String(secs).padStart(2, "0")} <span className="text-sm text-[#F4F1E9]/45">/ 1:00</span>
                </p>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/10">
                  <div className="h-full rounded-full bg-[#72C6BD] transition-[width] duration-75" style={{ width: `${Math.min(100, level * 140)}%` }} />
                </div>
                <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-white/[0.06]">
                  <div className="h-full bg-[#F2C06B]" style={{ width: `${(elapsed / (LIMITS.audioSeconds * 1000)) * 100}%` }} />
                </div>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <Button onClick={start} variant="teal">
                <span className="h-2.5 w-2.5 rounded-full bg-[#10151D]" /> Record in browser
              </Button>
              <input ref={file} type="file" accept="audio/webm,audio/ogg,audio/mp4,audio/x-m4a,audio/mpeg,audio/wav" hidden onChange={(e) => e.target.files?.[0] && pickFile(e.target.files[0])} />
              <Button variant="outline" onClick={() => file.current?.click()}>
                Upload a file
              </Button>
              <span className="text-xs text-[#F4F1E9]/45">≤ 60 s · ≤ 1 MB · Opus/WebM, M4A, MP3, WAV</span>
            </div>
          )}
          {take && (
            <div className="mt-4 rounded-xl border border-[#72C6BD]/30 bg-[#72C6BD]/[0.05] p-3" style={{ ["--vts-muted" as string]: "rgba(244,241,233,.6)", color: "#F4F1E9" }}>
              <AudioPlayer src={take.url} peaks={take.peaks} durationMs={take.durationMs} label={`New take · ${Math.round(take.blob.size / 1024)} KB`} />
              <div className="mt-3 flex gap-2">
                <Button onClick={save} loading={busy}>
                  Save introduction
                </Button>
                <Button variant="ghost" onClick={() => setTake(null)}>
                  Discard
                </Button>
              </div>
            </div>
          )}
          {err && <p className="mt-3 text-sm text-[#F08A7E]">{err}</p>}
        </div>
        <div className="rounded-2xl border border-white/[0.07] bg-[#0F151F] p-4" style={{ ["--vts-muted" as string]: "rgba(244,241,233,.6)" }}>
          <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#F4F1E9]/55">On your profile</p>
          {data.audio ? (
            <>
              <AudioPlayer src={data.audio.url} peaks={data.audio.peaks} durationMs={data.audio.durationMs} label={`Hear from ${data.ownerName || data.roomName}`} />
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <label className="flex items-center gap-2 text-sm text-[#F4F1E9]/80">
                  <input type="checkbox" className="h-4 w-4 accent-[#F2C06B]" checked={data.audio.showOnMap} onChange={(e) => toggleMap(e.target.checked)} />
                  Speaker icon on my building
                </label>
                <Button size="sm" variant="danger" onClick={remove}>
                  Delete
                </Button>
              </div>
            </>
          ) : (
            <p className="text-sm text-[#F4F1E9]/50">No introduction yet.</p>
          )}
        </div>
      </div>
    </Section>
  );
}
