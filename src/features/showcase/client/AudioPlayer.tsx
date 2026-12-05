"use client";
import { useEffect, useRef, useState } from "react";

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/** Resample peaks to `n` bars. */
function bars(peaks: number[], n: number): number[] {
  if (!peaks.length) return Array.from({ length: n }, () => 0.3);
  return Array.from({ length: n }, (_, i) => {
    const a = Math.floor((i / n) * peaks.length);
    const b = Math.max(a + 1, Math.floor(((i + 1) / n) * peaks.length));
    return Math.max(...peaks.slice(a, b));
  });
}

/**
 * "Hear from the owner": play button + precomputed waveform (no audio decoding on the visitor's
 * device). One rAF loop, only while playing. Click/drag or arrow keys to seek.
 */
export function AudioPlayer({
  src,
  peaks,
  durationMs,
  label,
  compact = false,
  autoPlay = false,
}: {
  src: string;
  peaks: number[];
  durationMs: number;
  label: string;
  compact?: boolean;
  autoPlay?: boolean;
}) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [t, setT] = useState(0);
  const [failed, setFailed] = useState(false);
  const dur = durationMs / 1000;
  const n = compact ? 28 : 64;
  const b = bars(peaks, n);

  const ensure = () => {
    if (!audio.current) {
      const a = new Audio(src);
      a.preload = "auto";
      a.onended = () => {
        setPlaying(false);
        setT(0);
      };
      a.onpause = () => setPlaying(false);
      a.onplay = () => setPlaying(true);
      a.onerror = () => {
        setFailed(true);
        setPlaying(false);
      };
      audio.current = a;
    }
    return audio.current;
  };

  const toggle = () => {
    const a = ensure();
    if (a.paused) a.play().catch(() => setPlaying(false));
    else a.pause();
  };

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const tick = () => {
      if (audio.current) setT(audio.current.currentTime);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  useEffect(() => {
    if (autoPlay) toggle();
    return () => {
      audio.current?.pause();
      audio.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src]);

  const seek = (frac: number) => {
    const a = ensure();
    const to = Math.max(0, Math.min(dur, frac * dur));
    a.currentTime = to;
    setT(to);
  };
  const onPointer = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.type === "pointermove" && e.buttons !== 1) return;
    const r = e.currentTarget.getBoundingClientRect();
    seek((e.clientX - r.left) / r.width);
  };
  const progress = dur ? Math.min(1, t / dur) : 0;

  return (
    <div className={`vts-audio${compact ? " is-compact" : ""}${playing ? " is-playing" : ""}`}>
      <button type="button" className="vts-audio-play" onClick={toggle} aria-label={`${playing ? "Pause" : "Play"}: ${label}`} disabled={failed}>
        {playing ? (
          <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden>
            <rect x="5" y="4" width="3.4" height="12" rx="1" fill="currentColor" />
            <rect x="11.6" y="4" width="3.4" height="12" rx="1" fill="currentColor" />
          </svg>
        ) : (
          <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden>
            <path d="M6 4.2v11.6a.8.8 0 0 0 1.2.7l9.3-5.8a.8.8 0 0 0 0-1.4L7.2 3.5A.8.8 0 0 0 6 4.2z" fill="currentColor" />
          </svg>
        )}
      </button>
      <div className="vts-audio-body">
        {!compact && <span className="vts-audio-label">{failed ? "This recording can't be played in your browser." : label}</span>}
        <div
          className="vts-wave"
          role="slider"
          tabIndex={0}
          aria-label="Seek"
          aria-valuemin={0}
          aria-valuemax={Math.round(dur)}
          aria-valuenow={Math.round(t)}
          aria-valuetext={`${fmt(t)} of ${fmt(dur)}`}
          onPointerDown={onPointer}
          onPointerMove={onPointer}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight") seek((t + 5) / dur);
            else if (e.key === "ArrowLeft") seek((t - 5) / dur);
            else if (e.key === " " || e.key === "Enter") {
              e.preventDefault();
              toggle();
            } else return;
            e.preventDefault();
          }}
        >
          <svg viewBox={`0 0 ${n * 4} 32`} preserveAspectRatio="none" aria-hidden>
            {b.map((v, i) => {
              const h = Math.max(2, v * 30);
              return <rect key={i} x={i * 4 + 0.6} y={16 - h / 2} width={2.6} height={h} rx={1.3} className={i / n < progress ? "is-on" : ""} />;
            })}
          </svg>
        </div>
      </div>
      <span className="vts-audio-time">{playing || t > 0 ? fmt(t) : fmt(dur)}</span>
    </div>
  );
}
